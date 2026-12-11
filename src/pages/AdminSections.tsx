// Admin management sections (products, categories, orders, customers,
// coupons, reviews, inbox, settings) for the YOUR JEWEL HOUSE Admin Panel.
// Split from Admin.tsx to keep files navigable; every component receives
// the admin session token and every server action re-checks is_admin.

import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
CheckCircle2,
Database,
Eye,
EyeOff,
Mail,
Pencil,
Play,
Plus,
Search,
ShieldCheck,
Star,
Trash2,
Upload,
X,
} from "lucide-react";
// Local file reader for uploads (the standalone build has no
// Muse SDK): reads a picked file as base64 for the service layer,
// which uploads it to Supabase storage.
async function fileToBase64(file: File): Promise<{ dataBase64: string; mimeType: string }> {
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) {
    bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  }
  return { dataBase64: btoa(bin), mimeType: file.type };
}
import { api, type ApiResponse } from "../api";
import { FIELDS } from "../fields";
import { IMAGES, img } from "../images";
import { formatRs, useStore } from "../context/store";
import { aBtn, aBtnGhost, aInput, aLabel, AError, orderStatusStyle } from "./AdminShared";
import { LogoMark } from "../components";

type AdminProduct = ApiResponse<typeof api, "adminListProducts">["products"][number];
type ProductImageRef = AdminProduct["imageRefs"][number];
const MAX_PRODUCT_IMAGES = 4;
type AdminOrder = ApiResponse<typeof api, "adminListOrders">["orders"][number];

const ORDER_STATUSES = ["placed", "confirmed", "processing", "shipped", "delivered", "cancelled", "returned"] as const;
const ORDER_STATUS_LABELS: Record<(typeof ORDER_STATUSES)[number], string> = {
  placed: "Pending",
  confirmed: "Confirmed",
  processing: "Preparing",
  shipped: "On the way (dispatched)",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Returned",
};
const ETA_PRESETS: Array<[number, number]> = [
  [2, 3],
  [3, 4],
  [4, 6],
];
const IMAGE_KEYS = Object.keys(IMAGES);

function Panel({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="border border-[#e8e2d8] bg-white p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[12px] font-semibold uppercase tracking-[0.2em] text-[#a98850]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

// ------------------------------------------------------------ PRODUCTS

interface ProductFormState {
  name: string;
  categoryId: number;
  description: string;
  material: string;
  colour: string;
  price: string;
  salePrice: string;
  stock: string;
  unlimitedOrders: boolean;
  paymentOption: "cod" | "advance";
  isPublished: boolean;
  isFeatured: boolean;
  isBestseller: boolean;
  images: ProductImageRef[];
}

const emptyProductForm: ProductFormState = {
  name: "",
  categoryId: 0,
  description: "",
  material: "Gold-plated alloy",
  colour: "Champagne Gold",
  price: "",
  salePrice: "",
  stock: "10",
  unlimitedOrders: false,
  paymentOption: "cod",
  isPublished: true,
  isFeatured: false,
  isBestseller: false,
  images: [],
};

export function ProductsSection({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const { showToast } = useStore();
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [editing, setEditing] = useState<AdminProduct | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<ProductFormState>(emptyProductForm);
  const [error, setError] = useState<string | null>(null);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);

  const products = useQuery({
    queryKey: ["admin-products", token, search, catFilter],
    queryFn: () => api.adminListProducts({ token, search, categorySlug: catFilter }),
  });
  const categories = useQuery({
    queryKey: ["admin-categories", token],
    queryFn: () => api.adminListCategories({ token }),
  });
  const catList = categories.data?.categories ?? [];

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-products"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
    void queryClient.invalidateQueries({ queryKey: ["storefront"] });
    void queryClient.invalidateQueries({ queryKey: ["products"] });
  };

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        token,
        name: form.name.trim(),
        categoryId: form.categoryId || catList[0]?.id || 0,
        description: form.description.trim(),
        material: form.material.trim(),
        colour: form.colour.trim(),
        price: Number(form.price),
        salePrice: form.salePrice.trim() === "" ? null : Number(form.salePrice),
        stock: Number(form.stock),
        unlimitedOrders: form.unlimitedOrders,
        paymentOption: form.paymentOption,
        isPublished: form.isPublished,
        isFeatured: form.isFeatured,
        isBestseller: form.isBestseller,
        images: form.images,
      };
      if (editing) {
        return await api.adminUpdateProduct({ ...payload, id: editing.id });
      }
      return await api.adminCreateProduct({ ...payload, slug: "", specifications: {} });
    },
    onSuccess: () => {
      showToast(editing ? "Product updated — the storefront now shows the change." : "Product created and live in the store.");
      setShowForm(false);
      setEditing(null);
      setForm(emptyProductForm);
      invalidate();
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Could not save the product."),
  });

  const remove = useMutation({
    mutationFn: (id: number) => api.adminDeleteProduct({ token, id }),
    onSuccess: (res) => {
      showToast(res.unpublishedOnly ? "This product has order history, so it was unpublished instead of deleted." : "Product deleted.");
      invalidate();
    },
    onError: (err) => showToast(err instanceof Error ? err.message : "Could not delete the product."),
  });
  const [confirmDelete, setConfirmDelete] = useState<AdminProduct | null>(null);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...emptyProductForm, categoryId: catList[0]?.id ?? 0 });
    setError(null);
    setShowForm(true);
  };
  const openEdit = (p: AdminProduct) => {
    setEditing(p);
    setForm({
      name: p.name,
      categoryId: p.categoryId,
      description: p.description,
      material: p.material,
      colour: p.colour,
      price: String(p.price),
      salePrice: p.salePrice != null ? String(p.salePrice) : "",
      stock: String(p.stock),
      unlimitedOrders: p.unlimitedOrders,
      paymentOption: p.paymentOption,
      isPublished: p.isPublished,
      isFeatured: p.isFeatured,
      isBestseller: p.isBestseller,
      images:
        p.imageRefs && p.imageRefs.length > 0
          ? p.imageRefs
          : p.images.map((entry) =>
              /^(https?:\/\/|\.?\/)/i.test(entry)
                ? { key: "", url: entry, blobKey: null }
                : { key: entry, url: "", blobKey: null },
            ),
    });
    setError(null);
    setShowForm(true);
  };

  const toggleImage = (key: string) => {
    if (form.images.some((r) => r.key === key)) {
      setForm((f) => ({ ...f, images: f.images.filter((r) => r.key !== key) }));
      return;
    }
    if (form.images.length >= MAX_PRODUCT_IMAGES) {
      setError("A product can have up to 4 photos. Remove one photo first, then add another.");
      return;
    }
    setError(null);
    setForm((f) => ({
      ...f,
      images: [...f.images, { key, url: "", blobKey: null }].slice(0, MAX_PRODUCT_IMAGES),
    }));
  };

  const removeImage = (index: number) =>
    setForm((f) => ({ ...f, images: f.images.filter((_, i) => i !== index) }));

  // Upload the admin's own product photos — as many as they like, up
  // to 4 photos on the product in total. Large phone photos are
  // resized before upload, the same way as the homepage hero photo.
  const onProductFiles = async (files: File[]) => {
    const slots = MAX_PRODUCT_IMAGES - form.images.length;
    if (slots <= 0) {
      setError("A product can have up to 4 photos. Remove one photo first, then upload another.");
      return;
    }
    const chosen = files.slice(0, slots);
    if (files.length > slots) {
      setError(
        `Only ${slots} more photo${slots === 1 ? "" : "s"} can be added — a product can have up to 4 photos.`,
      );
    } else {
      setError(null);
    }
    setUploadingPhotos(true);
    try {
      for (const file of chosen) {
        if (!file.type.startsWith("image/")) {
          setError("Please choose photo files (JPG, PNG or WebP) for the product.");
          continue;
        }
        const prepared = await prepareUploadPhoto(file);
        const { dataBase64, mimeType } = await fileToBase64(prepared);
        const res = await api.adminUploadProductImage({ token, dataBase64, mimeType });
        setForm((f) => ({
          ...f,
          images: [
            ...f.images,
            { key: "", url: res.url, blobKey: res.blobKey },
          ].slice(0, MAX_PRODUCT_IMAGES),
        }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "That photo could not be uploaded.");
    } finally {
      setUploadingPhotos(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#a89e8f]" />
          <label htmlFor="admin-product-search" className="sr-only">Search products</label>
          <input id="admin-product-search" {...FIELDS.adminListProducts.search} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products…" className={`${aInput} pl-10`} />
        </div>
        <div>
          <label htmlFor="admin-product-cat" className="sr-only">Filter by category</label>
          <select id="admin-product-cat" value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="h-11 border border-[#e8e2d8] bg-white px-3 text-sm outline-none focus:border-[#c5a46d]">
            <option value="">All categories</option>
            {catList.map((c) => (
              <option key={c.id} value={c.slug}>{c.name}</option>
            ))}
          </select>
        </div>
        <button type="button" onClick={openCreate} className={aBtn}>
          <Plus size={15} /> Add product
        </button>
      </div>

      {showForm && (
        <Panel title={editing ? `Edit — ${editing.name}` : "Add a new product"}>
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (form.name.trim().length < 2) return setError("Please give the product a name.");
              if (!form.categoryId && catList.length === 0) return setError("Create a category first.");
              if (!Number.isFinite(Number(form.price)) || Number(form.price) < 0) return setError("Please enter a valid price in Rs.");
              if (form.images.length === 0)
                return setError("Please add at least one product photo — upload your own or choose from the library (up to 4).");
              if (form.images.length > MAX_PRODUCT_IMAGES)
                return setError("A product can have up to 4 photos. Please remove the extra photo.");
              setError(null);
              save.mutate();
            }}
            className="grid gap-4 sm:grid-cols-2"
          >
            <div className="sm:col-span-2">
              <label htmlFor="pf-name" className={aLabel}>Product name</label>
              <input id="pf-name" {...FIELDS.adminCreateProduct.name} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={aInput} placeholder="e.g. Aurelia Oval Drop Earrings" />
            </div>
            <div>
              <label htmlFor="pf-cat" className={aLabel}>Category</label>
              <select id="pf-cat" value={form.categoryId || catList[0]?.id || ""} onChange={(e) => setForm({ ...form, categoryId: Number(e.target.value) })} className="h-11 w-full border border-[#e8e2d8] bg-white px-3 text-sm outline-none focus:border-[#c5a46d]">
                {catList.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pf-colour" className={aLabel}>Colour</label>
              <input id="pf-colour" {...FIELDS.adminCreateProduct.colour} value={form.colour} onChange={(e) => setForm({ ...form, colour: e.target.value })} className={aInput} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="pf-material" className={aLabel}>Material</label>
              <input id="pf-material" {...FIELDS.adminCreateProduct.material} value={form.material} onChange={(e) => setForm({ ...form, material: e.target.value })} className={aInput} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="pf-desc" className={aLabel}>Description</label>
              <textarea id="pf-desc" {...FIELDS.adminCreateProduct.description} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={4} className="w-full border border-[#e8e2d8] bg-white px-3.5 py-3 text-sm outline-none placeholder:text-[#a89e8f] focus:border-[#c5a46d]" placeholder="Tell the story of this piece…" />
            </div>
            <div>
              <label htmlFor="pf-price" className={aLabel}>Regular price (Rs.)</label>
              <input id="pf-price" {...FIELDS.adminCreateProduct.price} type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className={aInput} placeholder="2450" />
            </div>
            <div>
              <label htmlFor="pf-sale" className={aLabel}>Sale price (Rs., optional)</label>
              <input id="pf-sale" {...FIELDS.adminCreateProduct.salePrice} type="number" value={form.salePrice} onChange={(e) => setForm({ ...form, salePrice: e.target.value })} className={aInput} placeholder="Leave empty for no sale" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="pf-stock" className={aLabel}>Stock quantity</label>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
                <input
                  id="pf-stock"
                  {...FIELDS.adminCreateProduct.stock}
                  type="number"
                  value={form.stock}
                  disabled={form.unlimitedOrders}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                  className={`${aInput} sm:w-40 ${form.unlimitedOrders ? "opacity-50" : ""}`}
                />
                <label
                  className={`flex flex-1 cursor-pointer items-start gap-3 border px-4 py-3 transition ${
                    form.unlimitedOrders
                      ? "border-[#c5a46d] bg-[#faf6ee]"
                      : "border-[#e8e2d8] bg-white hover:border-[#c5a46d]"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={form.unlimitedOrders}
                    onChange={(e) =>
                      setForm({ ...form, unlimitedOrders: e.target.checked })
                    }
                    className="mt-0.5 h-5 w-5 shrink-0 accent-[#a98850]"
                  />
                  <span>
                    <span className="block text-sm font-semibold">
                      Unlimited orders
                    </span>
                    <span className="mt-0.5 block text-xs font-light leading-relaxed text-[#81796e]">
                      Select this and orders for this product can come
                      unlimited — the stock quantity will not limit them.
                      Leave it unselected and only as many orders can come
                      as the stock allows, no more.
                    </span>
                  </span>
                </label>
              </div>
            </div>
            <fieldset className="sm:col-span-2">
              <legend className={aLabel}>Payment for this product — your choice</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <label
                  className={`flex cursor-pointer items-start gap-3 border px-4 py-3 transition ${
                    form.paymentOption === "cod"
                      ? "border-[#c5a46d] bg-[#faf6ee]"
                      : "border-[#e8e2d8] bg-white hover:border-[#c5a46d]"
                  }`}
                >
                  <input
                    type="radio"
                    name="pf-payment"
                    value="cod"
                    checked={form.paymentOption === "cod"}
                    onChange={() => setForm({ ...form, paymentOption: "cod" })}
                    className="mt-0.5 h-5 w-5 shrink-0 accent-[#a98850]"
                  />
                  <span>
                    <span className="block text-sm font-semibold">Cash on Delivery</span>
                    <span className="mt-0.5 block text-xs font-light leading-relaxed text-[#81796e]">
                      Payment later — the customer pays in cash when the
                      order arrives.
                    </span>
                  </span>
                </label>
                <label
                  className={`flex cursor-pointer items-start gap-3 border px-4 py-3 transition ${
                    form.paymentOption === "advance"
                      ? "border-[#c5a46d] bg-[#faf6ee]"
                      : "border-[#e8e2d8] bg-white hover:border-[#c5a46d]"
                  }`}
                >
                  <input
                    type="radio"
                    name="pf-payment"
                    value="advance"
                    checked={form.paymentOption === "advance"}
                    onChange={() => setForm({ ...form, paymentOption: "advance" })}
                    className="mt-0.5 h-5 w-5 shrink-0 accent-[#a98850]"
                  />
                  <span>
                    <span className="block text-sm font-semibold">Advance Payment</span>
                    <span className="mt-0.5 block text-xs font-light leading-relaxed text-[#81796e]">
                      Payment first — the customer pays before the order is
                      dispatched. Cash on Delivery will not be offered for
                      this product.
                    </span>
                  </span>
                </label>
              </div>
            </fieldset>
            <div className="flex flex-wrap items-end gap-x-5 gap-y-2 pb-1">
              {(
                [
                  ["isPublished", "Published"],
                  ["isFeatured", "Featured"],
                  ["isBestseller", "Bestseller"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="inline-flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" checked={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.checked })} className="h-4 w-4 accent-[#a98850]" />
                  {label}
                </label>
              ))}
            </div>
            <fieldset className="sm:col-span-2">
              <legend className={aLabel}>
                Product photos — add 1 to 4 (first is the cover) · {form.images.length} of 4 added
              </legend>

              {form.images.length > 0 && (
                <div className="grid grid-cols-4 gap-2">
                  {form.images.map((ref, i) => (
                    <div key={`${ref.blobKey ?? ref.url ?? ref.key}-${i}`} className="relative overflow-hidden border-2 border-[#c5a46d]">
                      <img
                        src={ref.url || img(ref.key)}
                        alt={`Product photo ${i + 1}`}
                        className="aspect-[4/5] w-full bg-[#f1ede5] object-cover"
                      />
                      <span className="absolute left-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#c5a46d] text-[11px] font-bold text-white">
                        {i + 1}
                      </span>
                      {i === 0 && (
                        <span className="absolute bottom-1 left-1 bg-[#29251f]/80 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-[#faf8f4]">
                          Cover
                        </span>
                      )}
                      <button
                        type="button"
                        aria-label={`Remove photo ${i + 1}`}
                        onClick={() => removeImage(i)}
                        className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-[#29251f]/80 text-[#faf8f4] transition hover:bg-[#9c3d2e]"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <label
                htmlFor="pf-upload"
                className={`mt-3 flex items-center justify-center gap-2 border border-dashed border-[#c5a46d] bg-[#faf6ee] px-4 py-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#a98850] transition hover:bg-[#f5edda] ${
                  uploadingPhotos || form.images.length >= MAX_PRODUCT_IMAGES
                    ? "pointer-events-none opacity-50"
                    : "cursor-pointer"
                }`}
              >
                <Upload size={15} />
                {uploadingPhotos
                  ? "Uploading your photos…"
                  : form.images.length >= MAX_PRODUCT_IMAGES
                    ? "4 photos added — remove one to change"
                    : "Upload your own photos (1 to 4)"}
              </label>
              <input
                id="pf-upload"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif"
                multiple
                className="sr-only"
                disabled={uploadingPhotos || form.images.length >= MAX_PRODUCT_IMAGES}
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  if (files.length > 0) void onProductFiles(files);
                  e.target.value = "";
                }}
              />
              <p className="mt-2 text-xs font-light text-[#81796e]">
                Upload 1, 2, 3 or 4 photos of this product, as you wish — customers
                see them all in the gallery when they open the product in the store.
                Large photos are resized automatically.
              </p>

              <p className={`${aLabel} mt-5`}>Or choose from the store picture library</p>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-9">
                {IMAGE_KEYS.map((key) => {
                  const order = form.images.findIndex((r) => r.key === key);
                  const selected = order >= 0;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-label={`${selected ? "Remove" : "Add"} photo ${key}`}
                      aria-pressed={selected}
                      onClick={() => toggleImage(key)}
                      className={`relative overflow-hidden border-2 transition ${selected ? "border-[#c5a46d]" : "border-transparent opacity-70 hover:opacity-100"}`}
                    >
                      <img src={IMAGES[key]} alt="" className="aspect-[4/5] w-full object-cover" />
                      {selected && (
                        <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#c5a46d] text-[11px] font-bold text-white">{order + 1}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <div className="sm:col-span-2">
              <AError message={error} />
            </div>
            <div className="flex flex-wrap gap-3 sm:col-span-2">
              <button type="submit" disabled={save.isPending || uploadingPhotos} className={aBtn}>
                {save.isPending ? "Saving…" : uploadingPhotos ? "Uploading photos…" : editing ? "Save changes" : "Create product"}
              </button>
              <button type="button" onClick={() => { setShowForm(false); setEditing(null); }} className={aBtnGhost}>Cancel</button>
            </div>
          </form>
        </Panel>
      )}

      <Panel title={`Products (${products.data?.products.length ?? 0})`}>
        {products.isPending ? (
          <p className="font-light text-[#81796e]">Loading products…</p>
        ) : (products.data?.products.length ?? 0) === 0 ? (
          <p className="py-8 text-center text-sm font-light text-[#81796e]">No products match. Add your first piece with “Add product”.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#e8e2d8] text-[11px] uppercase tracking-[0.14em] text-[#81796e]">
                  <th className="py-2.5 pr-3 font-semibold">Product</th>
                  <th className="py-2.5 pr-3 font-semibold">Category</th>
                  <th className="py-2.5 pr-3 font-semibold">Price</th>
                  <th className="py-2.5 pr-3 font-semibold">Stock</th>
                  <th className="py-2.5 pr-3 font-semibold">Status</th>
                  <th className="py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(products.data?.products ?? []).map((p) => (
                  <tr key={p.id} className="border-b border-[#f1ede5] transition hover:bg-[#faf8f4]">
                    <td className="py-3 pr-3">
                      <span className="flex items-center gap-3">
                        <img src={img(p.images[0])} alt="" className="h-12 w-10 shrink-0 object-cover" />
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{p.name}</span>
                          <span className="block truncate text-xs font-light text-[#81796e]">{p.slug}</span>
                        </span>
                      </span>
                    </td>
                    <td className="py-3 pr-3 font-light">{p.categoryName}</td>
                    <td className="py-3 pr-3">
                      <span className="font-medium">{formatRs(p.salePrice ?? p.price)}</span>
                      {p.salePrice != null && <span className="ml-2 text-xs text-[#81796e] line-through">{formatRs(p.price)}</span>}
                    </td>
                    <td className="py-3 pr-3">
                      {p.unlimitedOrders ? (
                        <span className="font-semibold text-[#4c6b4f]">Unlimited</span>
                      ) : (
                        <span className={p.stock <= 0 ? "font-semibold text-[#9c3d2e]" : p.stock <= 5 ? "font-semibold text-[#a98850]" : ""}>{p.stock}</span>
                      )}
                    </td>
                    <td className="py-3 pr-3">
                      <span className="flex flex-wrap gap-1">
                        <span className={`px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] ${p.isPublished ? "bg-[#eef4ee] text-[#4c6b4f]" : "bg-[#f1ede5] text-[#81796e]"}`}>{p.isPublished ? "Live" : "Hidden"}</span>
                        {p.isFeatured && <span className="bg-[#f7f1e3] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#a98850]">Featured</span>}
                        {p.isBestseller && <span className="bg-[#f7f1e3] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#a98850]">Bestseller</span>}
                        {p.unlimitedOrders && <span className="bg-[#eef4ee] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#4c6b4f]">Unlimited orders</span>}
                        {p.paymentOption === "advance" && <span className="bg-[#f7f1e3] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#a98850]">Advance payment</span>}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <span className="inline-flex gap-1">
                        <button type="button" aria-label={`Edit ${p.name}`} onClick={() => openEdit(p)} className="flex h-9 w-9 items-center justify-center border border-[#e8e2d8] bg-white transition hover:border-[#c5a46d]"><Pencil size={15} /></button>
                        <button type="button" aria-label={`Delete ${p.name}`} onClick={() => setConfirmDelete(p)} className="flex h-9 w-9 items-center justify-center border border-[#e8e2d8] bg-white text-[#9c3d2e] transition hover:border-[#9c3d2e]"><Trash2 size={15} /></button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {confirmDelete && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Confirm delete product">
          <div className="absolute inset-0 bg-[#29251f]/50" onClick={() => setConfirmDelete(null)} />
          <div className="relative w-full max-w-md border border-[#e8e2d8] bg-white p-6">
            <h3 className="font-display text-2xl font-medium">Delete this product?</h3>
            <p className="mt-2 text-sm font-light leading-relaxed text-[#5c554b]">
              “{confirmDelete.name}” will be removed from the store. If it appears in past orders, it will be unpublished instead so order history stays intact.
            </p>
            <div className="mt-5 flex gap-3">
              <button type="button" disabled={remove.isPending} onClick={() => { remove.mutate(confirmDelete.id); setConfirmDelete(null); }} className="inline-flex items-center justify-center bg-[#9c3d2e] px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-white disabled:opacity-60">Delete product</button>
              <button type="button" onClick={() => setConfirmDelete(null)} className={aBtnGhost}>Keep it</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------ CATEGORIES

export function CategoriesSection({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ id: 0, name: "", description: "", imageKey: "earrings-oval", sortOrder: "0" });
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const categories = useQuery({ queryKey: ["admin-categories", token], queryFn: () => api.adminListCategories({ token }) });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-categories"] });
    void queryClient.invalidateQueries({ queryKey: ["storefront"] });
  };
  const save = useMutation({
    mutationFn: () =>
      api.adminSaveCategory({
        token,
        id: form.id || undefined,
        name: form.name.trim(),
        description: form.description.trim(),
        imageKey: form.imageKey,
        sortOrder: Number(form.sortOrder) || 0,
      }),
    onSuccess: () => {
      setMsg(form.id ? "Category updated." : "Category created — it now appears in the shop navigation.");
      setForm({ id: 0, name: "", description: "", imageKey: "earrings-oval", sortOrder: "0" });
      invalidate();
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Could not save the category."),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.adminDeleteCategory({ token, id }),
    onSuccess: () => { setMsg("Category deleted."); invalidate(); },
    onError: (err) => setError(err instanceof Error ? err.message : "Could not delete the category."),
  });

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
      <Panel title={`Categories (${categories.data?.categories.length ?? 0})`}>
        {categories.isPending ? (
          <p className="font-light text-[#81796e]">Loading categories…</p>
        ) : (
          <ul className="divide-y divide-[#f1ede5]">
            {(categories.data?.categories ?? []).map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-3">
                <img src={img(c.imageKey)} alt="" className="h-12 w-10 object-cover" />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{c.name}</span>
                  <span className="block truncate text-xs font-light text-[#81796e]">{c.description || c.slug} · {c.productCount} products</span>
                </span>
                <button type="button" aria-label={`Edit category ${c.name}`} onClick={() => setForm({ id: c.id, name: c.name, description: c.description, imageKey: c.imageKey, sortOrder: String(c.sortOrder) })} className="flex h-9 w-9 items-center justify-center border border-[#e8e2d8] transition hover:border-[#c5a46d]"><Pencil size={15} /></button>
                <button type="button" aria-label={`Delete category ${c.name}`} disabled={remove.isPending} onClick={() => { setError(null); remove.mutate(c.id); }} className="flex h-9 w-9 items-center justify-center border border-[#e8e2d8] text-[#9c3d2e] transition hover:border-[#9c3d2e] disabled:opacity-50"><Trash2 size={15} /></button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title={form.id ? "Edit category" : "Add category"}>
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (form.name.trim().length < 2) return setError("Please enter a category name.");
            setError(null); setMsg(null);
            save.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="cat-name" className={aLabel}>Name</label>
            <input id="cat-name" {...FIELDS.adminSaveCategory.name} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={aInput} placeholder="e.g. Anklets" />
          </div>
          <div>
            <label htmlFor="cat-desc" className={aLabel}>Description</label>
            <textarea id="cat-desc" {...FIELDS.adminSaveCategory.description} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} className="w-full border border-[#e8e2d8] bg-white px-3.5 py-3 text-sm outline-none focus:border-[#c5a46d]" />
          </div>
          <div>
            <label htmlFor="cat-img" className={aLabel}>Cover photo</label>
            <select id="cat-img" value={form.imageKey} onChange={(e) => setForm({ ...form, imageKey: e.target.value })} className="h-11 w-full border border-[#e8e2d8] bg-white px-3 text-sm outline-none focus:border-[#c5a46d]">
              {IMAGE_KEYS.map((k) => (
                <option key={k} value={k}>{k}</option>
              ))}
            </select>
            <img src={img(form.imageKey)} alt="" className="mt-3 aspect-[16/9] w-full object-cover" />
          </div>
          <div>
            <label htmlFor="cat-sort" className={aLabel}>Sort order</label>
            <input id="cat-sort" {...FIELDS.adminSaveCategory.sortOrder} type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} className={aInput} />
          </div>
          <AError message={error} />
          {msg && <p role="status" className="flex items-center gap-2 text-sm text-[#4c6b4f]"><CheckCircle2 size={15} /> {msg}</p>}
          <div className="flex gap-3">
            <button type="submit" disabled={save.isPending} className={aBtn}>{save.isPending ? "Saving…" : form.id ? "Save changes" : "Add category"}</button>
            {form.id > 0 && (
              <button type="button" onClick={() => setForm({ id: 0, name: "", description: "", imageKey: "earrings-oval", sortOrder: "0" })} className={aBtnGhost}><X size={14} /> Cancel edit</button>
            )}
          </div>
        </form>
      </Panel>
    </div>
  );
}

// ------------------------------------------------------------ ORDERS

export function OrdersSection({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<AdminOrder | null>(null);
  const orders = useQuery({
    queryKey: ["admin-orders", token, status, search],
    queryFn: () => api.adminListOrders({ token, status, search, limit: 100 }),
  });
  const update = useMutation({
    mutationFn: (args: {
      orderId: number;
      status: (typeof ORDER_STATUSES)[number];
      etaMinDays: number | null;
      etaMaxDays: number | null;
      trackingMessage: string;
      paymentStatus?: string;
    }) =>
      api.adminUpdateOrderStatus({
        token,
        orderId: args.orderId,
        status: args.status,
        paymentStatus: args.paymentStatus ?? "",
        etaMinDays: args.etaMinDays,
        etaMaxDays: args.etaMaxDays,
        trackingMessage: args.trackingMessage,
      }),
    onSuccess: (res) => {
      setSelected(res.order as AdminOrder);
      setSavedNote(
        res.order.paymentMethod === "advance" && res.order.paymentStatus === "paid"
          ? "Advance payment marked as received."
          : "Tracking updated — the customer can now see this in My Orders.",
      );
      void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
    },
    onError: (err) => alertMsg(err instanceof Error ? err.message : "Could not update the order."),
  });
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const alertMsg = (m: string) => setUpdateError(m);

  // Tracking form for the selected order: status, the estimated delivery
  // window in days (set at dispatch, changeable any time) and an optional
  // custom message the customer sees in My Orders.
  const [formStatus, setFormStatus] = useState<(typeof ORDER_STATUSES)[number]>("placed");
  const [etaMin, setEtaMin] = useState("");
  const [etaMax, setEtaMax] = useState("");
  const [trackingMessage, setTrackingMessage] = useState("");
  useEffect(() => {
    if (!selected) return;
    setFormStatus(
      ORDER_STATUSES.includes(selected.status as (typeof ORDER_STATUSES)[number])
        ? (selected.status as (typeof ORDER_STATUSES)[number])
        : "placed",
    );
    setEtaMin(selected.etaMinDays != null ? String(selected.etaMinDays) : "");
    setEtaMax(selected.etaMaxDays != null ? String(selected.etaMaxDays) : "");
    setTrackingMessage(selected.trackingMessage ?? "");
    setSavedNote(null);
    // Only re-sync when a different order is opened, not on every save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  const saveTracking = () => {
    if (!selected) return;
    setUpdateError(null);
    setSavedNote(null);
    const min = etaMin.trim() === "" ? null : Number(etaMin);
    const max = etaMax.trim() === "" ? null : Number(etaMax);
    if ((min == null) !== (max == null)) {
      setUpdateError("Set both ends of the estimated delivery time, for example 4 to 6 days.");
      return;
    }
    if (min != null && max != null) {
      if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < 1 || min > 60 || max > 60) {
        setUpdateError("Estimated delivery days must be whole numbers between 1 and 60.");
        return;
      }
      if (max < min) {
        setUpdateError("The estimated delivery time must end on or after the day it starts, for example 4 to 6 days.");
        return;
      }
    }
    if (formStatus === "shipped" && min == null) {
      setUpdateError("When you dispatch an order, set how many days it will take to reach the customer, for example 4 to 6 days.");
      return;
    }
    update.mutate({
      orderId: selected.id,
      status: formStatus,
      etaMinDays: min,
      etaMaxDays: max,
      trackingMessage: trackingMessage.trim(),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#a89e8f]" />
          <label htmlFor="admin-order-search" className="sr-only">Search orders</label>
          <input id="admin-order-search" {...FIELDS.adminListOrders.search} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search order no., name, email, phone…" className={`${aInput} pl-10`} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {["", ...ORDER_STATUSES].map((s) => (
            <button key={s || "all"} type="button" onClick={() => setStatus(s)} aria-pressed={status === s} className={`px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${status === s ? "bg-[#29251f] text-[#faf8f4]" : "border border-[#e8e2d8] bg-white hover:border-[#c5a46d]"}`}>
              {s ? ORDER_STATUS_LABELS[s as (typeof ORDER_STATUSES)[number]] : "All"}
            </button>
          ))}
        </div>
      </div>
      <AError message={updateError} />
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Panel title={`Orders (${orders.data?.orders.length ?? 0})`}>
          {orders.isPending ? (
            <p className="font-light text-[#81796e]">Loading orders…</p>
          ) : (orders.data?.orders.length ?? 0) === 0 ? (
            <p className="py-8 text-center text-sm font-light text-[#81796e]">No orders match this filter yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#e8e2d8] text-[11px] uppercase tracking-[0.14em] text-[#81796e]">
                    <th className="py-2.5 pr-3 font-semibold">Order</th>
                    <th className="py-2.5 pr-3 font-semibold">Customer</th>
                    <th className="py-2.5 pr-3 font-semibold">Date</th>
                    <th className="py-2.5 pr-3 font-semibold">Status</th>
                    <th className="py-2.5 text-right font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(orders.data?.orders ?? []).map((o) => (
                    <tr key={o.id} onClick={() => setSelected(o)} className={`cursor-pointer border-b border-[#f1ede5] transition hover:bg-[#faf8f4] ${selected?.id === o.id ? "bg-[#f7f1e3]" : ""}`}>
                      <td className="py-3 pr-3 font-medium">{o.orderNumber}</td>
                      <td className="py-3 pr-3">
                        <span className="block font-light">{o.customerName}</span>
                        <span className="block text-xs font-light text-[#81796e]">{o.city}</span>
                      </td>
                      <td className="py-3 pr-3 font-light text-[#81796e]">{new Date(o.createdAt).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" })}</td>
                      <td className="py-3 pr-3"><span className={`px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.1em] ${orderStatusStyle(o.status)}`}>{ORDER_STATUS_LABELS[o.status as (typeof ORDER_STATUSES)[number]] ?? o.status}</span></td>
                      <td className="py-3 text-right font-medium">{formatRs(o.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <Panel title={selected ? `Order ${selected.orderNumber}` : "Order details"}>
          {!selected ? (
            <p className="py-8 text-center text-sm font-light text-[#81796e]">Select an order to see its items, delivery address and update its status.</p>
          ) : (
            <div className="space-y-4 text-sm">
              <div>
                <p className="font-medium">{selected.customerName}</p>
                <p className="font-light text-[#81796e]">{selected.email} · {selected.phone}</p>
                <p className="mt-1 font-light text-[#81796e]">{selected.street}, {selected.city}{selected.postalCode ? ` — ${selected.postalCode}` : ""}</p>
                {selected.instructions && <p className="mt-1 font-light italic text-[#81796e]">“{selected.instructions}”</p>}
              </div>
              <ul className="divide-y divide-[#f1ede5] border-y border-[#f1ede5]">
                {selected.items.map((it) => (
                  <li key={`${it.productId}-${it.productName}`} className="flex items-center gap-3 py-2.5">
                    <img src={img(it.imageKey)} alt="" className="h-11 w-9 object-cover" />
                    <span className="flex-1 font-light">{it.productName} <span className="text-[#81796e]">× {it.quantity}</span></span>
                    <span className="font-medium">{formatRs(it.unitPrice * it.quantity)}</span>
                  </li>
                ))}
              </ul>
              <dl className="space-y-1.5 font-light">
                <div className="flex justify-between"><dt className="text-[#81796e]">Subtotal</dt><dd>{formatRs(selected.subtotal)}</dd></div>
                {selected.discount > 0 && <div className="flex justify-between"><dt className="text-[#81796e]">Discount {selected.couponCode ? `(${selected.couponCode})` : ""}</dt><dd>− {formatRs(selected.discount)}</dd></div>}
                <div className="flex justify-between"><dt className="text-[#81796e]">Delivery</dt><dd>{selected.deliveryFee === 0 ? "Free" : formatRs(selected.deliveryFee)}</dd></div>
                <div className="flex justify-between border-t border-[#f1ede5] pt-2 text-base font-semibold text-[#29251f]"><dt>Total ({selected.paymentMethod === "advance" ? "Advance" : "COD"})</dt><dd>{formatRs(selected.total)}</dd></div>
                <div className="flex justify-between"><dt className="text-[#81796e]">Payment</dt><dd>{selected.paymentMethod === "advance" ? "Advance payment" : "Cash on Delivery"} · <span className="capitalize">{selected.paymentStatus.replace(/_/g, " ")}</span></dd></div>
                <div className="flex justify-between"><dt className="text-[#81796e]">Supabase</dt><dd>{selected.supabaseSaved ? "Saved" : "Store database only"}</dd></div>
              </dl>
              <div className="border-t border-[#f1ede5] pt-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#a98850]">
                  Order tracking
                </p>
                <p className="mt-1.5 text-xs font-light leading-relaxed text-[#81796e]">
                  The customer sees this status in My Orders. When you dispatch the order,
                  set how many days it will take to reach them — you can change the time
                  or write them a message at any point.
                </p>
                <div className="mt-3">
                  <label htmlFor="order-status" className={aLabel}>Status</label>
                  <select
                    id="order-status"
                    value={formStatus}
                    disabled={update.isPending}
                    onChange={(e) => {
                      const next = e.target.value as (typeof ORDER_STATUSES)[number];
                      setFormStatus(next);
                      setUpdateError(null);
                      setSavedNote(null);
                      // Pre-fill the usual 4–6 day window at dispatch; the
                      // admin can change it to 2–3, 3–4 or any custom time.
                      if (next === "shipped" && etaMin.trim() === "" && etaMax.trim() === "") {
                        setEtaMin("4");
                        setEtaMax("6");
                      }
                    }}
                    className="h-11 w-full border border-[#e8e2d8] bg-white px-3 text-sm outline-none focus:border-[#c5a46d]"
                  >
                    {ORDER_STATUSES.map((s) => (
                      <option key={s} value={s}>{ORDER_STATUS_LABELS[s]}</option>
                    ))}
                  </select>
                </div>
                <div className="mt-3">
                  <span className={aLabel} id="eta-label">
                    Estimated delivery time {formStatus === "shipped" ? "(required at dispatch)" : ""}
                  </span>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby="eta-label">
                    {ETA_PRESETS.map(([min, max]) => (
                      <button
                        key={`${min}-${max}`}
                        type="button"
                        aria-pressed={etaMin === String(min) && etaMax === String(max)}
                        onClick={() => {
                          setEtaMin(String(min));
                          setEtaMax(String(max));
                          setUpdateError(null);
                        }}
                        className={`px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                          etaMin === String(min) && etaMax === String(max)
                            ? "bg-[#29251f] text-[#faf8f4]"
                            : "border border-[#e8e2d8] bg-white hover:border-[#c5a46d]"
                        }`}
                      >
                        {min}–{max} days
                      </button>
                    ))}
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <label htmlFor="eta-min" className="sr-only">Estimated delivery from (days)</label>
                    <input
                      id="eta-min"
                      {...FIELDS.adminUpdateOrderStatus.etaMinDays}
                      type="number"
                      inputMode="numeric"
                      value={etaMin}
                      onChange={(e) => setEtaMin(e.target.value)}
                      placeholder="4"
                      className="h-11 w-20 border border-[#e8e2d8] bg-white px-3 text-sm outline-none focus:border-[#c5a46d]"
                    />
                    <span className="text-sm font-light text-[#81796e]">to</span>
                    <label htmlFor="eta-max" className="sr-only">Estimated delivery to (days)</label>
                    <input
                      id="eta-max"
                      {...FIELDS.adminUpdateOrderStatus.etaMaxDays}
                      type="number"
                      inputMode="numeric"
                      value={etaMax}
                      onChange={(e) => setEtaMax(e.target.value)}
                      placeholder="6"
                      className="h-11 w-20 border border-[#e8e2d8] bg-white px-3 text-sm outline-none focus:border-[#c5a46d]"
                    />
                    <span className="text-sm font-light text-[#81796e]">days</span>
                  </div>
                  {selected.dispatchedAt && (
                    <p className="mt-2 text-xs font-light text-[#81796e]">
                      Dispatched{" "}
                      {new Date(selected.dispatchedAt).toLocaleDateString("en-PK", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                      {selected.etaMinDays != null && selected.etaMaxDays != null
                        ? ` · customer was told ${selected.etaMinDays}–${selected.etaMaxDays} days`
                        : ""}
                    </p>
                  )}
                </div>
                <div className="mt-3">
                  <label htmlFor="tracking-message" className={aLabel}>
                    Message for the customer (optional)
                  </label>
                  <textarea
                    id="tracking-message"
                    {...FIELDS.adminUpdateOrderStatus.trackingMessage}
                    value={trackingMessage}
                    onChange={(e) => setTrackingMessage(e.target.value)}
                    rows={3}
                    placeholder="e.g. Sorry for the delay — your order is on its way and will reach you soon, InshaAllah."
                    className="w-full border border-[#e8e2d8] bg-white px-3 py-2.5 text-sm font-light leading-relaxed outline-none placeholder:text-[#a89e8f] focus:border-[#c5a46d]"
                  />
                </div>
                {savedNote && (
                  <p role="status" className="mt-3 flex items-start gap-2 border border-[#b9cdb4] bg-[#f2f6f0] px-3 py-2.5 text-[13px] font-light text-[#4c6b4f]">
                    <CheckCircle2 size={15} className="mt-0.5 shrink-0" aria-hidden />
                    {savedNote}
                  </p>
                )}
                <button
                  type="button"
                  onClick={saveTracking}
                  disabled={update.isPending}
                  className="mt-4 w-full bg-[#29251f] px-6 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#faf8f4] transition hover:bg-[#c5a46d] hover:text-[#29251f] disabled:opacity-60"
                >
                  {update.isPending ? "Saving…" : "Save tracking update"}
                </button>
                {selected.paymentMethod === "advance" && selected.paymentStatus === "advance_pending" && (
                  <button
                    type="button"
                    disabled={update.isPending}
                    onClick={() =>
                      update.mutate({
                        orderId: selected.id,
                        status: selected.status as typeof formStatus,
                        etaMinDays: selected.etaMinDays,
                        etaMaxDays: selected.etaMaxDays,
                        trackingMessage: selected.trackingMessage ?? "",
                        paymentStatus: "paid",
                      })
                    }
                    className="mt-3 w-full border border-[#c5a46d] bg-[#faf6ee] px-6 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#a98850] transition hover:bg-[#f5edda] disabled:opacity-60"
                  >
                    Mark advance payment received
                  </button>
                )}
                <p className="mt-2 text-xs font-light leading-relaxed text-[#81796e]">Marking an order Delivered records Cash on Delivery as paid. Advance-payment orders stay “advance pending” until you mark the payment received. Cancelling restocks its items automatically.</p>
              </div>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}

// ------------------------------------------------------------ CUSTOMERS

export function CustomersSection({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const customers = useQuery({
    queryKey: ["admin-customers", token, search],
    queryFn: () => api.adminListCustomers({ token, search }),
  });
  const setAdmin = useMutation({
    mutationFn: (args: { customerId: number; isAdmin: boolean }) => api.adminSetCustomerAdmin({ token, ...args }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["admin-customers"] }),
    onError: (err) => setError(err instanceof Error ? err.message : "Could not change the role."),
  });
  return (
    <div className="space-y-6">
      <div className="relative max-w-md">
        <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#a89e8f]" />
        <label htmlFor="admin-customer-search" className="sr-only">Search customers</label>
        <input id="admin-customer-search" {...FIELDS.adminListCustomers.search} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search customers…" className={`${aInput} pl-10`} />
      </div>
      <AError message={error} />
      <Panel title={`Customers (${customers.data?.customers.length ?? 0})`}>
        <p className="mb-4 flex items-start gap-2 text-[13px] font-light leading-relaxed text-[#81796e]">
          <ShieldCheck size={15} className="mt-0.5 shrink-0 text-[#a98850]" />
          Roles are enforced on the server for every admin action and by Row Level Security in Supabase (profiles.is_admin). Promoting a customer here grants full admin access — only promote people you trust with the whole business.
        </p>
        {customers.isPending ? (
          <p className="font-light text-[#81796e]">Loading customers…</p>
        ) : (customers.data?.customers.length ?? 0) === 0 ? (
          <p className="py-8 text-center text-sm font-light text-[#81796e]">No customers found yet. Accounts appear here as shoppers register.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#e8e2d8] text-[11px] uppercase tracking-[0.14em] text-[#81796e]">
                  <th className="py-2.5 pr-3 font-semibold">Customer</th>
                  <th className="py-2.5 pr-3 font-semibold">Joined</th>
                  <th className="py-2.5 pr-3 font-semibold">Orders</th>
                  <th className="py-2.5 pr-3 font-semibold">Total spent</th>
                  <th className="py-2.5 pr-3 font-semibold">Role</th>
                  <th className="py-2.5 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {(customers.data?.customers ?? []).map((c) => (
                  <tr key={c.id} className="border-b border-[#f1ede5] transition hover:bg-[#faf8f4]">
                    <td className="py-3 pr-3">
                      <span className="block font-medium">{c.fullName}</span>
                      <span className="block text-xs font-light text-[#81796e]">{c.email}{c.phone ? ` · ${c.phone}` : ""}</span>
                    </td>
                    <td className="py-3 pr-3 font-light text-[#81796e]">{new Date(c.createdAt).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" })}</td>
                    <td className="py-3 pr-3">{c.orderCount}</td>
                    <td className="py-3 pr-3 font-medium">{formatRs(c.totalSpent)}</td>
                    <td className="py-3 pr-3">
                      {c.isAdmin ? (
                        <span className="bg-[#29251f] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#c5a46d]">Admin</span>
                      ) : (
                        <span className="bg-[#f1ede5] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#81796e]">Customer</span>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      <button type="button" disabled={setAdmin.isPending} onClick={() => { setError(null); setAdmin.mutate({ customerId: c.id, isAdmin: !c.isAdmin }); }} className="border border-[#e8e2d8] bg-white px-3.5 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] transition hover:border-[#c5a46d] disabled:opacity-50">
                        {c.isAdmin ? "Remove admin" : "Make admin"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

// ------------------------------------------------------------ COUPONS

export function CouponsSection({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ id: 0, code: "", description: "", discountType: "percent" as "percent" | "fixed", discountValue: "10", minSubtotal: "0", isActive: true, expiresAt: "", firstOrderOnly: false, usageLimit: "" });
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const coupons = useQuery({ queryKey: ["admin-coupons", token], queryFn: () => api.adminListCoupons({ token }) });
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ["admin-coupons"] });
  const save = useMutation({
    mutationFn: () =>
      api.adminSaveCoupon({
        token,
        id: form.id || undefined,
        code: form.code.trim(),
        description: form.description.trim(),
        discountType: form.discountType,
        discountValue: Number(form.discountValue),
        minSubtotal: Number(form.minSubtotal) || 0,
        isActive: form.isActive,
        expiresAt: form.expiresAt ? new Date(`${form.expiresAt}T23:59:59`).toISOString() : null,
        firstOrderOnly: form.firstOrderOnly,
        usageLimit: form.usageLimit.trim() ? Number(form.usageLimit) : null,
      }),
    onSuccess: () => {
      setMsg("Coupon saved — checkout validates it against live prices.");
      setForm({ id: 0, code: "", description: "", discountType: "percent", discountValue: "10", minSubtotal: "0", isActive: true, expiresAt: "", firstOrderOnly: false, usageLimit: "" });
      invalidate();
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Could not save the coupon."),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.adminDeleteCoupon({ token, id }),
    onSuccess: () => { setMsg("Coupon deleted."); invalidate(); },
    onError: (err) => setError(err instanceof Error ? err.message : "Could not delete the coupon."),
  });
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
      <Panel title={`Coupons (${coupons.data?.coupons.length ?? 0})`}>
        {coupons.isPending ? (
          <p className="font-light text-[#81796e]">Loading coupons…</p>
        ) : (coupons.data?.coupons.length ?? 0) === 0 ? (
          <p className="py-8 text-center text-sm font-light text-[#81796e]">No coupons yet. Create one to run a promotion.</p>
        ) : (
          <ul className="divide-y divide-[#f1ede5]">
            {(coupons.data?.coupons ?? []).map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 py-3.5">
                <span className="border border-dashed border-[#c5a46d] bg-[#f7f1e3] px-3 py-1.5 font-mono text-sm font-semibold tracking-wider text-[#a98850]">{c.code}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{c.discountType === "percent" ? `${c.discountValue}% off` : `${formatRs(c.discountValue)} off`}{c.minSubtotal > 0 ? ` · min. ${formatRs(c.minSubtotal)}` : ""}</span>
                  <span className="block truncate text-xs font-light text-[#81796e]">{c.description || "No description"}</span>
                  <span className="block text-xs font-light text-[#81796e]">
                    Used {c.usedCount}{c.usageLimit ? ` of ${c.usageLimit}` : ""} time{c.usedCount === 1 ? "" : "s"}
                    {c.firstOrderOnly ? " · first order only" : ""}
                    {c.expiresAt ? ` · expires ${new Date(c.expiresAt).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" })}` : ""}
                  </span>
                </span>
                <span className={`px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] ${c.isActive ? "bg-[#eef4ee] text-[#4c6b4f]" : "bg-[#f1ede5] text-[#81796e]"}`}>{c.isActive ? "Active" : "Off"}</span>
                <button type="button" aria-label={`Edit coupon ${c.code}`} onClick={() => setForm({ id: c.id, code: c.code, description: c.description, discountType: c.discountType as "percent" | "fixed", discountValue: String(c.discountValue), minSubtotal: String(c.minSubtotal), isActive: c.isActive, expiresAt: c.expiresAt ? c.expiresAt.slice(0, 10) : "", firstOrderOnly: c.firstOrderOnly, usageLimit: c.usageLimit ? String(c.usageLimit) : "" })} className="flex h-9 w-9 items-center justify-center border border-[#e8e2d8] transition hover:border-[#c5a46d]"><Pencil size={15} /></button>
                <button type="button" aria-label={`Delete coupon ${c.code}`} disabled={remove.isPending} onClick={() => { setError(null); remove.mutate(c.id); }} className="flex h-9 w-9 items-center justify-center border border-[#e8e2d8] text-[#9c3d2e] transition hover:border-[#9c3d2e] disabled:opacity-50"><Trash2 size={15} /></button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title={form.id ? "Edit coupon" : "New coupon"}>
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (form.code.trim().length < 3) return setError("Coupon codes need at least 3 characters.");
            if (!Number.isFinite(Number(form.discountValue)) || Number(form.discountValue) < 0) return setError("Please enter a valid discount value.");
            setError(null); setMsg(null);
            save.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="cp-code" className={aLabel}>Code</label>
            <input id="cp-code" {...FIELDS.adminSaveCoupon.code} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} className={`${aInput} font-mono uppercase`} placeholder="WELCOME10" />
          </div>
          <div>
            <label htmlFor="cp-desc" className={aLabel}>Description</label>
            <input id="cp-desc" {...FIELDS.adminSaveCoupon.description} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={aInput} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cp-type" className={aLabel}>Type</label>
              <select id="cp-type" value={form.discountType} onChange={(e) => setForm({ ...form, discountType: e.target.value as "percent" | "fixed" })} className="h-11 w-full border border-[#e8e2d8] bg-white px-3 text-sm outline-none focus:border-[#c5a46d]">
                <option value="percent">Percent %</option>
                <option value="fixed">Fixed Rs.</option>
              </select>
            </div>
            <div>
              <label htmlFor="cp-value" className={aLabel}>Value</label>
              <input id="cp-value" {...FIELDS.adminSaveCoupon.discountValue} type="number" value={form.discountValue} onChange={(e) => setForm({ ...form, discountValue: e.target.value })} className={aInput} />
            </div>
          </div>
          <div>
            <label htmlFor="cp-min" className={aLabel}>Minimum subtotal (Rs.)</label>
            <input id="cp-min" {...FIELDS.adminSaveCoupon.minSubtotal} type="number" value={form.minSubtotal} onChange={(e) => setForm({ ...form, minSubtotal: e.target.value })} className={aInput} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cp-expiry" className={aLabel}>Expiry date (optional)</label>
              <input id="cp-expiry" type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} className={aInput} />
            </div>
            <div>
              <label htmlFor="cp-limit" className={aLabel}>Usage limit (optional)</label>
              <input id="cp-limit" {...FIELDS.adminSaveCoupon.usageLimit} type="number" value={form.usageLimit} onChange={(e) => setForm({ ...form, usageLimit: e.target.value })} placeholder="Unlimited" className={aInput} />
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={form.firstOrderOnly} onChange={(e) => setForm({ ...form, firstOrderOnly: e.target.checked })} className="h-4 w-4 accent-[#a98850]" /> First order only
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} className="h-4 w-4 accent-[#a98850]" /> Active at checkout
          </label>
          <AError message={error} />
          {msg && <p role="status" className="flex items-center gap-2 text-sm text-[#4c6b4f]"><CheckCircle2 size={15} /> {msg}</p>}
          <div className="flex gap-3">
            <button type="submit" disabled={save.isPending} className={aBtn}>{save.isPending ? "Saving…" : form.id ? "Save changes" : "Create coupon"}</button>
            {form.id > 0 && (
              <button type="button" onClick={() => setForm({ id: 0, code: "", description: "", discountType: "percent", discountValue: "10", minSubtotal: "0", isActive: true, expiresAt: "", firstOrderOnly: false, usageLimit: "" })} className={aBtnGhost}><X size={14} /> Cancel</button>
            )}
          </div>
        </form>
      </Panel>
    </div>
  );
}

// ------------------------------------------------------------ REVIEWS

export function ReviewsSection({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const reviews = useQuery({ queryKey: ["admin-reviews", token], queryFn: () => api.adminListReviews({ token }) });
  const remove = useMutation({
    mutationFn: (id: number) => api.adminDeleteReview({ token, id }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["admin-reviews"] }),
  });
  return (
    <Panel title={`Reviews (${reviews.data?.reviews.length ?? 0})`}>
      {reviews.isPending ? (
        <p className="font-light text-[#81796e]">Loading reviews…</p>
      ) : (reviews.data?.reviews.length ?? 0) === 0 ? (
        <p className="py-8 text-center text-sm font-light text-[#81796e]">No reviews yet. Signed-in customers can review any product from its page.</p>
      ) : (
        <ul className="divide-y divide-[#f1ede5]">
          {(reviews.data?.reviews ?? []).map((r) => (
            <li key={r.id} className="flex gap-3 py-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f7f1e3] font-display text-base font-semibold text-[#a98850]">{r.authorName.charAt(0).toUpperCase()}</span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{r.authorName}</span>
                  <span className="inline-flex items-center gap-0.5" aria-label={`${r.rating} out of 5 stars`}>
                    {[1, 2, 3, 4, 5].map((i) => (
                      <Star key={i} size={13} className={i <= r.rating ? "fill-[#c5a46d] text-[#c5a46d]" : "text-[#d8d0c0]"} />
                    ))}
                  </span>
                  <span className="text-xs font-light text-[#81796e]">on {r.productName} · {new Date(r.createdAt).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" })}</span>
                </span>
                {r.title && <span className="mt-1 block font-medium">{r.title}</span>}
                <span className="mt-0.5 block font-light leading-relaxed text-[#5c554b]">{r.body}</span>
              </span>
              <button type="button" aria-label={`Delete review by ${r.authorName}`} disabled={remove.isPending} onClick={() => remove.mutate(r.id)} className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#e8e2d8] text-[#9c3d2e] transition hover:border-[#9c3d2e] disabled:opacity-50"><Trash2 size={15} /></button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// ------------------------------------------------------------ INBOX

export function InboxSection({ token }: { token: string }) {
  const inbox = useQuery({ queryKey: ["admin-inbox", token], queryFn: () => api.adminListInbox({ token }) });
  if (inbox.isPending) return <p className="font-light text-[#81796e]">Loading your inbox…</p>;
  const subs = inbox.data?.subscribers ?? [];
  const msgs = inbox.data?.messages ?? [];
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
      <Panel title={`Contact messages (${msgs.length})`}>
        {msgs.length === 0 ? (
          <p className="py-8 text-center text-sm font-light text-[#81796e]">No contact messages yet. Messages from the Contact page will land here.</p>
        ) : (
          <ul className="divide-y divide-[#f1ede5]">
            {msgs.map((m) => (
              <li key={m.id} className="py-4">
                <p className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">{m.name} <span className="ml-1 text-sm font-light text-[#81796e]">{m.email}</span></span>
                  <span className="text-xs font-light text-[#81796e]">{new Date(m.createdAt).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" })}</span>
                </p>
                {m.subject && <p className="mt-1 font-medium">{m.subject}</p>}
                <p className="mt-1 font-light leading-relaxed text-[#5c554b]">{m.message}</p>
                <a href={`mailto:${m.email}`} className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#a98850] underline underline-offset-4"><Mail size={13} /> Reply by email</a>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title={`Newsletter (${subs.length})`}>
        {subs.length === 0 ? (
          <p className="py-8 text-center text-sm font-light text-[#81796e]">No subscribers yet.</p>
        ) : (
          <ul className="divide-y divide-[#f1ede5]">
            {subs.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="truncate font-light">{s.email}</span>
                <span className="shrink-0 text-xs font-light text-[#81796e]">{new Date(s.createdAt).toLocaleDateString("en-PK", { day: "numeric", month: "short" })}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

// ------------------------------------------------------------ HOMEPAGE (CMS)

const HERO_DEFAULTS: Record<string, string> = {
  hero_image_key: "hero",
  hero_image_source: "library",
  hero_image_url: "",
  hero_visible: "true",
  hero_eyebrow: "The New Collection",
  hero_title_top: "Elegance in",
  hero_title_accent: "Detail.",
  hero_subtitle:
    "Hand-finished artificial jewellery in warm champagne gold — necklaces, earrings, rings and sets designed to be worn, loved and kept. Delivered across Pakistan, payable on delivery.",
  hero_caption_kicker: "As worn",
  hero_caption: "The Layered Gold Edit",
  logo_source: "default",
  logo_image_key: "",
  logo_image_url: "",
};

// Large phone photos are shrunk to at most 1920px on the long edge and
// re-encoded as JPEG before upload, so any photo the admin picks fits
// the upload limit and loads quickly (homepage hero and product
// photos alike). If the browser
// cannot decode the file here, the original is sent as-is and the
// server's type/size checks give the final word.
async function prepareUploadPhoto(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const maxEdge = 1920;
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= 2_000_000 && file.type !== "image/heic") {
      bitmap.close();
      return file;
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const cx = canvas.getContext("2d");
    if (!cx) {
      bitmap.close();
      return file;
    }
    cx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.87),
    );
    if (!blob) return file;
    return new File([blob], "hero-photo.jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

// Logos keep their transparency (unlike hero photos): PNG/WebP/SVG
// go up as picked; only an oversized raster is shrunk, re-encoded
// as PNG so a transparent background stays transparent.
async function prepareLogoImage(file: File): Promise<File> {
  if (file.type === "image/svg+xml" || file.size <= 2_000_000) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const maxEdge = 800;
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const cx = canvas.getContext("2d");
    if (!cx) { bitmap.close(); return file; }
    cx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (!blob) return file;
    return new File([blob], "logo.png", { type: "image/png" });
  } catch {
    return file;
  }
}

export function HomepageSection({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const settings = useQuery({
    queryKey: ["admin-settings", token],
    queryFn: () => api.adminGetSettings({ token }),
  });
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [uploading, setUploading] = useState(false);
  const values: Record<string, string> = {
    ...HERO_DEFAULTS,
    ...(settings.data?.settings ?? {}),
    ...(form ?? {}),
  };
  const set = (k: string, v: string) => setForm({ ...values, [k]: v });
  const heroVisible = values["hero_visible"] !== "false";
  const heroKey = values["hero_image_key"] || "hero";
  // Two ways to choose the hero picture, both applied straight away:
  // a picture from the built-in library, or the admin's own upload.
  const heroSource = values["hero_image_source"] === "upload" ? "upload" : "library";
  const heroUploadedUrl = values["hero_image_url"] || "";
  const heroSrc =
    heroSource === "upload" && heroUploadedUrl ? heroUploadedUrl : img(heroKey);
  // Website logo, same pattern as the hero picture: upload your own,
  // pick from the library, or remove it to return to the default
  // YJ Monogram Seal lockup. Every choice applies straight away.
  const logoSource =
    values["logo_source"] === "upload" || values["logo_source"] === "library"
      ? values["logo_source"]
      : "default";
  const logoKey = values["logo_image_key"] || "";
  const logoUploadedUrl = values["logo_image_url"] || "";
  const logoSrc =
    logoSource === "upload" && logoUploadedUrl
      ? logoUploadedUrl
      : logoSource === "library" && logoKey && IMAGES[logoKey]
        ? IMAGES[logoKey]
        : "";
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const invalidateHero = () => {
    void queryClient.invalidateQueries({ queryKey: ["storefront"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
  };

  // Applies a hero-picture choice immediately — whichever picture the
  // admin selects is the one on the homepage, no extra Save needed.
  // Only the picture keys are sent, so half-edited hero text in the
  // form below is never saved by accident.
  const applyHero = async (partial: Record<string, string>, successMsg: string) => {
    setError(null);
    setMsg(null);
    setForm({ ...values, ...partial });
    setApplying(true);
    try {
      await api.adminUpdateSettings({ token, settings: partial });
      setMsg(successMsg);
      invalidateHero();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the hero picture.");
      invalidateHero();
    } finally {
      setApplying(false);
    }
  };

  const onHeroFile = async (file: File) => {
    setError(null);
    setMsg(null);
    if (!file.type.startsWith("image/")) {
      setError("Please choose a photo (JPG, PNG or WebP) for the homepage hero.");
      return;
    }
    setUploading(true);
    try {
      const prepared = await prepareUploadPhoto(file);
      const { dataBase64, mimeType } = await fileToBase64(prepared);
      const res = await api.adminUploadHeroImage({ token, dataBase64, mimeType });
      setForm({
        ...values,
        hero_image_source: "upload",
        hero_image_url: res.url,
        hero_visible: "true",
      });
      setMsg("Your photo is now the homepage hero picture.");
      invalidateHero();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That photo could not be uploaded.");
    } finally {
      setUploading(false);
    }
  };

  const applyLogo = async (partial: Record<string, string>, successMsg: string) => {
    setError(null);
    setMsg(null);
    setForm({ ...values, ...partial });
    setApplying(true);
    try {
      await api.adminUpdateSettings({ token, settings: partial });
      setMsg(successMsg);
      invalidateHero();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the logo.");
      invalidateHero();
    } finally {
      setApplying(false);
    }
  };

  const onLogoFile = async (file: File) => {
    setError(null);
    setMsg(null);
    if (!file.type.startsWith("image/")) {
      setError("Please choose a logo image (PNG, JPG, WebP or SVG).");
      return;
    }
    setUploadingLogo(true);
    try {
      const prepared = await prepareLogoImage(file);
      const { dataBase64, mimeType } = await fileToBase64(prepared);
      const res = await api.adminUploadLogoImage({ token, dataBase64, mimeType });
      setForm({ ...values, logo_source: "upload", logo_image_url: res.url });
      setMsg("Your logo is now on the website header.");
      invalidateHero();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That logo could not be uploaded.");
    } finally {
      setUploadingLogo(false);
    }
  };

  const save = useMutation({
    mutationFn: () =>
      api.adminUpdateSettings({
        token,
        settings: {
          hero_image_key: values["hero_image_key"] ?? "hero",
          hero_image_source: heroSource,
          hero_visible: values["hero_visible"] ?? "true",
          hero_eyebrow: values["hero_eyebrow"] ?? "",
          hero_title_top: values["hero_title_top"] ?? "",
          hero_title_accent: values["hero_title_accent"] ?? "",
          hero_subtitle: values["hero_subtitle"] ?? "",
          hero_caption_kicker: values["hero_caption_kicker"] ?? "",
          hero_caption: values["hero_caption"] ?? "",
        },
      }),
    onSuccess: () => {
      setMsg("Homepage saved — the hero on your storefront now uses these settings.");
      void queryClient.invalidateQueries({ queryKey: ["storefront"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
    },
    onError: (err) =>
      setError(err instanceof Error ? err.message : "Could not save the homepage."),
  });

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
      <div className="space-y-6">
        {(msg || error) && (
          <div>
            <AError message={error} />
            {msg && (
              <p role="status" className="flex items-center gap-2 text-sm text-[#4c6b4f]">
                <CheckCircle2 size={15} /> {msg}
              </p>
            )}
          </div>
        )}
        <Panel title="Logo — website header">
          {settings.isPending ? (
            <p className="font-light text-[#81796e]">Loading logo settings…</p>
          ) : (
            <>
              <p className="text-sm">
                <span className="font-light text-[#81796e]">Now showing: </span>
                <span className="font-medium">
                  {logoSrc
                    ? logoSource === "upload"
                      ? "your uploaded logo"
                      : `library picture “${logoKey}”`
                    : "default YJ Monogram Seal logo"}
                </span>
              </p>
              <div className="mt-3 flex items-center gap-4 border border-[#e8e2d8] bg-[#faf8f4] px-4 py-3">
                {logoSrc ? (
                  <img src={logoSrc} alt="Current website logo" className="h-12 w-auto max-w-[240px] object-contain" />
                ) : (
                  <>
                    <LogoMark className="h-12 w-12 shrink-0" />
                    <span className="font-display text-lg font-semibold uppercase tracking-[0.14em]">
                      <span className="text-[#c19a55]">YOUR</span>{" "}
                      <span className="text-[#702f43]">JEWEL</span>{" "}
                      <span className="text-[#392d29]">HOUSE</span>
                    </span>
                  </>
                )}
              </div>
              <p className="mt-2 text-xs font-light text-[#81796e]">
                The logo sits in the website header and mobile menu, and
                clicking it opens the homepage. Whichever you choose
                applies straight away.
              </p>
              <div className="mt-6">
                <span className={aLabel}>Option 1 — Upload your own logo</span>
                {logoUploadedUrl && logoSource !== "upload" && (
                  <button
                    type="button"
                    disabled={applying || uploadingLogo}
                    onClick={() => void applyLogo({ logo_source: "upload" }, "Your uploaded logo is now on the website header.")}
                    className="mt-2 block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#a98850] underline underline-offset-4 hover:text-[#29251f] disabled:opacity-50"
                  >
                    Use your uploaded logo again
                  </button>
                )}
                <label
                  htmlFor="logo-file"
                  className={`mt-3 flex items-center justify-center gap-2 border border-dashed border-[#c5a46d] bg-[#faf6ee] px-4 py-5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#a98850] transition hover:bg-[#f5edda] ${
                    uploadingLogo || applying ? "pointer-events-none opacity-50" : "cursor-pointer"
                  }`}
                >
                  <Upload size={15} />
                  {uploadingLogo ? "Uploading your logo…" : logoUploadedUrl ? "Upload a different logo" : "Upload your own logo"}
                </label>
                <input
                  id="logo-file"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                  className="sr-only"
                  disabled={uploadingLogo || applying}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void onLogoFile(f);
                    e.target.value = "";
                  }}
                />
                <p className="mt-2 text-xs font-light text-[#81796e]">
                  PNG with a transparent background looks best. JPG, WebP
                  and SVG also work, and large images are resized
                  automatically.
                </p>
              </div>
              <div className="mt-6">
                <span className={aLabel}>Option 2 — Pick from the picture library</span>
                <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {IMAGE_KEYS.map((key) => {
                    const selected = logoSource === "library" && logoKey === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-label={`Use ${key} as the logo`}
                        aria-pressed={selected}
                        disabled={applying || uploadingLogo}
                        onClick={() =>
                          void applyLogo(
                            { logo_source: "library", logo_image_key: key },
                            `Library picture “${key}” is now the website logo.`,
                          )
                        }
                        className={`relative overflow-hidden ring-2 ring-offset-2 ring-offset-white ${
                          selected ? "ring-[#c5a46d]" : "ring-transparent hover:ring-[#e8e2d8]"
                        }`}
                      >
                        <img src={IMAGES[key]} alt="" className="aspect-[4/5] w-full object-cover" />
                        {selected && (
                          <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#c5a46d] text-white">
                            <CheckCircle2 size={13} />
                          </span>
                        )}
                        <span className="absolute inset-x-0 bottom-0 bg-[#29251f]/70 px-1 py-0.5 text-center text-[9px] uppercase tracking-[0.1em] text-white">
                          {key}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              {logoSrc && (
                <div className="mt-5">
                  <button
                    type="button"
                    disabled={applying || uploadingLogo}
                    onClick={() =>
                      void applyLogo(
                        { logo_source: "default" },
                        "Logo removed — the default YJ Monogram Seal logo is back on the website.",
                      )
                    }
                    className="inline-flex items-center gap-2 border border-[#9c3d2e] px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9c3d2e] transition hover:bg-[#faf1ee] disabled:opacity-50"
                  >
                    <Trash2 size={14} /> Remove logo — back to default
                  </button>
                </div>
              )}
            </>
          )}
        </Panel>

        <Panel title="Hero picture — landing page">
          {settings.isPending ? (
            <p className="font-light text-[#81796e]">Loading homepage settings…</p>
          ) : (
            <>
              <p className="text-sm">
                <span className="font-light text-[#81796e]">Now showing: </span>
                <span className="font-medium">
                  {!heroVisible
                    ? "no picture (hidden)"
                    : heroSource === "upload" && heroUploadedUrl
                      ? "your uploaded photo"
                      : `library picture “${heroKey}”`}
                </span>
              </p>
              <p className="mt-1 text-xs font-light text-[#81796e]">
                Choose either way — upload your own photo, or pick from the
                picture library. Whichever you select goes on the homepage
                straight away.
              </p>
              <label className="mt-4 flex cursor-pointer items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={heroVisible}
                  disabled={applying || uploading}
                  onChange={(e) =>
                    void applyHero(
                      { hero_visible: e.target.checked ? "true" : "false" },
                      e.target.checked
                        ? "Hero picture is showing on the homepage again."
                        : "Hero picture hidden — the heading and buttons stay.",
                    )
                  }
                  className="h-5 w-5 accent-[#c5a46d]"
                />
                Show the hero picture on the landing page
              </label>

              <div className="mt-6">
                <span className={aLabel}>Option 1 — Upload your own photo</span>
                {heroUploadedUrl && (
                  <div className="mt-2 flex items-center gap-3">
                    <img
                      src={heroUploadedUrl}
                      alt="Your uploaded hero photo"
                      className={`h-20 w-16 shrink-0 object-cover ring-2 ring-offset-2 ring-offset-white ${
                        heroSource === "upload" && heroVisible
                          ? "ring-[#c5a46d]"
                          : "ring-transparent"
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">Your uploaded photo</p>
                      {heroSource === "upload" && heroVisible ? (
                        <p className="flex items-center gap-1.5 text-xs text-[#4c6b4f]">
                          <CheckCircle2 size={13} /> On the homepage now
                        </p>
                      ) : (
                        <button
                          type="button"
                          disabled={applying || uploading}
                          onClick={() =>
                            void applyHero(
                              { hero_image_source: "upload", hero_visible: "true" },
                              "Your uploaded photo is now the homepage hero picture.",
                            )
                          }
                          className="mt-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#a98850] underline underline-offset-4 hover:text-[#29251f] disabled:opacity-50"
                        >
                          Use this photo
                        </button>
                      )}
                    </div>
                  </div>
                )}
                <label
                  htmlFor="hero-file"
                  className={`mt-3 flex items-center justify-center gap-2 border border-dashed border-[#c5a46d] bg-[#faf6ee] px-4 py-5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#a98850] transition hover:bg-[#f5edda] ${
                    uploading || applying ? "pointer-events-none opacity-50" : "cursor-pointer"
                  }`}
                >
                  <Upload size={15} />
                  {uploading
                    ? "Uploading your photo…"
                    : heroUploadedUrl
                      ? "Upload a different photo"
                      : "Upload your own photo"}
                </label>
                <input
                  id="hero-file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif"
                  className="sr-only"
                  disabled={uploading || applying}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void onHeroFile(f);
                    e.target.value = "";
                  }}
                />
                <p className="mt-2 text-xs font-light text-[#81796e]">
                  JPG, PNG or WebP. Portrait photos look best in the hero
                  space. Large photos are resized automatically, and the
                  photo goes on the homepage as soon as it uploads.
                </p>
              </div>
              <div className="mt-6">
                <span className={aLabel}>Option 2 — Pick from the picture library</span>
                <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {IMAGE_KEYS.map((key) => {
                    const selected =
                      heroSource === "library" && heroVisible && heroKey === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-label={`Use ${key} as the hero picture`}
                        aria-pressed={selected}
                        disabled={applying || uploading}
                        onClick={() =>
                          void applyHero(
                            {
                              hero_image_source: "library",
                              hero_image_key: key,
                              hero_visible: "true",
                            },
                            `Library picture “${key}” is now the homepage hero picture.`,
                          )
                        }
                        className={`relative overflow-hidden ring-2 ring-offset-2 ring-offset-white ${
                          selected ? "ring-[#c5a46d]" : "ring-transparent hover:ring-[#e8e2d8]"
                        }`}
                      >
                        <img src={IMAGES[key]} alt="" className="aspect-[4/5] w-full object-cover" />
                        {selected && (
                          <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#c5a46d] text-white">
                            <CheckCircle2 size={13} />
                          </span>
                        )}
                        <span className="absolute inset-x-0 bottom-0 bg-[#29251f]/70 px-1 py-0.5 text-center text-[9px] uppercase tracking-[0.1em] text-white">
                          {key}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs font-light text-[#81796e]">
                  Tap any picture and it becomes the homepage hero straight
                  away. Portrait photos (4:5) look best in the hero space.
                </p>
              </div>
              {heroVisible && (
                <div className="mt-5">
                  <button
                    type="button"
                    disabled={applying || uploading}
                    onClick={() =>
                      void applyHero(
                        { hero_visible: "false" },
                        "Hero picture deleted from the homepage — the heading and buttons stay. You can add a picture back any time.",
                      )
                    }
                    className="inline-flex items-center gap-2 border border-[#9c3d2e] px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9c3d2e] transition hover:bg-[#faf1ee] disabled:opacity-50"
                  >
                    <Trash2 size={14} /> Delete hero picture
                  </button>
                </div>
              )}
            </>
          )}
        </Panel>

        <Panel title="Hero text">
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              setError(null);
              setMsg(null);
              save.mutate();
            }}
            className="grid gap-4 sm:grid-cols-2"
          >
            <div>
              <label htmlFor="hero-eyebrow" className={aLabel}>Small line above the heading</label>
              <input id="hero-eyebrow" value={values["hero_eyebrow"] ?? ""} onChange={(e) => set("hero_eyebrow", e.target.value)} className={aInput} />
            </div>
            <div>
              <label htmlFor="hero-caption-kicker" className={aLabel}>Picture caption — small line</label>
              <input id="hero-caption-kicker" value={values["hero_caption_kicker"] ?? ""} onChange={(e) => set("hero_caption_kicker", e.target.value)} className={aInput} />
            </div>
            <div>
              <label htmlFor="hero-title-top" className={aLabel}>Heading — first line</label>
              <input id="hero-title-top" value={values["hero_title_top"] ?? ""} onChange={(e) => set("hero_title_top", e.target.value)} className={aInput} />
            </div>
            <div>
              <label htmlFor="hero-title-accent" className={aLabel}>Heading — gold word (after “Every”)</label>
              <input id="hero-title-accent" value={values["hero_title_accent"] ?? ""} onChange={(e) => set("hero_title_accent", e.target.value)} className={aInput} />
            </div>
            <div>
              <label htmlFor="hero-caption" className={aLabel}>Picture caption — main line</label>
              <input id="hero-caption" value={values["hero_caption"] ?? ""} onChange={(e) => set("hero_caption", e.target.value)} className={aInput} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="hero-subtitle" className={aLabel}>Paragraph under the heading</label>
              <textarea id="hero-subtitle" rows={3} value={values["hero_subtitle"] ?? ""} onChange={(e) => set("hero_subtitle", e.target.value)} className="w-full border border-[#e8e2d8] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#c5a46d]" />
            </div>
            <div className="sm:col-span-2">
              <button type="submit" disabled={save.isPending} className={aBtn}>
                {save.isPending ? "Saving…" : "Save homepage text"}
              </button>
            </div>
          </form>
        </Panel>
      </div>

      <Panel title="Live preview">
        <div className="border border-[#e8e2d8] bg-[#faf8f4] p-4">
          <p className="text-[10px] font-medium uppercase tracking-[0.28em] text-[#a98850]">
            {values["hero_eyebrow"]}
          </p>
          <p className="font-display mt-2 text-3xl font-medium leading-[1.05] text-[#29251f]">
            {values["hero_title_top"]}
            <br />
            Every <em className="text-[#a98850]">{values["hero_title_accent"]}</em>
          </p>
          <p className="mt-3 text-sm font-light leading-relaxed text-[#81796e]">
            {values["hero_subtitle"]}
          </p>
          {heroVisible ? (
            <div className="relative mt-4">
              <img src={heroSrc} alt="" className="aspect-[4/5] w-full object-cover" />
              <div className="absolute bottom-3 left-3 bg-[#faf8f4]/95 px-3 py-2">
                <p className="text-[9px] uppercase tracking-[0.22em] text-[#a98850]">{values["hero_caption_kicker"]}</p>
                <p className="font-display text-base font-medium leading-tight">{values["hero_caption"]}</p>
              </div>
            </div>
          ) : (
            <p className="mt-4 border border-dashed border-[#c5a46d] bg-white px-3 py-2.5 text-xs text-[#81796e]">
              Hero picture is hidden — the landing page shows the text only.
            </p>
          )}
        </div>
        <p className="mt-3 text-xs font-light text-[#81796e]">
          This is exactly what customers see at the top of the homepage. The
          picture updates the moment you select or upload one; text updates
          when you save it.
        </p>
      </Panel>
    </div>
  );
}

// ------------------------------------------------------------ SETTINGS

export function SettingsSection({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const { navigate } = useStore();
  const settings = useQuery({ queryKey: ["admin-settings", token], queryFn: () => api.adminGetSettings({ token }) });
  const supabase = useQuery({ queryKey: ["supabase-status"], queryFn: () => api.getSupabaseStatus({}), retry: false });
  const notifications = useQuery({
    queryKey: ["admin-notifications", token],
    queryFn: () => api.adminNotificationStatus({ token }),
    retry: false,
  });
  const [testResult, setTestResult] = useState<{ sent: boolean; message: string } | null>(null);
  const sendTest = useMutation({
    mutationFn: () => api.adminSendTestNotification({ token }),
    onSuccess: (result) => {
      setTestResult(result);
      void queryClient.invalidateQueries({ queryKey: ["admin-notifications"] });
    },
    onError: (err) =>
      setTestResult({
        sent: false,
        message: err instanceof Error ? err.message : "The test email could not be sent.",
      }),
  });
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const values = form ?? settings.data?.settings ?? {};
  const set = (k: string, v: string) => setForm({ ...values, [k]: v });

  const save = useMutation({
    mutationFn: () => api.adminUpdateSettings({ token, settings: values }),
    onSuccess: () => {
      setMsg("Settings saved — the storefront announcement, delivery fees and contact details are updated.");
      void queryClient.invalidateQueries({ queryKey: ["storefront"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-settings"] });
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Could not save settings."),
  });

  const fields: Array<{ key: string; label: string; hint?: string; type?: string }> = [
    { key: "store_name", label: "Store name" },
    { key: "announcement", label: "Announcement bar text" },
    { key: "delivery_fee", label: "Delivery fee (Rs.)", type: "number", hint: "Charged below the free-delivery threshold." },
    { key: "free_delivery_above", label: "Free delivery above (Rs.)", type: "number" },
    { key: "contact_email", label: "Contact email", type: "email" },
    { key: "contact_phone", label: "Contact phone", type: "tel", hint: "Shown in the footer and Contact page. Leave blank to hide it until you add your real number." },
  ];

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
      <Panel title="Store settings">
        {settings.isPending ? (
          <p className="font-light text-[#81796e]">Loading settings…</p>
        ) : (
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              setError(null); setMsg(null);
              save.mutate();
            }}
            className="grid gap-4 sm:grid-cols-2"
          >
            {fields.map((f) => (
              <div key={f.key} className={f.key === "announcement" || f.key === "store_name" ? "sm:col-span-2" : ""}>
                <label htmlFor={`set-${f.key}`} className={aLabel}>{f.label}</label>
                <input id={`set-${f.key}`} type={f.type ?? "text"} value={values[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} placeholder={f.key === "contact_phone" ? "Enter your phone number" : undefined} autoComplete={f.key === "contact_phone" ? "tel" : undefined} className={aInput} />
                {f.hint && <p className="mt-1 text-xs font-light text-[#81796e]">{f.hint}</p>}
              </div>
            ))}
            <div className="sm:col-span-2"><AError message={error} /></div>
            {msg && <p role="status" className="flex items-center gap-2 text-sm text-[#4c6b4f] sm:col-span-2"><CheckCircle2 size={15} /> {msg}</p>}
            <div className="sm:col-span-2">
              <button type="submit" disabled={save.isPending} className={aBtn}>{save.isPending ? "Saving…" : "Save settings"}</button>
            </div>
          </form>
        )}
      </Panel>
      <div className="space-y-6">
        <Panel title="Supabase connection">
          <div className="space-y-3 text-sm font-light leading-relaxed text-[#5c554b]">
            <p className="flex items-start gap-2">
              <Database size={16} className="mt-0.5 shrink-0 text-[#a98850]" />
              <span>
                Project <span className="font-medium text-[#29251f]">{supabase.data?.projectRef ?? "ubwejecxsgcodjpbwcxd"}</span> —{" "}
                {supabase.isPending
                  ? "checking…"
                  : supabase.isError
                    ? "status could not be loaded."
                    : supabase.data?.schemaReady
                      ? "all tables live."
                      : `${supabase.data?.tables.filter((t) => t.exists).length ?? 0} of ${supabase.data?.tables.length ?? 14} tables live.`}
              </span>
            </p>
            <p>The admin panel and the storefront share this one Supabase project and database. Catalogue writes in Supabase stay admin-only under Row Level Security.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => navigate({ name: "supabase" })} className={aBtnGhost}>Open Supabase Setup</button>
              <button type="button" onClick={() => void supabase.refetch()} className={aBtnGhost}>Check again</button>
            </div>
          </div>
        </Panel>
        <Panel title="Email notifications">
          <div className="space-y-3 text-sm font-light leading-relaxed text-[#5c554b]">
            <p className="flex items-start gap-2">
              <Mail size={16} className="mt-0.5 shrink-0 text-[#a98850]" />
              <span>
                Every <span className="font-medium text-[#29251f]">new order</span> and every{" "}
                <span className="font-medium text-[#29251f]">new contact message</span> emails you at{" "}
                <span className="font-medium text-[#29251f]">
                  {notifications.data?.recipientEmail ?? "your admin email"}
                </span>{" "}
                through Resend (from onboarding@resend.dev — no domain needed while this is the same
                email as your Resend account).
              </span>
            </p>
            <p>
              {notifications.isPending
                ? "Checking notification setup…"
                : notifications.isError
                  ? "Notification status could not be loaded."
                  : notifications.data?.functionDeployed && notifications.data?.resendConfigured
                    ? "Setup complete — notifications are live."
                    : notifications.data?.functionDeployed
                      ? "The notify-admin function is deployed, but the RESEND_API_KEY secret is not set yet."
                      : "One-time setup still needed: re-run the updated setup SQL, deploy the notify-admin Edge Function (JWT verification off), and add the RESEND_API_KEY secret (Sending access) in Supabase → Edge Functions → Secrets."}
            </p>
            {notifications.data?.last && (
              <p>
                Last notification: {notifications.data.last.kind} — {notifications.data.last.status}
                {notifications.data.last.detail ? ` (${notifications.data.last.detail})` : ""},{" "}
                {new Date(notifications.data.last.createdAt).toLocaleString()}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={sendTest.isPending}
                onClick={() => {
                  setTestResult(null);
                  sendTest.mutate();
                }}
                className={aBtnGhost}
              >
                {sendTest.isPending ? "Sending test…" : "Send test email"}
              </button>
              <button type="button" onClick={() => void notifications.refetch()} className={aBtnGhost}>
                Check again
              </button>
            </div>
            {testResult && (
              <p role="status" className={testResult.sent ? "text-[#4c6b4f]" : "text-[#9b3b32]"}>
                {testResult.message}
              </p>
            )}
          </div>
        </Panel>
        <Panel title="Payments">
          <div className="space-y-2 text-sm font-light leading-relaxed text-[#5c554b]">
            <p><span className="font-medium text-[#29251f]">Cash on Delivery</span> — active at checkout for products set to Cash on Delivery.</p>
            <p><span className="font-medium text-[#29251f]">Advance Payment</span> — your choice per product: in Admin → Products, set a product to Advance Payment and its payment is taken first, before dispatch; Cash on Delivery is then not offered for that product. Advance orders arrive as “advance pending” — mark the payment received from Admin → Orders once it reaches you.</p>
            <p><span className="font-medium text-[#29251f]">Online Payment</span> — coming soon. It is shown at checkout as unavailable and cannot be selected until a payment provider is connected.</p>
          </div>
        </Panel>
        <Panel title="Security & roles">
          <ul className="space-y-2.5 text-sm font-light leading-relaxed text-[#5c554b]">
            <li className="flex gap-2"><ShieldCheck size={15} className="mt-0.5 shrink-0 text-[#a98850]" /> Every admin action re-checks your role on the server — hiding pages is never the protection.</li>
            <li className="flex gap-2"><ShieldCheck size={15} className="mt-0.5 shrink-0 text-[#a98850]" /> There is no public admin registration. New admins are promoted from Customers, or by setting profiles.is_admin in Supabase.</li>
            <li className="flex gap-2"><ShieldCheck size={15} className="mt-0.5 shrink-0 text-[#a98850]" /> The service_role key is never used or stored anywhere in this app — only the public anon key.</li>
            <li className="flex gap-2"><ShieldCheck size={15} className="mt-0.5 shrink-0 text-[#a98850]" /> Customers can never change order prices, payment status or their own role.</li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}



// ------------------------------------------------------------ STORIES

type AdminStory = ApiResponse<typeof api, "adminListStories">["stories"][number];

interface StoryFormState {
  id: number;
  title: string;
  caption: string;
  source: "library" | "upload" | "url";
  mediaType: "image" | "video";
  mediaKey: string;
  mediaBlobKey: string | null;
  originalBlobKey: string | null;
  mediaUrl: string;
  existingMediaUrl: string;
  uploadName: string;
  previewUrl: string;
  linkType: "none" | "product" | "category";
  linkSlug: string;
  isPublished: boolean;
  sortOrder: string;
}

const emptyStoryForm: StoryFormState = {
  id: 0,
  title: "",
  caption: "",
  source: "library",
  mediaType: "image",
  mediaKey: "earrings-oval",
  mediaBlobKey: null,
  originalBlobKey: null,
  mediaUrl: "",
  existingMediaUrl: "",
  uploadName: "",
  previewUrl: "",
  linkType: "none",
  linkSlug: "",
  isPublished: true,
  sortOrder: "0",
};

function storyFormFromRow(s: AdminStory): StoryFormState {
  return {
    id: s.id,
    title: s.title,
    caption: s.caption,
    source: s.mediaBlobKey ? "upload" : s.mediaUrl ? "url" : "library",
    mediaType: s.mediaType,
    mediaKey: s.mediaKey || "earrings-oval",
    mediaBlobKey: s.mediaBlobKey,
    originalBlobKey: s.mediaBlobKey,
    mediaUrl: s.mediaBlobKey ? "" : s.mediaUrl,
    existingMediaUrl: s.mediaUrl,
    uploadName: "",
    previewUrl: "",
    linkType: s.linkType,
    linkSlug: s.linkSlug,
    isPublished: s.isPublished,
    sortOrder: String(s.sortOrder),
  };
}

export function StoriesSection({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<StoryFormState>(emptyStoryForm);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const stories = useQuery({
    queryKey: ["admin-stories", token],
    queryFn: () => api.adminListStories({ token }),
  });
  const products = useQuery({
    queryKey: ["admin-products", token],
    queryFn: () => api.adminListProducts({ token, search: "", categorySlug: "" }),
  });
  const categories = useQuery({
    queryKey: ["admin-categories", token],
    queryFn: () => api.adminListCategories({ token }),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-stories"] });
    void queryClient.invalidateQueries({ queryKey: ["stories"] });
  };

  const save = useMutation({
    mutationFn: () =>
      api.adminSaveStory({
        token,
        id: form.id || undefined,
        title: form.title.trim(),
        caption: form.caption.trim(),
        mediaType: form.source === "library" ? "image" : form.mediaType,
        mediaKey: form.source === "library" ? form.mediaKey : "",
        // Omit the blob key when it is unchanged on an edit so the
        // existing upload is kept; send it (or null) when it changed.
        mediaBlobKey:
          form.id === 0
            ? form.source === "upload"
              ? form.mediaBlobKey
              : null
            : form.mediaBlobKey === form.originalBlobKey
              ? undefined
              : form.source === "upload"
                ? form.mediaBlobKey
                : null,
        mediaUrl: form.source === "url" ? form.mediaUrl.trim() : "",
        linkType: form.linkType,
        linkSlug: form.linkType === "none" ? "" : form.linkSlug,
        isPublished: form.isPublished,
        sortOrder: Number(form.sortOrder) || 0,
      }),
    onSuccess: () => {
      setMsg(
        form.id
          ? "Story updated — the homepage now shows the new version."
          : "Story published — it is live at the top of the homepage.",
      );
      setForm(emptyStoryForm);
      invalidate();
    },
    onError: (err) =>
      setError(err instanceof Error ? err.message : "Could not save the story."),
  });

  const togglePublish = useMutation({
    mutationFn: (s: AdminStory) =>
      api.adminSaveStory({
        token,
        id: s.id,
        title: s.title,
        caption: s.caption,
        mediaType: s.mediaType,
        mediaKey: s.mediaKey,
        mediaUrl: s.mediaBlobKey ? "" : s.mediaUrl,
        linkType: s.linkType,
        linkSlug: s.linkSlug,
        isPublished: !s.isPublished,
        sortOrder: s.sortOrder,
      }),
    onSuccess: (_res, s) => {
      setMsg(s.isPublished ? `“${s.title}” is hidden from the homepage.` : `“${s.title}” is live again.`);
      invalidate();
    },
    onError: (err) =>
      setError(err instanceof Error ? err.message : "Could not change the story's visibility."),
  });

  const remove = useMutation({
    mutationFn: (id: number) => api.adminDeleteStory({ token, id }),
    onSuccess: () => {
      setMsg("Story deleted permanently.");
      setConfirmDeleteId(null);
      invalidate();
    },
    onError: (err) =>
      setError(err instanceof Error ? err.message : "Could not delete the story."),
  });

  const onFile = async (file: File) => {
    setError(null);
    setMsg(null);
    setUploading(true);
    try {
      const { dataBase64, mimeType } = await fileToBase64(file);
      const res = await api.adminUploadStoryMedia({ token, dataBase64, mimeType });
      setForm((f) => ({
        ...f,
        source: "upload",
        mediaBlobKey: res.blobKey,
        mediaType: res.mediaType,
        uploadName: file.name,
        previewUrl: URL.createObjectURL(file),
        existingMediaUrl: "",
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "That file could not be uploaded.");
    } finally {
      setUploading(false);
    }
  };

  const previewSrc =
    form.source === "library"
      ? img(form.mediaKey)
      : form.source === "upload"
        ? form.previewUrl || form.existingMediaUrl
        : form.mediaUrl;
  const previewIsVideo =
    form.source !== "library" && form.mediaType === "video";

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
      <Panel
        title={`Stories (${stories.data?.stories.length ?? 0})`}
        action={
          <span className="text-xs font-light normal-case tracking-normal text-[#81796e]">
            Stories stay live until you hide or delete them — they never expire on their own. View counts show under each story here only, never on the store.
          </span>
        }
      >
        {stories.isPending ? (
          <p className="font-light text-[#81796e]">Loading stories…</p>
        ) : (stories.data?.stories.length ?? 0) === 0 ? (
          <p className="font-light text-[#81796e]">
            No stories yet. Create the first one with the form — it appears as
            a circular story at the top of the homepage, just like Instagram.
          </p>
        ) : (
          <ul className="divide-y divide-[#f1ede5]">
            {(stories.data?.stories ?? []).map((s) => {
              const src = s.mediaUrl || img(s.mediaKey);
              return (
                <li key={s.id} className="flex items-center gap-3 py-3">
                  {s.mediaType === "video" ? (
                    <video
                      src={src}
                      muted
                      playsInline
                      preload="metadata"
                      aria-label={s.title}
                      onLoadedMetadata={(e) => { const v = e.currentTarget; if (v.duration > 0.2 && v.currentTime === 0) { try { v.currentTime = 0.1; } catch { /* first frame still shows */ } } }}
                      className="h-14 w-14 shrink-0 rounded-full bg-[#f1ede5] object-cover"
                    />
                  ) : (
                    <img
                      src={src}
                      alt=""
                      className="h-14 w-14 shrink-0 rounded-full object-cover"
                    />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{s.title}</span>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] ${
                          s.isPublished
                            ? "bg-[#eef4ee] text-[#4c6b4f]"
                            : "bg-[#f1ede5] text-[#81796e]"
                        }`}
                      >
                        {s.isPublished ? "Live" : "Hidden"}
                      </span>
                      <span className="text-[10px] uppercase tracking-[0.12em] text-[#81796e]">
                        {s.mediaType}
                      </span>
                    </span>
                    <span className="block truncate text-xs font-light text-[#81796e]">
                      {s.caption || "No caption"}
                      {s.linkType !== "none" && s.linkLabel
                        ? ` · Links to ${s.linkLabel}`
                        : ""}
                      {" "}· Added{" "}
                      {new Date(s.createdAt).toLocaleDateString("en-PK", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                    <span className="mt-1 flex items-center gap-1.5 text-xs font-medium text-[#a98850]">
                      <Eye size={13} />
                      {s.viewCount} {s.viewCount === 1 ? "view" : "views"}
                      <span className="font-light text-[#81796e]">(only you can see this)</span>
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-label={s.isPublished ? `Hide story ${s.title}` : `Publish story ${s.title}`}
                    title={s.isPublished ? "Hide from homepage" : "Publish to homepage"}
                    disabled={togglePublish.isPending}
                    onClick={() => { setError(null); setMsg(null); togglePublish.mutate(s); }}
                    className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#e8e2d8] transition hover:border-[#c5a46d] disabled:opacity-50"
                  >
                    {s.isPublished ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                  <button
                    type="button"
                    aria-label={`Edit story ${s.title}`}
                    onClick={() => { setError(null); setMsg(null); setForm(storyFormFromRow(s)); }}
                    className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#e8e2d8] transition hover:border-[#c5a46d]"
                  >
                    <Pencil size={15} />
                  </button>
                  {confirmDeleteId === s.id ? (
                    <button
                      type="button"
                      aria-label={`Confirm delete story ${s.title}`}
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(s.id)}
                      className="shrink-0 bg-[#9c3d2e] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-white disabled:opacity-50"
                    >
                      {remove.isPending ? "Deleting…" : "Confirm delete"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Delete story ${s.title}`}
                      onClick={() => setConfirmDeleteId(s.id)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#e8e2d8] text-[#9c3d2e] transition hover:border-[#9c3d2e]"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {msg && (
          <p role="status" className="mt-4 flex items-center gap-2 text-sm text-[#4c6b4f]">
            <CheckCircle2 size={15} /> {msg}
          </p>
        )}
        <div className="mt-4"><AError message={error} /></div>
      </Panel>

      <Panel title={form.id ? "Edit story" : "New story"}>
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (form.title.trim().length < 1) return setError("Please give the story a title.");
            if (form.source === "upload" && !form.mediaBlobKey && !form.existingMediaUrl)
              return setError("Please upload an image or video file first.");
            if (form.source === "url" && !/^https:\/\//i.test(form.mediaUrl.trim()))
              return setError("Please paste a media link starting with https://");
            if (form.linkType !== "none" && !form.linkSlug)
              return setError("Choose the product or collection this story links to.");
            setError(null);
            setMsg(null);
            save.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="story-title" className={aLabel}>Title (shown under the circle)</label>
            <input id="story-title" {...FIELDS.adminSaveStory.title} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={aInput} placeholder="e.g. New Arrivals" />
          </div>
          <div>
            <label htmlFor="story-caption" className={aLabel}>Caption (shown in the viewer)</label>
            <textarea id="story-caption" {...FIELDS.adminSaveStory.caption} value={form.caption} onChange={(e) => setForm({ ...form, caption: e.target.value })} rows={2} className="w-full border border-[#e8e2d8] bg-white px-3.5 py-3 text-sm outline-none focus:border-[#c5a46d]" placeholder="A line or two about this story…" />
          </div>

          <fieldset>
            <legend className={aLabel}>Story photo or video</legend>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Media source">
              {(
                [
                  { key: "library", label: "Picture library" },
                  { key: "upload", label: "Upload a file" },
                  { key: "url", label: "Media link" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  role="radio"
                  aria-checked={form.source === opt.key}
                  onClick={() => setForm({ ...form, source: opt.key })}
                  className={`px-3.5 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                    form.source === opt.key
                      ? "bg-[#29251f] text-[#faf8f4]"
                      : "border border-[#e8e2d8] bg-white hover:border-[#c5a46d]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {form.source === "library" && (
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {IMAGE_KEYS.map((key) => {
                  const selected = form.mediaKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-label={`Use picture ${key}`}
                      aria-pressed={selected}
                      onClick={() => setForm({ ...form, mediaKey: key, mediaType: "image" })}
                      className={`relative overflow-hidden ring-2 ring-offset-2 ring-offset-white ${selected ? "ring-[#c5a46d]" : "ring-transparent hover:ring-[#e8e2d8]"}`}
                    >
                      <img src={IMAGES[key]} alt="" className="aspect-square w-full object-cover" />
                    </button>
                  );
                })}
              </div>
            )}

            {form.source === "upload" && (
              <div className="mt-3">
                <label htmlFor="story-file" className="flex cursor-pointer items-center justify-center gap-2 border border-dashed border-[#c5a46d] bg-[#faf6ee] px-4 py-5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#a98850] transition hover:bg-[#f5edda]">
                  <Upload size={15} />
                  {uploading ? "Uploading…" : form.mediaBlobKey || form.existingMediaUrl ? "Replace the file" : "Choose an image or video"}
                </label>
                <input
                  id="story-file"
                  type="file"
                  accept="image/*,video/*"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void onFile(f);
                    e.target.value = "";
                  }}
                />
                <p className="mt-2 text-xs font-light text-[#81796e]">
                  Images up to 3 MB, videos up to 6 MB. Portrait (9:16) looks best.
                  {form.uploadName ? ` Selected: ${form.uploadName}.` : ""}
                  {!form.uploadName && form.existingMediaUrl ? " This story already has an uploaded file — uploading again replaces it." : ""}
                </p>
              </div>
            )}

            {form.source === "url" && (
              <div className="mt-3 space-y-3">
                <div>
                  <label htmlFor="story-url" className={aLabel}>Media link (https://…)</label>
                  <input id="story-url" {...FIELDS.adminSaveStory.mediaUrl} value={form.mediaUrl} onChange={(e) => setForm({ ...form, mediaUrl: e.target.value })} className={aInput} placeholder="https://…/story.mp4" />
                </div>
                <div>
                  <span className={aLabel}>Link is a</span>
                  <div className="flex gap-2">
                    {(["image", "video"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={form.mediaType === t}
                        onClick={() => setForm({ ...form, mediaType: t })}
                        className={`px-3.5 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${form.mediaType === t ? "bg-[#29251f] text-[#faf8f4]" : "border border-[#e8e2d8] bg-white hover:border-[#c5a46d]"}`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {previewSrc && (
              <div className="mt-4 flex items-center gap-3">
                {previewIsVideo ? (
                  <video src={previewSrc} muted playsInline preload="metadata" aria-label="Story preview" onLoadedMetadata={(e) => { const v = e.currentTarget; if (v.duration > 0.2 && v.currentTime === 0) { try { v.currentTime = 0.1; } catch { /* first frame still shows */ } } }} className="h-20 w-20 rounded-full bg-[#f1ede5] object-cover" />
                ) : (
                  <img src={previewSrc} alt="Story preview" className="h-20 w-20 rounded-full object-cover" />
                )}
                <p className="flex items-center gap-1.5 text-xs font-light text-[#81796e]">
                  <Play size={12} className="text-[#a98850]" /> Preview — this is the circle customers tap.
                </p>
              </div>
            )}
          </fieldset>

          <div>
            <label htmlFor="story-link-type" className={aLabel}>Story link (optional)</label>
            <select
              id="story-link-type"
              value={form.linkType}
              onChange={(e) => setForm({ ...form, linkType: e.target.value as StoryFormState["linkType"], linkSlug: "" })}
              className="h-11 w-full border border-[#e8e2d8] bg-white px-3 text-sm outline-none focus:border-[#c5a46d]"
            >
              <option value="none">No link</option>
              <option value="product">Link to a product</option>
              <option value="category">Link to a collection</option>
            </select>
          </div>
          {form.linkType === "product" && (
            <div>
              <label htmlFor="story-link-product" className={aLabel}>Product</label>
              <select
                id="story-link-product"
                value={form.linkSlug}
                onChange={(e) => setForm({ ...form, linkSlug: e.target.value })}
                className="h-11 w-full border border-[#e8e2d8] bg-white px-3 text-sm outline-none focus:border-[#c5a46d]"
              >
                <option value="">Choose a product…</option>
                {(products.data?.products ?? []).map((p) => (
                  <option key={p.slug} value={p.slug}>{p.name}</option>
                ))}
              </select>
            </div>
          )}
          {form.linkType === "category" && (
            <div>
              <label htmlFor="story-link-category" className={aLabel}>Collection</label>
              <select
                id="story-link-category"
                value={form.linkSlug}
                onChange={(e) => setForm({ ...form, linkSlug: e.target.value })}
                className="h-11 w-full border border-[#e8e2d8] bg-white px-3 text-sm outline-none focus:border-[#c5a46d]"
              >
                <option value="">Choose a collection…</option>
                {(categories.data?.categories ?? []).map((c) => (
                  <option key={c.slug} value={c.slug}>{c.name}</option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="story-sort" className={aLabel}>Display order</label>
              <input id="story-sort" {...FIELDS.adminSaveStory.sortOrder} type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} className={aInput} />
            </div>
            <div className="flex items-end pb-1">
              <label className="flex cursor-pointer items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={form.isPublished}
                  onChange={(e) => setForm({ ...form, isPublished: e.target.checked })}
                  className="h-5 w-5 accent-[#c5a46d]"
                />
                Published (visible on homepage)
              </label>
            </div>
          </div>

          <AError message={error} />
          {msg && (
            <p role="status" className="flex items-center gap-2 text-sm text-[#4c6b4f]">
              <CheckCircle2 size={15} /> {msg}
            </p>
          )}
          <div className="flex gap-3">
            <button type="submit" disabled={save.isPending || uploading} className={aBtn}>
              {save.isPending ? "Saving…" : form.id ? "Save changes" : "Publish story"}
            </button>
            {form.id > 0 && (
              <button type="button" onClick={() => setForm(emptyStoryForm)} className={aBtnGhost}>
                <X size={14} /> Cancel edit
              </button>
            )}
          </div>
          <p className="text-xs font-light text-[#81796e]">
            Stories never expire automatically. Hide one to take it off the
            homepage without losing it; delete is permanent.
          </p>
        </form>
      </Panel>
    </div>
  );
}

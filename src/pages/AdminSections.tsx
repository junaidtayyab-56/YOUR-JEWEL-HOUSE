// Admin management sections (products, categories, orders, customers,
// coupons, reviews, inbox, settings) for the YOUR JEWEL HOUSE Admin Panel.
// Split from Admin.tsx to keep files navigable; every component receives
// the admin session token and every server action re-checks is_admin.

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
CheckCircle2,
Database,
Mail,
Pencil,
Plus,
Search,
ShieldCheck,
Star,
Trash2,
X,
} from "lucide-react";
import { api, type ApiResponse } from "../api";
import { FIELDS } from "../fields";
import { IMAGES, img } from "../images";
import { formatRs, useStore } from "../context/store";
import { aBtn, aBtnGhost, aInput, aLabel, AError, orderStatusStyle } from "./AdminShared";

type AdminProduct = ApiResponse<typeof api, "adminListProducts">["products"][number];
type AdminOrder = ApiResponse<typeof api, "adminListOrders">["orders"][number];

const ORDER_STATUSES = ["placed", "confirmed", "processing", "shipped", "delivered", "cancelled", "returned"] as const;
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
  isPublished: boolean;
  isFeatured: boolean;
  isBestseller: boolean;
  imageKeys: string[];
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
  isPublished: true,
  isFeatured: false,
  isBestseller: false,
  imageKeys: [],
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
        isPublished: form.isPublished,
        isFeatured: form.isFeatured,
        isBestseller: form.isBestseller,
        imageKeys: form.imageKeys,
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
      isPublished: p.isPublished,
      isFeatured: p.isFeatured,
      isBestseller: p.isBestseller,
      imageKeys: p.images,
    });
    setError(null);
    setShowForm(true);
  };

  const toggleImage = (key: string) =>
    setForm((f) => ({
      ...f,
      imageKeys: f.imageKeys.includes(key) ? f.imageKeys.filter((k) => k !== key) : [...f.imageKeys, key].slice(0, 6),
    }));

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
              if (form.imageKeys.length === 0) return setError("Please choose at least one product photo.");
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
            <div>
              <label htmlFor="pf-stock" className={aLabel}>Stock quantity</label>
              <input id="pf-stock" {...FIELDS.adminCreateProduct.stock} type="number" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} className={aInput} />
            </div>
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
              <legend className={aLabel}>Product photos — tap to select up to 6 (first is the cover)</legend>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-9">
                {IMAGE_KEYS.map((key) => {
                  const selected = form.imageKeys.includes(key);
                  const order = form.imageKeys.indexOf(key);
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
              <p className="mt-2 text-xs font-light text-[#81796e]">
                Photos come from the store's owned photography library (the same images used across the shop, stored in Supabase Storage buckets product-images / category-images for the live project). Custom uploads use those buckets with admin-only write access under RLS.
              </p>
            </fieldset>
            <div className="sm:col-span-2">
              <AError message={error} />
            </div>
            <div className="flex flex-wrap gap-3 sm:col-span-2">
              <button type="submit" disabled={save.isPending} className={aBtn}>
                {save.isPending ? "Saving…" : editing ? "Save changes" : "Create product"}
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
                      <span className={p.stock <= 0 ? "font-semibold text-[#9c3d2e]" : p.stock <= 5 ? "font-semibold text-[#a98850]" : ""}>{p.stock}</span>
                    </td>
                    <td className="py-3 pr-3">
                      <span className="flex flex-wrap gap-1">
                        <span className={`px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] ${p.isPublished ? "bg-[#eef4ee] text-[#4c6b4f]" : "bg-[#f1ede5] text-[#81796e]"}`}>{p.isPublished ? "Live" : "Hidden"}</span>
                        {p.isFeatured && <span className="bg-[#f7f1e3] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#a98850]">Featured</span>}
                        {p.isBestseller && <span className="bg-[#f7f1e3] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#a98850]">Bestseller</span>}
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
    mutationFn: (args: { orderId: number; status: (typeof ORDER_STATUSES)[number] }) =>
      api.adminUpdateOrderStatus({ token, orderId: args.orderId, status: args.status, paymentStatus: "" }),
    onSuccess: (res) => {
      setSelected(res.order as AdminOrder);
      void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
    },
    onError: (err) => alertMsg(err instanceof Error ? err.message : "Could not update the order."),
  });
  const [updateError, setUpdateError] = useState<string | null>(null);
  const alertMsg = (m: string) => setUpdateError(m);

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
              {s || "All"}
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
                      <td className="py-3 pr-3"><span className={`px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.1em] ${orderStatusStyle(o.status)}`}>{o.status}</span></td>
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
                <div className="flex justify-between border-t border-[#f1ede5] pt-2 text-base font-semibold text-[#29251f]"><dt>Total (COD)</dt><dd>{formatRs(selected.total)}</dd></div>
                <div className="flex justify-between"><dt className="text-[#81796e]">Payment</dt><dd className="capitalize">{selected.paymentStatus.replace(/_/g, " ")}</dd></div>
                <div className="flex justify-between"><dt className="text-[#81796e]">Supabase</dt><dd>{selected.supabaseSaved ? "Saved" : "Store database only"}</dd></div>
              </dl>
              <div>
                <label htmlFor="order-status" className={aLabel}>Update status</label>
                <div className="flex gap-2">
                  <select id="order-status" value={selected.status} disabled={update.isPending} onChange={(e) => { setUpdateError(null); update.mutate({ orderId: selected.id, status: e.target.value as (typeof ORDER_STATUSES)[number] }); }} className="h-11 flex-1 border border-[#e8e2d8] bg-white px-3 text-sm capitalize outline-none focus:border-[#c5a46d]">
                    {ORDER_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                    {!ORDER_STATUSES.includes(selected.status as (typeof ORDER_STATUSES)[number]) && <option value={selected.status}>{selected.status}</option>}
                  </select>
                </div>
                <p className="mt-2 text-xs font-light leading-relaxed text-[#81796e]">Marking an order Delivered records Cash on Delivery as paid. Cancelling restocks its items automatically.</p>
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
  const [form, setForm] = useState({ id: 0, code: "", description: "", discountType: "percent" as "percent" | "fixed", discountValue: "10", minSubtotal: "0", isActive: true });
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
      }),
    onSuccess: () => {
      setMsg("Coupon saved — checkout validates it against live prices.");
      setForm({ id: 0, code: "", description: "", discountType: "percent", discountValue: "10", minSubtotal: "0", isActive: true });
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
                </span>
                <span className={`px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] ${c.isActive ? "bg-[#eef4ee] text-[#4c6b4f]" : "bg-[#f1ede5] text-[#81796e]"}`}>{c.isActive ? "Active" : "Off"}</span>
                <button type="button" aria-label={`Edit coupon ${c.code}`} onClick={() => setForm({ id: c.id, code: c.code, description: c.description, discountType: c.discountType as "percent" | "fixed", discountValue: String(c.discountValue), minSubtotal: String(c.minSubtotal), isActive: c.isActive })} className="flex h-9 w-9 items-center justify-center border border-[#e8e2d8] transition hover:border-[#c5a46d]"><Pencil size={15} /></button>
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
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} className="h-4 w-4 accent-[#a98850]" /> Active at checkout
          </label>
          <AError message={error} />
          {msg && <p role="status" className="flex items-center gap-2 text-sm text-[#4c6b4f]"><CheckCircle2 size={15} /> {msg}</p>}
          <div className="flex gap-3">
            <button type="submit" disabled={save.isPending} className={aBtn}>{save.isPending ? "Saving…" : form.id ? "Save changes" : "Create coupon"}</button>
            {form.id > 0 && (
              <button type="button" onClick={() => setForm({ id: 0, code: "", description: "", discountType: "percent", discountValue: "10", minSubtotal: "0", isActive: true })} className={aBtnGhost}><X size={14} /> Cancel</button>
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
  hero_visible: "true",
  hero_eyebrow: "The New Collection",
  hero_title_top: "Elegance in",
  hero_title_accent: "Detail.",
  hero_subtitle:
    "Hand-finished artificial jewellery in warm champagne gold — necklaces, earrings, rings and sets designed to be worn, loved and kept. Delivered across Pakistan, payable on delivery.",
  hero_caption_kicker: "As worn",
  hero_caption: "The Layered Gold Edit",
};

export function HomepageSection({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const settings = useQuery({
    queryKey: ["admin-settings", token],
    queryFn: () => api.adminGetSettings({ token }),
  });
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const values: Record<string, string> = {
    ...HERO_DEFAULTS,
    ...(settings.data?.settings ?? {}),
    ...(form ?? {}),
  };
  const set = (k: string, v: string) => setForm({ ...values, [k]: v });
  const heroVisible = values["hero_visible"] !== "false";
  const heroKey = values["hero_image_key"] || "hero";

  const save = useMutation({
    mutationFn: () =>
      api.adminUpdateSettings({
        token,
        settings: {
          hero_image_key: values["hero_image_key"] ?? "hero",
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
        <Panel title="Hero picture — landing page">
          {settings.isPending ? (
            <p className="font-light text-[#81796e]">Loading homepage settings…</p>
          ) : (
            <>
              <label className="flex cursor-pointer items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={heroVisible}
                  onChange={(e) => set("hero_visible", e.target.checked ? "true" : "false")}
                  className="h-5 w-5 accent-[#c5a46d]"
                />
                Show the hero picture on the landing page
              </label>
              <p className="mt-2 text-xs font-light text-[#81796e]">
                Turn it off to remove the picture completely — the heading and
                buttons stay. Turn it back on any time.
              </p>
              <div className="mt-5">
                <span className={aLabel}>Choose the hero picture</span>
                <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {IMAGE_KEYS.map((key) => {
                    const selected = heroKey === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-label={`Use ${key} as the hero picture`}
                        aria-pressed={selected}
                        onClick={() => set("hero_image_key", key)}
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
                  Pick any photo from the store's picture library. Portrait
                  photos (4:5) look best in the hero space.
                </p>
              </div>
              <div className="mt-5">
                <button
                  type="button"
                  disabled={save.isPending}
                  onClick={() => {
                    setError(null);
                    setMsg(null);
                    save.mutate();
                  }}
                  className={aBtn}
                >
                  {save.isPending ? "Saving…" : "Save picture choice"}
                </button>
              </div>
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
            <div className="sm:col-span-2"><AError message={error} /></div>
            {msg && (
              <p role="status" className="flex items-center gap-2 text-sm text-[#4c6b4f] sm:col-span-2">
                <CheckCircle2 size={15} /> {msg}
              </p>
            )}
            <div className="sm:col-span-2">
              <button type="submit" disabled={save.isPending} className={aBtn}>
                {save.isPending ? "Saving…" : "Save homepage"}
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
              <img src={img(heroKey)} alt="" className="aspect-[4/5] w-full object-cover" />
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
          This is exactly what customers see at the top of the homepage after
          you save.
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
  const supabase = useQuery({ queryKey: ["supabase-status"], queryFn: () => api.getSupabaseStatus({}) });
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
    { key: "contact_phone", label: "Contact phone" },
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
                <input id={`set-${f.key}`} type={f.type ?? "text"} value={values[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} className={aInput} />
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
                {supabase.isPending ? "checking…" : supabase.data?.schemaReady ? "all tables live." : `${supabase.data?.tables.filter((t) => t.exists).length ?? 0} of ${supabase.data?.tables.length ?? 13} tables live.`}
              </span>
            </p>
            <p>The admin panel and the storefront share this one Supabase project and database. Catalogue writes in Supabase stay admin-only under Row Level Security.</p>
            <button type="button" onClick={() => navigate({ name: "supabase" })} className={aBtnGhost}>Open Supabase Setup</button>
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



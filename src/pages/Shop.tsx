// Shop page (filters, search, sort, load more) and the product details
// page (gallery, specifications, quantity, reviews, related products).

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
ChevronDown,
Heart,
Minus,
Plus,
ShieldCheck,
ShoppingBag,
SlidersHorizontal,
Star,
Truck,
X,
Zap,
} from "lucide-react";
import { api } from "../api";
import { FIELDS } from "../fields";
import { img } from "../images";
import {
Eyebrow,
Price,
ProductCard,
SkeletonCard,
Stars,
} from "../components";
import {
effectivePrice,
formatRs,
normalizeCart,
useStore,
type Product,
} from "../context/store";

type Sort = "newest" | "price-asc" | "price-desc" | "popular";
const PAGE = 8;

function FilterPanel({
  categories,
  category,
  setCategory,
  maxPrice,
  setMaxPrice,
  ceiling,
  inStockOnly,
  setInStockOnly,
}: {
  categories: Array<{ slug: string; name: string; productCount: number }>;
  category: string | undefined;
  setCategory: (c: string | undefined) => void;
  maxPrice: number | null;
  setMaxPrice: (n: number | null) => void;
  ceiling: number;
  inStockOnly: boolean;
  setInStockOnly: (b: boolean) => void;
}) {
  return (
    <div className="space-y-8">
      <div>
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#29251f]">
          Category
        </h3>
        <div className="mt-3 space-y-1">
          <button
            type="button"
            onClick={() => setCategory(undefined)}
            className={`block w-full py-1.5 text-left text-sm transition ${
              !category ? "font-medium text-[#a98850]" : "font-light text-[#81796e] hover:text-[#29251f]"
            }`}
          >
            All Jewellery
          </button>
          {categories.map((c) => (
            <button
              key={c.slug}
              type="button"
              onClick={() => setCategory(c.slug)}
              className={`flex w-full items-baseline justify-between py-1.5 text-left text-sm transition ${
                category === c.slug ? "font-medium text-[#a98850]" : "font-light text-[#81796e] hover:text-[#29251f]"
              }`}
            >
              {c.name}
              <span className="text-xs">{c.productCount}</span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#29251f]">
          Max price
        </h3>
        <label htmlFor="price-range" className="sr-only">
          Maximum price in rupees
        </label>
        <input
          id="price-range"
          type="range"
          min={500}
          max={Math.max(ceiling, 500)}
          step={100}
          value={maxPrice ?? Math.max(ceiling, 500)}
          onChange={(e) => setMaxPrice(Number(e.target.value))}
          className="mt-4 w-full accent-[#c5a46d]"
        />
        <div className="mt-1 flex justify-between text-xs text-[#81796e]">
          <span>{formatRs(500)}</span>
          <span className="font-medium text-[#29251f]">
            Up to {formatRs(maxPrice ?? ceiling)}
          </span>
        </div>
        {maxPrice != null && (
          <button
            type="button"
            onClick={() => setMaxPrice(null)}
            className="mt-2 text-xs uppercase tracking-[0.14em] text-[#a98850] underline underline-offset-4"
          >
            Clear price filter
          </button>
        )}
      </div>
      <div>
        <label className="flex cursor-pointer items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(e) => setInStockOnly(e.target.checked)}
            className="h-5 w-5 accent-[#c5a46d]"
          />
          In stock only
        </label>
      </div>
    </div>
  );
}

export function ShopPage({
  initialCategory,
  initialSearch,
}: {
  initialCategory?: string;
  initialSearch?: string;
}) {
  const [category, setCategory] = useState<string | undefined>(initialCategory);
  const [search, setSearch] = useState(initialSearch ?? "");
  const [searchInput, setSearchInput] = useState(initialSearch ?? "");
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sort, setSort] = useState<Sort>("newest");
  const [visible, setVisible] = useState(PAGE);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setCategory(initialCategory);
  }, [initialCategory]);
  useEffect(() => {
    setSearch(initialSearch ?? "");
    setSearchInput(initialSearch ?? "");
  }, [initialSearch]);
  // Live search: filter as the customer types (short debounce), instead
  // of only after pressing Enter.
  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearch(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchInput]);
  useEffect(() => {
    setVisible(PAGE);
  }, [category, search, maxPrice, inStockOnly, sort]);

  const storefront = useQuery({
    queryKey: ["storefront"],
    queryFn: () => api.getStorefront({}),
  });
  const products = useQuery({
    queryKey: ["products", { category, search, maxPrice, inStockOnly, sort }],
    queryFn: () =>
      api.listProducts({
        category,
        search: search || undefined,
        maxPrice: maxPrice ?? undefined,
        inStockOnly,
        sort,
        limit: 60,
      }),
  });

  const list = products.data?.products ?? [];
  const ceiling = products.data?.priceCeiling ?? 7000;
  const activeCategory = storefront.data?.categories.find(
    (c) => c.slug === category,
  );

  const filterProps = {
    categories: storefront.data?.categories ?? [],
    category,
    setCategory,
    maxPrice,
    setMaxPrice,
    ceiling,
    inStockOnly,
    setInStockOnly,
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="text-center">
        <Eyebrow>The Collection</Eyebrow>
        <h1 className="font-display mt-2 text-4xl font-medium sm:text-5xl">
          {search
            ? `Results for “${search}”`
            : (activeCategory?.name ?? "All Jewellery")}
        </h1>
        <p className="mx-auto mt-3 max-w-lg font-light text-[#81796e]">
          {activeCategory?.description ??
            "Every piece is hand-finished, nickel-free and delivered across Pakistan with Cash on Delivery."}
        </p>
      </div>

      <div className="mt-10 grid gap-10 lg:grid-cols-[220px_1fr]">
        <aside className="hidden lg:block">
          <div className="sticky top-40">
            <FilterPanel {...filterProps} />
          </div>
        </aside>

        <div>
          <div className="flex flex-wrap items-center gap-3">
            <form
              role="search"
              className="flex w-full min-w-0 items-center sm:w-auto sm:max-w-xs sm:flex-1"
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                setSearch(searchInput.trim());
              }}
            >
              <label htmlFor="shop-search" className="sr-only">
                Search products
              </label>
              <input
                id="shop-search"
                {...FIELDS.listProducts.search}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search the collection…"
                className="h-11 w-full border border-[#e8e2d8] bg-white px-4 text-sm outline-none placeholder:text-[#81796e] focus:border-[#c5a46d]"
              />
            </form>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex h-11 items-center gap-2 border border-[#e8e2d8] bg-white px-4 text-[11px] font-semibold uppercase tracking-[0.16em] lg:hidden"
            >
              <SlidersHorizontal size={15} /> Filters
            </button>
            <div className="relative ml-auto">
              <label htmlFor="sort-select" className="sr-only">
                Sort products
              </label>
              <select
                id="sort-select"
                value={sort}
                onChange={(e) => setSort(e.target.value as Sort)}
                className="h-11 appearance-none border border-[#e8e2d8] bg-white pl-4 pr-10 text-sm outline-none focus:border-[#c5a46d]"
              >
                <option value="newest">Sort: Newest</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="popular">Most Popular</option>
              </select>
              <ChevronDown
                size={15}
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#81796e]"
              />
            </div>
          </div>

          <p className="mt-4 text-xs uppercase tracking-[0.16em] text-[#81796e]">
            {products.isPending
              ? "Loading the collection…"
              : `${list.length} ${list.length === 1 ? "piece" : "pieces"}`}
          </p>

          {products.isPending ? (
            <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <SkeletonCard key={i} />
              ))}
            </div>
          ) : products.isError ? (
            <div className="mt-10 border border-[#e8e2d8] bg-white px-6 py-14 text-center">
              <p className="font-display text-2xl">The collection could not be loaded.</p>
              <button
                type="button"
                onClick={() => void products.refetch()}
                className="mt-4 bg-[#29251f] px-6 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#faf8f4]"
              >
                Try again
              </button>
            </div>
          ) : list.length === 0 ? (
            <div className="mt-10 border border-[#e8e2d8] bg-white px-6 py-14 text-center">
              <p className="font-display text-2xl">Nothing matches those filters — yet.</p>
              <p className="mx-auto mt-2 max-w-sm font-light text-[#81796e]">
                Try a different category, a higher price, or clear the search to
                see the full collection.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCategory(undefined);
                  setSearch("");
                  setSearchInput("");
                  setMaxPrice(null);
                  setInStockOnly(false);
                }}
                className="mt-5 bg-[#29251f] px-6 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#faf8f4]"
              >
                Clear all filters
              </button>
            </div>
          ) : (
            <>
              <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
                {list.slice(0, visible).map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
              {visible < list.length && (
                <div className="mt-12 text-center">
                  <button
                    type="button"
                    onClick={() => setVisible((v) => v + PAGE)}
                    className="border border-[#29251f] px-10 py-3.5 text-[11px] font-semibold uppercase tracking-[0.2em] transition hover:bg-[#29251f] hover:text-[#faf8f4]"
                  >
                    Load more ({list.length - visible} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-[#29251f]/40"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 w-[85%] max-w-xs overflow-y-auto bg-[#faf8f4] px-5 py-5 shadow-xl">
            <div className="mb-6 flex items-center justify-between">
              <span className="font-display text-xl font-medium">Filters</span>
              <button
                type="button"
                aria-label="Close filters"
                onClick={() => setDrawerOpen(false)}
                className="flex h-10 w-10 items-center justify-center"
              >
                <X size={20} />
              </button>
            </div>
            <FilterPanel {...filterProps} />
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="mt-8 w-full bg-[#29251f] py-3.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#faf8f4]"
            >
              Show results
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

// ------------------------------------------------------------ product page

export function ProductPage({ slug }: { slug: string }) {
  const { navigate, addToCart, wishlistIds, toggleWishlist, isSignedIn, token, showToast } =
    useStore();
  const queryClient = useQueryClient();
  const detail = useQuery({
    queryKey: ["product", slug],
    queryFn: () => api.getProduct({ slug }),
  });
  const [imageIdx, setImageIdx] = useState(0);
  const [qty, setQtyLocal] = useState(1);
  const [rating, setRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewBody, setReviewBody] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);

  useEffect(() => {
    setImageIdx(0);
    setQtyLocal(1);
  }, [slug]);

  // If stock drops while this page is open, pull the selected quantity
  // back inside what is actually available.
  const liveStock = detail.data?.product.stock;
  useEffect(() => {
    if (liveStock !== undefined) {
      setQtyLocal((q) => Math.max(1, Math.min(q, Math.max(liveStock, 1))));
    }
  }, [liveStock]);

  const reviewMutation = useMutation({
    mutationFn: () =>
      api.addReview({
        token,
        productId: detail.data!.product.id,
        rating,
        title: reviewTitle.trim(),
        body: reviewBody.trim(),
      }),
    onSuccess: () => {
      setReviewBody("");
      setReviewTitle("");
      setReviewError(null);
      showToast("Thank you — your review is live.");
      void queryClient.invalidateQueries({ queryKey: ["product", slug] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (err) =>
      setReviewError(err instanceof Error ? err.message : "Could not save your review."),
  });

  if (detail.isPending) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-2">
          <div className="aspect-[4/5] animate-pulse bg-[#f1ede5]" />
          <div className="space-y-4">
            <div className="h-4 w-1/3 animate-pulse bg-[#f1ede5]" />
            <div className="h-10 w-2/3 animate-pulse bg-[#f1ede5]" />
            <div className="h-4 w-1/2 animate-pulse bg-[#f1ede5]" />
            <div className="h-32 w-full animate-pulse bg-[#f1ede5]" />
          </div>
        </div>
      </main>
    );
  }
  if (detail.isError || !detail.data) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-20 text-center">
        <h1 className="font-display text-4xl font-medium">This piece is no longer available.</h1>
        <p className="mt-3 font-light text-[#81796e]">
          It may have sold out or been retired from the collection.
        </p>
        <button
          type="button"
          onClick={() => navigate({ name: "shop" })}
          className="mt-6 bg-[#29251f] px-8 py-3.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#faf8f4]"
        >
          Continue shopping
        </button>
      </main>
    );
  }

  const { product, reviews, related } = detail.data;
  const soldOut = product.stock <= 0;
  const lowStock = !soldOut && product.stock <= 5;
  const inWishlist = wishlistIds.includes(product.id);
  // Material/Colour are shown from their own fields below; drop them
  // from the specifications list so they are not repeated.
  const specs = Object.entries(product.specifications).filter(
    ([k]) => !["material", "colour", "color"].includes(k.trim().toLowerCase()),
  );

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs uppercase tracking-[0.14em] text-[#81796e]">
        <button type="button" className="hover:text-[#29251f]" onClick={() => navigate({ name: "home" })}>Home</button>
        <span>/</span>
        <button type="button" className="hover:text-[#29251f]" onClick={() => navigate({ name: "shop", category: product.categorySlug })}>
          {product.categoryName}
        </button>
        <span>/</span>
        <span className="text-[#29251f]">{product.name}</span>
      </nav>

      <div className="mt-6 grid gap-10 lg:grid-cols-2 lg:gap-14">
        <div>
          <div className="overflow-hidden bg-[#f1ede5]">
            <img
              src={img(product.images[imageIdx])}
              alt={product.name}
              className="aspect-square w-full object-contain sm:aspect-[4/5]"
            />
          </div>
          {product.images.length > 1 && (
            <div className="mt-3 flex gap-3">
              {product.images.map((key, i) => (
                <button
                  key={`${key}-${i}`}
                  type="button"
                  aria-label={`Show image ${i + 1} of ${product.name}`}
                  aria-pressed={imageIdx === i}
                  onClick={() => setImageIdx(i)}
                  className={`overflow-hidden ring-2 ring-offset-2 ring-offset-[#faf8f4] ${
                    imageIdx === i ? "ring-[#c5a46d]" : "ring-transparent"
                  }`}
                >
                  <img src={img(key)} alt="" className="h-20 w-16 bg-[#f1ede5] object-contain" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <Eyebrow>{product.categoryName}</Eyebrow>
          <h1 className="font-display mt-2 text-4xl font-medium leading-tight sm:text-5xl">
            {product.name}
          </h1>
          <div className="mt-3 flex items-center gap-2">
            {product.ratingCount > 0 ? (
              <>
                <Stars value={product.ratingAvg} size={15} />
                <span className="text-sm text-[#81796e]">
                  {product.ratingAvg.toFixed(1)} · {product.ratingCount}{" "}
                  {product.ratingCount === 1 ? "review" : "reviews"}
                </span>
              </>
            ) : (
              <span className="text-sm text-[#81796e]">No reviews yet — be the first.</span>
            )}
          </div>
          <div className="mt-5">
            <Price product={product} large />
          </div>
          <p className="mt-5 font-light leading-relaxed text-[#5c554b]">
            {product.description}
          </p>

          <p className="mt-5 flex items-center gap-2 text-sm">
            {soldOut ? (
              <span className="inline-flex items-center gap-2 text-[#9c3d2e]">
                <span className="h-2 w-2 rounded-full bg-[#9c3d2e]" /> Out of Stock
              </span>
            ) : (
              <span className="inline-flex items-center gap-2 text-[#4c6b4f]">
                <span className="h-2 w-2 rounded-full bg-[#4c6b4f]" />
                In stock{lowStock ? ` — only ${product.stock} left` : ""}
              </span>
            )}
          </p>

          <div className="mt-6 flex items-stretch gap-3">
            <div className="flex items-center border border-[#e8e2d8] bg-white">
              <button
                type="button"
                aria-label="Decrease quantity"
                disabled={soldOut || qty <= 1}
                onClick={() => setQtyLocal((q) => Math.max(1, q - 1))}
                className="flex h-full w-11 items-center justify-center disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Minus size={15} />
              </button>
              <span aria-live="polite" className="w-8 text-center text-sm font-medium">
                {qty}
              </span>
              <button
                type="button"
                aria-label="Increase quantity"
                disabled={soldOut || qty >= product.stock}
                onClick={() => setQtyLocal((q) => Math.min(product.stock || 1, q + 1))}
                className="flex h-full w-11 items-center justify-center disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Plus size={15} />
              </button>
            </div>
            <span className="sr-only">Quantity</span>
            <button
              type="button"
              disabled={soldOut}
              onClick={() => addToCart(product.id, qty, product.stock)}
              className="inline-flex min-w-0 flex-1 items-center justify-center gap-2 bg-[#29251f] px-3 py-3.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#faf8f4] transition hover:bg-[#c5a46d] disabled:cursor-not-allowed disabled:bg-[#d8d0c0] sm:px-6 sm:tracking-[0.2em]"
            >
              <ShoppingBag size={16} /> {soldOut ? "Out of Stock" : "Add to Bag"}
            </button>
            <button
              type="button"
              aria-label={inWishlist ? "Remove from wishlist" : "Add to wishlist"}
              aria-pressed={inWishlist}
              onClick={() => toggleWishlist(product)}
              className="flex w-12 items-center justify-center border border-[#e8e2d8] bg-white transition hover:border-[#c5a46d]"
            >
              <Heart size={18} className={inWishlist ? "fill-[#c5a46d] text-[#c5a46d]" : ""} />
            </button>
          </div>
          <button
            type="button"
            disabled={soldOut}
            onClick={() => {
              addToCart(product.id, qty, product.stock);
              navigate({ name: "checkout" });
            }}
            className="mt-3 inline-flex w-full items-center justify-center gap-2 bg-[#c5a46d] px-3 py-3.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-white transition hover:bg-[#a98850] disabled:cursor-not-allowed disabled:bg-[#d8d0c0] sm:px-6 sm:tracking-[0.2em]"
          >
            <Zap size={15} /> {soldOut ? "Out of Stock" : "Buy Now — Cash on Delivery"}
          </button>
          {!soldOut && qty >= product.stock && (
            <p role="status" className="mt-2 text-xs text-[#9c3d2e]">
              You have selected all {product.stock} in stock — the + button
              unlocks again if stock is added.
            </p>
          )}

          <div className="mt-7 grid grid-cols-2 gap-4 border-y border-[#e8e2d8] py-5 text-sm">
            <p className="flex items-center gap-2 text-[#5c554b]">
              <Truck size={16} className="text-[#a98850]" /> Delivery in 2–4 working days
            </p>
            <p className="flex items-center gap-2 text-[#5c554b]">
              <ShieldCheck size={16} className="text-[#a98850]" /> Nickel-free, anti-tarnish
            </p>
          </div>

          <dl className="mt-6 space-y-2.5 text-sm">
            <div className="flex gap-3">
              <dt className="w-28 shrink-0 uppercase tracking-[0.12em] text-[#81796e]">Material</dt>
              <dd className="font-light">{product.material}</dd>
            </div>
            <div className="flex gap-3">
              <dt className="w-28 shrink-0 uppercase tracking-[0.12em] text-[#81796e]">Colour</dt>
              <dd className="font-light">{product.colour}</dd>
            </div>
            {specs.map(([k, v]) => (
              <div key={k} className="flex gap-3">
                <dt className="w-28 shrink-0 uppercase tracking-[0.12em] text-[#81796e]">{k}</dt>
                <dd className="font-light">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      {/* --------------------------------------------------------- reviews */}
      <section className="mt-16 grid gap-10 lg:grid-cols-[1fr_380px]">
        <div>
          <h2 className="font-display text-3xl font-medium">Customer Reviews</h2>
          {reviews.length === 0 ? (
            <p className="mt-4 font-light text-[#81796e]">
              No reviews yet for this piece. If you own it, your words help the
              next customer choose well.
            </p>
          ) : (
            <ul className="mt-6 divide-y divide-[#e8e2d8]">
              {reviews.map((r) => (
                <li key={r.id} className="py-5">
                  <div className="flex flex-wrap items-center gap-3">
                    <Stars value={r.rating} />
                    <span className="text-sm font-medium">{r.authorName}</span>
                    <span className="text-xs text-[#81796e]">
                      {new Date(r.createdAt).toLocaleDateString("en-PK", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                  </div>
                  {r.title && (
                    <p className="font-display mt-2 text-xl font-medium">{r.title}</p>
                  )}
                  <p className="mt-1 max-w-2xl font-light leading-relaxed text-[#5c554b]">
                    {r.body}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="h-fit border border-[#e8e2d8] bg-white p-6">
          <h3 className="font-display text-2xl font-medium">Write a review</h3>
          {!isSignedIn ? (
            <>
              <p className="mt-2 text-sm font-light text-[#81796e]">
                Sign in to share your experience with this piece.
              </p>
              <button
                type="button"
                onClick={() =>
                  navigate({ name: "login", next: { name: "product", slug } })
                }
                className="mt-4 w-full bg-[#29251f] py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#faf8f4]"
              >
                Sign in to review
              </button>
            </>
          ) : (
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                if (!reviewBody.trim()) {
                  setReviewError("Please write a few words about the piece.");
                  return;
                }
                reviewMutation.mutate();
              }}
              className="mt-4 space-y-4"
            >
              <div>
                <span className="text-xs uppercase tracking-[0.16em] text-[#81796e]">
                  Your rating
                </span>
                <div className="mt-1.5 flex gap-1" role="radiogroup" aria-label="Star rating">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={rating === n}
                      aria-label={`${n} star${n > 1 ? "s" : ""}`}
                      onClick={() => setRating(n)}
                      className="flex h-9 w-9 items-center justify-center"
                    >
                      <Star
                        size={22}
                        className={n <= rating ? "fill-[#c5a46d] text-[#c5a46d]" : "text-[#d8d0c0]"}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label htmlFor="review-title" className="text-xs uppercase tracking-[0.16em] text-[#81796e]">
                  Headline (optional)
                </label>
                <input
                  id="review-title"
                  {...FIELDS.addReview.title}
                  value={reviewTitle}
                  onChange={(e) => setReviewTitle(e.target.value)}
                  placeholder="Sum it up in a line"
                  className="mt-1.5 h-11 w-full border border-[#e8e2d8] bg-[#faf8f4] px-3 text-sm outline-none focus:border-[#c5a46d]"
                />
              </div>
              <div>
                <label htmlFor="review-body" className="text-xs uppercase tracking-[0.16em] text-[#81796e]">
                  Your review
                </label>
                <textarea
                  id="review-body"
                  {...FIELDS.addReview.body}
                  value={reviewBody}
                  onChange={(e) => setReviewBody(e.target.value)}
                  rows={4}
                  placeholder="How did it look, feel and wear?"
                  className="mt-1.5 w-full border border-[#e8e2d8] bg-[#faf8f4] px-3 py-2.5 text-sm outline-none focus:border-[#c5a46d]"
                />
              </div>
              {reviewError && (
                <p role="alert" className="text-sm text-[#9c3d2e]">{reviewError}</p>
              )}
              <button
                type="submit"
                disabled={reviewMutation.isPending}
                className="w-full bg-[#29251f] py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#faf8f4] disabled:opacity-60"
              >
                {reviewMutation.isPending ? "Posting…" : "Post review"}
              </button>
            </form>
          )}
        </div>
      </section>

      {/* --------------------------------------------------------- related */}
      {related.length > 0 && (
        <section className="mt-16">
          <h2 className="font-display mb-8 text-3xl font-medium">You May Also Love</h2>
          <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

export function useCartProducts() {
  const { cart: rawCart } = useStore();
  // Defensive merge: cart and checkout always price the same single line
  // per product, even if an older saved bag held duplicates.
  const cart = useMemo(() => normalizeCart(rawCart), [rawCart]);
  const ids = useMemo(() => cart.map((l) => l.productId), [cart]);
  const query = useQuery({
    queryKey: ["cart-products", ids],
    queryFn: () => api.getProductsByIds({ ids }),
    enabled: ids.length > 0,
  });
  const byId = useMemo(() => {
    const map = new Map<number, Product>();
    for (const p of query.data?.products ?? []) map.set(p.id, p);
    return map;
  }, [query.data]);
  const lines = cart
    .map((l) => ({ line: l, product: byId.get(l.productId) }))
    .filter((x): x is { line: (typeof cart)[number]; product: Product } =>
      Boolean(x.product),
    );
  const subtotal = lines.reduce(
    (sum, x) => sum + effectivePrice(x.product) * x.line.qty,
    0,
  );
  return { lines, subtotal, isPending: query.isPending && ids.length > 0 };
}

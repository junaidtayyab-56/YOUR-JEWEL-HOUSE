// Service layer for YOUR JEWEL HOUSE (standalone Vite build).
//
// Every screen in this app was built against an `api` object with the
// method names and response shapes below. In this standalone build the
// same contract is implemented directly on Supabase (PostgreSQL + Auth)
// from src/lib/supabase.ts — there is no custom backend server. Row
// Level Security in supabase/setup.sql is the security boundary:
// visitors read only published products, customers reach only their
// own rows, and catalogue/settings writes require profiles.is_admin.
//
// Supabase primary keys are UUIDs while the UI works with numeric ids,
// so this module keeps a session registry mapping each UUID to a
// stable number (and back). All ids the UI sees come from here.
//
// If the Supabase tables have not been created yet (setup.sql not run),
// catalogue reads fall back to the bundled starter catalogue so a fresh
// clone still renders — but accounts, orders and admin writes always
// require the real tables and fail with a clear message otherwise.

import { supabase, SUPABASE_PROJECT_REF, SUPABASE_TABLES, SUPABASE_URL } from "../lib/supabase";
import { SUPABASE_SETUP_SQL } from "../lib/setupSql";
import type {
  Address,
  AdminCategory,
  AdminCustomer,
  AdminProduct,
  AdminReview,
  AdminSession,
  Coupon,
  DashboardData,
  InboxMessage,
  Order,
  Product,
  ProductImageRef,
  Review,
  SessionCustomer,
  AdminStory,
  StorefrontCategory,
  Story,
  Subscriber,
  SupabaseStatus,
} from "../lib/types";
import { SEED_CATEGORIES, SEED_COUPON, SEED_PRODUCTS, SEED_SETTINGS } from "./seed";

// ------------------------------------------------------------ id registry

const numByUuid = new Map<string, number>();
const uuidByNum = new Map<number, string>();
let nextNum = 1;

function num(uuid: string): number {
  let n = numByUuid.get(uuid);
  if (n == null) {
    n = nextNum++;
    numByUuid.set(uuid, n);
    uuidByNum.set(n, uuid);
  }
  return n;
}

function uuid(n: number): string {
  const u = uuidByNum.get(n);
  if (!u) throw new Error("That item is no longer available.");
  return u;
}

// Non-UUID local ids (seed fallback rows, contact outbox) get negative
// numbers so they can never collide with registry ids.
let nextLocal = -1;
function localNum(): number {
  return nextLocal--;
}

// ------------------------------------------------------------ row types

interface CategoryRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  image_key: string;
  sort_order: number;
}
interface ProductRow {
  id: string;
  slug: string;
  category_id: string;
  name: string;
  description: string;
  material: string;
  colour: string;
  specifications: Record<string, string> | null;
  price: number;
  sale_price: number | null;
  stock: number;
  // Admin "Unlimited orders" option; optional so products still load
  // before the updated setup SQL adds the column.
  unlimited_orders?: boolean;
  // Admin payment choice per product ('cod' | 'advance'); optional
  // so products still load before the updated setup SQL adds it.
  payment_option?: string;
  is_published: boolean;
  is_featured: boolean;
  is_bestseller: boolean;
  created_at: string;
  updated_at: string;
}
interface ImageRow {
  product_id: string;
  image_key: string;
  image_url: string;
  sort_order: number;
}
interface ReviewRow {
  id: string;
  product_id: string;
  author_name: string;
  rating: number;
  title: string;
  body: string;
  created_at: string;
}
interface ProfileRow {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  is_admin: boolean;
  created_at: string;
}
interface OrderRow {
  id: string;
  order_number: string;
  customer_id: string | null;
  customer_name: string;
  email: string;
  phone: string;
  street: string;
  city: string;
  postal_code: string;
  instructions: string;
  subtotal: number;
  discount: number;
  coupon_code: string | null;
  delivery_fee: number;
  total: number;
  payment_method: string;
  payment_status: string;
  status: string;
  // Order-tracking columns (added by the updated setup SQL). Optional in
  // the type so orders still load before that SQL has been re-run.
  dispatched_at?: string | null;
  delivered_at?: string | null;
  eta_min_days?: number | null;
  eta_max_days?: number | null;
  tracking_message?: string | null;
  created_at: string;
}
interface OrderItemRow {
  order_id: string;
  product_id: string;
  // Not a database column: attached from products.slug when shaping
  // an order, for Meta Pixel content IDs.
  product_slug?: string;
  product_name: string;
  image_key: string;
  unit_price: number;
  quantity: number;
}

// ------------------------------------------------------------ catalogue

interface Catalog {
  categories: CategoryRow[];
  products: ProductRow[];
  images: ImageRow[];
  reviews: ReviewRow[];
  fromSeed: boolean;
}

let catalogCache: Promise<Catalog> | null = null;

function invalidateCatalog() {
  catalogCache = null;
}

function seedCatalog(): Catalog {
  const categories: CategoryRow[] = SEED_CATEGORIES.map((c, i) => ({
    id: `seed-cat-${c.slug}`,
    slug: c.slug,
    name: c.name,
    description: c.description,
    image_key: c.imageKey,
    sort_order: i,
  }));
  const catId = new Map(categories.map((c) => [c.slug, c.id]));
  const now = Date.now();
  const products: ProductRow[] = SEED_PRODUCTS.map((p) => ({
    id: `seed-prod-${p.slug}`,
    slug: p.slug,
    category_id: catId.get(p.category) ?? "",
    name: p.name,
    description: p.description,
    material: p.material,
    colour: p.colour,
    specifications: {},
    price: p.price,
    sale_price: p.salePrice,
    stock: p.stock,
    unlimited_orders: false,
    payment_option: "cod",
    is_published: true,
    is_featured: Boolean(p.featured),
    is_bestseller: Boolean(p.bestseller),
    created_at: new Date(now - p.daysAgo * 86_400_000).toISOString(),
    updated_at: new Date(now - p.daysAgo * 86_400_000).toISOString(),
  }));
  const images: ImageRow[] = SEED_PRODUCTS.flatMap((p) =>
    p.images.map((image_key, i) => ({
      product_id: `seed-prod-${p.slug}`,
      image_key,
      image_url: "",
      sort_order: i,
    })),
  );
  return { categories, products, images, reviews: [], fromSeed: true };
}

async function loadCatalog(includeUnpublished = false): Promise<Catalog> {
  if (!catalogCache) {
    catalogCache = (async (): Promise<Catalog> => {
      const [cats, prods, imgs, revs] = await Promise.all([
        supabase.from("categories").select("*").order("sort_order"),
        supabase.from("products").select("*").order("created_at", { ascending: false }),
        supabase.from("product_images").select("*").order("sort_order"),
        supabase.from("reviews").select("*").order("created_at", { ascending: false }),
      ]);
      if (cats.error || prods.error || !prods.data || prods.data.length === 0) {
        // Tables missing or empty — render the starter catalogue so the
        // store is still browsable before the one-time setup SQL runs.
        return seedCatalog();
      }
      return {
        categories: (cats.data ?? []) as CategoryRow[],
        products: (prods.data ?? []) as ProductRow[],
        images: (imgs.data ?? []) as ImageRow[],
        reviews: (revs.data ?? []) as ReviewRow[],
        fromSeed: false,
      };
    })();
  }
  const catalog = await catalogCache;
  if (includeUnpublished || catalog.fromSeed) return catalog;
  return catalog;
}

// Re-reads product rows from Supabase RIGHT NOW, bypassing the
// session catalogue cache. Stock decisions (product page quantity
// cap, cart/checkout limits) must use live stock: a cached snapshot
// taken when the tab first loaded can show stock that has since
// sold or been edited, letting a bag hold more than the store has.
// Returns null when the fresh read is not possible (seed fallback /
// unreachable), so callers can fall back to the cached catalogue —
// placeOrder still re-checks live stock server-side either way.
async function freshProductRows(
  ids: string[],
): Promise<Map<string, ProductRow> | null> {
  if (ids.length === 0) return new Map();
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .in("id", ids);
  if (error || !data) return null;
  return new Map(
    (data as ProductRow[]).map((r) => [r.id, r] as const),
  );
}

// ------------------------------------------------------------ product photos
// A product carries 1–4 photos: library pictures (image_key), the
// admin's own uploads (image_url pointing into the public
// product-images storage bucket), or other https image URLs.

const MAX_PRODUCT_IMAGES = 4;

function productImagePathFromUrl(url: string): string | null {
  const marker = "/product-images/";
  const i = url.indexOf(marker);
  if (i < 0) return null;
  try {
    return decodeURIComponent(url.slice(i + marker.length)) || null;
  } catch {
    return url.slice(i + marker.length) || null;
  }
}

function refForImageRow(row: ImageRow): ProductImageRef {
  if (row.image_url) {
    return {
      key: "",
      url: row.image_url,
      blobKey: productImagePathFromUrl(row.image_url),
    };
  }
  return { key: row.image_key, url: "", blobKey: null };
}

function imageRefsFor(catalog: Catalog, productId: string): ProductImageRef[] {
  return catalog.images
    .filter((i) => i.product_id === productId)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map(refForImageRow);
}

// Validates the admin's chosen photos for a product listing: 1 to 4
// photos, each a library key, an uploaded file, or an https URL.
// Accepts the legacy imageKeys list when no structured list is sent.
function normalizeProductImageRefs(args: {
  images?: ProductImageRef[];
  imageKeys?: string[];
}): ProductImageRef[] {
  const raw: ProductImageRef[] =
    args.images ??
    (args.imageKeys ?? [])
      .filter(Boolean)
      .map((key) => ({ key, url: "", blobKey: null }));
  const seen = new Set<string>();
  const out: ProductImageRef[] = [];
  for (const r of raw) {
    const ref: ProductImageRef = {
      key: (r.key ?? "").trim(),
      url: (r.url ?? "").trim(),
      blobKey: r.blobKey?.trim() ? r.blobKey.trim() : null,
    };
    if (!ref.key && !ref.url && !ref.blobKey) continue;
    if (ref.blobKey && !ref.blobKey.startsWith("product-")) {
      throw new Error("That uploaded photo could not be used. Please upload it again.");
    }
    if (ref.blobKey && !ref.url) {
      ref.url = supabase.storage.from("product-images").getPublicUrl(ref.blobKey).data.publicUrl;
    }
    if (ref.url && !/^https:\/\//i.test(ref.url)) {
      throw new Error("Product photo links must start with https://");
    }
    const dedupe = ref.blobKey ?? (ref.url || ref.key);
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    out.push(ref);
  }
  if (out.length === 0) {
    throw new Error("Please add at least one product photo (you can add up to 4).");
  }
  if (out.length > MAX_PRODUCT_IMAGES) {
    throw new Error("A product can have up to 4 photos. Please remove the extra photo.");
  }
  return out;
}

function imageRowsFor(productId: string, productName: string, refs: ProductImageRef[]) {
  return refs.map((ref, i) => ({
    product_id: productId,
    image_key: ref.url ? "" : ref.key,
    image_url: ref.url,
    alt_text: productName,
    sort_order: i,
  }));
}

// Frees uploaded product photos that no product uses any more (after
// an edit removed them or the product was deleted).
async function freeUnusedProductImages(paths: Array<string | null>): Promise<void> {
  const candidates = [...new Set(paths.filter(Boolean) as string[])];
  if (candidates.length === 0) return;
  const { data } = await supabase.from("product_images").select("image_url").limit(1000);
  const usedUrls = ((data ?? []) as Array<{ image_url: string }>).map((r) => r.image_url ?? "");
  const unused = candidates.filter(
    (path) => !usedUrls.some((url) => productImagePathFromUrl(url) === path),
  );
  if (unused.length > 0) {
    await supabase.storage.from("product-images").remove(unused).catch(() => undefined);
  }
}

function shapeProduct(catalog: Catalog, row: ProductRow): Product {
  const cat = catalog.categories.find((c) => c.id === row.category_id);
  const images = imageRefsFor(catalog, row.id)
    .map((ref) => ref.url || ref.key)
    .filter(Boolean);
  const revs = catalog.reviews.filter((r) => r.product_id === row.id);
  const ratingCount = revs.length;
  const ratingAvg = ratingCount
    ? revs.reduce((s, r) => s + r.rating, 0) / ratingCount
    : 0;
  return {
    id: num(row.id),
    slug: row.slug,
    name: row.name,
    categorySlug: cat?.slug ?? "",
    categoryName: cat?.name ?? "",
    description: row.description,
    material: row.material,
    colour: row.colour,
    specifications: row.specifications ?? {},
    price: row.price,
    salePrice: row.sale_price,
    stock: row.stock,
    unlimitedOrders: Boolean(row.unlimited_orders),
    paymentOption: row.payment_option === "advance" ? "advance" : "cod",
    isFeatured: row.is_featured,
    isBestseller: row.is_bestseller,
    images,
    ratingAvg,
    ratingCount,
    createdAt: row.created_at,
  };
}

function shapeAdminProduct(catalog: Catalog, row: ProductRow): AdminProduct {
  const base = shapeProduct(catalog, row);
  return {
    ...base,
    categoryId: num(row.category_id),
    isPublished: row.is_published,
    imageRefs: imageRefsFor(catalog, row.id),
    updatedAt: row.updated_at,
  };
}

// ------------------------------------------------------------ settings

async function loadSettings(): Promise<Record<string, string>> {
  const { data, error } = await supabase.from("site_settings").select("key,value");
  // If settings cannot be read, never fall back to the default hero
  // picture — the admin's chosen picture is unknown, so the hero slot
  // stays empty rather than flashing the old/default image.
  if (error || !data) return { ...SEED_SETTINGS, hero_visible: "false" };
  const out: Record<string, string> = { ...SEED_SETTINGS };
  for (const row of data as Array<{ key: string; value: string }>) out[row.key] = row.value;
  return out;
}

function deliveryFor(settings: Record<string, string>, afterDiscount: number): number {
  const fee = Number(settings["delivery_fee"] ?? "250") || 0;
  const freeAbove = Number(settings["free_delivery_above"] ?? "5000") || 0;
  return afterDiscount >= freeAbove ? 0 : fee;
}

// ------------------------------------------------------------ auth

async function currentAuthUser() {
  const { data } = await supabase.auth.getSession();
  return data.session?.user ?? null;
}

async function profileFor(userId: string): Promise<ProfileRow | null> {
  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();
  return (data as ProfileRow | null) ?? null;
}

async function currentProfile(): Promise<{ userId: string; profile: ProfileRow } | null> {
  const user = await currentAuthUser();
  if (!user) return null;
  const profile = await profileFor(user.id);
  if (!profile) return null;
  return { userId: user.id, profile };
}

async function requireProfile(): Promise<{ userId: string; profile: ProfileRow }> {
  const me = await currentProfile();
  if (!me) throw new Error("Please sign in to continue.");
  return me;
}

async function requireAdminProfile(): Promise<{ userId: string; profile: ProfileRow }> {
  const me = await requireProfile();
  if (!me.profile.is_admin) {
    throw new Error("Admin access required. This account does not have administrator permission.");
  }
  return me;
}

function toCustomer(p: ProfileRow): SessionCustomer {
  return { id: num(p.id), fullName: p.full_name, email: p.email, phone: p.phone };
}

function toAdmin(p: ProfileRow): AdminSession {
  return { id: num(p.id), fullName: p.full_name, email: p.email, phone: p.phone, isAdmin: p.is_admin };
}

async function ensureProfileRow(userId: string, fullName: string, email: string, phone: string) {
  // The setup SQL installs an auth.users → profiles trigger; this upsert
  // covers projects where the trigger has not run yet.
  await supabase
    .from("profiles")
    .upsert(
      { id: userId, full_name: fullName, email, phone },
      { onConflict: "id", ignoreDuplicates: true },
    );
}

function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return base || `item-${Date.now().toString(36)}`;
}

// ------------------------------------------------------------ orders

function shapeOrder(row: OrderRow, items: OrderItemRow[]): Order {
  return {
    id: num(row.id),
    orderNumber: row.order_number,
    customerName: row.customer_name,
    email: row.email,
    phone: row.phone,
    street: row.street,
    city: row.city,
    postalCode: row.postal_code,
    instructions: row.instructions,
    subtotal: row.subtotal,
    discount: row.discount,
    couponCode: row.coupon_code,
    deliveryFee: row.delivery_fee,
    total: row.total,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    status: row.status,
    dispatchedAt: row.dispatched_at ?? null,
    deliveredAt: row.delivered_at ?? null,
    etaMinDays: row.eta_min_days ?? null,
    etaMaxDays: row.eta_max_days ?? null,
    trackingMessage: row.tracking_message ?? "",
    supabaseSaved: true,
    supabaseNote: "This order is saved in your Supabase project.",
    createdAt: row.created_at,
    items: items
      .filter((i) => i.order_id === row.id)
      .map((i) => ({
        productId: num(i.product_id),
        productSlug: i.product_slug ?? "",
        productName: i.product_name,
        imageKey: i.image_key,
        unitPrice: i.unit_price,
        quantity: i.quantity,
      })),
  };
}

// Attach each item's catalogue slug (Meta Pixel content ID). The
// numeric UI ids are session-registry numbers, so they must never be
// used as advertising content IDs.
async function withProductSlugs(items: OrderItemRow[]): Promise<OrderItemRow[]> {
  const ids = [...new Set(items.map((i) => i.product_id))];
  if (ids.length === 0) return items;
  const { data } = await supabase
    .from("products")
    .select("id, slug")
    .in("id", ids);
  const slugById = new Map(
    ((data ?? []) as Array<{ id: string; slug: string }>).map((p) => [
      p.id,
      p.slug,
    ]),
  );
  return items.map((i) => ({
    ...i,
    product_slug: i.product_slug ?? slugById.get(i.product_id) ?? "",
  }));
}

async function loadOrdersWithItems(filter?: { customerId?: string }): Promise<Order[]> {
  let query = supabase.from("orders").select("*").order("created_at", { ascending: false });
  if (filter?.customerId) query = query.eq("customer_id", filter.customerId);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as OrderRow[];
  if (rows.length === 0) return [];
  const { data: itemData } = await supabase
    .from("order_items")
    .select("*")
    .in("order_id", rows.map((r) => r.id));
  const items = await withProductSlugs((itemData ?? []) as OrderItemRow[]);
  return rows.map((r) => shapeOrder(r, items));
}

// Last order placed in this browser session — lets the confirmation page
// render even when a guest order cannot be re-read under RLS yet.
const LAST_ORDER_KEY = "yjh-last-order";
function rememberOrder(order: Order) {
  try {
    sessionStorage.setItem(LAST_ORDER_KEY, JSON.stringify(order));
  } catch { /* private mode */ }
}
function recallOrder(orderNumber: string): Order | null {
  try {
    const raw = sessionStorage.getItem(LAST_ORDER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Order;
    return parsed.orderNumber === orderNumber ? parsed : null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------ coupons

interface CouponRow {
  id: string;
  code: string;
  description: string;
  discount_type: string;
  discount_value: number;
  min_subtotal: number;
  is_active: boolean;
  // Added by the updated setup SQL; optional so coupons still load
  // before it has been re-run.
  expires_at?: string | null;
  first_order_only?: boolean | null;
  usage_limit?: number | null;
}

function couponErrorMessage(message: string): string | null {
  if (message.includes("COUPON_EXPIRED")) return "This coupon has expired.";
  if (message.includes("COUPON_FULLY_USED")) return "This coupon has already been fully used.";
  if (message.includes("COUPON_FIRST_ORDER_ONLY")) return "This coupon is for a first order only.";
  if (message.includes("COUPON_INVALID")) return "That coupon code is not valid.";
  const min = message.match(/COUPON_MIN_SUBTOTAL:(\d+)/);
  if (min) return `This coupon needs a subtotal of at least Rs. ${Number(min[1]).toLocaleString("en-PK")}.`;
  return null;
}

async function couponDiscount(
  code: string,
  subtotal: number,
  who?: { email?: string },
): Promise<{ discount: number; coupon: CouponRow }> {
  const { data, error } = await supabase
    .from("coupons")
    .select("*")
    .eq("code", code.trim().toUpperCase())
    .maybeSingle();
  if (error) throw new Error("Coupons are unavailable until the Supabase setup SQL has been run.");
  const coupon = data as CouponRow | null;
  if (!coupon || !coupon.is_active) throw new Error("That coupon code is not valid.");
  if (coupon.expires_at && new Date(coupon.expires_at).getTime() <= Date.now()) {
    throw new Error("This coupon has expired.");
  }
  // Full rule check (usage limit + first-order-only need order history
  // guests cannot read under RLS) through validate_coupon when the
  // updated setup SQL is installed. place_order re-checks atomically.
  const me = await currentProfile().catch(() => null);
  const rpc = await supabase.rpc("validate_coupon", {
    p_code: coupon.code,
    p_subtotal: subtotal,
    p_customer_id: me?.userId ?? null,
    p_email: who?.email ?? me?.profile.email ?? "",
  });
  if (!rpc.error && rpc.data) {
    const result = rpc.data as { discount?: number };
    if (typeof result.discount === "number") {
      return { discount: result.discount, coupon };
    }
  } else if (rpc.error) {
    const friendly = couponErrorMessage(rpc.error.message ?? "");
    if (friendly) throw new Error(friendly);
    // Function not installed yet: fall through to the local checks.
  }
  if (subtotal < coupon.min_subtotal) {
    throw new Error(`This coupon needs a subtotal of at least Rs. ${coupon.min_subtotal.toLocaleString("en-PK")}.`);
  }
  const discount =
    coupon.discount_type === "percent"
      ? Math.floor((subtotal * coupon.discount_value) / 100)
      : Math.min(Math.floor(coupon.discount_value), subtotal);
  return { discount, coupon };
}

// ------------------------------------------------------------ contact outbox
// Contact messages live in public.contact_messages once setup.sql has
// run. Before that, messages are kept in this browser's outbox so the
// form never silently loses a message.

const OUTBOX_KEY = "yjh-contact-outbox";
interface OutboxMessage extends InboxMessage { _local: true }
function readOutbox(): OutboxMessage[] {
  try {
    return JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? "[]") as OutboxMessage[];
  } catch {
    return [];
  }
}
function pushOutbox(m: Omit<InboxMessage, "id" | "createdAt">) {
  const list = readOutbox();
  list.unshift({ ...m, id: localNum(), createdAt: new Date().toISOString(), _local: true });
  localStorage.setItem(OUTBOX_KEY, JSON.stringify(list.slice(0, 50)));
}

// ============================================================ public API


interface StoryRow {
  id: string;
  title: string;
  caption: string;
  media_type: string;
  media_key: string;
  media_url: string;
  link_type: string;
  link_slug: string;
  is_published: boolean;
  sort_order: number;
  created_at: string;
}

function storyBlobKeyFromUrl(url: string): string | null {
  const marker = "/story-media/";
  const i = url.indexOf(marker);
  return i >= 0 ? decodeURIComponent(url.slice(i + marker.length)) : null;
}

async function shapeStory(row: StoryRow): Promise<Story> {
  let linkLabel = "";
  if (row.link_type === "product" && row.link_slug) {
    const catalog = await loadCatalog(true).catch(() => null);
    linkLabel = catalog?.products.find((pr) => pr.slug === row.link_slug)?.name ?? row.link_slug;
  } else if (row.link_type === "category" && row.link_slug) {
    const catalog = await loadCatalog(true).catch(() => null);
    linkLabel = catalog?.categories.find((c) => c.slug === row.link_slug)?.name ?? row.link_slug;
  }
  return {
    id: num(row.id),
    title: row.title,
    caption: row.caption ?? "",
    mediaType: row.media_type === "video" ? "video" : "image",
    mediaKey: row.media_key ?? "",
    mediaUrl: row.media_url ?? "",
    mediaBlobKey: storyBlobKeyFromUrl(row.media_url ?? ""),
    linkType: (["product", "category"].includes(row.link_type) ? row.link_type : "none") as Story["linkType"],
    linkSlug: row.link_slug ?? "",
    linkLabel,
    isPublished: row.is_published,
    sortOrder: row.sort_order ?? 0,
    createdAt: row.created_at,
  };
}

// View counts live in the admin-only story_views table. Returns a map
// of story UUID -> count; empty when the table does not exist yet
// (updated setup.sql not re-run), so the Stories manager still loads
// and simply shows 0 until the owner re-runs the SQL.
async function loadStoryViewCounts(): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const { data, error } = await supabase
    .from("story_views")
    .select("story_id, view_count");
  if (error || !data) return counts;
  for (const r of data as Array<{ story_id: string; view_count: number }>) {
    counts.set(r.story_id, Number(r.view_count) || 0);
  }
  return counts;
}

async function shapeAdminStory(
  row: StoryRow,
  counts: Map<string, number>,
): Promise<AdminStory> {
  return { ...(await shapeStory(row)), viewCount: counts.get(row.id) ?? 0 };
}

// ------------------------------------------------------------ AI store assistant
// The floating chat does both jobs: answers customer questions
// (products, prices, delivery, Cash on Delivery / advance payment,
// coupons) and suggests matching pieces. When the optional
// `store-assistant` Edge Function is deployed with a GEMINI_API_KEY
// secret, a real AI model answers, grounded in the live catalogue it
// re-reads server-side. Until then (or if it is unreachable) the
// grounded assistant below answers from the same live catalogue,
// settings and coupons — it never invents a price, stock count or
// policy, and replies in English or Roman Urdu to match the customer.

interface AssistantCoupon {
  code: string;
  discountType: "percent" | "fixed";
  discountValue: number;
  minSubtotal: number;
  firstOrderOnly: boolean;
}

function assistantIsRomanUrdu(text: string): boolean {
  if (/[\u0600-\u06FF]/.test(text)) return true;
  return /\b(kitne|kitna|kya|hai|hain|chahiye|dikhayein|dikhao|andar|mein|bataein|batao|kaun|kaisa|milega|milegi|hogi|hoga|karein|kar dein|pooch|wala|wali|sasta|sasti|mehenga|angothi|jhumka|choori|payal|haar|tohfa|rabta|wapas|toota|kala)\b/i.test(
    text,
  );
}

function assistantBudget(text: string): number | null {
  const kMatch = text.match(/(\d+(?:\.\d+)?)\s*k\b/i);
  if (kMatch) return Math.round(Number(kMatch[1]) * 1000);
  const nums = [...text.matchAll(/(\d{1,3}(?:,\d{3})+|\d{3,6})/g)].map((m) =>
    Number(m[1].replace(/,/g, "")),
  );
  const plausible = nums.filter((n) => n >= 300 && n <= 1_000_000);
  return plausible.length ? Math.max(...plausible) : null;
}

const ASSISTANT_CATEGORIES: Array<{ slug: string; words: RegExp }> = [
  { slug: "rings", words: /\b(ring|rings|angothi|anguthi)\b/i },
  { slug: "earrings", words: /\b(earring|earrings|jhumka|jhumke|bali|baliyan)\b/i },
  { slug: "necklaces", words: /\b(necklace|necklaces|haar|chain|pendant)\b/i },
  { slug: "bangles", words: /\b(bangle|bangles|choori|chooriyan|kara)\b/i },
  { slug: "bracelets", words: /\b(bracelet|bracelets)\b/i },
  { slug: "anklets", words: /\b(anklet|anklets|payal|pazeb)\b/i },
  { slug: "jewellery-sets", words: /\b(set|sets|bridal|dulhan)\b/i },
];

async function localStoreAssistant(
  message: string,
): Promise<{ reply: string; products: Product[] }> {
  const [catalog, settings] = await Promise.all([loadCatalog(), loadSettings()]);
  const published = catalog.products
    .filter((p) => p.is_published)
    .map((p) => shapeProduct(catalog, p));
  const inStock = published.filter((p) => p.unlimitedOrders || p.stock > 0);
  const urdu = assistantIsRomanUrdu(message);
  const text = message.toLowerCase();
  const fee = Number(settings["delivery_fee"] ?? "250") || 0;
  const freeAbove = Number(settings["free_delivery_above"] ?? "5000") || 0;
  const rs = (n: number) => `Rs. ${n.toLocaleString("en-PK")}`;
  const parts: string[] = [];

  const wantsDelivery =
    /\b(delivery|shipping|charges|dispatch|pohch|kitne din|kab milega|kab milegi|deliver)\b/.test(text);
  const wantsPayment =
    /\b(cod|cash on delivery|payment|advance|card|online pay|pay kar|paisay|paise)\b/.test(text);
  const wantsCoupon = /\b(coupon|discount|offer|promo|code)\b/.test(text);
  const wantsReturns =
    /\b(return|exchange|damaged|toota|tooti|refund|wapas|kharab)\b/.test(text);
  const wantsCare = /\b(care|tarnish|kala|perfume|pani|saaf)\b/.test(text);
  const wantsGift = /\b(gift|tohfa|packaging|box|surprise)\b/.test(text);
  const wantsTrack = /\b(track|mera order|order kahan|order status)\b/.test(text);
  const wantsAccount =
    /\b(account|login|sign in|sign up|register|order kaise|order kese|order karna|how to order|place an order|guest)\b/.test(
      text,
    );
  const wantsGold = /\b(real gold|asli sona|sona hai|gold hai|pure gold)\b/.test(text);
  const wantsContact = /\b(contact|phone|whatsapp|email|rabta|number)\b/.test(text);

  if (wantsDelivery) {
    parts.push(
      urdu
        ? `Delivery charges flat ${rs(fee)} hain, aur ${rs(freeAbove)} se zyada ke orders par delivery bilkul free hai. Order 1–2 working days mein dispatch hota hai aur aam tor par 2–4 working days mein poore Pakistan mein pohch jata hai.`
        : `Delivery is a flat ${rs(fee)}, and complimentary on orders over ${rs(freeAbove)}. Orders dispatch within 1–2 working days and typically arrive in 2–4 working days nationwide.`,
    );
  }
  if (wantsPayment) {
    const advanceCount = published.filter((p) => p.paymentOption === "advance").length;
    parts.push(
      urdu
        ? `Zyada tar pieces par Cash on Delivery hai — payment order milne par cash mein dein.${advanceCount > 0 ? " Kuch pieces Advance Payment par hain (product page par saaf likha hota hai): un ki payment dispatch se pehle hoti hai, aur agar bag mein aik bhi advance piece ho to poora order advance-payment banta hai." : ""} Online card payment abhi connect nahi hui.`
        : `Most pieces are Cash on Delivery — you pay in cash when your order arrives.${advanceCount > 0 ? " Some pieces are marked Advance Payment on their product page: those are paid first, before dispatch, and if your bag contains any advance piece the whole order is advance payment." : ""} Online card payment is not connected yet.`,
    );
  }
  if (wantsCoupon) {
    let coupons: AssistantCoupon[] = [];
    try {
      const rpc = await supabase.rpc("list_active_coupons");
      const data =
        !rpc.error && Array.isArray(rpc.data)
          ? rpc.data
          : (await supabase.from("coupons").select("*").eq("is_active", true)).data;
      coupons = ((data ?? []) as CouponRow[])
        .filter((c) => !c.expires_at || new Date(c.expires_at).getTime() > Date.now())
        .map((c) => ({
          code: c.code,
          discountType: c.discount_type === "fixed" ? "fixed" : "percent",
          discountValue: Number(c.discount_value),
          minSubtotal: c.min_subtotal,
          firstOrderOnly: Boolean(c.first_order_only),
        }));
    } catch {
      coupons = [];
    }
    if (coupons.length) {
      const list = coupons
        .map(
          (c) =>
            `${c.code} (${c.discountType === "percent" ? `${c.discountValue}% off` : `${rs(c.discountValue)} off`}${c.minSubtotal > 0 ? `, ${rs(c.minSubtotal)} se zyada ke order par` : ""}${c.firstOrderOnly ? ", first order only" : ""})`,
        )
        .join("; ");
      parts.push(
        urdu
          ? `Abhi ye offers chal rahe hain: ${list}. Code bag ya checkout par likhein, discount order se pehle lag jayega.`
          : `Current offers: ${list}. Enter the code in your bag or at checkout and the discount applies before you place the order.`,
      );
    } else {
      parts.push(
        urdu
          ? "Abhi koi coupon active nahi hai. Jab offer aayega to bag aur checkout page par nazar aa jayega."
          : "No coupon is active right now. When an offer runs, it appears on the bag and checkout pages.",
      );
    }
  }
  if (wantsReturns) {
    parts.push(
      urdu
        ? "Agar piece damaged pohche to delivery ke 48 ghanton ke andar photo ke saath bata dein — hum piece replace kar dein ge ya refund, jo aap chahein."
        : "If a piece arrives damaged, tell us within 48 hours of delivery with a photo and we will replace it or refund you — whichever you prefer.",
    );
  }
  if (wantsCare) {
    parts.push(
      urdu
        ? "Pieces ko khushk rakhein, perfume aur pani se bachayein, aur saath mile pouch mein store karein — anti-tarnish finish apni chamak barqarar rakhegi."
        : "Keep pieces dry and away from perfume and water, and store them in the pouch provided — the anti-tarnish finish keeps its glow.",
    );
  }
  if (wantsGift) {
    parts.push(
      urdu
        ? "Har order gift-ready box aur care pouch ke saath aata hai, bina kisi extra charge ke. Surprise hai to checkout par delivery instructions mein likh dein."
        : "Every order arrives in a gift-ready box with a care pouch at no extra charge. Add delivery instructions at checkout if it is a surprise.",
    );
  }
  if (wantsTrack) {
    parts.push(
      urdu
        ? "Apna order track karne ke liye Track My Order page par order number aur checkout wala email ya phone likhein — wahan Pending se Delivered tak ki halat nazar aayegi."
        : "Use Track My Order with your order number plus the email or phone used at checkout to see your order from Pending to Delivered.",
    );
  }
  if (wantsAccount) {
    parts.push(
      urdu
        ? "Order karne ke liye YOUR JEWEL HOUSE ka account chahiye. Bag mein pieces daal lein, checkout par apna account bana lein ya sign in kar lein — bag save rehta hai. Aik dafa account ban jaye to aap is device par signed in rehte hain, dobara login nahi karna parta."
        : "Placing an order needs a YOUR JEWEL HOUSE account. Fill your bag as a guest, then at checkout create your account or sign in — your bag stays saved. Once your account is made you stay signed in on this device, so you will not be asked to sign in again.",
    );
  }
  if (wantsGold) {
    parts.push(
      urdu
        ? "Nahi, hamari jewellery premium artificial hai — gold-plated alloy anti-tarnish finish ke saath, jo fine jewellery jaisi lagti hai honest price par. Har product page par exact material likha hota hai."
        : "No — our jewellery is premium artificial: gold-plated alloy with an anti-tarnish finish, made to look like fine jewellery at an honest price. Every product page states the exact material.",
    );
  }
  if (wantsContact) {
    const email = settings["contact_email"] || "";
    const phone = settings["contact_phone"] || "";
    const bits = [
      email ? `email ${email}` : "",
      phone && phone !== "+92 300 123 4567" ? `phone/WhatsApp ${phone}` : "",
    ].filter(Boolean);
    parts.push(
      urdu
        ? bits.length
          ? `Aap hum se ${bits.join(" ya ")} par rabta kar sakte hain, ya Contact page se message bhej dein — hum aik working day mein jawab dete hain.`
          : "Contact page se message bhej dein — hum aik working day mein jawab dete hain."
        : bits.length
          ? `You can reach us at ${bits.join(" or ")}, or message us from the Contact page — we reply within one working day.`
          : "Message us from the Contact page — we reply within one working day.",
    );
  }

  // Product suggestions: category, budget, best sellers, sale, or a
  // general "suggest / dikhayein" ask.
  const category = ASSISTANT_CATEGORIES.find((c) => c.words.test(text));
  const budget = assistantBudget(message);
  const wantsBest = /\b(best|popular|bestseller|best seller|top)\b/.test(text);
  const wantsSale = /\b(sale|discount wale|saste|sasta|cheap|kam price)\b/.test(text);
  const wantsSuggest =
    /\b(suggest|recommend|dikhayein|dikhao|show|chahiye|lena hai|buy|kharid)\b/.test(text);
  const nameHit = inStock.filter((p) =>
    p.name
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .some((w) => w.length > 3 && text.includes(w)),
  );
  const wantsProducts = Boolean(
    category || budget || wantsBest || wantsSale || wantsSuggest || nameHit.length,
  );

  let suggested: Product[] = [];
  if (wantsProducts) {
    let pool = inStock;
    if (category) pool = pool.filter((p) => p.categorySlug === category.slug);
    if (budget) pool = pool.filter((p) => (p.salePrice ?? p.price) <= budget);
    if (wantsSale) {
      const onSale = pool.filter((p) => p.salePrice != null);
      if (onSale.length) pool = onSale;
    }
    if (nameHit.length && !category && !budget) pool = nameHit;
    const price = (p: Product) => p.salePrice ?? p.price;
    pool = [...pool].sort((a, b) => {
      if (wantsBest) {
        return (
          Number(b.isBestseller) - Number(a.isBestseller) ||
          b.ratingCount - a.ratingCount ||
          price(a) - price(b)
        );
      }
      return (
        Number(b.isBestseller) - Number(a.isBestseller) || price(a) - price(b)
      );
    });
    suggested = pool.slice(0, 4);
    if (suggested.length) {
      const names = suggested
        .map((p) => `${p.name} (${rs(price(p))})`)
        .join(", ");
      parts.push(
        urdu
          ? `Aap ke liye ye pieces suggest karti hoon: ${names}. Neeche in ki photos aur prices hain — View par details dekhein ya seedha Add to Bag karein.`
          : `Here are pieces I suggest for you: ${names}. Their photos and prices are below — tap View for details or Add to Bag.`,
      );
    } else {
      parts.push(
        urdu
          ? "Is budget/category mein abhi koi piece in stock nahi hai. Thoda budget barha kar ya doosri category bata kar poochein, main qareebi options dikha dungi."
          : "Nothing in stock matches that budget/category right now. Try a slightly higher budget or another category and I will show the closest options.",
      );
    }
  }

  if (!parts.length) {
    parts.push(
      urdu
        ? "Main products, prices, delivery, Cash on Delivery aur coupons ke sawalon mein madad kar sakti hoon, aur pieces bhi suggest kar sakti hoon. Misal: “Rs. 2,000 ke andar ring suggest karein” ya “delivery charges kitne hain?”"
        : "I can help with products, prices, delivery, Cash on Delivery and coupons — and suggest pieces too. Try “suggest a ring under Rs. 2,000” or “what are the delivery charges?”",
    );
  }

  return { reply: parts.join("\n\n"), products: suggested };
}

export const api = {
  // ---------------------------------------------------------- catalogue

  async getStorefront(_args?: Record<string, never>): Promise<ApiResponses["getStorefront"]> {
    const [catalog, settings] = await Promise.all([loadCatalog(), loadSettings()]);
    const published = catalog.products.filter((p) => p.is_published);
    const counts = new Map<string, number>();
    for (const p of published) counts.set(p.category_id, (counts.get(p.category_id) ?? 0) + 1);
    const shaped = published.map((p) => shapeProduct(catalog, p));
    const bySlug = new Map(shaped.map((p) => [p.slug, p]));
    const pick = (rows: ProductRow[]) =>
      rows.map((r) => bySlug.get(r.slug)).filter((p): p is Product => Boolean(p));
    const inStockFirst = (rows: ProductRow[]) =>
      [...rows].sort(
        (a, b) =>
          Number(Boolean(b.unlimited_orders) || b.stock > 0) -
          Number(Boolean(a.unlimited_orders) || a.stock > 0),
      );
    const newest = inStockFirst(
      [...published].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      ),
    );
    return {
      settings,
      categories: catalog.categories.map((c): StorefrontCategory => ({
        slug: c.slug,
        name: c.name,
        description: c.description,
        imageKey: c.image_key,
        productCount: counts.get(c.id) ?? 0,
      })),
      featured: pick(inStockFirst(published.filter((p) => p.is_featured))).slice(0, 4),
      newArrivals: pick(newest.slice(0, 8)),
      bestSellers: pick(inStockFirst(published.filter((p) => p.is_bestseller))).slice(0, 8),
    };
  },

  async listProducts(args: {
    category?: string;
    search?: string;
    maxPrice?: number;
    inStockOnly?: boolean;
    sort?: "newest" | "price-asc" | "price-desc" | "popular";
    limit?: number;
  }): Promise<ApiResponses["listProducts"]> {
    const catalog = await loadCatalog();
    const published = catalog.products.filter((p) => p.is_published);
    const ceiling = published.reduce((m, r) => Math.max(m, r.sale_price ?? r.price), 0);
    let shaped = published.map((p) => shapeProduct(catalog, p));
    if (args.category) shaped = shaped.filter((p) => p.categorySlug === args.category);
    let relevance = new Map<number, number>();
    if (args.search) {
      const q = args.search.trim().toLowerCase();
      const words = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
      const singular = (w: string) => (w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.replace(/s$/, ""));
      const qWords = words(q).map(singular);
      const score = (prod: Product) => {
        const nameWords = words(prod.name).map(singular);
        const catWords = words(prod.categoryName).map(singular);
        let sc = 0;
        for (const qw of qWords) {
          if (nameWords.includes(qw)) sc += 60;
          else if (nameWords.some((w) => w.startsWith(qw))) sc += 30;
          if (catWords.includes(qw)) sc += 50;
        }
        if (sc === 0 && prod.description.toLowerCase().includes(q)) sc = 5;
        return sc;
      };
      relevance = new Map(shaped.map((prod) => [prod.id, score(prod)]));
      const hasStrong = [...relevance.values()].some((v) => v >= 30);
      shaped = shaped.filter((prod) => {
        const v = relevance.get(prod.id) ?? 0;
        return hasStrong ? v >= 30 : v > 0;
      });
    }
    if (args.maxPrice != null) shaped = shaped.filter((p) => (p.salePrice ?? p.price) <= args.maxPrice!);
    if (args.inStockOnly)
      shaped = shaped.filter((p) => p.unlimitedOrders || p.stock > 0);
    const effective = (p: Product) => p.salePrice ?? p.price;
    switch (args.sort) {
      case "price-asc":
        shaped.sort((a, b) => effective(a) - effective(b));
        break;
      case "price-desc":
        shaped.sort((a, b) => effective(b) - effective(a));
        break;
      case "popular":
        shaped.sort((a, b) => b.ratingCount - a.ratingCount || b.ratingAvg - a.ratingAvg);
        break;
      default:
        shaped.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    shaped.sort((a, b) => {
      const rel = (relevance.get(b.id) ?? 0) - (relevance.get(a.id) ?? 0);
      if (rel !== 0) return rel;
      return (
        Number(b.unlimitedOrders || b.stock > 0) -
        Number(a.unlimitedOrders || a.stock > 0)
      );
    });
    return { products: shaped.slice(0, args.limit ?? 24), priceCeiling: ceiling };
  },

  async getProduct(args: { slug: string }): Promise<ApiResponses["getProduct"]> {
    const catalog = await loadCatalog();
    const cached = catalog.products.find((p) => p.slug === args.slug && p.is_published);
    if (!cached) throw new Error("Product not found.");
    // The quantity cap on this page must use LIVE stock, not the
    // session-cached catalogue snapshot.
    const fresh = catalog.fromSeed
      ? null
      : await freshProductRows([cached.id]);
    const row = fresh?.get(cached.id) ?? cached;
    if (!row.is_published) throw new Error("Product not found.");
    const product = shapeProduct(catalog, row);
    const reviews: Review[] = catalog.reviews
      .filter((r) => r.product_id === row.id)
      .map((r) => ({
        id: num(r.id),
        authorName: r.author_name,
        rating: r.rating,
        title: r.title,
        body: r.body,
        createdAt: r.created_at,
      }));
    const related = catalog.products
      .filter((p) => p.category_id === row.category_id && p.id !== row.id && p.is_published)
      .sort(
        (a, b) =>
          Number(Boolean(b.unlimited_orders) || b.stock > 0) -
          Number(Boolean(a.unlimited_orders) || a.stock > 0),
      )
      .slice(0, 4)
      .map((p) => shapeProduct(catalog, p));
    return { product, reviews, related };
  },

  async getProductsByIds(args: { ids: number[] }): Promise<ApiResponses["getProductsByIds"]> {
    if (args.ids.length === 0) return { products: [] };
    const catalog = await loadCatalog();
    const wanted = new Set(args.ids);
    const cachedRows = catalog.products.filter(
      (p) => p.is_published && wanted.has(num(p.id)),
    );
    // Cart and checkout limits must use LIVE stock: re-read these
    // products now instead of trusting the session catalogue cache.
    const fresh = catalog.fromSeed
      ? null
      : await freshProductRows(cachedRows.map((p) => p.id));
    return {
      products: cachedRows
        .map((p) => fresh?.get(p.id) ?? p)
        .filter((p) => p.is_published)
        .map((p) => shapeProduct(catalog, p)),
    };
  },

  // ---------------------------------------------------------- accounts

  async register(args: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
  }): Promise<ApiResponses["register"]> {
    const { data, error } = await supabase.auth.signUp({
      email: args.email,
      password: args.password,
      options: { data: { full_name: args.fullName, phone: args.phone } },
    });
    if (error) throw new Error(error.message);
    let session = data.session;
    if (!session) {
      const signIn = await supabase.auth.signInWithPassword({
        email: args.email,
        password: args.password,
      });
      if (signIn.error || !signIn.data.session) {
        throw new Error(
          "Account created — please confirm your email from your inbox. The confirmation link signs you in, and you stay signed in on this device.",
        );
      }
      session = signIn.data.session;
    }
    const userId = session.user.id;
    await ensureProfileRow(userId, args.fullName, args.email, args.phone);
    const profile = await profileFor(userId);
    const customer: SessionCustomer = profile
      ? toCustomer(profile)
      : { id: num(userId), fullName: args.fullName, email: args.email, phone: args.phone };
    return { token: session.access_token, customer };
  },

  async login(args: { email: string; password: string }): Promise<ApiResponses["login"]> {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: args.email,
      password: args.password,
    });
    if (error || !data.session) throw new Error(error?.message ?? "Sign-in failed. Please try again.");
    const profile = await profileFor(data.session.user.id);
    const customer: SessionCustomer = profile
      ? toCustomer(profile)
      : {
          id: num(data.session.user.id),
          fullName: (data.session.user.user_metadata?.full_name as string) ?? "",
          email: args.email,
          phone: (data.session.user.user_metadata?.phone as string) ?? "",
        };
    return { token: data.session.access_token, customer };
  },

  async logout(_args: { token: string }): Promise<{ ok: true }> {
    await supabase.auth.signOut();
    return { ok: true as const };
  },

  async getSession(_args: { token?: string }): Promise<ApiResponses["getSession"]> {
    const me = await currentProfile();
    return { customer: me ? toCustomer(me.profile) : null };
  },

  async updateProfile(args: {
    token: string;
    fullName: string;
    phone: string;
  }): Promise<ApiResponses["updateProfile"]> {
    const me = await requireProfile();
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: args.fullName, phone: args.phone })
      .eq("id", me.userId);
    if (error) throw new Error(error.message);
    return { customer: toCustomer({ ...me.profile, full_name: args.fullName, phone: args.phone }) };
  },

  async changePassword(args: {
    token: string;
    currentPassword: string;
    newPassword: string;
  }): Promise<{ ok: true }> {
    const me = await requireProfile();
    const reauth = await supabase.auth.signInWithPassword({
      email: me.profile.email,
      password: args.currentPassword,
    });
    if (reauth.error) throw new Error("Your current password is incorrect.");
    const { error } = await supabase.auth.updateUser({ password: args.newPassword });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  },

  async requestPasswordReset(args: { email: string }): Promise<ApiResponses["requestPasswordReset"]> {
    const redirectTo =
      typeof window !== "undefined" ? `${window.location.origin}/reset-password` : undefined;
    const { error } = await supabase.auth.resetPasswordForEmail(args.email, { redirectTo });
    if (error) throw new Error(error.message);
    // Supabase emails a recovery link; there is no in-app token to return.
    return { resetToken: null };
  },

  async resetPassword(args: { resetToken: string; newPassword: string }): Promise<{ ok: true }> {
    // Reached from the Supabase recovery email link: detectSessionInUrl
    // turns the link into a session, and updateUser sets the new password.
    const user = await currentAuthUser();
    if (!user) {
      throw new Error(
        "This reset link has expired or was opened in a different browser. Please request a new one from the Forgot Password page.",
      );
    }
    const { error } = await supabase.auth.updateUser({ password: args.newPassword });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  },

  // ---------------------------------------------------------- addresses

  async listAddresses(_args: { token: string }): Promise<ApiResponses["listAddresses"]> {
    const me = await requireProfile();
    const { data, error } = await supabase
      .from("addresses")
      .select("*")
      .eq("user_id", me.userId)
      .order("is_default", { ascending: false });
    if (error) throw new Error(error.message);
    return {
      addresses: (data ?? []).map((a): Address => {
        const row = a as {
          id: string; label: string; full_name: string; phone: string; street: string;
          city: string; postal_code: string; instructions: string; is_default: boolean;
        };
        return {
          id: num(row.id),
          label: row.label,
          fullName: row.full_name,
          phone: row.phone,
          street: row.street,
          city: row.city,
          postalCode: row.postal_code,
          instructions: row.instructions,
          isDefault: row.is_default,
        };
      }),
    };
  },

  async addAddress(args: {
    token: string;
    label?: string;
    fullName: string;
    phone: string;
    street: string;
    city: string;
    postalCode?: string;
    instructions?: string;
    makeDefault?: boolean;
  }): Promise<ApiResponses["addAddress"]> {
    const me = await requireProfile();
    const { data: existing } = await supabase
      .from("addresses")
      .select("id")
      .eq("user_id", me.userId);
    const isDefault = Boolean(args.makeDefault) || (existing ?? []).length === 0;
    if (isDefault) {
      await supabase.from("addresses").update({ is_default: false }).eq("user_id", me.userId);
    }
    const { data, error } = await supabase
      .from("addresses")
      .insert({
        user_id: me.userId,
        label: args.label ?? "Home",
        full_name: args.fullName,
        phone: args.phone,
        street: args.street,
        city: args.city,
        postal_code: args.postalCode ?? "",
        instructions: args.instructions ?? "",
        is_default: isDefault,
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(error?.message ?? "Could not save the address.");
    return { id: num((data as { id: string }).id) };
  },

  async deleteAddress(args: { token: string; addressId: number }): Promise<{ ok: true }> {
    const me = await requireProfile();
    const { error } = await supabase
      .from("addresses")
      .delete()
      .eq("id", uuid(args.addressId))
      .eq("user_id", me.userId);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  },

  // ---------------------------------------------------------- wishlist

  async getWishlist(_args: { token: string }): Promise<ApiResponses["getWishlist"]> {
    const me = await requireProfile();
    const { data: wl } = await supabase
      .from("wishlists")
      .select("id")
      .eq("user_id", me.userId)
      .maybeSingle();
    const wishlistId = (wl as { id: string } | null)?.id;
    if (!wishlistId) return { products: [], productIds: [] };
    const { data: items } = await supabase
      .from("wishlist_items")
      .select("product_id")
      .eq("wishlist_id", wishlistId);
    const ids = ((items ?? []) as Array<{ product_id: string }>).map((i) => i.product_id);
    const catalog = await loadCatalog();
    return {
      products: catalog.products
        .filter((p) => ids.includes(p.id) && p.is_published)
        .map((p) => shapeProduct(catalog, p)),
      productIds: ids.map((id) => num(id)),
    };
  },

  async toggleWishlist(args: { token: string; productId: number }): Promise<ApiResponses["toggleWishlist"]> {
    const me = await requireProfile();
    const productUuid = uuid(args.productId);
    let { data: wl } = await supabase
      .from("wishlists")
      .select("id")
      .eq("user_id", me.userId)
      .maybeSingle();
    if (!wl) {
      const created = await supabase
        .from("wishlists")
        .insert({ user_id: me.userId })
        .select("id")
        .single();
      if (created.error || !created.data) {
        throw new Error(created.error?.message ?? "Could not open your wishlist.");
      }
      wl = created.data;
    }
    const wishlistId = (wl as { id: string }).id;
    const { data: existing } = await supabase
      .from("wishlist_items")
      .select("id")
      .eq("wishlist_id", wishlistId)
      .eq("product_id", productUuid)
      .maybeSingle();
    if (existing) {
      await supabase.from("wishlist_items").delete().eq("id", (existing as { id: string }).id);
      return { inWishlist: false };
    }
    const { error } = await supabase
      .from("wishlist_items")
      .insert({ wishlist_id: wishlistId, product_id: productUuid });
    if (error) throw new Error(error.message);
    return { inWishlist: true };
  },

  // ---------------------------------------------------------- checkout & orders

  async listActiveCoupons(_args: Record<string, never>): Promise<ApiResponses["listActiveCoupons"]> {
    void _args;
    // Prefer the RPC: it also hides coupons whose usage limit is
    // exhausted (order history guests cannot read under RLS).
    const rpc = await supabase.rpc("list_active_coupons");
    const data = !rpc.error && Array.isArray(rpc.data)
      ? rpc.data
      : (await supabase
          .from("coupons")
          .select("*")
          .eq("is_active", true)
          .order("created_at", { ascending: true })).data;
    return {
      coupons: ((data ?? []) as CouponRow[])
        .filter((c) => !c.expires_at || new Date(c.expires_at).getTime() > Date.now())
        .map((c) => ({
          code: c.code,
          description: c.description,
          discountType: (c.discount_type === "fixed" ? "fixed" : "percent") as "percent" | "fixed",
          discountValue: Number(c.discount_value),
          minSubtotal: c.min_subtotal,
          expiresAt: c.expires_at ?? null,
          firstOrderOnly: Boolean(c.first_order_only),
        })),
    };
  },


  async askStoreAssistant(args: {
    message: string;
    history?: Array<{ role: "user" | "assistant"; content: string }>;
  }): Promise<ApiResponses["askStoreAssistant"]> {
    // Real AI first: the optional store-assistant Edge Function (with a
    // GEMINI_API_KEY secret) answers from the live catalogue. If it is
    // not deployed or unreachable, the grounded local assistant answers
    // from the same live data — the chat never breaks.
    try {
      const invoke = supabase.functions.invoke("store-assistant", {
        body: { message: args.message, history: args.history ?? [] },
      });
      const timeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("assistant timeout")), 15000),
      );
      const { data, error } = await Promise.race([invoke, timeout]);
      if (!error && data && typeof data.reply === "string" && data.reply.trim()) {
        const slugs: string[] = Array.isArray(data.productSlugs)
          ? data.productSlugs.filter((x: unknown) => typeof x === "string")
          : [];
        const catalog = await loadCatalog();
        const bySlug = new Map(
          catalog.products
            .filter((p) => p.is_published)
            .map((p) => [p.slug, shapeProduct(catalog, p)] as const),
        );
        const products = slugs
          .map((slug) => bySlug.get(slug))
          .filter((p): p is Product => Boolean(p))
          .slice(0, 4);
        return { reply: data.reply.trim(), products };
      }
    } catch {
      // Fall through to the grounded local assistant.
    }
    return localStoreAssistant(args.message);
  },

  async validateCoupon(args: { code: string; subtotal: number; token?: string; email?: string }): Promise<ApiResponses["validateCoupon"]> {
    const { discount, coupon } = await couponDiscount(args.code, args.subtotal, { email: args.email });
    const settings = await loadSettings();
    return {
      code: coupon.code,
      description: coupon.description,
      discount,
      deliveryFee: deliveryFor(settings, args.subtotal - discount),
    };
  },

  async placeOrder(args: {
    token?: string;
    items: Array<{ productId: number; quantity: number }>;
    fullName: string;
    email: string;
    phone: string;
    street: string;
    city: string;
    postalCode?: string;
    instructions?: string;
    couponCode?: string;
    paymentMethod?: "cod" | "online" | "advance";
  }): Promise<ApiResponses["placeOrder"]> {
    if (args.paymentMethod === "online") {
      throw new Error(
        "Online payment is not connected yet. Please choose Cash on Delivery — we will announce online payment as soon as the payment provider is live.",
      );
    }
    const catalog = await loadCatalog();
    if (catalog.fromSeed) {
      throw new Error(
        "Checkout needs the Supabase tables first. Please run supabase/setup.sql once in the Supabase SQL Editor (see the Supabase Setup page), then try again.",
      );
    }
    // An order happens only after the customer has created their
    // account: no signed-in account, no order — refused here before
    // anything is checked or saved, and again inside Supabase's
    // place_order (which requires the signed-in account itself).
    const me = await currentProfile();
    if (!me) {
      throw new Error(
        "Please create your account or sign in to place an order.",
      );
    }
    // Merge duplicate lines for the same product before any stock
    // check, so two lines of 3 can never slip past a stock of 5.
    const mergedQty = new Map<number, number>();
    for (const i of args.items) {
      mergedQty.set(i.productId, (mergedQty.get(i.productId) ?? 0) + i.quantity);
    }
    const mergedItems = [...mergedQty.entries()].map(([productId, quantity]) => ({ productId, quantity }));

    // Re-read the ordered products from Supabase RIGHT NOW. The
    // cached catalogue snapshot the storefront renders from is never
    // trusted at checkout — this fresh read is what the order is
    // checked against before placement.
    const productIds = mergedItems.map((i) => uuid(i.productId));
    const { data: freshData, error: freshError } = await supabase
      .from("products")
      .select("*")
      .in("id", productIds);
    if (freshError) {
      throw new Error("We could not check the latest stock just now. Please try again.");
    }
    const freshById = new Map(((freshData ?? []) as ProductRow[]).map((r) => [r.id, r]));
    const lines: Array<{ row: ProductRow; quantity: number; unitPrice: number }> = [];
    let subtotal = 0;
    for (const item of mergedItems) {
      const row = freshById.get(uuid(item.productId));
      if (!row || !row.is_published) throw new Error("One of the items in your bag is no longer available.");
      if (!row.unlimited_orders && row.stock < item.quantity) {
        throw new Error(`Only ${row.stock} × ${row.name} left in stock. Please adjust your bag.`);
      }
      const unitPrice = row.sale_price ?? row.price;
      subtotal += unitPrice * item.quantity;
      lines.push({ row, quantity: item.quantity, unitPrice });
    }
    // Payment is the admin's per-product choice, derived from the
    // fresh product rows (never trusted from the client): any
    // advance-payment product makes the whole order advance payment.
    // place_order derives the same rule inside Supabase.
    const advanceRequired = lines.some((l) => l.row.payment_option === "advance");
    let discount = 0;
    let appliedCoupon: string | null = null;
    if (args.couponCode) {
      const result = await couponDiscount(args.couponCode, subtotal, { email: args.email });
      discount = result.discount;
      appliedCoupon = result.coupon.code;
    }
    const settings = await loadSettings();
    const deliveryFee = deliveryFor(settings, subtotal - discount);
    const total = subtotal - discount + deliveryFee;
    const orderNumber = `YJH-${Date.now().toString(36).toUpperCase()}`;
    const imageKeyFor = (row: ProductRow): string => {
      const first = catalog.images
        .filter((i) => i.product_id === row.id)
        .sort((a, b) => a.sort_order - b.sort_order)[0];
      return first ? first.image_url || first.image_key : "";
    };

    // Place the order through the atomic place_order function in
    // Supabase: it locks the product rows, re-checks every line
    // against the LIVE stock, decrements that stock and inserts the
    // order and its items in ONE transaction. If any line's quantity
    // exceeds the stock on hand it refuses and rolls everything back
    // — no order row, no items, no stock change. (The previous flow
    // inserted the order first and decremented stock afterwards
    // without ever checking the decrement's result; that is how an
    // order above stock could be saved in Supabase as PLACED.)
    const { data: rpcData, error: rpcError } = await supabase.rpc("place_order", {
      p_order_number: orderNumber,
      p_customer_id: me.userId,
      p_customer_name: args.fullName,
      p_email: args.email,
      p_phone: args.phone,
      p_street: args.street,
      p_city: args.city,
      p_postal_code: args.postalCode ?? "",
      p_instructions: args.instructions ?? "",
      p_coupon_code: appliedCoupon ?? "",
      p_discount: discount,
      p_delivery_fee: deliveryFee,
      p_items: lines.map((l) => ({
        slug: l.row.slug,
        quantity: l.quantity,
        image_key: imageKeyFor(l.row),
      })),
    });
    if (!rpcError && rpcData) {
      const result = rpcData as {
        order: OrderRow;
        items: Array<{
          product_id: string;
          product_name: string;
          image_key: string;
          unit_price: number;
          quantity: number;
        }>;
      };
      const slugByProductId = new Map(lines.map((l) => [l.row.id, l.row.slug]));
      const itemRows: OrderItemRow[] = result.items.map((i) => ({
        order_id: result.order.id,
        product_id: i.product_id,
        product_slug: slugByProductId.get(i.product_id) ?? "",
        product_name: i.product_name,
        image_key: i.image_key,
        unit_price: i.unit_price,
        quantity: i.quantity,
      }));
      invalidateCatalog();
      const shaped = shapeOrder(result.order, itemRows);
      rememberOrder(shaped);
      return { order: shaped };
    }
    const rpcMessage = rpcError?.message ?? "";
    if (rpcMessage.includes("ACCOUNT_REQUIRED")) {
      // Supabase itself refused: orders need the signed-in account.
      throw new Error(
        "Please create your account or sign in to place an order.",
      );
    }
    if (rpcMessage.includes("INSUFFICIENT_STOCK:")) {
      // Refused by Supabase itself — nothing was saved.
      const rest = rpcMessage.slice(rpcMessage.indexOf("INSUFFICIENT_STOCK:") + "INSUFFICIENT_STOCK:".length);
      const sep = rest.indexOf(":");
      const available = sep >= 0 ? Number(rest.slice(0, sep)) : NaN;
      const name = sep >= 0 ? rest.slice(sep + 1).trim() : "";
      throw new Error(
        `Only ${Number.isFinite(available) ? available : 0} × ${name || "that piece"} left in stock. Please adjust your bag.`,
      );
    }
    if (rpcMessage.includes("ITEM_UNAVAILABLE:")) {
      throw new Error("One of the items in your bag is no longer available.");
    }
    const couponFriendly = couponErrorMessage(rpcMessage);
    if (couponFriendly) throw new Error(couponFriendly);
    const functionMissing =
      rpcError?.code === "PGRST202" || rpcMessage.includes("Could not find the function");
    if (!functionMissing) {
      throw new Error(rpcMessage || "Could not save your order. Please try again.");
    }

    // Fallback, only while the updated setup SQL has not been re-run
    // in this project (place_order not installed yet): when
    // release_stock is available, RESERVE FIRST through
    // decrement_stock — checking every result — and insert the order
    // only once every line is reserved; a refused reservation
    // releases the lines already taken and refuses the order
    // outright. When it is not available, stock is left untouched
    // and the fresh live read above is the gate.
    // Reserving is only safe when it can be undone: probe
    // release_stock first (quantity 0 changes nothing). If it is
    // not installed either, stock is never touched in this fallback
    // — the fresh live read above has already refused any line
    // whose quantity exceeds the stock Supabase actually has.
    const relProbe = await supabase.rpc("release_stock", {
      p_slug: lines[0]?.row.slug ?? "",
      p_qty: 0,
    });
    const canReserve = !relProbe.error;
    const reserved: typeof lines = [];
    let failedLine: (typeof lines)[number] | null = null;
    if (canReserve) {
      for (const l of lines) {
        // Unlimited-orders products never reserve or deduct stock.
        if (l.row.unlimited_orders) continue;
        const r = await supabase.rpc("decrement_stock", { p_slug: l.row.slug, p_qty: l.quantity });
        if (!r.error && r.data === true) {
          reserved.push(l);
          continue;
        }
        failedLine = l;
        break;
      }
    }
    const releaseReserved = async () => {
      for (const l of reserved) {
        await supabase.rpc("release_stock", { p_slug: l.row.slug, p_qty: l.quantity });
      }
    };
    if (failedLine) {
      await releaseReserved();
      const { data: freshRow } = await supabase
        .from("products")
        .select("stock")
        .eq("id", failedLine.row.id)
        .maybeSingle();
      const available = (freshRow as { stock: number } | null)?.stock ?? failedLine.row.stock;
      throw new Error(`Only ${available} × ${failedLine.row.name} left in stock. Please adjust your bag.`);
    }
    const { data: inserted, error } = await supabase
      .from("orders")
      .insert({
        order_number: orderNumber,
        customer_id: me.userId,
        customer_name: args.fullName,
        email: args.email,
        phone: args.phone,
        street: args.street,
        city: args.city,
        postal_code: args.postalCode ?? "",
        instructions: args.instructions ?? "",
        subtotal,
        discount,
        coupon_code: appliedCoupon,
        delivery_fee: deliveryFee,
        total,
        payment_method: advanceRequired ? "advance" : "cod",
        payment_status: advanceRequired ? "advance_pending" : "pay_on_delivery",
        status: "placed",
      })
      .select("*")
      .single();
    if (error || !inserted) {
      await releaseReserved();
      throw new Error(error?.message ?? "Could not save your order. Please try again.");
    }
    const orderRow = inserted as OrderRow;
    const itemRows = lines.map((l) => ({
      order_id: orderRow.id,
      product_id: l.row.id,
      product_name: l.row.name,
      image_key: imageKeyFor(l.row),
      unit_price: l.unitPrice,
      quantity: l.quantity,
    }));
    const itemsInsert = await supabase.from("order_items").insert(itemRows);
    if (itemsInsert.error) {
      await supabase.from("orders").delete().eq("id", orderRow.id);
      await releaseReserved();
      throw new Error(`Your order could not be completed: ${itemsInsert.error.message}`);
    }
    invalidateCatalog();
    const slugByProductId = new Map(lines.map((l) => [l.row.id, l.row.slug]));
    const shaped = shapeOrder(
      orderRow,
      (itemRows as OrderItemRow[]).map((i) => ({
        ...i,
        product_slug: slugByProductId.get(i.product_id) ?? "",
      })),
    );
    rememberOrder(shaped);
    return { order: shaped };
  },

  async listMyOrders(_args: { token: string }): Promise<ApiResponses["listMyOrders"]> {
    const me = await requireProfile();
    return { orders: await loadOrdersWithItems({ customerId: me.userId }) };
  },

  async getOrderConfirmation(args: {
    orderNumber: string;
    token?: string;
  }): Promise<ApiResponses["getOrderConfirmation"]> {
    const { data } = await supabase
      .from("orders")
      .select("*")
      .eq("order_number", args.orderNumber)
      .maybeSingle();
    const row = data as OrderRow | null;
    if (!row) return { order: recallOrder(args.orderNumber) };
    const { data: itemData } = await supabase
      .from("order_items")
      .select("*")
      .eq("order_id", row.id);
    return {
      order: shapeOrder(
        row,
        await withProductSlugs((itemData ?? []) as OrderItemRow[]),
      ),
    };
  },

  async trackOrder(args: { orderNumber: string; contact: string }): Promise<ApiResponses["trackOrder"]> {
    const { data, error } = await supabase.rpc("track_order", {
      p_order_number: args.orderNumber.trim().toUpperCase(),
      p_contact: args.contact.trim(),
    });
    if (error) {
      if (error.code === "PGRST202" || (error.message ?? "").includes("Could not find the function")) {
        throw new Error(
          "Guest tracking needs the updated setup SQL run once in Supabase (see the Supabase Setup page), then it works without an account.",
        );
      }
      throw new Error(error.message);
    }
    if (!data) return { order: null };
    const result = data as { order: OrderRow; items: OrderItemRow[] };
    const itemRows = (result.items ?? []).map((i) => ({
      order_id: result.order.id,
      product_id: i.product_id,
      product_name: i.product_name,
      image_key: i.image_key,
      unit_price: i.unit_price,
      quantity: i.quantity,
    }));
    return {
      order: shapeOrder(result.order, await withProductSlugs(itemRows)),
    };
  },

  // ---------------------------------------------------------- reviews, newsletter, contact

  async addReview(args: {
    token: string;
    productId: number;
    rating: number;
    title?: string;
    body: string;
  }): Promise<ApiResponses["addReview"]> {
    const me = await requireProfile();
    const { data, error } = await supabase
      .from("reviews")
      .insert({
        product_id: uuid(args.productId),
        customer_id: me.userId,
        author_name: me.profile.full_name,
        rating: args.rating,
        title: args.title ?? "",
        body: args.body,
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(error?.message ?? "Could not save your review.");
    invalidateCatalog();
    return { id: num((data as { id: string }).id) };
  },

  async subscribeNewsletter(args: { email: string }): Promise<ApiResponses["subscribeNewsletter"]> {
    const email = args.email.toLowerCase();
    const { error } = await supabase
      .from("newsletter_subscribers")
      .insert({ email });
    if (!error) return { ok: true as const, already: false, supabaseSaved: true };
    if (error.code === "23505" || /duplicate|unique/i.test(error.message)) {
      return { ok: true as const, already: true, supabaseSaved: true };
    }
    return { ok: true as const, already: false, supabaseSaved: false };
  },

  async submitContactMessage(args: {
    name: string;
    email: string;
    subject?: string;
    message: string;
  }): Promise<{ ok: true }> {
    const { error } = await supabase.from("contact_messages").insert({
      name: args.name,
      email: args.email,
      subject: args.subject ?? "",
      message: args.message,
    });
    if (error) {
      // Table not created yet — keep the message in this browser's
      // outbox (visible in Admin → Inbox on this device) rather than
      // losing it, and never pretend it reached the database.
      pushOutbox({
        name: args.name,
        email: args.email,
        subject: args.subject ?? "",
        message: args.message,
      });
    }
    return { ok: true as const };
  },

  // ---------------------------------------------------------- Supabase status & sync

  async getSupabaseStatus(_args?: Record<string, never>): Promise<ApiResponses["getSupabaseStatus"]> {
    void _args;
    // Every probe is time-bounded and they run in parallel, so the
    // Admin Settings status can never sit on "checking…" forever.
    const timeoutMs = 12000;
    const withTimeout = async <T,>(promise: PromiseLike<T>, fallback: T): Promise<T> => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          Promise.resolve(promise),
          new Promise<T>((resolve) => {
            timer = setTimeout(() => resolve(fallback), timeoutMs);
          }),
        ]);
      } catch {
        return fallback;
      } finally {
        if (timer) clearTimeout(timer);
      }
    };
    const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string) ?? "";
    const authPromise = withTimeout(
      fetch(`${SUPABASE_URL}/auth/v1/health`, {
        headers: { apikey: anonKey },
        signal: AbortSignal.timeout(timeoutMs),
      }).then((res) => res.ok),
      false,
    );
    const tableNames = [...SUPABASE_TABLES, "contact_messages"];
    const tablesPromise = Promise.all(
      tableNames.map(async (name) => {
        const result = await withTimeout(
          supabase.from(name).select("*", { count: "exact", head: true }),
          { count: null, error: { message: "timeout" } } as { count: number | null; error: { message: string } | null },
        );
        return {
          name,
          exists: !result.error,
          rows: result.error ? null : (result.count ?? 0),
        };
      }),
    );
    // PostgREST's root document is not readable with the anon key,
    // so probe place_order with an empty item list: it raises
    // EMPTY_ORDER before writing anything (no order, no stock
    // change). A missing function reports PGRST202 instead.
    const placeOrderPromise = withTimeout(
      supabase
        .rpc("place_order", {
          p_order_number: "",
          p_customer_id: null,
          p_customer_name: "",
          p_email: "",
          p_phone: "",
          p_street: "",
          p_city: "",
          p_postal_code: "",
          p_instructions: "",
          p_coupon_code: "",
          p_discount: 0,
          p_delivery_fee: 0,
          p_items: [],
        })
        .then(({ error }) => {
          if (!error) return true;
          if (error.message.includes("EMPTY_ORDER")) return true;
          if (error.code === "PGRST202") return false;
          return true;
        }),
      false,
    );
    const [authReachable, tables, placeOrderReady] = await Promise.all([
      authPromise,
      tablesPromise,
      placeOrderPromise,
    ]);
    const schemaReady = tables.every((t) => t.exists);
    const missing = tables.filter((t) => !t.exists).map((t) => t.name);
    return {
      projectUrl: SUPABASE_URL,
      projectRef: SUPABASE_PROJECT_REF,
      reachable: authReachable || tables.some((t) => t.exists),
      authReachable,
      schemaReady,
      placeOrderReady,
      tables,
      message: !authReachable && !tables.some((t) => t.exists)
        ? "The Supabase project could not be reached from the store right now."
        : !schemaReady
          ? `Connected to the project, but ${missing.length} table${missing.length === 1 ? " is" : "s are"} not created yet (${missing.join(", ")}). Run the one-time setup SQL below in the Supabase SQL Editor to finish the connection.`
          : !placeOrderReady
            ? "Connected — all Supabase tables are live. One update is still outstanding: the atomic place_order function is not installed yet, so re-run the updated setup SQL once in the Supabase SQL Editor — that is what makes Supabase itself refuse any order whose quantity exceeds the stock on hand."
            : "Connected — all Supabase tables are live and the store syncs to them. Orders are placed through the atomic place_order function, so an order can never exceed the stock in Supabase.",
    };
  },

  async getSupabaseSetupSql(_args?: Record<string, never>): Promise<ApiResponses["getSupabaseSetupSql"]> {
    return { sql: SUPABASE_SETUP_SQL };
  },

  async syncCatalogToSupabase(_args?: Record<string, never>): Promise<ApiResponses["syncCatalogToSupabase"]> {
    const status = await api.getSupabaseStatus();
    const results: ApiResponses["syncCatalogToSupabase"]["results"] = [];
    if (!status.schemaReady) {
      for (const t of status.tables) {
        results.push({
          table: t.name,
          attempted: 0,
          saved: 0,
          note: t.exists ? "Table exists." : "Table not created yet — the setup SQL creates and seeds it.",
        });
      }
      return {
        schemaReady: false,
        results,
        message:
          "The Supabase tables do not exist yet, so there is nothing to sync into. Run the setup SQL once in the Supabase SQL Editor — it creates every table and seeds the full catalogue (7 categories, 16 pieces) in the same run.",
      };
    }
    const push = async (
      table: string,
      rows: Array<Record<string, unknown>>,
      onConflict: string,
    ) => {
      if (rows.length === 0) {
        results.push({ table, attempted: 0, saved: 0, note: "Nothing to sync." });
        return;
      }
      const { error } = await supabase.from(table).upsert(rows, { onConflict, ignoreDuplicates: true });
      results.push({
        table,
        attempted: rows.length,
        saved: error ? 0 : rows.length,
        note: error
          ? `Write blocked: ${error.message} (catalogue writes are admin-only under RLS — the setup SQL seed is the supported path).`
          : "Present in Supabase.",
      });
    };
    await push(
      "categories",
      SEED_CATEGORIES.map((c, i) => ({
        slug: c.slug, name: c.name, description: c.description, image_key: c.imageKey, sort_order: i,
      })),
      "slug",
    );
    const { data: sbCats } = await supabase.from("categories").select("id,slug");
    const catIdBySlug = new Map(((sbCats ?? []) as Array<{ id: string; slug: string }>).map((c) => [c.slug, c.id]));
    const prodRows: Array<Record<string, unknown>> = [];
    for (const p of SEED_PRODUCTS) {
      const category_id = catIdBySlug.get(p.category);
      if (!category_id) continue;
      prodRows.push({
        slug: p.slug, category_id, name: p.name, description: p.description,
        material: p.material, colour: p.colour, specifications: {},
        price: p.price, sale_price: p.salePrice, stock: p.stock,
        is_published: true, is_featured: Boolean(p.featured), is_bestseller: Boolean(p.bestseller),
      });
    }
    await push("products", prodRows, "slug");
    const { data: sbProds } = await supabase.from("products").select("id,slug");
    const prodIdBySlug = new Map(((sbProds ?? []) as Array<{ id: string; slug: string }>).map((p) => [p.slug, p.id]));
    const imgRows: Array<Record<string, unknown>> = [];
    for (const p of SEED_PRODUCTS) {
      const pid = prodIdBySlug.get(p.slug);
      if (!pid) continue;
      p.images.forEach((image_key, i) => {
        imgRows.push({ product_id: pid, image_key, image_url: "", alt_text: p.name, sort_order: i });
      });
    }
    if (imgRows.length > 0) {
      const { error } = await supabase.from("product_images").insert(imgRows);
      results.push({
        table: "product_images",
        attempted: imgRows.length,
        saved: error ? 0 : imgRows.length,
        note: error ? `Write blocked: ${error.message} (admin-only under RLS).` : "Product images synced to Supabase.",
      });
    }
    await push(
      "site_settings",
      Object.entries(SEED_SETTINGS).map(([key, value]) => ({ key, value })),
      "key",
    );
    await push(
      "coupons",
      [{
        code: SEED_COUPON.code, description: SEED_COUPON.description,
        discount_type: SEED_COUPON.discountType, discount_value: SEED_COUPON.discountValue,
        min_subtotal: SEED_COUPON.minSubtotal, is_active: SEED_COUPON.isActive,
      }],
      "code",
    );
    const blocked = results.some((r) => r.attempted > 0 && r.saved === 0);
    return {
      schemaReady: true,
      results,
      message: blocked
        ? "Tables are live. Some catalogue writes were blocked by Row Level Security — by design only admin accounts (profiles.is_admin = true) or the SQL Editor can write the catalogue. The setup SQL seed remains the source of the catalogue in Supabase."
        : "Catalogue verified in Supabase — categories, products, images, settings and coupons are in sync.",
    };
  },

  // ============================================================ ADMIN
  // Admin access is enforced by Supabase RLS (profiles.is_admin) plus a
  // profile check in every method below. There is no public admin
  // registration: the first admin is created by the one-time setup,
  // which can only succeed while no admin exists AND the database
  // allows the promotion — otherwise the owner sets is_admin = true
  // on the profile row in the Supabase dashboard.

  async adminCheckSetup(_args?: Record<string, never>): Promise<ApiResponses["adminCheckSetup"]> {
    // Under RLS a visitor can only see their own profile, so this is a
    // best-effort probe: it counts admins among the profiles visible to
    // the current session. The setup action itself re-verifies.
    const { data } = await supabase.from("profiles").select("id").eq("is_admin", true);
    const count = (data ?? []).length;
    return { hasAdmin: count > 0, adminCount: count };
  },

  async adminSetupFirstAdmin(args: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
  }): Promise<ApiResponses["adminSetupFirstAdmin"]> {
    const check = await api.adminCheckSetup();
    if (check.hasAdmin) {
      throw new Error("An admin account already exists. Please sign in instead.");
    }
    const { data, error } = await supabase.auth.signUp({
      email: args.email,
      password: args.password,
      options: { data: { full_name: args.fullName, phone: args.phone } },
    });
    if (error) throw new Error(error.message);
    let session = data.session;
    if (!session) {
      const signIn = await supabase.auth.signInWithPassword({
        email: args.email,
        password: args.password,
      });
      if (signIn.error || !signIn.data.session) {
        throw new Error("Account created — please confirm your email, then sign in as admin.");
      }
      session = signIn.data.session;
    }
    const userId = session.user.id;
    await ensureProfileRow(userId, args.fullName, args.email, args.phone);
    const promote = await supabase.from("profiles").update({ is_admin: true }).eq("id", userId);
    const profile = await profileFor(userId);
    if (promote.error || !profile?.is_admin) {
      throw new Error(
        "Your account was created, but Row Level Security blocked the admin promotion. " +
          "In Supabase → Table Editor → profiles, set is_admin = true on your row, then sign in.",
      );
    }
    return { token: session.access_token, admin: toAdmin(profile) };
  },

  async adminLogin(args: { email: string; password: string }): Promise<ApiResponses["adminLogin"]> {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: args.email,
      password: args.password,
    });
    if (error || !data.session) throw new Error(error?.message ?? "Sign-in failed. Please try again.");
    const profile = await profileFor(data.session.user.id);
    if (!profile?.is_admin) {
      await supabase.auth.signOut();
      throw new Error("This account does not have administrator permission.");
    }
    return { token: data.session.access_token, admin: toAdmin(profile) };
  },

  async adminGetSession(_args: { token: string }): Promise<ApiResponses["adminGetSession"]> {
    const me = await currentProfile();
    return { admin: me && me.profile.is_admin ? toAdmin(me.profile) : null };
  },

  async adminDashboard(args: { token: string }): Promise<ApiResponses["adminDashboard"]> {
    void args;
    await requireAdminProfile();
    const [catalog, orders, profilesRes, subsRes, settings] = await Promise.all([
      loadCatalog(true),
      loadOrdersWithItems(),
      supabase.from("profiles").select("*"),
      supabase.from("newsletter_subscribers").select("id"),
      loadSettings(),
    ]);
    void settings;
    const profiles = (profilesRes.data ?? []) as ProfileRow[];
    const allOrders = orders;
    const liveOrders = allOrders.filter((o) => o.status !== "cancelled");
    const totalRevenue = liveOrders.reduce((s, o) => s + o.total, 0);
    const pendingOrders = allOrders.filter((o) =>
      ["placed", "confirmed", "processing", "pending"].includes(o.status),
    ).length;
    const completedOrders = allOrders.filter((o) =>
      ["delivered", "completed"].includes(o.status),
    ).length;
    const adminProducts = catalog.products
      .map((p) => shapeAdminProduct(catalog, p))
      .sort((a, b) => a.stock - b.stock);
    const lowStock = adminProducts.filter(
      (p) => !p.unlimitedOrders && p.stock > 0 && p.stock <= 5,
    );
    const outOfStock = adminProducts.filter(
      (p) => !p.unlimitedOrders && p.stock <= 0,
    );
    const days: DashboardData["revenueByDay"] = [];
    const now = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86_400_000);
      const key = d.toISOString().slice(0, 10);
      const dayOrders = liveOrders.filter((o) => o.createdAt.slice(0, 10) === key);
      days.push({
        date: key,
        label: d.toLocaleDateString("en-PK", { day: "numeric", month: "short" }),
        revenue: dayOrders.reduce((s, o) => s + o.total, 0),
        orders: dayOrders.length,
      });
    }
    const statusCounts = new Map<string, number>();
    for (const o of allOrders) statusCounts.set(o.status, (statusCounts.get(o.status) ?? 0) + 1);
    const prodByNum = new Map(adminProducts.map((p) => [p.id, p]));
    const catPerf = new Map<string, { unitsSold: number; revenue: number }>();
    const prodPerf = new Map<number, { unitsSold: number; revenue: number; imageKey: string }>();
    const cancelledIds = new Set(allOrders.filter((o) => o.status === "cancelled").map((o) => o.id));
    for (const o of allOrders) {
      if (cancelledIds.has(o.id)) continue;
      for (const it of o.items) {
        const cur = prodPerf.get(it.productId) ?? { unitsSold: 0, revenue: 0, imageKey: it.imageKey };
        cur.unitsSold += it.quantity;
        cur.revenue += it.unitPrice * it.quantity;
        prodPerf.set(it.productId, cur);
        const prod = prodByNum.get(it.productId);
        if (prod) {
          const cc = catPerf.get(prod.categorySlug) ?? { unitsSold: 0, revenue: 0 };
          cc.unitsSold += it.quantity;
          cc.revenue += it.unitPrice * it.quantity;
          catPerf.set(prod.categorySlug, cc);
        }
      }
    }
    const { data: msgData } = await supabase.from("contact_messages").select("id");
    const messageCount = (msgData ?? []).length + readOutbox().length;
    return {
      totalRevenue,
      totalOrders: allOrders.length,
      totalProducts: catalog.products.length,
      totalCustomers: profiles.filter((p) => !p.is_admin).length,
      pendingOrders,
      completedOrders,
      cancelledOrders: allOrders.filter((o) => o.status === "cancelled").length,
      lowStockCount: lowStock.length + outOfStock.length,
      outOfStockCount: outOfStock.length,
      totalReviews: catalog.reviews.length,
      newsletterCount: (subsRes.data ?? []).length,
      unreadMessages: messageCount,
      averageOrderValue: liveOrders.length ? Math.round(totalRevenue / liveOrders.length) : 0,
      lowStockProducts: [...lowStock, ...outOfStock].slice(0, 10),
      recentOrders: allOrders.slice(0, 8),
      revenueByDay: days,
      ordersByStatus: [...statusCounts.entries()].map(([status, count]) => ({ status, count })),
      categoryPerformance: catalog.categories.map((c) => ({
        name: c.name,
        slug: c.slug,
        products: catalog.products.filter((p) => p.category_id === c.id).length,
        unitsSold: catPerf.get(c.slug)?.unitsSold ?? 0,
        revenue: catPerf.get(c.slug)?.revenue ?? 0,
      })),
      topProducts: [...prodPerf.entries()]
        .map(([productId, v]) => ({
          productId,
          name: prodByNum.get(productId)?.name ?? "Deleted product",
          imageKey: v.imageKey,
          unitsSold: v.unitsSold,
          revenue: v.revenue,
        }))
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 5),
    };
  },

  async adminListProducts(args: {
    token: string;
    search?: string;
    categorySlug?: string;
  }): Promise<ApiResponses["adminListProducts"]> {
    await requireAdminProfile();
    const catalog = await loadCatalog(true);
    let shaped = catalog.products.map((p) => shapeAdminProduct(catalog, p));
    if (args.categorySlug) shaped = shaped.filter((p) => p.categorySlug === args.categorySlug);
    if (args.search) {
      const q = args.search.toLowerCase();
      shaped = shaped.filter((p) => p.name.toLowerCase().includes(q) || p.slug.includes(q));
    }
    return { products: shaped };
  },

  async adminCreateProduct(args: {
    token: string;
    name: string;
    slug?: string;
    categoryId: number;
    description?: string;
    material?: string;
    colour?: string;
    price: number;
    salePrice?: number | null;
    stock?: number;
    unlimitedOrders?: boolean;
    paymentOption?: "cod" | "advance";
    isPublished?: boolean;
    isFeatured?: boolean;
    isBestseller?: boolean;
    images?: ProductImageRef[];
    imageKeys?: string[];
    specifications?: Record<string, string>;
  }): Promise<ApiResponses["adminCreateProduct"]> {
    await requireAdminProfile();
    const imageRefs = normalizeProductImageRefs(args);
    const catalog = await loadCatalog(true);
    let slug = args.slug ? slugify(args.slug) : slugify(args.name);
    if (catalog.products.some((p) => p.slug === slug)) slug = `${slug}-${Date.now().toString(36)}`;
    const { data, error } = await supabase
      .from("products")
      .insert({
        slug,
        category_id: uuid(args.categoryId),
        name: args.name,
        description: args.description ?? "",
        material: args.material ?? "",
        colour: args.colour ?? "",
        specifications: args.specifications ?? {},
        price: args.price,
        sale_price: args.salePrice ?? null,
        stock: args.stock ?? 0,
        unlimited_orders: args.unlimitedOrders ?? false,
        payment_option: args.paymentOption ?? "cod",
        is_published: args.isPublished ?? true,
        is_featured: args.isFeatured ?? false,
        is_bestseller: args.isBestseller ?? false,
      })
      .select("*")
      .single();
    if (error || !data) {
      if (/unlimited_orders|payment_option|schema cache/i.test(error?.message ?? "")) {
        throw new Error(
          "The Unlimited orders / payment option is not installed in Supabase yet — run the updated supabase/setup.sql once in the Supabase SQL Editor, then save the product again.",
        );
      }
      throw new Error(error?.message ?? "Could not create the product.");
    }
    const row = data as ProductRow;
    const { error: imgError } = await supabase
      .from("product_images")
      .insert(imageRowsFor(row.id, args.name, imageRefs));
    if (imgError) throw new Error(imgError.message);
    invalidateCatalog();
    const fresh = await loadCatalog(true);
    return { product: shapeAdminProduct(fresh, row) };
  },

  async adminUpdateProduct(args: {
    token: string;
    id: number;
    name: string;
    slug?: string;
    categoryId: number;
    description?: string;
    material?: string;
    colour?: string;
    price: number;
    salePrice?: number | null;
    stock?: number;
    unlimitedOrders?: boolean;
    paymentOption?: "cod" | "advance";
    isPublished?: boolean;
    isFeatured?: boolean;
    isBestseller?: boolean;
    images?: ProductImageRef[];
    imageKeys?: string[];
    specifications?: Record<string, string>;
  }): Promise<ApiResponses["adminUpdateProduct"]> {
    await requireAdminProfile();
    const productUuid = uuid(args.id);
    const imageRefs =
      args.images !== undefined || args.imageKeys !== undefined
        ? normalizeProductImageRefs(args)
        : null;
    const { data: oldImageRows } = imageRefs
      ? await supabase
          .from("product_images")
          .select("image_url")
          .eq("product_id", productUuid)
      : { data: null };
    const { data, error } = await supabase
      .from("products")
      .update({
        name: args.name,
        ...(args.slug ? { slug: slugify(args.slug) } : {}),
        category_id: uuid(args.categoryId),
        description: args.description ?? "",
        material: args.material ?? "",
        colour: args.colour ?? "",
        specifications: args.specifications ?? {},
        price: args.price,
        sale_price: args.salePrice ?? null,
        stock: args.stock ?? 0,
        unlimited_orders: args.unlimitedOrders ?? false,
        payment_option: args.paymentOption ?? "cod",
        is_published: args.isPublished ?? true,
        is_featured: args.isFeatured ?? false,
        is_bestseller: args.isBestseller ?? false,
      })
      .eq("id", productUuid)
      .select("*")
      .single();
    if (error || !data) {
      if (/unlimited_orders|payment_option|schema cache/i.test(error?.message ?? "")) {
        throw new Error(
          "The Unlimited orders / payment option is not installed in Supabase yet — run the updated supabase/setup.sql once in the Supabase SQL Editor, then save the product again.",
        );
      }
      throw new Error(error?.message ?? "Could not update the product.");
    }
    if (imageRefs) {
      await supabase.from("product_images").delete().eq("product_id", productUuid);
      const { error: imgError } = await supabase
        .from("product_images")
        .insert(imageRowsFor(productUuid, args.name, imageRefs));
      if (imgError) throw new Error(imgError.message);
      await freeUnusedProductImages(
        ((oldImageRows ?? []) as Array<{ image_url: string }>).map((r) =>
          productImagePathFromUrl(r.image_url ?? ""),
        ),
      );
    }
    invalidateCatalog();
    const fresh = await loadCatalog(true);
    return { product: shapeAdminProduct(fresh, data as ProductRow) };
  },

  async adminDeleteProduct(args: {
    token: string;
    id: number;
  }): Promise<ApiResponses["adminDeleteProduct"]> {
    await requireAdminProfile();
    const productUuid = uuid(args.id);
    const { data: used } = await supabase
      .from("order_items")
      .select("id")
      .eq("product_id", productUuid)
      .limit(1);
    if ((used ?? []).length > 0) {
      // Order history references this product — unpublish instead of
      // deleting so past orders keep their meaning.
      const { error } = await supabase
        .from("products")
        .update({ is_published: false })
        .eq("id", productUuid);
      if (error) throw new Error(error.message);
      invalidateCatalog();
      return { ok: true as const, unpublishedOnly: true };
    }
    const { data: oldImageRows } = await supabase
      .from("product_images")
      .select("image_url")
      .eq("product_id", productUuid);
    const { error } = await supabase.from("products").delete().eq("id", productUuid);
    if (error) throw new Error(error.message);
    await freeUnusedProductImages(
      ((oldImageRows ?? []) as Array<{ image_url: string }>).map((r) =>
        productImagePathFromUrl(r.image_url ?? ""),
      ),
    );
    invalidateCatalog();
    return { ok: true as const, unpublishedOnly: false };
  },

  async adminListCategories(args: { token: string }): Promise<ApiResponses["adminListCategories"]> {
    void args;
    await requireAdminProfile();
    const catalog = await loadCatalog(true);
    const counts = new Map<string, number>();
    for (const p of catalog.products) counts.set(p.category_id, (counts.get(p.category_id) ?? 0) + 1);
    return {
      categories: catalog.categories.map((c): AdminCategory => ({
        id: num(c.id),
        slug: c.slug,
        name: c.name,
        description: c.description,
        imageKey: c.image_key,
        sortOrder: c.sort_order,
        productCount: counts.get(c.id) ?? 0,
      })),
    };
  },

  async adminSaveCategory(args: {
    token: string;
    id?: number;
    name: string;
    description?: string;
    imageKey?: string;
    sortOrder?: number;
  }): Promise<ApiResponses["adminSaveCategory"]> {
    await requireAdminProfile();
    if (args.id) {
      const { error } = await supabase
        .from("categories")
        .update({
          name: args.name,
          description: args.description ?? "",
          image_key: args.imageKey ?? "",
          sort_order: args.sortOrder ?? 0,
        })
        .eq("id", uuid(args.id));
      if (error) throw new Error(error.message);
      invalidateCatalog();
      return { id: args.id };
    }
    const catalog = await loadCatalog(true);
    let slug = slugify(args.name);
    if (catalog.categories.some((c) => c.slug === slug)) slug = `${slug}-${Date.now().toString(36)}`;
    const { data, error } = await supabase
      .from("categories")
      .insert({
        slug,
        name: args.name,
        description: args.description ?? "",
        image_key: args.imageKey || "earrings-oval",
        sort_order: args.sortOrder ?? 0,
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(error?.message ?? "Could not save the category.");
    invalidateCatalog();
    return { id: num((data as { id: string }).id) };
  },

  async adminDeleteCategory(args: { token: string; id: number }): Promise<{ ok: true }> {
    await requireAdminProfile();
    const categoryUuid = uuid(args.id);
    const catalog = await loadCatalog(true);
    if (catalog.products.some((p) => p.category_id === categoryUuid)) {
      throw new Error("This category still has products. Move or delete those products first.");
    }
    const { error } = await supabase.from("categories").delete().eq("id", categoryUuid);
    if (error) throw new Error(error.message);
    invalidateCatalog();
    return { ok: true as const };
  },

  async adminListOrders(args: {
    token: string;
    status?: string;
    search?: string;
    limit?: number;
  }): Promise<ApiResponses["adminListOrders"]> {
    void args.token;
    await requireAdminProfile();
    let rows = await loadOrdersWithItems();
    if (args.status) rows = rows.filter((o) => o.status === args.status);
    if (args.search) {
      const q = args.search.toLowerCase();
      rows = rows.filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.email.toLowerCase().includes(q) ||
          o.phone.includes(q),
      );
    }
    return { orders: rows.slice(0, args.limit ?? 100) };
  },

  async adminUpdateOrderStatus(args: {
    token: string;
    orderId: number;
    status: "placed" | "confirmed" | "processing" | "shipped" | "delivered" | "cancelled" | "returned";
    paymentStatus?: string;
    etaMinDays?: number | null;
    etaMaxDays?: number | null;
    trackingMessage?: string;
  }): Promise<ApiResponses["adminUpdateOrderStatus"]> {
    await requireAdminProfile();
    const orderUuid = uuid(args.orderId);
    const { data: current } = await supabase
      .from("orders")
      .select("*")
      .eq("id", orderUuid)
      .maybeSingle();
    const currentRow = current as OrderRow | null;
    if (!currentRow) throw new Error("Order not found.");
    // Resolve the final estimated delivery window after this update.
    const etaMinDays = args.etaMinDays !== undefined ? args.etaMinDays : (currentRow.eta_min_days ?? null);
    const etaMaxDays = args.etaMaxDays !== undefined ? args.etaMaxDays : (currentRow.eta_max_days ?? null);
    if ((etaMinDays == null) !== (etaMaxDays == null)) {
      throw new Error("Set both ends of the estimated delivery time, for example 4 to 6 days.");
    }
    if (etaMinDays != null && etaMaxDays != null && etaMaxDays < etaMinDays) {
      throw new Error("The estimated delivery time must end on or after the day it starts, for example 4 to 6 days.");
    }
    if (args.status === "shipped" && etaMinDays == null) {
      throw new Error("When you dispatch an order, set how many days it will take to reach the customer, for example 4 to 6 days.");
    }
    let paymentStatus = args.paymentStatus || currentRow.payment_status;
    if (args.status === "delivered" && currentRow.payment_method === "cod") paymentStatus = "paid";
    if (args.status === "cancelled" && currentRow.status !== "cancelled") {
      // Restock the items (admin catalogue writes are allowed by RLS).
      const { data: items } = await supabase
        .from("order_items")
        .select("*")
        .eq("order_id", orderUuid);
      const catalog = await loadCatalog(true);
      for (const it of (items ?? []) as OrderItemRow[]) {
        const prod = catalog.products.find((p) => p.id === it.product_id);
        // Unlimited-orders products were never deducted, so a
        // cancellation must not inflate their stock quantity.
        if (prod && !prod.unlimited_orders) {
          await supabase.from("products").update({ stock: prod.stock + it.quantity }).eq("id", prod.id);
        }
      }
      invalidateCatalog();
    }
    const nowIso = new Date().toISOString();
    const patch: Record<string, unknown> = {
      status: args.status,
      payment_status: paymentStatus,
      eta_min_days: etaMinDays,
      eta_max_days: etaMaxDays,
      // The dispatch moment anchors the expected delivery dates; it is
      // stamped the first time the order goes on its way and cleared if
      // the admin moves the order back before dispatch.
      dispatched_at:
        args.status === "shipped"
          ? (currentRow.dispatched_at ?? nowIso)
          : args.status === "delivered" || args.status === "returned" || args.status === "cancelled"
            ? (currentRow.dispatched_at ?? null)
            : null,
      delivered_at:
        args.status === "delivered" ? (currentRow.delivered_at ?? nowIso) : null,
    };
    if (args.trackingMessage !== undefined) patch.tracking_message = args.trackingMessage.trim();
    const { data, error } = await supabase
      .from("orders")
      .update(patch)
      .eq("id", orderUuid)
      .select("*")
      .single();
    if (error || !data) {
      const message = error?.message ?? "Could not update the order.";
      if (/dispatched_at|delivered_at|eta_min_days|eta_max_days|tracking_message|schema cache/i.test(message)) {
        throw new Error(
          "Order tracking is not installed in Supabase yet — run the updated supabase/setup.sql once in the Supabase SQL Editor, then save the tracking update again.",
        );
      }
      throw new Error(message);
    }
    const { data: itemData } = await supabase
      .from("order_items")
      .select("*")
      .eq("order_id", orderUuid);
    return {
      order: shapeOrder(
        data as OrderRow,
        await withProductSlugs((itemData ?? []) as OrderItemRow[]),
      ),
    };
  },

  async adminListCustomers(args: {
    token: string;
    search?: string;
  }): Promise<ApiResponses["adminListCustomers"]> {
    void args.token;
    await requireAdminProfile();
    const [{ data }, orders] = await Promise.all([
      supabase.from("profiles").select("*").order("created_at", { ascending: false }),
      loadOrdersWithItems(),
    ]);
    let rows = (data ?? []) as ProfileRow[];
    if (args.search) {
      const q = args.search.toLowerCase();
      rows = rows.filter(
        (c) =>
          c.full_name.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          c.phone.includes(q),
      );
    }
    return {
      customers: rows.map((c): AdminCustomer => {
        const mine = orders.filter(
          (o) => o.email === c.email && o.status !== "cancelled",
        );
        return {
          id: num(c.id),
          fullName: c.full_name,
          email: c.email,
          phone: c.phone,
          isAdmin: c.is_admin,
          orderCount: mine.length,
          totalSpent: mine.reduce((s, o) => s + o.total, 0),
          createdAt: c.created_at,
        };
      }),
    };
  },

  async adminSetCustomerAdmin(args: {
    token: string;
    customerId: number;
    isAdmin: boolean;
  }): Promise<{ ok: true }> {
    const me = await requireAdminProfile();
    const targetUuid = uuid(args.customerId);
    if (!args.isAdmin) {
      const { data: admins } = await supabase.from("profiles").select("id").eq("is_admin", true);
      const adminRows = (admins ?? []) as Array<{ id: string }>;
      if (adminRows.length <= 1 && adminRows[0]?.id === targetUuid) {
        throw new Error("You cannot remove the last admin account. Promote another admin first.");
      }
      if (me.userId === targetUuid) {
        throw new Error("You cannot demote your own account while signed in. Ask another admin to do it.");
      }
    }
    const { error } = await supabase
      .from("profiles")
      .update({ is_admin: args.isAdmin })
      .eq("id", targetUuid);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  },

  async adminListCoupons(args: { token: string }): Promise<ApiResponses["adminListCoupons"]> {
    void args;
    await requireAdminProfile();
    const { data, error } = await supabase.from("coupons").select("*").order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const { data: orderData } = await supabase
      .from("orders")
      .select("coupon_code, status")
      .not("coupon_code", "is", null);
    const usedByCode = new Map<string, number>();
    for (const o of (orderData ?? []) as Array<{ coupon_code: string | null; status: string }>) {
      if (o.coupon_code && o.status !== "cancelled") {
        usedByCode.set(o.coupon_code, (usedByCode.get(o.coupon_code) ?? 0) + 1);
      }
    }
    return {
      coupons: ((data ?? []) as CouponRow[]).map((c): Coupon => ({
        id: num(c.id),
        code: c.code,
        description: c.description,
        discountType: c.discount_type,
        discountValue: Number(c.discount_value),
        minSubtotal: c.min_subtotal,
        isActive: c.is_active,
        expiresAt: c.expires_at ?? null,
        firstOrderOnly: Boolean(c.first_order_only),
        usageLimit: c.usage_limit ?? null,
        usedCount: usedByCode.get(c.code) ?? 0,
      })),
    };
  },

  async adminSaveCoupon(args: {
    token: string;
    id?: number;
    code: string;
    description?: string;
    discountType: "percent" | "fixed";
    discountValue: number;
    minSubtotal?: number;
    isActive?: boolean;
    expiresAt?: string | null;
    firstOrderOnly?: boolean;
    usageLimit?: number | null;
  }): Promise<ApiResponses["adminSaveCoupon"]> {
    await requireAdminProfile();
    const basePayload = {
      code: args.code.trim().toUpperCase(),
      description: args.description ?? "",
      discount_type: args.discountType,
      discount_value: args.discountValue,
      min_subtotal: args.minSubtotal ?? 0,
      is_active: args.isActive ?? true,
    };
    const payload = {
      ...basePayload,
      expires_at: args.expiresAt ?? null,
      first_order_only: args.firstOrderOnly ?? false,
      usage_limit: args.usageLimit ?? null,
    };
    const hasRules = Boolean(args.expiresAt || args.firstOrderOnly || args.usageLimit);
    const missingColumns = (message: string) =>
      /expires_at|first_order_only|usage_limit|schema cache|column/.test(message);
    const save = async (body: typeof payload | typeof basePayload) =>
      args.id
        ? supabase.from("coupons").update(body).eq("id", uuid(args.id)).select("id").single()
        : supabase.from("coupons").insert(body).select("id").single();
    let result = await save(payload);
    if (result.error && missingColumns(result.error.message ?? "")) {
      if (hasRules) {
        throw new Error(
          "Expiry, first-order-only and usage-limit need the updated setup SQL run once in Supabase (see the Supabase Setup page), then save the coupon again.",
        );
      }
      // No new rules set: save the classic fields so coupons keep
      // working before the updated SQL has been re-run.
      result = await save(basePayload);
    }
    if (result.error || !result.data) {
      throw new Error(result.error?.message ?? "Could not save the coupon.");
    }
    return { id: args.id ?? num((result.data as { id: string }).id) };
  },

  async adminDeleteCoupon(args: { token: string; id: number }): Promise<{ ok: true }> {
    await requireAdminProfile();
    const { error } = await supabase.from("coupons").delete().eq("id", uuid(args.id));
    if (error) throw new Error(error.message);
    return { ok: true as const };
  },

  async adminListReviews(args: { token: string }): Promise<ApiResponses["adminListReviews"]> {
    void args;
    await requireAdminProfile();
    const catalog = await loadCatalog(true);
    const nameById = new Map(catalog.products.map((p) => [p.id, p.name]));
    return {
      reviews: catalog.reviews.map((r): AdminReview => ({
        id: num(r.id),
        productId: num(r.product_id),
        productName: nameById.get(r.product_id) ?? "—",
        authorName: r.author_name,
        rating: r.rating,
        title: r.title,
        body: r.body,
        createdAt: r.created_at,
      })),
    };
  },

  async adminDeleteReview(args: { token: string; id: number }): Promise<{ ok: true }> {
    await requireAdminProfile();
    const { error } = await supabase.from("reviews").delete().eq("id", uuid(args.id));
    if (error) throw new Error(error.message);
    invalidateCatalog();
    return { ok: true as const };
  },

  async adminListInbox(args: { token: string }): Promise<ApiResponses["adminListInbox"]> {
    void args;
    await requireAdminProfile();
    const [subs, msgs] = await Promise.all([
      supabase.from("newsletter_subscribers").select("*").order("created_at", { ascending: false }),
      supabase.from("contact_messages").select("*").order("created_at", { ascending: false }),
    ]);
    const subscribers: Subscriber[] = ((subs.data ?? []) as Array<{ id: string; email: string; created_at: string }>).map(
      (s) => ({ id: num(s.id), email: s.email, createdAt: s.created_at }),
    );
    const dbMessages: InboxMessage[] = ((msgs.data ?? []) as Array<{
      id: string; name: string; email: string; subject: string; message: string; created_at: string;
    }>).map((m) => ({
      id: num(m.id), name: m.name, email: m.email, subject: m.subject, message: m.message, createdAt: m.created_at,
    }));
    const local = readOutbox().map(({ _local, ...rest }) => rest);
    return { subscribers, messages: [...local, ...dbMessages] };
  },


  // ---------------------------------------------------------- stories
  // Stories never expire automatically: published stories stay live
  // until an admin hides (is_published = false) or deletes them.
  // Watching a story records one view; the count is admin-only and
  // never appears on the storefront.

  async listStories(_args?: Record<string, never>): Promise<ApiResponses["listStories"]> {
    void _args;
    const { data, error } = await supabase
      .from("stories")
      .select("*")
      .eq("is_published", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false });
    if (error || !data) return { stories: [] };
    return { stories: await Promise.all((data as StoryRow[]).map(shapeStory)) };
  },

  async recordStoryView(args: { id: number }): Promise<ApiResponses["recordStoryView"]> {
    // Narrow SECURITY DEFINER function: increments the count of a
    // published story by one, nothing else. Best-effort — a missing
    // function (setup.sql not re-run yet) must never break viewing.
    await supabase
      .rpc("record_story_view", { p_story_id: uuid(args.id) })
      .then(
        () => undefined,
        () => undefined,
      );
    return { ok: true as const };
  },

  async adminListStories(args: { token: string }): Promise<ApiResponses["adminListStories"]> {
    void args;
    await requireAdminProfile();
    const [{ data, error }, counts] = await Promise.all([
      supabase
        .from("stories")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false }),
      loadStoryViewCounts(),
    ]);
    if (error) throw new Error(error.message);
    return {
      stories: await Promise.all(
        ((data ?? []) as StoryRow[]).map((row) => shapeAdminStory(row, counts)),
      ),
    };
  },

  async adminUploadStoryMedia(args: {
    token: string;
    dataBase64: string;
    mimeType: string;
  }): Promise<ApiResponses["adminUploadStoryMedia"]> {
    void args.token;
    await requireAdminProfile();
    const isVideo = args.mimeType.startsWith("video/");
    const isImage = args.mimeType.startsWith("image/");
    if (!isVideo && !isImage) throw new Error("Please choose an image or a video file.");
    const bytes = Uint8Array.from(atob(args.dataBase64), (c) => c.charCodeAt(0));
    const max = isVideo ? 6_000_000 : 3_000_000;
    if (bytes.length > max) throw new Error(isVideo ? "That video is larger than 6 MB." : "That image is larger than 3 MB.");
    const ext = (args.mimeType.split("/")[1] ?? "bin").replace(/[^a-z0-9]/gi, "").toLowerCase() || "bin";
    const path = `story-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await supabase.storage
      .from("story-media")
      .upload(path, bytes, { contentType: args.mimeType, upsert: false });
    if (error) throw new Error(error.message);
    return { blobKey: path, mediaType: isVideo ? ("video" as const) : ("image" as const) };
  },

  async adminSaveStory(args: {
    token: string;
    id?: number;
    title: string;
    caption: string;
    mediaType: "image" | "video";
    mediaKey: string;
    mediaBlobKey?: string | null;
    mediaUrl: string;
    linkType: "none" | "product" | "category";
    linkSlug: string;
    isPublished: boolean;
    sortOrder: number;
  }): Promise<ApiResponses["adminSaveStory"]> {
    await requireAdminProfile();
    if (!args.title.trim()) throw new Error("Please give the story a title.");
    let mediaUrl = args.mediaUrl ?? "";
    let mediaKey = args.mediaKey ?? "";
    if (args.mediaBlobKey !== undefined) {
      if (args.mediaBlobKey) {
        mediaUrl = supabase.storage.from("story-media").getPublicUrl(args.mediaBlobKey).data.publicUrl;
        mediaKey = "";
      } else if (args.mediaBlobKey === null) {
        // Upload cleared: keep only an explicit external URL / library key.
        mediaUrl = args.mediaUrl ?? "";
      }
    } else if (args.id) {
      // Unchanged upload on an edit: keep what is already stored.
      const existingId = uuid(args.id);
      const { data } = await supabase.from("stories").select("media_url, media_key").eq("id", existingId).maybeSingle();
      if (data) {
        mediaUrl = (data as { media_url: string }).media_url ?? mediaUrl;
        mediaKey = (data as { media_key: string }).media_key ?? mediaKey;
      }
    }
    const row = {
      title: args.title.trim(),
      caption: args.caption ?? "",
      media_type: args.mediaType,
      media_key: mediaKey,
      media_url: mediaUrl,
      link_type: args.linkType,
      link_slug: args.linkType === "none" ? "" : (args.linkSlug ?? ""),
      is_published: args.isPublished,
      sort_order: args.sortOrder ?? 0,
    };
    if (args.id) {
      const { data, error } = await supabase
        .from("stories")
        .update(row)
        .eq("id", uuid(args.id))
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      const counts = await loadStoryViewCounts();
      return { story: await shapeAdminStory(data as StoryRow, counts) };
    }
    const { data, error } = await supabase.from("stories").insert(row).select("*").single();
    if (error) throw new Error(error.message);
    return { story: await shapeAdminStory(data as StoryRow, new Map()) };
  },

  async adminDeleteStory(args: { token: string; id: number }): Promise<ApiResponses["adminDeleteStory"]> {
    void args.token;
    await requireAdminProfile();
    const id = uuid(args.id);
    const { data } = await supabase.from("stories").select("media_url").eq("id", id).maybeSingle();
    const { error } = await supabase.from("stories").delete().eq("id", id);
    if (error) throw new Error(error.message);
    const blobKey = data ? storyBlobKeyFromUrl((data as { media_url: string }).media_url ?? "") : null;
    if (blobKey) {
      await supabase.storage.from("story-media").remove([blobKey]).catch(() => undefined);
    }
    return { ok: true as const };
  },

  async adminGetSettings(args: { token: string }): Promise<ApiResponses["adminGetSettings"]> {
    void args;
    await requireAdminProfile();
    return { settings: await loadSettings() };
  },

  async adminUpdateSettings(args: {
    token: string;
    settings: Record<string, string>;
  }): Promise<{ ok: true }> {
    await requireAdminProfile();
    const allowed = [
      "store_name", "announcement", "delivery_fee", "free_delivery_above",
      "contact_email", "contact_phone",
      // Homepage hero CMS (Admin -> Homepage). hero_image_url is
      // deliberately not writable here — only adminUploadHeroImage
      // sets it, so a stale form can never point the hero at a
      // deleted upload.
      "hero_image_key", "hero_image_source", "hero_visible", "hero_eyebrow",
      "hero_title_top", "hero_title_accent", "hero_subtitle",
      "hero_caption_kicker", "hero_caption",
      // Logo (Admin -> Homepage -> Logo). logo_image_url is likewise
      // only set by adminUploadLogoImage, never by a settings form.
      "logo_source", "logo_image_key",
    ];
    const rows = Object.entries(args.settings)
      .filter(([k]) => allowed.includes(k))
      .map(([key, value]) => ({ key, value }));
    if (rows.length > 0) {
      const { error } = await supabase.from("site_settings").upsert(rows, { onConflict: "key" });
      if (error) throw new Error(error.message);
    }
    return { ok: true as const };
  },

  // Email notifications: database triggers (setup.sql) call the
  // notify-admin Edge Function on every new order / contact message,
  // and it emails the admin profiles through Resend. The Resend API
  // key is an Edge Function secret (RESEND_API_KEY) — never in code.
  async adminNotificationStatus(args: {
    token: string;
  }): Promise<ApiResponses["adminNotificationStatus"]> {
    void args.token;
    const me = await requireAdminProfile();
    let functionDeployed = false;
    let resendConfigured = false;
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/notify-admin`);
      if (res.ok) {
        functionDeployed = true;
        const data: unknown = await res.json().catch(() => null);
        resendConfigured =
          data !== null &&
          typeof data === "object" &&
          (data as Record<string, unknown>)["resendConfigured"] === true;
      }
    } catch {
      // Function not deployed yet — reported honestly in Settings.
    }
    const { data } = await supabase
      .from("email_notifications")
      .select("kind,status,detail,created_at")
      .order("created_at", { ascending: false })
      .limit(1);
    const last = (data ?? [])[0] as
      | { kind: string; status: string; detail: string; created_at: string }
      | undefined;
    return {
      recipientEmail: me.profile.email,
      functionDeployed,
      resendConfigured,
      last: last
        ? {
            kind: last.kind,
            status: last.status,
            detail: last.detail,
            createdAt: last.created_at,
          }
        : null,
    };
  },

  async adminSendTestNotification(args: {
    token: string;
  }): Promise<ApiResponses["adminSendTestNotification"]> {
    void args.token;
    await requireAdminProfile();
    const { data, error } = await supabase.functions.invoke("notify-admin", {
      body: { kind: "test" },
    });
    if (error) {
      return {
        sent: false,
        message:
          "The notify-admin Edge Function could not be reached. Deploy supabase/functions/notify-admin (JWT verification off), add the RESEND_API_KEY secret, then test again.",
      };
    }
    const record =
      data !== null && typeof data === "object"
        ? (data as Record<string, unknown>)
        : {};
    return {
      sent: record["sent"] === true,
      message:
        typeof record["message"] === "string"
          ? record["message"]
          : "The test email could not be sent. Please try again.",
    };
  },

  // Uploads one of the admin's own product photos to the public
  // product-images bucket (admin-only writes under the storage RLS
  // policies in setup.sql). A product can carry 1 to 4 photos; the
  // listing form collects them and adminCreate/UpdateProduct saves
  // them as product_images rows.
  async adminUploadProductImage(args: {
    token: string;
    dataBase64: string;
    mimeType: string;
  }): Promise<ApiResponses["adminUploadProductImage"]> {
    void args.token;
    await requireAdminProfile();
    const allowedTypes: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/gif": "gif",
    };
    const ext = allowedTypes[args.mimeType.toLowerCase()];
    if (!ext) {
      throw new Error("Please choose a JPG, PNG or WebP photo for the product.");
    }
    const bytes = Uint8Array.from(atob(args.dataBase64), (c) => c.charCodeAt(0));
    if (bytes.length > 5_200_000) {
      throw new Error("That photo is larger than 5 MB. Please choose a smaller photo.");
    }
    const path = `product-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from("product-images")
      .upload(path, bytes, { contentType: args.mimeType, upsert: false });
    if (uploadError) throw new Error(uploadError.message);
    const url = supabase.storage.from("product-images").getPublicUrl(path).data.publicUrl;
    return { url, blobKey: path };
  },

  // Uploads the admin's own photo to the public brand-assets bucket
  // (admin-only writes under the storage RLS policies in setup.sql)
  // and applies it as the homepage hero picture straight away. The
  // built-in picture library remains available in Admin -> Homepage.
  async adminUploadHeroImage(args: {
    token: string;
    dataBase64: string;
    mimeType: string;
  }): Promise<ApiResponses["adminUploadHeroImage"]> {
    void args.token;
    await requireAdminProfile();
    const allowedTypes: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/gif": "gif",
    };
    const ext = allowedTypes[args.mimeType.toLowerCase()];
    if (!ext) {
      throw new Error("Please choose a JPG, PNG or WebP photo for the homepage hero.");
    }
    const bytes = Uint8Array.from(atob(args.dataBase64), (c) => c.charCodeAt(0));
    if (bytes.length > 5_200_000) {
      throw new Error("That photo is larger than 5 MB. Please choose a smaller photo.");
    }
    const before = await loadSettings();
    const oldUrl = before["hero_image_url"] ?? "";
    const path = `hero/hero-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from("brand-assets")
      .upload(path, bytes, { contentType: args.mimeType, upsert: false });
    if (uploadError) throw new Error(uploadError.message);
    const url = supabase.storage.from("brand-assets").getPublicUrl(path).data.publicUrl;
    const { error } = await supabase.from("site_settings").upsert(
      [
        { key: "hero_image_source", value: "upload" },
        { key: "hero_image_url", value: url },
        { key: "hero_visible", value: "true" },
      ],
      { onConflict: "key" },
    );
    if (error) throw new Error(error.message);
    // The replaced upload is freed only after the new one is live.
    const marker = "/brand-assets/";
    const i = oldUrl.indexOf(marker);
    if (i >= 0) {
      const oldPath = decodeURIComponent(oldUrl.slice(i + marker.length));
      if (oldPath && oldPath !== path) {
        await supabase.storage.from("brand-assets").remove([oldPath]).catch(() => undefined);
      }
    }
    return { url, blobKey: path };
  },

  // Uploads the admin's own logo to the public brand-assets bucket
  // and applies it as the website logo straight away (Admin ->
  // Homepage -> Logo). Removing it there returns to the default
  // YJ Monogram Seal lockup. SVG is accepted for logos.
  async adminUploadLogoImage(args: {
    token: string;
    dataBase64: string;
    mimeType: string;
  }): Promise<ApiResponses["adminUploadLogoImage"]> {
    void args.token;
    await requireAdminProfile();
    const allowedTypes: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/gif": "gif",
      "image/svg+xml": "svg",
    };
    const ext = allowedTypes[args.mimeType.toLowerCase()];
    if (!ext) {
      throw new Error("Please choose a PNG, JPG, WebP or SVG logo image.");
    }
    const bytes = Uint8Array.from(atob(args.dataBase64), (c) => c.charCodeAt(0));
    if (bytes.length > 5_200_000) {
      throw new Error("That logo is larger than 5 MB. Please choose a smaller image.");
    }
    const before = await loadSettings();
    const oldUrl = before["logo_image_url"] ?? "";
    const path = `logo/logo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from("brand-assets")
      .upload(path, bytes, { contentType: args.mimeType, upsert: false });
    if (uploadError) throw new Error(uploadError.message);
    const url = supabase.storage.from("brand-assets").getPublicUrl(path).data.publicUrl;
    const { error } = await supabase.from("site_settings").upsert(
      [
        { key: "logo_source", value: "upload" },
        { key: "logo_image_url", value: url },
      ],
      { onConflict: "key" },
    );
    if (error) throw new Error(error.message);
    const marker = "/brand-assets/";
    const i = oldUrl.indexOf(marker);
    if (i >= 0) {
      const oldPath = decodeURIComponent(oldUrl.slice(i + marker.length));
      if (oldPath && oldPath !== path) {
        await supabase.storage.from("brand-assets").remove([oldPath]).catch(() => undefined);
      }
    }
    return { url, blobKey: path };
  },
};

// ------------------------------------------------------------ response registry
// Mirrors the action response contract the UI was typed against, so
// `ApiResponse<typeof api, "getSession">` keeps working in this build.

export interface ApiResponses {
  getStorefront: {
    settings: Record<string, string>;
    categories: StorefrontCategory[];
    featured: Product[];
    newArrivals: Product[];
    bestSellers: Product[];
  };
  listProducts: { products: Product[]; priceCeiling: number };
  getProduct: { product: Product; reviews: Review[]; related: Product[] };
  getProductsByIds: { products: Product[] };
  register: { token: string; customer: SessionCustomer };
  login: { token: string; customer: SessionCustomer };
  logout: { ok: true };
  getSession: { customer: SessionCustomer | null };
  updateProfile: { customer: SessionCustomer };
  changePassword: { ok: true };
  requestPasswordReset: { resetToken: string | null };
  resetPassword: { ok: true };
  listAddresses: { addresses: Address[] };
  addAddress: { id: number };
  deleteAddress: { ok: true };
  getWishlist: { products: Product[]; productIds: number[] };
  toggleWishlist: { inWishlist: boolean };
  listActiveCoupons: {
    coupons: Array<{
      code: string;
      description: string;
      discountType: "percent" | "fixed";
      discountValue: number;
      minSubtotal: number;
      expiresAt: string | null;
      firstOrderOnly: boolean;
    }>;
  };
  askStoreAssistant: { reply: string; products: Product[] };
  validateCoupon: { code: string; description: string; discount: number; deliveryFee: number };
  placeOrder: { order: Order };
  listMyOrders: { orders: Order[] };
  getOrderConfirmation: { order: Order | null };
  trackOrder: { order: Order | null };
  addReview: { id: number };
  subscribeNewsletter: { ok: true; already: boolean; supabaseSaved: boolean };
  submitContactMessage: { ok: true };
  getSupabaseStatus: SupabaseStatus;
  getSupabaseSetupSql: { sql: string };
  syncCatalogToSupabase: {
    schemaReady: boolean;
    results: Array<{ table: string; attempted: number; saved: number; note: string }>;
    message: string;
  };
  adminCheckSetup: { hasAdmin: boolean; adminCount: number };
  adminSetupFirstAdmin: { token: string; admin: AdminSession };
  adminLogin: { token: string; admin: AdminSession };
  adminGetSession: { admin: AdminSession | null };
  adminDashboard: DashboardData;
  adminListProducts: { products: AdminProduct[] };
  adminCreateProduct: { product: AdminProduct };
  adminUpdateProduct: { product: AdminProduct };
  adminDeleteProduct: { ok: true; unpublishedOnly: boolean };
  adminListCategories: { categories: AdminCategory[] };
  adminSaveCategory: { id: number };
  adminDeleteCategory: { ok: true };
  adminListOrders: { orders: Order[] };
  adminUpdateOrderStatus: { order: Order };
  adminListCustomers: { customers: AdminCustomer[] };
  adminSetCustomerAdmin: { ok: true };
  adminListCoupons: { coupons: Coupon[] };
  adminSaveCoupon: { id: number };
  adminDeleteCoupon: { ok: true };
  adminListReviews: { reviews: AdminReview[] };
  adminDeleteReview: { ok: true };
  adminListInbox: { subscribers: Subscriber[]; messages: InboxMessage[] };
  listStories: { stories: Story[] };
  recordStoryView: { ok: true };
  adminListStories: { stories: AdminStory[] };
  adminUploadStoryMedia: { blobKey: string; mediaType: "image" | "video" };
  adminSaveStory: { story: AdminStory };
  adminDeleteStory: { ok: true };
  adminGetSettings: { settings: Record<string, string> };
  adminUpdateSettings: { ok: true };
  adminNotificationStatus: {
    recipientEmail: string;
    functionDeployed: boolean;
    resendConfigured: boolean;
    last: { kind: string; status: string; detail: string; createdAt: string } | null;
  };
  adminSendTestNotification: { sent: boolean; message: string };
  adminUploadHeroImage: { url: string; blobKey: string };
  adminUploadLogoImage: { url: string; blobKey: string };
  adminUploadProductImage: { url: string; blobKey: string };
  seedCatalog: { seeded: boolean; products: number };
}

export type ApiResponse<_A, K extends keyof ApiResponses> = ApiResponses[K];

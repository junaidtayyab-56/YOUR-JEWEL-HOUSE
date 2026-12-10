// Meta Pixel for YOUR JEWEL HOUSE (Meta Ads).
//
// This is the pixel base code plus the store's standard events:
// PageView, ViewContent, AddToCart, InitiateCheckout and Purchase.
// The pixel was created for the live store domain, so it only loads
// there — Muse previews, local development, Vercel preview URLs and
// the Admin Panel never send test/admin activity into the ads data.
// Events carry product slugs, quantities and PKR values only; no
// customer name, email, phone number or address is sent to Meta.

export const META_PIXEL_ID = "1147282478088783";

const META_PIXEL_HOSTNAME = "your-jewel-house.vercel.app";
const CURRENCY = "PKR";

type PixelParams = Record<string, unknown>;

interface FbqFunction {
  (...args: unknown[]): void;
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[][];
  push: FbqFunction;
  loaded: boolean;
  version: string;
}

declare global {
  interface Window {
    fbq?: FbqFunction;
    _fbq?: FbqFunction;
  }
}

let pixelInitialized = false;
const trackedPurchases = new Set<string>();

function ensureMetaPixel(): FbqFunction | null {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    window.location.hostname !== META_PIXEL_HOSTNAME
  ) {
    return null;
  }

  if (!window.fbq) {
    const fbq = ((...args: unknown[]) => {
      if (fbq.callMethod) fbq.callMethod(...args);
      else fbq.queue.push(args);
    }) as FbqFunction;
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = "2.0";
    fbq.queue = [];
    window.fbq = fbq;
    if (!window._fbq) window._fbq = fbq;

    const script = document.createElement("script");
    script.async = true;
    script.src = "https://connect.facebook.net/en_US/fbevents.js";
    const firstScript = document.getElementsByTagName("script")[0];
    if (firstScript?.parentNode) {
      firstScript.parentNode.insertBefore(script, firstScript);
    } else {
      document.head.appendChild(script);
    }
  }

  if (!pixelInitialized) {
    window.fbq("init", META_PIXEL_ID);
    pixelInitialized = true;
  }
  return window.fbq;
}

function track(
  eventName: string,
  params?: PixelParams,
  eventId?: string,
): boolean {
  const fbq = ensureMetaPixel();
  if (!fbq) return false;
  if (params && eventId) fbq("track", eventName, params, { eventID: eventId });
  else if (params) fbq("track", eventName, params);
  else fbq("track", eventName);
  return true;
}

export function trackMetaPageView(): void {
  track("PageView");
}

export interface MetaPixelProduct {
  slug: string;
  name: string;
  categoryName?: string;
  price: number;
  salePrice?: number | null;
}

function unitPrice(product: MetaPixelProduct): number {
  return product.salePrice ?? product.price;
}

function productContent(product: MetaPixelProduct, quantity: number) {
  return {
    id: product.slug,
    quantity,
    item_price: unitPrice(product),
  };
}

export function trackMetaViewContent(product: MetaPixelProduct): void {
  track("ViewContent", {
    content_ids: [product.slug],
    content_name: product.name,
    content_category: product.categoryName,
    content_type: "product",
    contents: [productContent(product, 1)],
    currency: CURRENCY,
    value: unitPrice(product),
  });
}

export function trackMetaAddToCart(
  product: MetaPixelProduct,
  quantity: number,
): void {
  if (quantity <= 0) return;
  track("AddToCart", {
    content_ids: [product.slug],
    content_name: product.name,
    content_category: product.categoryName,
    content_type: "product",
    contents: [productContent(product, quantity)],
    currency: CURRENCY,
    value: unitPrice(product) * quantity,
  });
}

export interface MetaPixelCheckoutItem {
  product: MetaPixelProduct;
  quantity: number;
}

export function trackMetaInitiateCheckout(
  items: MetaPixelCheckoutItem[],
  value: number,
): void {
  if (items.length === 0) return;
  track("InitiateCheckout", {
    content_ids: items.map(({ product }) => product.slug),
    content_type: "product",
    contents: items.map(({ product, quantity }) =>
      productContent(product, quantity),
    ),
    currency: CURRENCY,
    num_items: items.reduce((sum, item) => sum + item.quantity, 0),
    value,
  });
}

export interface MetaPixelPurchaseItem {
  productSlug?: string;
  productId: number;
  productName: string;
  unitPrice: number;
  quantity: number;
}

export interface MetaPixelPurchase {
  orderNumber: string;
  total: number;
  items: MetaPixelPurchaseItem[];
}

export function trackMetaPurchase(order: MetaPixelPurchase): void {
  if (trackedPurchases.has(order.orderNumber)) return;

  // A confirmation refresh/revisit must not count the same order as
  // another purchase. The order number is also the Meta eventID.
  const storageKey = `yjh-meta-purchase:${META_PIXEL_ID}:${order.orderNumber}`;
  try {
    if (window.localStorage.getItem(storageKey)) {
      trackedPurchases.add(order.orderNumber);
      return;
    }
  } catch {
    // Private mode / blocked storage: the in-memory guard still applies.
  }

  const contents = order.items.map((item) => ({
    id: item.productSlug || String(item.productId),
    quantity: item.quantity,
    item_price: item.unitPrice,
  }));
  const sent = track(
    "Purchase",
    {
      content_ids: contents.map((item) => item.id),
      content_type: "product",
      contents,
      currency: CURRENCY,
      num_items: order.items.reduce((sum, item) => sum + item.quantity, 0),
      order_id: order.orderNumber,
      value: order.total,
    },
    order.orderNumber,
  );
  if (!sent) return;

  trackedPurchases.add(order.orderNumber);
  try {
    window.localStorage.setItem(storageKey, "1");
  } catch {
    // The event has already been queued; storage is only for dedupe.
  }
}

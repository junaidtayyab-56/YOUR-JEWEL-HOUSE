// Shared building blocks: header, footer, product card, rating stars,
// newsletter form and small UI atoms used across the store.

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
AtSign,
Check,
ChevronRight,
ClipboardCheck,
Gem,
Heart,
Home,
Menu,
Package,
Search,
ShoppingBag,
Sparkles,
Star,
Truck,
User,
X,
} from "lucide-react";
import { api } from "./api";
import { FIELDS } from "./fields";
import { IMAGES, img } from "./images";
import type { MetaPixelProduct } from "./metaPixel";
import {
effectivePrice,
formatRs,
useStore,
type Order,
type Product,
type Route,
} from "./context/store";

// ------------------------------------------------------------------ atoms

export function Stars({ value, size = 13 }: { value: number; size?: number }) {
  return (
    <span
      className="inline-flex items-center gap-0.5"
      aria-label={`Rated ${value.toFixed(1)} out of 5`}
    >
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          size={size}
          className={
            i <= Math.round(value)
              ? "fill-[#c5a46d] text-[#c5a46d]"
              : "text-[#d8d0c0]"
          }
        />
      ))}
    </span>
  );
}

export function Price({
  product,
  large = false,
}: {
  product: Product;
  large?: boolean;
}) {
  const eff = effectivePrice(product);
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      <span
        className={
          large
            ? "font-display text-3xl font-medium text-[#29251f]"
            : "text-[15px] font-medium tracking-wide text-[#29251f]"
        }
      >
        {formatRs(eff)}
      </span>
      {product.salePrice != null && (
        <span
          className={
            large
              ? "text-lg text-[#81796e] line-through"
              : "text-[13px] text-[#81796e] line-through"
          }
        >
          {formatRs(product.price)}
        </span>
      )}
      {product.salePrice != null && (
        <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#a98850]">
          Save {formatRs(product.price - product.salePrice)}
        </span>
      )}
    </span>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="text-[11px] font-medium uppercase tracking-[0.28em] text-[#a98850]">
      {children}
    </p>
  );
}

// ------------------------------------------------------------ order tracking

/** Customer-facing label for an order status. */
export function orderStatusLabel(status: string): string {
  switch (status) {
    case "placed":
      return "Pending";
    case "confirmed":
      return "Confirmed";
    case "processing":
      return "Preparing";
    case "shipped":
      return "On the way";
    case "delivered":
      return "Delivered";
    case "cancelled":
      return "Cancelled";
    case "returned":
      return "Returned";
    default:
      return status;
  }
}

function trackingDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-PK", { day: "numeric", month: "short" });
}

function expectedDelivery(order: Order): { days: string; dates: string | null } | null {
  if (order.etaMinDays == null || order.etaMaxDays == null) return null;
  const days =
    order.etaMinDays === order.etaMaxDays
      ? `${order.etaMinDays} ${order.etaMinDays === 1 ? "day" : "days"}`
      : `${order.etaMinDays}–${order.etaMaxDays} days`;
  let dates: string | null = null;
  if (order.dispatchedAt) {
    const dispatched = new Date(order.dispatchedAt);
    if (!Number.isNaN(dispatched.getTime())) {
      const from = new Date(dispatched);
      from.setDate(from.getDate() + order.etaMinDays);
      const to = new Date(dispatched);
      to.setDate(to.getDate() + order.etaMaxDays);
      const fmt = (d: Date) =>
        d.toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" });
      dates = order.etaMinDays === order.etaMaxDays ? fmt(from) : `${fmt(from)} – ${fmt(to)}`;
    }
  }
  return { days, dates };
}

/**
 * Customer order tracking: Pending → Confirmed → On the way → Delivered,
 * with the dispatch date, the estimated delivery window the admin set at
 * dispatch (e.g. 4–6 days) and any custom message from the store.
 */
export function OrderTracking({ order }: { order: Order }) {
  const expected = expectedDelivery(order);
  const stepIndex =
    order.status === "placed"
      ? 0
      : order.status === "confirmed" || order.status === "processing"
        ? 1
        : order.status === "shipped"
          ? 2
          : order.status === "delivered"
            ? 3
            : -1;
  const steps = [
    { label: "Pending", icon: Package, date: trackingDate(order.createdAt) },
    {
      label: order.status === "processing" ? "Preparing" : "Confirmed",
      icon: ClipboardCheck,
      date: null as string | null,
    },
    { label: "On the way", icon: Truck, date: trackingDate(order.dispatchedAt) },
    { label: "Delivered", icon: Home, date: trackingDate(order.deliveredAt) },
  ];
  const headline =
    order.status === "placed"
      ? "Pending — your order has been received. We will update here as soon as it is dispatched."
      : order.status === "confirmed"
        ? "Confirmed — your order is being prepared for dispatch."
        : order.status === "processing"
          ? "Preparing — your order is being packed for dispatch."
          : order.status === "shipped"
            ? expected
              ? `On the way — your order is expected to reach you in ${expected.days}${expected.dates ? ` (${expected.dates})` : ""}.`
              : "On the way — your order has been dispatched and is on its way to you."
            : order.status === "delivered"
              ? "Delivered — thank you for shopping with YOUR JEWEL HOUSE."
              : order.status === "cancelled"
                ? "This order was cancelled."
                : order.status === "returned"
                  ? "This order was returned."
                  : `Status: ${orderStatusLabel(order.status)}`;

  return (
    <div className="mt-4 border border-[#f1ede5] bg-[#faf8f4] p-4">
      <p className="flex items-start gap-2 text-sm font-light leading-relaxed text-[#5c554b]">
        <Truck size={16} className="mt-0.5 shrink-0 text-[#a98850]" aria-hidden />
        <span>{headline}</span>
      </p>
      {stepIndex >= 0 && (
        <ol aria-label="Order progress" className="relative mt-5 grid grid-cols-4">
          <span
            aria-hidden
            className="absolute left-[12.5%] right-[12.5%] top-4 h-0.5 bg-[#e8e2d8]"
          />
          <span
            aria-hidden
            className="absolute left-[12.5%] top-4 h-0.5 bg-[#c5a46d] transition-all"
            style={{ width: `${(stepIndex / 3) * 75}%` }}
          />
          {steps.map((step, i) => {
            const done = i < stepIndex;
            const current = i === stepIndex;
            return (
              <li
                key={step.label}
                aria-current={current ? "step" : undefined}
                className="relative flex flex-col items-center px-1 text-center"
              >
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-full ring-1 ${
                    done || current
                      ? "bg-[var(--accent)] text-[var(--on-accent)] ring-[#c5a46d]"
                      : "bg-white text-[#a89e8f] ring-[#e8e2d8]"
                  }`}
                >
                  {done ? <Check size={15} aria-hidden /> : <step.icon size={15} aria-hidden />}
                </span>
                <span
                  className={`mt-2 text-[10px] font-semibold uppercase tracking-[0.08em] sm:text-[11px] ${
                    current ? "text-[#29251f]" : done ? "text-[#a98850]" : "text-[#a89e8f]"
                  }`}
                >
                  {step.label}
                </span>
                {step.date && (
                  <span className="mt-0.5 text-[10px] font-light text-[#81796e]">{step.date}</span>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {order.status === "shipped" && expected && (
        <p className="mt-4 text-center text-[13px] font-light text-[#81796e]">
          Estimated delivery:{" "}
          <strong className="font-medium text-[#29251f]">{expected.days}</strong>
          {expected.dates ? <> · {expected.dates}</> : null}
          {order.dispatchedAt ? (
            <>
              {" "}
              · Dispatched{" "}
              {new Date(order.dispatchedAt).toLocaleDateString("en-PK", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </>
          ) : null}
        </p>
      )}
      {order.trackingMessage && (
        <div className="mt-4 border border-[#e8e2d8] bg-white px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#a98850]">
            Message from YOUR JEWEL HOUSE
          </p>
          <p className="mt-1.5 whitespace-pre-line text-sm font-light leading-relaxed text-[#5c554b]">
            {order.trackingMessage}
          </p>
        </div>
      )}
    </div>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  action,
}: {
  eyebrow: string;
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <Eyebrow>{eyebrow}</Eyebrow>
        <h2 className="font-display mt-2 text-3xl font-medium text-[#29251f] sm:text-4xl">
          {title}
        </h2>
      </div>
      {action}
    </div>
  );
}

export function SkeletonCard() {
  return (
    <div aria-hidden className="animate-pulse">
      <div className="aspect-[4/5] bg-[#f1ede5]" />
      <div className="mt-3 h-3 w-2/3 bg-[#f1ede5]" />
      <div className="mt-2 h-3 w-1/3 bg-[#f1ede5]" />
    </div>
  );
}

// ------------------------------------------------------------ product card

// The storefront wordmark in its brand colours — YOUR in champagne
// gold, JEWEL in royal burgundy, HOUSE in espresso brown. Typography,
// size and spacing stay exactly as designed; only the colours differ.
// If the store is renamed in Settings, words colour by position.
const BRAND_WORD_COLORS = ["#C19A55", "#702F43", "#392D29"];

export function BrandName({
  name,
  className = "",
}: {
  name: string;
  className?: string;
}) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (
    <span className={className}>
      {words.map((word, i) => (
        <span
          key={`${word}-${i}`}
          style={{ color: BRAND_WORD_COLORS[Math.min(i, 2)] }}
        >
          {i > 0 ? " " : ""}
          {word}
        </span>
      ))}
    </span>
  );
}

// Option 2 logo — YJ Monogram Seal: thin double ring (gold outer,
// burgundy inner), "YJ" (Y gold, J burgundy) topped by a small gold
// diamond. Sits left of the wordmark in the header lockup; the same
// artwork ships as public/logo-mark.svg / public/logo.svg.
export function LogoMark({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 120"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <circle cx="60" cy="60" r="56" fill="none" stroke="#C19A55" strokeWidth="3" />
      <circle cx="60" cy="60" r="48.5" fill="none" stroke="#702F43" strokeWidth="1.8" />
      <rect x="55" y="13" width="10" height="10" transform="rotate(45 60 18)" fill="#C5A46D" />
      <text
        x="60"
        y="80"
        textAnchor="middle"
        fontSize="46"
        fontWeight="600"
        letterSpacing="1"
        className="font-display"
      >
        <tspan fill="#C19A55">Y</tspan>
        <tspan fill="#702F43">J</tspan>
      </text>
    </svg>
  );
}

export function ProductCard({ product }: { product: Product }) {
  const { navigate, addToCart, wishlistIds, toggleWishlist, cart } = useStore();
  // The store add accepts an optional stock ceiling as its third
  // argument. Call it through that wider signature so this file also
  // compiles against store builds whose type declares two parameters.
  const addWithStockCap = addToCart as (
    productId: number,
    qty?: number,
    maxStock?: number,
    trackingProduct?: MetaPixelProduct,
  ) => void;
  const inWishlist = wishlistIds.includes(product.id);
  // Unlimited-orders products (admin option) are never sold out and
  // never fill the bag: their stock quantity does not limit orders.
  const soldOut = !product.unlimitedOrders && product.stock <= 0;
  const inBag = cart.find((l) => l.productId === product.id)?.qty ?? 0;
  const bagFull = !soldOut && !product.unlimitedOrders && inBag >= product.stock;
  return (
    <article className="group fade-in">
      <div className="relative overflow-hidden bg-[#f1ede5]">
        <button
          type="button"
          aria-label={`View ${product.name}`}
          onClick={() => navigate({ name: "product", slug: product.slug })}
          className="block w-full cursor-pointer"
        >
          <img
            src={img(product.images[0])}
            alt={product.name}
            loading="lazy"
            className="aspect-[4/5] w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
          />
        </button>
        {product.salePrice != null && !soldOut && (
          <span className="absolute left-3 top-3 bg-[#29251f] px-2 py-1 text-[10px] font-medium uppercase tracking-[0.16em] text-[#faf8f4]">
            Sale
          </span>
        )}
        {soldOut && (
          <span className="absolute left-3 top-3 bg-[#81796e] px-2 py-1 text-[10px] font-medium uppercase tracking-[0.16em] text-white">
            Out of Stock
          </span>
        )}
        <button
          type="button"
          aria-label={
            inWishlist
              ? `Remove ${product.name} from wishlist`
              : `Add ${product.name} to wishlist`
          }
          aria-pressed={inWishlist}
          onClick={() => toggleWishlist(product)}
          className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 shadow-sm transition hover:bg-white"
        >
          <Heart
            size={17}
            className={inWishlist ? "fill-[#c5a46d] text-[#c5a46d]" : "text-[#29251f]"}
          />
        </button>
        {!soldOut && (
          <button
            type="button"
            disabled={bagFull}
            onClick={() =>
              addWithStockCap(
                product.id,
                1,
                product.unlimitedOrders ? undefined : product.stock,
                product,
              )
            }
            className="absolute inset-x-0 bottom-0 translate-y-0 bg-[#29251f]/90 py-3 text-[11px] font-medium uppercase tracking-[0.2em] text-[#faf8f4] backdrop-blur transition hover:bg-[#29251f] disabled:cursor-not-allowed disabled:bg-[#81796e]/90 sm:translate-y-full sm:group-hover:translate-y-0"
          >
            {bagFull ? `All ${product.stock} in your bag` : "Add to Bag"}
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={() => navigate({ name: "product", slug: product.slug })}
        className="mt-3 block w-full cursor-pointer text-left"
      >
        <p className="text-[10px] uppercase tracking-[0.2em] text-[#81796e]">
          {product.categoryName}
        </p>
        <h3 className="font-display mt-1 text-[19px] font-medium leading-snug text-[#29251f]">
          {product.name}
        </h3>
        <span className="mt-1 flex items-center gap-2">
          <Price product={product} />
          {product.ratingCount > 0 && (
            <span className="inline-flex items-center gap-1 text-xs text-[#81796e]">
              <Stars value={product.ratingAvg} />({product.ratingCount})
            </span>
          )}
        </span>
        <span
          className={`mt-1.5 flex items-center gap-1.5 text-xs ${
            soldOut
              ? "font-medium text-[#9c3d2e]"
              : !product.unlimitedOrders && product.stock <= 5
                ? "font-semibold text-[#9c3d2e]"
                : "text-[#4c6b4f]"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              soldOut
                ? "bg-[#9c3d2e]"
                : !product.unlimitedOrders && product.stock <= 5
                  ? "bg-[#9c3d2e]"
                  : "bg-[#4c6b4f]"
            }`}
          />
          {soldOut
            ? "Out of Stock"
            : !product.unlimitedOrders && product.stock <= 5
              ? `Only ${product.stock} left in stock`
              : "In stock"}
        </span>
        {product.paymentOption === "advance" && (
          <span className="mt-1 block text-xs font-medium text-[#a98850]">
            Advance payment — pay before dispatch
          </span>
        )}
      </button>
    </article>
  );
}

// ------------------------------------------------------------------ header

const NAV: Array<{ label: string; category?: string }> = [
  { label: "Shop All" },
  { label: "Earrings", category: "earrings" },
  { label: "Necklaces", category: "necklaces" },
  { label: "Rings", category: "rings" },
  { label: "Bracelets", category: "bracelets" },
  { label: "Bangles", category: "bangles" },
  { label: "Sets", category: "jewellery-sets" },
  { label: "Anklets", category: "anklets" },
];

export function Header() {
  const {
    navigate,
    route,
    cartCount,
    wishlistIds,
    isSignedIn,
    sessionLoading,
    customer,
  } = useStore();
  // The profile icon asks for login only when there is truly no
  // account session. While the saved session is restoring (and once
  // it has), it opens the account — a customer who created an
  // account once does not sign in again on this device.
  const profileRoute: Route =
    isSignedIn || sessionLoading ? { name: "account" } : { name: "login" };
  const storefront = useQuery({
    queryKey: ["storefront"],
    queryFn: () => api.getStorefront({}),
  });
  const settings = storefront.data?.settings ?? {};
  // Custom logo (Admin → Homepage → Logo): an uploaded logo or a
  // library picture replaces the default YJ seal + wordmark lockup.
  // Until settings have settled we render neither — an empty brand
  // slot of the same height — so a custom logo never flashes the
  // default first (same no-flash rule as the hero picture).
  const logoSettled = storefront.isSuccess || storefront.isError;
  const customLogoSrc =
    settings["logo_source"] === "upload"
      ? settings["logo_image_url"] || ""
      : settings["logo_source"] === "library" &&
          settings["logo_image_key"] &&
          IMAGES[settings["logo_image_key"]]
        ? IMAGES[settings["logo_image_key"]]
        : "";
  const [logoLoadedSrc, setLogoLoadedSrc] = useState("");
  const [logoFailedSrc, setLogoFailedSrc] = useState("");
  useEffect(() => {
    if (!customLogoSrc) return;
    let cancelled = false;
    const probe = new Image();
    probe.onload = () => { if (!cancelled) setLogoLoadedSrc(customLogoSrc); };
    probe.onerror = () => { if (!cancelled) setLogoFailedSrc(customLogoSrc); };
    probe.src = customLogoSrc;
    if (probe.complete && probe.naturalWidth > 0) setLogoLoadedSrc(customLogoSrc);
    return () => { cancelled = true; };
  }, [customLogoSrc]);
  const showCustomLogo =
    Boolean(customLogoSrc) && logoLoadedSrc === customLogoSrc;
  const logoPending =
    !logoSettled ||
    (Boolean(customLogoSrc) &&
      !showCustomLogo &&
      logoFailedSrc !== customLogoSrc);
  // Favicon follows the custom logo; removing it in Admin restores
  // the default YJ favicon.
  useEffect(() => {
    if (!logoSettled) return;
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (link) link.href = showCustomLogo ? customLogoSrc : "/favicon.svg";
  }, [logoSettled, showCustomLogo, customLogoSrc]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");

  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    setMenuOpen(false);
    setSearchOpen(false);
    navigate({ name: "shop", search: query.trim() || undefined });
  };

  const closeAndNavigate = (next: Route) => {
    setMenuOpen(false);
    navigate(next);
  };
  const primaryMenuItems = [
    {
      label: "Home",
      active: route.name === "home",
      onClick: () => closeAndNavigate({ name: "home" }),
    },
    ...NAV.map((item) => ({
      label: item.label,
      active: route.name === "shop" && route.category === item.category,
      onClick: () => closeAndNavigate({ name: "shop", category: item.category }),
    })),
  ];
  const secondaryMenuItems = [
    {
      label: isSignedIn || sessionLoading ? "My Account" : "Sign In",
      icon: User,
      badge: undefined as number | undefined,
      active:
        route.name === "account" ||
        route.name === "login" ||
        route.name === "register" ||
        route.name === "forgot" ||
        route.name === "reset",
      onClick: () => closeAndNavigate(profileRoute),
    },
    {
      label: "Wishlist",
      icon: Heart,
      badge: wishlistIds.length > 0 ? wishlistIds.length : undefined,
      active: route.name === "wishlist",
      onClick: () => closeAndNavigate({ name: "wishlist" }),
    },
    {
      label: "Our Story",
      icon: Sparkles,
      badge: undefined as number | undefined,
      active: route.name === "info" && route.page === "about",
      onClick: () => closeAndNavigate({ name: "info", page: "about" }),
    },
  ];
  const menuItemClass = (active: boolean) =>
    `group flex min-h-11 w-full items-center gap-3 rounded-[4px] px-3.5 py-2.5 text-left transition duration-200 ${
      active
        ? "bg-[#efe0c6] text-[#5f4630] shadow-[inset_0_0_0_1px_#d8bf96]"
        : "text-[#29251f] hover:translate-x-0.5 hover:bg-white/75"
    }`;

  return (
    <header className="sticky top-0 z-40">
      <div className="bg-[#29251f] px-4 py-2 text-center">
        <p className="text-[10px] font-light uppercase tracking-[0.14em] text-[#e8e2d8] sm:text-[11px] sm:tracking-[0.22em]">
          {settings["announcement"] ??
            "Complimentary delivery across Pakistan on orders over Rs. 5,000"}
        </p>
      </div>
      <div className="relative z-[60] border-b border-[#e8e2d8] bg-[#faf8f4]/95 pt-safe backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-1 px-3 py-3 sm:gap-2 sm:px-6">
          <div className="flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
              className="flex h-10 w-10 items-center justify-center lg:hidden"
            >
              {menuOpen ? <X size={21} /> : <Menu size={21} />}
            </button>
            <button
              type="button"
              aria-label="Search the collection"
              onClick={() => {
                setMenuOpen(false);
                setSearchOpen((v) => !v);
              }}
              className="flex h-10 w-10 items-center justify-center"
            >
              <Search size={19} />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              navigate({ name: "home" });
            }}
            className="flex min-w-0 cursor-pointer items-center gap-1.5 px-1 min-[420px]:gap-2.5 sm:gap-3"
            aria-label="YOUR JEWEL HOUSE — home"
          >
            {logoPending ? (
              <span aria-hidden className="block h-7 min-[420px]:h-10 sm:h-12" />
            ) : showCustomLogo ? (
              <img
                src={customLogoSrc}
                alt={settings["store_name"] ?? "YOUR JEWEL HOUSE"}
                className="h-9 w-auto max-w-[46vw] shrink-0 object-contain min-[420px]:h-11 sm:h-14 sm:max-w-[320px]"
              />
            ) : (
              <>
                <LogoMark className="h-7 w-7 shrink-0 min-[360px]:h-8 min-[360px]:w-8 min-[420px]:h-10 min-[420px]:w-10 sm:h-12 sm:w-12" />
                <span className="min-w-0 text-left">
                  <span className="font-display block whitespace-nowrap text-[11px] font-semibold uppercase leading-none tracking-[0.05em] min-[360px]:text-[13px] min-[360px]:tracking-[0.08em] min-[420px]:text-[17px] min-[420px]:tracking-[0.14em] sm:text-2xl sm:tracking-[0.18em]">
                    <BrandName name={settings["store_name"] ?? "YOUR JEWEL HOUSE"} />
                  </span>
                  <span className="mt-1 hidden whitespace-nowrap text-[9px] uppercase tracking-[0.42em] text-[#a98850] min-[520px]:block">
                    Fine Artificial Jewellery
                  </span>
                </span>
              </>
            )}
          </button>

          <div className="flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              aria-label={
                isSignedIn
                  ? `Account of ${customer?.fullName ?? ""}`
                  : sessionLoading
                    ? "My account"
                    : "Sign in"
              }
              onClick={() => {
                setMenuOpen(false);
                navigate(profileRoute);
              }}
              className="flex h-10 w-10 items-center justify-center"
            >
              <User size={19} />
            </button>
            <button
              type="button"
              aria-label={`Wishlist, ${wishlistIds.length} items`}
              onClick={() => {
                setMenuOpen(false);
                navigate({ name: "wishlist" });
              }}
              className="relative hidden h-10 w-10 items-center justify-center min-[520px]:flex"
            >
              <Heart size={19} />
              {wishlistIds.length > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#c5a46d] px-1 text-[10px] font-semibold text-white">
                  {wishlistIds.length}
                </span>
              )}
            </button>
            <button
              type="button"
              aria-label={`Shopping bag, ${cartCount} items`}
              onClick={() => {
                setMenuOpen(false);
                navigate({ name: "cart" });
              }}
              className="relative flex h-10 w-10 items-center justify-center"
            >
              <ShoppingBag size={19} />
              {cartCount > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#c5a46d] px-1 text-[10px] font-semibold text-white">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>

        <nav aria-label="Categories" className="hidden justify-center gap-8 pb-3 lg:flex">
          {NAV.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() =>
                navigate({ name: "shop", category: item.category })
              }
              className={`text-[11px] font-medium uppercase tracking-[0.22em] transition hover:text-[#a98850] ${
                route.name === "shop" && route.category === item.category
                  ? "text-[#a98850]"
                  : "text-[#29251f]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {searchOpen && (
          <form
            onSubmit={submitSearch}
            className="border-t border-[#e8e2d8] px-4 py-3"
            role="search"
          >
            <div className="mx-auto flex max-w-xl items-center gap-2">
              <label htmlFor="site-search" className="sr-only">
                Search jewellery
              </label>
              <input
                id="site-search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search earrings, necklaces, sets…"
                className="h-11 min-w-0 flex-1 border border-[#e8e2d8] bg-white px-4 text-sm outline-none placeholder:text-[#81796e] focus:border-[#c5a46d]"
              />
              <button
                type="submit"
                className="h-11 bg-[#29251f] px-5 text-[11px] font-medium uppercase tracking-[0.18em] text-[#faf8f4]"
              >
                Search
              </button>
            </div>
          </form>
        )}
      </div>

      {menuOpen && (
        <div
          className="fixed inset-0 z-[70] lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Store menu"
        >
          <div
            aria-hidden
            className="sidebar-backdrop absolute inset-0 bg-[#29251f]/45 backdrop-blur-[2px]"
            onClick={() => setMenuOpen(false)}
          />
          <aside className="sidebar-drawer store-sidebar-surface absolute inset-y-0 left-0 flex w-[88%] max-w-[340px] flex-col overflow-hidden border-r border-[#e2d3b8] shadow-[24px_0_60px_rgba(57,45,41,0.22)]">
            <div className="px-5 pb-4 pt-safe">
              <div className="flex items-start justify-between gap-4 pt-4">
                <button
                  type="button"
                  aria-label="YOUR JEWEL HOUSE — home"
                  onClick={() => closeAndNavigate({ name: "home" })}
                  className="flex min-w-0 items-center gap-2.5 text-left"
                >
                  {showCustomLogo ? (
                    <img
                      src={customLogoSrc}
                      alt={settings["store_name"] ?? "YOUR JEWEL HOUSE"}
                      className="h-11 w-auto max-w-[220px] shrink-0 object-contain"
                    />
                  ) : (
                    <>
                      <LogoMark className="h-10 w-10 shrink-0" />
                      <span className="min-w-0">
                        <span className="font-display block whitespace-nowrap text-[16px] font-semibold uppercase leading-none tracking-[0.08em]">
                          <BrandName name={settings["store_name"] ?? "YOUR JEWEL HOUSE"} />
                        </span>
                        <span className="mt-2 block text-[9px] font-medium uppercase tracking-[0.34em] text-[#a98850]">
                          Fine Artificial Jewellery
                        </span>
                      </span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Close menu"
                  onClick={() => setMenuOpen(false)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#e2d3b8] bg-white/75 text-[#29251f] shadow-sm transition hover:bg-white"
                >
                  <X size={20} />
                </button>
              </div>
              <div aria-hidden className="mt-4 flex items-center gap-3">
                <span className="h-px flex-1 bg-[#d8bf96]" />
                <span className="h-2 w-2 rotate-45 bg-[#c5a46d]" />
                <span className="h-px flex-1 bg-[#d8bf96]" />
              </div>
            </div>

            <nav aria-label="Mobile" className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
              <p className="flex items-center gap-2 px-2 text-[10px] font-semibold uppercase tracking-[0.28em] text-[#a98850]">
                <Gem size={14} aria-hidden />
                Shop the collection
              </p>
              <div className="mt-2.5 space-y-0.5">
                {primaryMenuItems.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    aria-current={item.active ? "page" : undefined}
                    onClick={item.onClick}
                    className={menuItemClass(item.active)}
                  >
                    <span
                      aria-hidden
                      className={`h-1.5 w-1.5 shrink-0 rotate-45 ${
                        item.active ? "bg-[#a98850]" : "border border-[#c5a46d] bg-white/70"
                      }`}
                    />
                    <span className="flex-1 text-[13px] font-medium uppercase tracking-[0.18em]">
                      {item.label}
                    </span>
                    <ChevronRight
                      size={16}
                      aria-hidden
                      className={item.active ? "text-[#a98850]" : "text-[#c5a46d]"}
                    />
                  </button>
                ))}
              </div>

              <p className="mt-5 px-2 text-[10px] font-semibold uppercase tracking-[0.28em] text-[#a98850]">
                Account &amp; more
              </p>
              <div className="mt-2.5 space-y-0.5">
                {secondaryMenuItems.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    aria-current={item.active ? "page" : undefined}
                    onClick={item.onClick}
                    className={menuItemClass(item.active)}
                  >
                    <span
                      aria-hidden
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                        item.active
                          ? "bg-white/80 text-[#a98850]"
                          : "bg-white/65 text-[#81796e]"
                      }`}
                    >
                      <item.icon size={17} />
                    </span>
                    <span className="flex-1 text-[13px] font-medium uppercase tracking-[0.18em]">
                      {item.label}
                    </span>
                    {item.badge != null && (
                      <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#c5a46d] px-1.5 text-[11px] font-semibold text-white">
                        {item.badge}
                      </span>
                    )}
                    <ChevronRight size={16} aria-hidden className="text-[#c5a46d]" />
                  </button>
                ))}
              </div>
            </nav>

            <div className="border-t border-[#e2d3b8] bg-white/45 px-5 pt-3 pb-safe">
              <div className="flex items-start gap-3 pb-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#efe0c6] text-[#a98850]">
                  <Truck size={17} aria-hidden />
                </span>
                <span>
                  <span className="block text-[12px] font-semibold uppercase tracking-[0.16em] text-[#29251f]">
                    COD & Advance Payment
                  </span>
                  <span className="mt-0.5 block text-[13px] font-light leading-snug text-[#81796e]">
                    As marked on each piece · delivered across Pakistan
                  </span>
                </span>
              </div>
            </div>
          </aside>
        </div>
      )}
    </header>
  );
}

// ------------------------------------------------------------------ footer

export function NewsletterForm({ tone = "light" }: { tone?: "light" | "dark" }) {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const subscribe = useMutation({
    mutationFn: () => api.subscribeNewsletter({ email: email.trim() }),
    onSuccess: (res) => {
      setDone(
        res.already
          ? "You are already on the list — welcome back."
          : "Thank you. You are on the list.",
      );
      setEmail("");
    },
    onError: (err) =>
      setError(err instanceof Error ? err.message : "Please check the email and try again."),
  });
  if (done) {
    return (
      <p className={tone === "dark" ? "text-sm text-[#e8e2d8]" : "text-sm text-[#29251f]"}>
        {done}
      </p>
    );
  }
  return (
    <div className="w-full max-w-md">
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (!email.trim()) {
          setError("Please enter your email address to subscribe.");
          return;
        }
        setError(null);
        subscribe.mutate();
      }}
      className="flex w-full"
    >
      <label htmlFor={tone === "dark" ? "nl-dark" : "nl-light"} className="sr-only">
        Email address for newsletter
      </label>
      <input
        id={tone === "dark" ? "nl-dark" : "nl-light"}
        {...FIELDS.subscribeNewsletter.email}
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Your email address"
        className={
          tone === "dark"
            ? "h-12 min-w-0 flex-1 border border-[#4a443b] bg-transparent px-4 text-sm text-[#faf8f4] outline-none placeholder:text-[#81796e] focus:border-[#c5a46d]"
            : "h-12 min-w-0 flex-1 border border-[#e8e2d8] bg-white px-4 text-sm outline-none placeholder:text-[#81796e] focus:border-[#c5a46d]"
        }
      />
      <button
        type="submit"
        disabled={subscribe.isPending}
        className="h-12 shrink-0 bg-[#c5a46d] px-5 text-[11px] font-semibold uppercase tracking-[0.18em] text-white transition hover:bg-[#a98850] disabled:opacity-60"
      >
        {subscribe.isPending ? "Joining…" : "Subscribe"}
      </button>
    </form>
    {error && (
      <p role="alert" className={`mt-2 text-left text-xs ${tone === "dark" ? "text-[#e8b4a6]" : "text-[#9c3d2e]"}`}>
        {error}
      </p>
    )}
    </div>
  );
}

export function Footer() {
  const { navigate } = useStore();
  const storefront = useQuery({
    queryKey: ["storefront"],
    queryFn: () => api.getStorefront({}),
  });
  const settings = storefront.data?.settings ?? {};
  const categories = storefront.data?.categories ?? [];
  const coupons = useQuery({
    queryKey: ["active-coupons"],
    queryFn: () => api.listActiveCoupons({}),
  });
  const offer = coupons.data?.coupons[0];
  const phone =
    settings["contact_phone"] &&
    settings["contact_phone"] !== "+92 300 123 4567"
      ? settings["contact_phone"]
      : "";

  const linkCls =
    "block py-1.5 text-left text-sm font-light text-[#cbbfa9] transition hover:text-white";
  return (
    <footer className="bg-[#29251f] text-[#faf8f4]">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="font-display text-xl font-semibold uppercase tracking-[0.18em]">
            {settings["store_name"] ?? "YOUR JEWEL HOUSE"}
          </p>
          <p className="mt-1 text-[9px] uppercase tracking-[0.42em] text-[#c5a46d]">
            Fine Artificial Jewellery
          </p>
          <p className="mt-4 max-w-xs text-sm font-light leading-relaxed text-[#cbbfa9]">
            Premium artificial jewellery, designed in Pakistan and finished by
            hand — elegance that belongs to every day, not only occasions.
          </p>
          <div className="mt-5 flex gap-3">
            <a
              href="https://www.instagram.com"
              target="_blank"
              rel="noreferrer"
              aria-label="YOUR JEWEL HOUSE on Instagram"
              className="flex h-11 w-11 items-center justify-center border border-[#4a443b] transition hover:border-[#c5a46d]"
            >
              <AtSign size={17} />
            </a>
          </div>
        </div>
        <nav aria-label="Shop">
          <p className="text-[11px] font-medium uppercase tracking-[0.26em] text-[#c5a46d]">
            Shop
          </p>
          <div className="mt-3">
            {categories.map((c) => (
              <button
                key={c.slug}
                type="button"
                className={linkCls}
                onClick={() => navigate({ name: "shop", category: c.slug })}
              >
                {c.name}
              </button>
            ))}
          </div>
        </nav>
        <nav aria-label="Customer care">
          <p className="text-[11px] font-medium uppercase tracking-[0.26em] text-[#c5a46d]">
            Customer Care
          </p>
          <div className="mt-3">
            <button type="button" className={linkCls} onClick={() => navigate({ name: "info", page: "faq" })}>FAQs</button>
            <button type="button" className={linkCls} onClick={() => navigate({ name: "info", page: "shipping" })}>Shipping Policy</button>
            <button type="button" className={linkCls} onClick={() => navigate({ name: "info", page: "returns" })}>Return &amp; Exchange</button>
            <button type="button" className={linkCls} onClick={() => navigate({ name: "info", page: "contact" })}>Contact Us</button>
            <button type="button" className={linkCls} onClick={() => navigate({ name: "track" })}>Track My Order</button>
          </div>
        </nav>
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.26em] text-[#c5a46d]">
            The Inner Circle
          </p>
          <p className="mt-3 text-sm font-light leading-relaxed text-[#cbbfa9]">
            New collections and private previews
            {offer ? (
              <>
                {" "}— plus{" "}
                {offer.description
                  ? offer.description.charAt(0).toLowerCase() + offer.description.slice(1)
                  : "a subscriber offer"}{" "}
                with code{" "}<span className="text-white">{offer.code}</span>
              </>
            ) : null}
            .
          </p>
          <div className="mt-4">
            <NewsletterForm tone="dark" />
          </div>
          <p className="mt-5 text-sm font-light text-[#cbbfa9]">
            {settings["contact_email"] ?? "care@yourjewelhouse.pk"}
            {phone ? (
              <>
                <br />
                {phone}
              </>
            ) : null}
          </p>
        </div>
      </div>
      <div className="border-t border-[#4a443b]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs font-light text-[#81796e] sm:px-6">
          <p>
            ©{" "}{new Date().getFullYear()}{" "}{settings["store_name"] ?? "YOUR JEWEL HOUSE"}.
            All prices in PKR (Rs.).
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <button type="button" className="transition hover:text-white" onClick={() => navigate({ name: "info", page: "privacy" })}>Privacy Policy</button>
            <button type="button" className="transition hover:text-white" onClick={() => navigate({ name: "info", page: "terms" })}>Terms &amp; Conditions</button>
            <button type="button" className="transition hover:text-white" onClick={() => navigate({ name: "info", page: "about" })}>About Us</button>
          </div>
        </div>
      </div>
    </footer>
  );
}

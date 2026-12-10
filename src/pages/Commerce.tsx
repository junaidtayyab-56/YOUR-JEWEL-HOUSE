// Cart, wishlist, checkout and order confirmation.

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
ArrowRight,
Banknote,
CheckCircle2,
CreditCard,
Heart,
Lock,
Minus,
Plus,
ShoppingBag,
Tag,
Trash2,
Truck,
User,
} from "lucide-react";
import { api } from "../api";
import { FIELDS } from "../fields";
import { img } from "../images";
import {
  trackMetaAddToCart,
  trackMetaInitiateCheckout,
  trackMetaPurchase,
} from "../metaPixel";
import { Eyebrow, OrderTracking, ProductCard, orderStatusLabel } from "../components";
import { useCartProducts } from "./Shop";
import {
effectivePrice,
formatRs,
useStore,
type Order,
type Product,
} from "../context/store";

function QtyControl({
  productId,
  qty,
  max,
  product,
}: {
  productId: number;
  qty: number;
  max: number;
  product?: Product;
}) {
  const { setQty } = useStore();
  const atMax = qty >= max;
  return (
    <div className="flex items-center border border-[#e8e2d8] bg-white">
      <button
        type="button"
        aria-label="Decrease quantity"
        onClick={() => setQty(productId, qty - 1)}
        className="flex h-11 w-10 items-center justify-center"
      >
        <Minus size={13} />
      </button>
      <span className="min-w-7 px-0.5 text-center text-sm font-medium" aria-live="polite">
        {qty}
      </span>
      <button
        type="button"
        aria-label="Increase quantity"
        disabled={atMax}
        aria-disabled={atMax}
        title={atMax && Number.isFinite(max) ? `Only ${max} in stock` : undefined}
        onClick={() => {
          setQty(productId, qty + 1, max);
          // One more piece entered the bag.
          if (product && !atMax) trackMetaAddToCart(product, 1);
        }}
        className="flex h-11 w-10 items-center justify-center disabled:cursor-not-allowed disabled:opacity-35"
      >
        <Plus size={13} />
      </button>
    </div>
  );
}

function EmptyState({
  icon,
  title,
  text,
  cta,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  cta: string;
}) {
  const { navigate } = useStore();
  return (
    <div className="mx-auto max-w-md px-4 py-20 text-center">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#f1ede5] text-[#a98850]">
        {icon}
      </div>
      <h1 className="font-display mt-5 text-3xl font-medium">{title}</h1>
      <p className="mt-2 font-light text-[#81796e]">{text}</p>
      <button
        type="button"
        onClick={() => navigate({ name: "shop" })}
        className="mt-6 bg-[#29251f] px-8 py-3.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#faf8f4]"
      >
        {cta}
      </button>
    </div>
  );
}

// ------------------------------------------------------- available offers

// Customers discover coupons here — on the bag and at checkout — instead
// of only the admin knowing the codes. Tapping one applies it.
export function AvailableCoupons({
  onUse,
  actionLabel,
}: {
  onUse: (code: string) => void;
  actionLabel: string;
}) {
  const coupons = useQuery({
    queryKey: ["active-coupons"],
    queryFn: () => api.listActiveCoupons({}),
  });
  const list = coupons.data?.coupons ?? [];
  if (list.length === 0) return null;
  return (
    <div className="border border-[#c5a46d]/60 bg-[#faf6ee] p-4">
      <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#a98850]">
        <Tag size={14} /> Available offers
      </p>
      <ul className="mt-3 space-y-3">
        {list.map((c) => (
          <li key={c.code} className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm">
                <span className="border border-dashed border-[#c5a46d] bg-white px-2 py-0.5 font-semibold tracking-[0.08em]">
                  {c.code}
                </span>{" "}
                <span className="font-medium">
                  {c.discountType === "percent"
                    ? `${c.discountValue}% off`
                    : `${formatRs(c.discountValue)} off`}
                </span>
              </p>
              <p className="mt-1 text-xs font-light text-[#81796e]">
                {c.description}
                {c.minSubtotal > 0
                  ? ` · on orders over ${formatRs(c.minSubtotal)}`
                  : ""}
                {c.firstOrderOnly ? " · first order only" : ""}
                {c.expiresAt
                  ? ` · ends ${new Date(c.expiresAt).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" })}`
                  : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onUse(c.code)}
              className="shrink-0 bg-[#29251f] px-3.5 py-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#faf8f4] transition hover:bg-[#c5a46d]"
            >
              {actionLabel}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// -------------------------------------------------------------------- cart

export function CartPage() {
  const {
    navigate,
    removeFromCart,
    setPendingCoupon,
    token,
    customer,
    isSignedIn,
    sessionLoading,
    goToCheckout,
  } = useStore();
  const [couponInput, setCouponInput] = useState("");
  const [cartCoupon, setCartCoupon] = useState<{ code: string; discount: number; deliveryFee: number; subtotal: number } | null>(null);
  const [couponMsg, setCouponMsg] = useState<string | null>(null);
  const { lines, subtotal, isPending } = useCartProducts();
  const storefront = useQuery({
    queryKey: ["storefront"],
    queryFn: () => api.getStorefront({}),
  });
  const fee = Number(storefront.data?.settings["delivery_fee"] ?? 250);
  const freeAbove = Number(storefront.data?.settings["free_delivery_above"] ?? 5000);
  const baseDelivery = subtotal >= freeAbove || subtotal === 0 ? 0 : fee;
  const delivery = cartCoupon ? cartCoupon.deliveryFee : baseDelivery;
  const cartDiscount = cartCoupon?.discount ?? 0;
  const remaining = freeAbove - subtotal;
  const cartCouponMutation = useMutation({
    mutationFn: (code: string) =>
      api.validateCoupon({ code: code.trim(), subtotal, token, email: customer?.email }),
    onSuccess: (res) => {
      setCartCoupon({ code: res.code, discount: res.discount, deliveryFee: res.deliveryFee, subtotal });
      setPendingCoupon(res.code);
      setCouponMsg(`${res.code} applied — ${res.description}. It stays applied at checkout.`);
    },
    onError: (err) => {
      setCartCoupon(null);
      setCouponMsg(err instanceof Error ? err.message : "That coupon code is not valid.");
    },
  });
  // A discount is priced for one subtotal; if the bag changes, clear
  // it rather than showing a stale total (checkout re-applies the
  // pending code against the final subtotal).
  useEffect(() => {
    if (cartCoupon && cartCoupon.subtotal !== subtotal) {
      setCartCoupon(null);
      setCouponMsg("Your bag changed — the coupon will be re-checked at checkout.");
    }
  }, [cartCoupon, subtotal]);
  // Stock can change while a piece sits in the bag: any line asking for
  // more than the store now holds blocks checkout until it is fixed.
  const stockIssues = lines.filter(
    ({ line, product }) => !product.unlimitedOrders && line.qty > product.stock,
  );

  if (!isPending && lines.length === 0) {
    return (
      <main>
        <EmptyState
          icon={<ShoppingBag size={26} />}
          title="Your bag is empty"
          text="Beautiful things are waiting. Start with our best sellers — they rarely stay in stock for long."
          cta="Start shopping"
        />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <Eyebrow>Review your bag</Eyebrow>
      <h1 className="font-display mt-2 text-4xl font-medium">Shopping Bag</h1>

      {remaining > 0 && lines.length > 0 && (
        <div className="mt-6 border border-[#e8e2d8] bg-[#f1ede5] px-4 py-3">
          <p className="flex items-center gap-2 text-sm">
            <Truck size={16} className="shrink-0 text-[#a98850]" />
            Add {formatRs(remaining)} more for complimentary delivery.
          </p>
          <div className="mt-2 h-1 bg-[#e8e2d8]">
            <div
              className="h-1 bg-[#c5a46d] transition-all"
              style={{ width: `${Math.min(100, (subtotal / freeAbove) * 100)}%` }}
            />
          </div>
        </div>
      )}

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_360px]">
        <ul className="divide-y divide-[#e8e2d8]">
          {lines.map(({ line, product }) => (
            <li key={line.productId} className="flex gap-4 py-5">
              <button
                type="button"
                aria-label={`View ${product.name}`}
                onClick={() => navigate({ name: "product", slug: product.slug })}
                className="shrink-0"
              >
                <img
                  src={img(product.images[0])}
                  alt={product.name}
                  className="h-28 w-22 object-cover sm:h-32 sm:w-26"
                  style={{ width: 88 }}
                />
              </button>
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.18em] text-[#81796e]">
                      {product.categoryName}
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate({ name: "product", slug: product.slug })}
                      className="font-display mt-0.5 text-left text-xl font-medium leading-snug"
                    >
                      {product.name}
                    </button>
                    {!product.unlimitedOrders && product.stock <= 0 ? (
                      <p role="alert" className="mt-1 text-xs font-medium text-[#9c3d2e]">
                        Out of Stock — this piece sold out while it was in your
                        bag. Please remove it to continue.
                      </p>
                    ) : !product.unlimitedOrders && product.stock < line.qty ? (
                      <p role="alert" className="mt-1 text-xs text-[#9c3d2e]">
                        Stock changed — only {product.stock} left in stock now.
                        Please reduce the quantity.
                      </p>
                    ) : !product.unlimitedOrders && product.stock <= 5 ? (
                      <p className="mt-1 text-xs text-[#81796e]">
                        Only {product.stock} left in stock.
                      </p>
                    ) : null}
                    {product.paymentOption === "advance" && (
                      <p className="mt-1 text-xs font-medium text-[#a98850]">
                        Advance payment — pay before dispatch
                      </p>
                    )}
                  </div>
                  <p className="shrink-0 text-[15px] font-medium">
                    {formatRs(effectivePrice(product) * line.qty)}
                  </p>
                </div>
                <div className="mt-auto flex items-center justify-between pt-3">
                  <QtyControl
                    productId={line.productId}
                    qty={line.qty}
                    product={product}
                    max={
                      product.unlimitedOrders
                        ? Number.POSITIVE_INFINITY
                        : Math.max(product.stock, 1)
                  }
                  />
                  <button
                    type="button"
                    aria-label={`Remove ${product.name} from bag`}
                    onClick={() => removeFromCart(line.productId)}
                    className="flex h-11 w-11 items-center justify-center text-[#81796e] transition hover:text-[#9c3d2e]"
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>

        <aside className="h-fit space-y-4">
          <AvailableCoupons
            actionLabel="Use at checkout"
            onUse={(code) => {
              setPendingCoupon(code);
              goToCheckout();
            }}
          />
          <div className="border border-[#e8e2d8] bg-white p-4 sm:p-6">
          <h2 className="font-display text-2xl font-medium">Order Summary</h2>
          <div className="mt-5">
            <label htmlFor="cart-coupon" className="mb-1.5 block text-xs font-medium uppercase tracking-[0.14em] text-[#81796e]">
              Coupon code (optional)
            </label>
            <div className="flex gap-2">
              <input
                id="cart-coupon"
                {...FIELDS.validateCoupon.code}
                required={false}
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                placeholder="Enter code"
                className="h-11 min-w-0 flex-1 border border-[#e8e2d8] bg-[#faf8f4] px-3 text-sm uppercase outline-none focus:border-[#c5a46d]"
              />
              <button
                type="button"
                disabled={cartCouponMutation.isPending || !couponInput.trim()}
                onClick={() => cartCouponMutation.mutate(couponInput.trim())}
                className="h-11 shrink-0 border border-[#29251f] px-4 text-[11px] font-semibold uppercase tracking-[0.16em] transition hover:bg-[#29251f] hover:text-[#faf8f4] disabled:opacity-50"
              >
                Apply
              </button>
            </div>
            {couponMsg && (
              <p className={`mt-2 text-xs ${cartCoupon ? "text-[#4c6b4f]" : "text-[#9c3d2e]"}`} role="status">
                {couponMsg}
              </p>
            )}
          </div>
          <dl className="mt-5 space-y-3 text-sm">
            <div className="flex justify-between">
              <dt className="font-light text-[#81796e]">Subtotal</dt>
              <dd className="font-medium">{formatRs(subtotal)}</dd>
            </div>
            {cartDiscount > 0 && (
              <div className="flex justify-between text-[#4c6b4f]">
                <dt className="font-light">Coupon discount ({cartCoupon?.code})</dt>
                <dd className="font-medium">− {formatRs(cartDiscount)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="font-light text-[#81796e]">Delivery</dt>
              <dd className="font-medium">
                {delivery === 0 ? "Complimentary" : formatRs(delivery)}
              </dd>
            </div>
            <div className="flex justify-between border-t border-[#e8e2d8] pt-3 text-base">
              <dt className="font-medium">Total</dt>
              <dd className="font-semibold">{formatRs(subtotal - cartDiscount + delivery)}</dd>
            </div>
          </dl>
          <p className="mt-2 text-xs font-light text-[#81796e]">
            A coupon is optional — you can check out without one. Prices are
            confirmed from our live catalogue when your order is placed.
          </p>
          {stockIssues.length > 0 && (
            <p role="alert" className="mt-5 border border-[#e5c4bb] bg-[#faf1ee] px-4 py-3 text-[13px] text-[#9c3d2e]">
              Stock has changed for {stockIssues.length}{" "}
              {stockIssues.length === 1 ? "piece" : "pieces"} in your bag.
              Please adjust the quantities marked above before checking out.
            </p>
          )}
          <button
            type="button"
            disabled={stockIssues.length > 0}
            onClick={goToCheckout}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 bg-[#29251f] py-4 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#faf8f4] transition hover:bg-[#c5a46d] disabled:cursor-not-allowed disabled:bg-[#d8d0c0]"
          >
            Proceed to Checkout <ArrowRight size={15} />
          </button>
          {!isSignedIn && !sessionLoading && (
            <p className="mt-3 text-center text-xs font-light text-[#81796e]">
              An account is needed to place an order. Create yours in a
              minute — your bag stays saved, and you stay signed in on
              this device.
            </p>
          )}
          <button
            type="button"
            onClick={() => navigate({ name: "shop" })}
            className="mt-3 w-full py-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#29251f] underline decoration-[#c5a46d] decoration-2 underline-offset-8"
          >
            Continue shopping
          </button>
          </div>
        </aside>
      </div>
    </main>
  );
}

// ---------------------------------------------------------------- wishlist

export function WishlistPage() {
  const { isSignedIn, token, wishlistIds, addToCart, navigate } = useStore();
  const server = useQuery({
    queryKey: ["wishlist", token],
    queryFn: () => api.getWishlist({ token }),
    enabled: isSignedIn,
  });
  const guest = useQuery({
    queryKey: ["wishlist-guest", wishlistIds],
    queryFn: () => api.getProductsByIds({ ids: wishlistIds }),
    enabled: !isSignedIn && wishlistIds.length > 0,
  });
  const products = isSignedIn
    ? (server.data?.products ?? [])
    : (guest.data?.products ?? []);

  if (products.length === 0) {
    return (
      <main>
        <EmptyState
          icon={<Heart size={26} />}
          title="Your wishlist awaits"
          text="Tap the heart on any piece to keep it here — for the next occasion, or just because."
          cta="Discover the collection"
        />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <Eyebrow>Saved pieces</Eyebrow>
      <h1 className="font-display mt-2 text-4xl font-medium">My Wishlist</h1>
      {!isSignedIn && (
        <p className="mt-3 max-w-lg text-sm font-light text-[#81796e]">
          You are browsing as a guest — this list lives on this device.{" "}
          <button
            type="button"
            onClick={() => navigate({ name: "login" })}
            className="font-medium text-[#a98850] underline underline-offset-4"
          >
            Sign in
          </button>{" "}
          and we will save it to your account.
        </p>
      )}
      <div className="mt-8 grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4">
        {products.map((p) => (
          <div key={p.id}>
            <ProductCard product={p} />
            <button
              type="button"
              disabled={!p.unlimitedOrders && p.stock <= 0}
              onClick={() =>
                addToCart(
                  p.id,
                  1,
                  p.unlimitedOrders ? undefined : p.stock,
                  p,
                )
              }
              className="mt-2 w-full border border-[#29251f] py-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] transition hover:bg-[#29251f] hover:text-[#faf8f4] disabled:cursor-not-allowed disabled:border-[#d8d0c0] disabled:text-[#81796e] disabled:hover:bg-transparent"
            >
              {!p.unlimitedOrders && p.stock <= 0 ? "Out of Stock" : "Move to bag"}
            </button>
          </div>
        ))}
      </div>
    </main>
  );
}

// ---------------------------------------------------------------- checkout

const inputCls =
  "h-12 w-full border border-[#e8e2d8] bg-white px-4 text-sm outline-none placeholder:text-[#a89e8f] focus:border-[#c5a46d]";
const labelCls =
  "mb-1.5 block text-xs font-medium uppercase tracking-[0.14em] text-[#81796e]";

export function CheckoutPage() {
  const {
    navigate,
    token,
    customer,
    isSignedIn,
    sessionLoading,
    clearCart,
    pendingCoupon,
    setPendingCoupon,
  } = useStore();
  const { lines, subtotal, refetch: refetchCartProducts } = useCartProducts();
  const storefront = useQuery({
    queryKey: ["storefront"],
    queryFn: () => api.getStorefront({}),
  });
  const addresses = useQuery({
    queryKey: ["addresses", token],
    queryFn: () => api.listAddresses({ token }),
    enabled: Boolean(customer),
  });

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [street, setStreet] = useState("");
  const [city, setCity] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [instructions, setInstructions] = useState("");
  const [couponInput, setCouponInput] = useState("");
  const [applied, setApplied] = useState<{ code: string; discount: number; deliveryFee: number; subtotal: number } | null>(null);
  const [couponMsg, setCouponMsg] = useState<string | null>(null);
  const [payment, setPayment] = useState<"cod" | "online">("cod");
  // Payment follows the admin's per-product choice: if any piece in
  // the bag is set to advance payment, the whole order is paid
  // first (before dispatch) and Cash on Delivery is not offered.
  // The server derives the same rule from the products themselves.
  const advanceLines = lines.filter(
    ({ product }) => product.paymentOption === "advance",
  );
  const advanceRequired = advanceLines.length > 0;
  const [formError, setFormError] = useState<string | null>(null);
  const [prefilledFor, setPrefilledFor] = useState<number | null>(null);

  // Prefill from the account + default address once they load.
  if (customer && prefilledFor !== customer.id) {
    setPrefilledFor(customer.id);
    setFullName(customer.fullName);
    setEmail(customer.email);
    setPhone(customer.phone);
    const def = addresses.data?.addresses.find((a) => a.isDefault) ??
      addresses.data?.addresses[0];
    if (def) {
      setStreet(def.street);
      setCity(def.city);
      setPostalCode(def.postalCode);
      setInstructions(def.instructions);
      if (def.phone) setPhone(def.phone);
    }
  }

  const fee = Number(storefront.data?.settings["delivery_fee"] ?? 250);
  const freeAbove = Number(storefront.data?.settings["free_delivery_above"] ?? 5000);
  // Stock is re-checked here against the live catalogue (the summary
  // below reads fresh product data), and the server re-validates once
  // more — including against Supabase — when the order is placed.
  const stockIssues = lines.filter(
    ({ line, product }) => !product.unlimitedOrders && line.qty > product.stock,
  );
  const baseDelivery = subtotal >= freeAbove || subtotal === 0 ? 0 : fee;
  const discount = applied?.discount ?? 0;
  const delivery = applied ? applied.deliveryFee : baseDelivery;
  const total = subtotal - discount + delivery;

  // Meta Pixel InitiateCheckout — once, when the signed-in customer
  // actually reaches the checkout form with pieces in the bag.
  const initiateCheckoutTracked = useRef(false);
  useEffect(() => {
    if (
      initiateCheckoutTracked.current ||
      sessionLoading ||
      !isSignedIn ||
      lines.length === 0
    ) {
      return;
    }
    initiateCheckoutTracked.current = true;
    trackMetaInitiateCheckout(
      lines.map(({ line, product }) => ({ product, quantity: line.qty })),
      subtotal,
    );
  }, [isSignedIn, lines, sessionLoading, subtotal]);

  const couponMutation = useMutation({
    mutationFn: (code: string) =>
      api.validateCoupon({ code: code.trim(), subtotal, token, email: email.trim() || customer?.email }),
    onSuccess: (res) => {
      setApplied({ code: res.code, discount: res.discount, deliveryFee: res.deliveryFee, subtotal });
      setCouponMsg(`${res.code} applied — ${res.description}.`);
    },
    onError: (err) => {
      setApplied(null);
      setCouponMsg(err instanceof Error ? err.message : "That coupon code is not valid.");
    },
  });

  useEffect(() => {
    if (applied && applied.subtotal !== subtotal) {
      setApplied(null);
      setCouponMsg("Your order changed — please apply the coupon again so the discount is re-checked.");
    }
  }, [applied, subtotal]);

  const orderMutation = useMutation({
    mutationFn: () =>
      api.placeOrder({
        token,
        items: lines.map(({ line }) => ({
          productId: line.productId,
          quantity: line.qty,
        })),
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        street: street.trim(),
        city: city.trim(),
        postalCode: postalCode.trim(),
        instructions: instructions.trim(),
        couponCode: applied?.code ?? "",
        paymentMethod: advanceRequired ? "advance" : payment,
      }),
    onSuccess: (res) => {
      clearCart();
      navigate({ name: "confirmation", orderNumber: res.order.orderNumber });
    },
    onError: (err) =>
      setFormError(
        err instanceof Error ? err.message : "Your order could not be placed. Please try again.",
      ),
  });

  // A coupon chosen on the bag page ("Use at checkout") is applied here
  // automatically as soon as the bag has loaded.
  useEffect(() => {
    if (pendingCoupon && lines.length > 0 && subtotal > 0 && !applied) {
      setCouponInput(pendingCoupon);
      couponMutation.mutate(pendingCoupon);
      setPendingCoupon("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingCoupon, lines.length, subtotal]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (lines.length === 0) {
      setFormError("Your bag is empty.");
      return;
    }
    // Live stock re-check at the moment of ordering: re-read the bag's
    // products right now (stock may have changed since this page
    // loaded) and refuse before anything is sent if any line asks for
    // more than the store holds. The server checks once more inside
    // place_order, so an over-stock order cannot be saved either way.
    const fresh = await refetchCartProducts();
    const freshById = new Map(
      (fresh.data?.products ?? []).map((p) => [p.id, p]),
    );
    const freshIssues = lines
      .map(({ line, product }) => ({
        line,
        product: freshById.get(line.productId) ?? product,
      }))
      .filter(
        ({ line, product }) =>
          !product.unlimitedOrders && line.qty > product.stock,
      );
    if (freshIssues.length > 0) {
      const first = freshIssues[0]!;
      setFormError(
        first.product.stock <= 0
          ? `${first.product.name} is now Out of Stock. Please remove it from your order to continue.`
          : `Only ${first.product.stock} × ${first.product.name} left in stock. Please reduce the quantity in your order summary.`,
      );
      return;
    }
    if (stockIssues.length > 0) {
      const first = stockIssues[0]!;
      setFormError(
        first.product.stock <= 0
          ? `${first.product.name} is now Out of Stock. Please remove it from your order to continue.`
          : `Stock changed: only ${first.product.stock} × ${first.product.name} left in stock. Please reduce the quantity in your order summary.`,
      );
      return;
    }
    if (fullName.trim().length < 2) return setFormError("Please enter your full name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      return setFormError("Please enter a valid email address.");
    if (phone.trim().length < 7) return setFormError("Please enter a valid phone number.");
    if (street.trim().length < 5) return setFormError("Please enter your street address.");
    if (city.trim().length < 2) return setFormError("Please enter your city.");
    setFormError(null);
    orderMutation.mutate();
  };

  if (lines.length === 0 && !orderMutation.isSuccess) {
    return (
      <main>
        <EmptyState
          icon={<ShoppingBag size={26} />}
          title="Nothing to check out"
          text="Your bag is empty. Add a piece or two, then return here to complete your order."
          cta="Browse the collection"
        />
      </main>
    );
  }

  // An order is placed only after the customer has an account.
  // While the saved session is restoring we wait — a signed-in
  // customer is never asked to sign in again. Guests create their
  // account (or sign in) and land straight back here, bag intact.
  if (sessionLoading) {
    return (
      <main className="mx-auto max-w-md px-4 py-20 text-center">
        <p className="font-light text-[#81796e]" role="status">
          Loading your account…
        </p>
      </main>
    );
  }
  if (!isSignedIn) {
    return (
      <main className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#f1ede5] text-[#a98850]">
          <User size={26} />
        </div>
        <Eyebrow>Almost yours</Eyebrow>
        <h1 className="font-display mt-2 text-3xl font-medium">
          Create your account to order
        </h1>
        <p className="mt-3 font-light leading-relaxed text-[#81796e]">
          Orders are placed with a YOUR JEWEL HOUSE account, so you can
          track every order from your profile. It takes a minute — your
          bag ({formatRs(subtotal)}) stays saved, and once your account
          is made you stay signed in on this device.
        </p>
        <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() =>
              navigate({ name: "register", next: { name: "checkout" } })
            }
            className="bg-[#29251f] px-7 py-3.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#faf8f4] transition hover:bg-[#c5a46d]"
          >
            Create account
          </button>
          <button
            type="button"
            onClick={() =>
              navigate({ name: "login", next: { name: "checkout" } })
            }
            className="px-7 py-3.5 text-[11px] font-semibold uppercase tracking-[0.18em] ring-1 ring-[#29251f] transition hover:bg-white"
          >
            Sign in
          </button>
        </div>
        <button
          type="button"
          onClick={() => navigate({ name: "cart" })}
          className="mt-6 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#29251f] underline decoration-[#c5a46d] decoration-2 underline-offset-8"
        >
          Back to your bag
        </button>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <Eyebrow>Almost yours</Eyebrow>
      <h1 className="font-display mt-2 text-4xl font-medium">Checkout</h1>

      <form onSubmit={submit} className="mt-8 grid gap-10 lg:grid-cols-[1fr_380px]">
        <div className="space-y-10">
          <section>
            <h2 className="font-display text-2xl font-medium">Delivery Details</h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="co-name" className={labelCls}>Full name</label>
                <input id="co-name" {...FIELDS.placeOrder.fullName} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Ayesha Khan" className={inputCls} autoComplete="name" />
              </div>
              <div>
                <label htmlFor="co-phone" className={labelCls}>Phone number</label>
                <input id="co-phone" {...FIELDS.placeOrder.phone} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="03xx xxxxxxx" className={inputCls} autoComplete="tel" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="co-email" className={labelCls}>Email</label>
                <input id="co-email" {...FIELDS.placeOrder.email} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={inputCls} autoComplete="email" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="co-street" className={labelCls}>Street address</label>
                <input id="co-street" {...FIELDS.placeOrder.street} value={street} onChange={(e) => setStreet(e.target.value)} placeholder="House, street, area" className={inputCls} autoComplete="street-address" />
              </div>
              <div>
                <label htmlFor="co-city" className={labelCls}>City</label>
                <input id="co-city" {...FIELDS.placeOrder.city} value={city} onChange={(e) => setCity(e.target.value)} placeholder="Lahore" className={inputCls} autoComplete="address-level2" />
              </div>
              <div>
                <label htmlFor="co-postal" className={labelCls}>Postal code (optional)</label>
                <input id="co-postal" {...FIELDS.placeOrder.postalCode} value={postalCode} onChange={(e) => setPostalCode(e.target.value)} placeholder="54000" className={inputCls} autoComplete="postal-code" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="co-notes" className={labelCls}>Delivery instructions (optional)</label>
                <textarea id="co-notes" {...FIELDS.placeOrder.instructions} value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={3} placeholder="Gate, landmark, preferred time…" className="w-full border border-[#e8e2d8] bg-white px-4 py-3 text-sm outline-none placeholder:text-[#a89e8f] focus:border-[#c5a46d]" />
              </div>
            </div>
          </section>

          <section>
            <h2 className="font-display text-2xl font-medium">Payment Method</h2>
            <div className="mt-5 space-y-3">
              {advanceRequired ? (
                <div className="flex gap-4 border border-[#c5a46d] bg-white p-5">
                  <input type="radio" name="payment" value="advance" checked readOnly aria-label="Advance Payment — payment first, before dispatch" className="mt-1 h-5 w-5 accent-[#c5a46d]" />
                  <span>
                    <span className="flex items-center gap-2 font-medium">
                      <Banknote size={18} className="text-[#a98850]" /> Advance Payment
                    </span>
                    <span className="mt-1 block text-sm font-light text-[#81796e]">
                      {advanceLines.map(({ product }) => product.name).join(", ")}{" "}
                      {advanceLines.length === 1
                        ? "is an advance-payment piece"
                        : "are advance-payment pieces"} — payment
                      is taken first, before dispatch, so Cash on Delivery is
                      not available for this order. Please keep{" "}
                      {formatRs(total)} ready; we will contact you after you
                      place the order to arrange the advance payment.
                    </span>
                  </span>
                </div>
              ) : (
                <>
              <label className={`flex cursor-pointer gap-4 border p-5 transition ${payment === "cod" ? "border-[#c5a46d] bg-white" : "border-[#e8e2d8] bg-white/60"}`}>
                <input type="radio" name="payment" value="cod" checked={payment === "cod"} onChange={() => setPayment("cod")} className="mt-1 h-5 w-5 accent-[#c5a46d]" />
                <span>
                  <span className="flex items-center gap-2 font-medium">
                    <Banknote size={18} className="text-[#a98850]" /> Cash on Delivery
                  </span>
                  <span className="mt-1 block text-sm font-light text-[#81796e]">
                    Pay in cash when your order arrives. Please keep {formatRs(total)} ready.
                  </span>
                </span>
              </label>
              <label aria-disabled="true" className="flex cursor-not-allowed gap-4 border border-[#e8e2d8] bg-white/60 p-5 opacity-70">
                <input type="radio" name="payment" value="online" checked={false} disabled aria-label="Online Payment — coming soon, not available yet" className="mt-1 h-5 w-5 accent-[#c5a46d]" />
                <span>
                  <span className="flex items-center gap-2 font-medium">
                    <CreditCard size={18} className="text-[#a98850]" /> Online Payment
                    <span className="bg-[#f1ede5] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#81796e]">Coming soon</span>
                  </span>
                  <span className="mt-1 block text-sm font-light text-[#81796e]">
                    Card and bank transfer payments are being connected. Until the
                    payment provider is live, online payment cannot complete an
                    order — Cash on Delivery is fully available.
                  </span>
                </span>
              </label>
                </>
              )}
            </div>
          </section>

          {formError && (
            <p role="alert" className="border border-[#e5c4bb] bg-[#faf1ee] px-4 py-3 text-sm text-[#9c3d2e]">
              {formError}
            </p>
          )}
        </div>

        <aside className="h-fit border border-[#e8e2d8] bg-white p-4 sm:p-6 lg:sticky lg:top-40">
          <h2 className="font-display text-2xl font-medium">Your Order</h2>
          <ul className="mt-5 space-y-4">
            {lines.map(({ line, product }) => (
              <li key={line.productId} className="space-y-2">
                <div className="flex items-center gap-3">
                  <span className="relative shrink-0">
                    <img src={img(product.images[0])} alt="" className="h-16 w-13 object-cover" style={{ width: 52 }} />
                    <span className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#29251f] px-1 text-[10px] font-semibold text-white">
                      {line.qty}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{product.name}</span>
                    <span className="block text-xs text-[#81796e]">{product.categoryName}</span>
                    {product.paymentOption === "advance" && (
                      <span className="block text-xs font-medium text-[#a98850]">Advance payment</span>
                    )}
                  </span>
                  <span className="text-sm font-medium">
                    {formatRs(effectivePrice(product) * line.qty)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 pl-[64px]">
                  <QtyControl
                    productId={line.productId}
                    qty={line.qty}
                    product={product}
                    max={
                      product.unlimitedOrders
                        ? Number.POSITIVE_INFINITY
                        : Math.max(product.stock, 1)
                    }
                  />
                  {!product.unlimitedOrders && product.stock <= 0 ? (
                    <span role="alert" className="text-right text-xs font-medium text-[#9c3d2e]">
                      Out of Stock — please remove this piece
                    </span>
                  ) : !product.unlimitedOrders && line.qty > product.stock ? (
                    <span role="alert" className="text-right text-xs text-[#9c3d2e]">
                      Only {product.stock} left — reduce the quantity
                    </span>
                  ) : !product.unlimitedOrders && product.stock <= 5 ? (
                    <span className="text-right text-xs text-[#81796e]">
                      Only {product.stock} left in stock
                    </span>
                  ) : (
                    <span className="text-right text-xs text-[#4c6b4f]">In stock</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {stockIssues.length > 0 && (
            <p role="alert" className="mt-5 border border-[#e5c4bb] bg-[#faf1ee] px-4 py-3 text-[13px] text-[#9c3d2e]">
              Stock has changed since you added{" "}
              {stockIssues.length === 1 ? "a piece" : "some pieces"} to your
              bag. Adjust the quantities above — checkout unlocks as soon as
              every piece fits the stock available.
            </p>
          )}

          <div className="mt-6 border-t border-[#e8e2d8] pt-5">
            <AvailableCoupons
              actionLabel="Apply"
              onUse={(code) => {
                setCouponInput(code);
                couponMutation.mutate(code);
              }}
            />
            {/* Coupon is optional: required={false} below overrides the validateCoupon field attrs so an empty coupon box never blocks Place Order. */}
            <label htmlFor="coupon" className={`${labelCls} mt-5`}>Coupon code (optional)</label>
            <div className="flex gap-2">
              <input
                id="coupon"
                {...FIELDS.validateCoupon.code}
                required={false}
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                placeholder="Enter code"
                className="h-11 min-w-0 flex-1 border border-[#e8e2d8] bg-[#faf8f4] px-3 text-sm uppercase outline-none focus:border-[#c5a46d]"
              />
              <button
                type="button"
                disabled={couponMutation.isPending || !couponInput.trim()}
                onClick={() => couponMutation.mutate(couponInput.trim())}
                className="h-11 shrink-0 border border-[#29251f] px-4 text-[11px] font-semibold uppercase tracking-[0.16em] transition hover:bg-[#29251f] hover:text-[#faf8f4] disabled:opacity-50"
              >
                Apply
              </button>
            </div>
            {couponMsg && (
              <p className={`mt-2 text-xs ${applied ? "text-[#4c6b4f]" : "text-[#9c3d2e]"}`} role="status">
                {couponMsg}
              </p>
            )}
          </div>

          <dl className="mt-6 space-y-3 border-t border-[#e8e2d8] pt-5 text-sm">
            <div className="flex justify-between">
              <dt className="font-light text-[#81796e]">Subtotal</dt>
              <dd className="font-medium">{formatRs(subtotal)}</dd>
            </div>
            {discount > 0 && (
              <div className="flex justify-between text-[#4c6b4f]">
                <dt className="font-light">Coupon discount ({applied?.code})</dt>
                <dd className="font-medium">− {formatRs(discount)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="font-light text-[#81796e]">Delivery</dt>
              <dd className="font-medium">{delivery === 0 ? "Complimentary" : formatRs(delivery)}</dd>
            </div>
            <div className="flex justify-between border-t border-[#e8e2d8] pt-3 text-base">
              <dt className="font-medium">Total payable</dt>
              <dd className="font-semibold">{formatRs(total)}</dd>
            </div>
          </dl>

          <button
            type="submit"
            disabled={orderMutation.isPending || stockIssues.length > 0}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 bg-[#29251f] py-4 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#faf8f4] transition hover:bg-[#c5a46d] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Lock size={14} />
            {orderMutation.isPending
              ? "Placing your order…"
              : stockIssues.length > 0
                ? "Stock changed — adjust quantities"
                : payment === "online"
                  ? "Place order"
                  : `Place order — ${formatRs(total)}`}
          </button>
          <p className="mt-3 text-center text-xs font-light text-[#81796e]">
            Your order is saved the moment you place it; a confirmation appears
            on the next screen with your order number.
          </p>
        </aside>
      </form>
    </main>
  );
}

// ------------------------------------------------------------- confirmation

export function ConfirmationPage({ orderNumber }: { orderNumber: string }) {
  const { navigate, token } = useStore();
  const query = useQuery({
    queryKey: ["confirmation", orderNumber, token],
    queryFn: () => api.getOrderConfirmation({ orderNumber, token }),
  });
  const order: Order | null | undefined = query.data?.order;

  // Meta Pixel Purchase — on the confirmation screen, once per order
  // (the helper dedupes refreshes/revisits by order number), with the
  // saved order total in PKR. Cancelled/returned orders never count.
  useEffect(() => {
    if (!order) return;
    if (order.status === "cancelled" || order.status === "returned") return;
    trackMetaPurchase(order);
  }, [order]);

  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      {query.isPending ? (
        <p className="text-center font-light text-[#81796e]">Loading your confirmation…</p>
      ) : !order ? (
        <div className="text-center">
          <h1 className="font-display text-4xl font-medium">We could not find that order.</h1>
          <p className="mt-3 font-light text-[#81796e]">
            If you just placed it while signed in, make sure you are signed in
            with the same account.
          </p>
          <button type="button" onClick={() => navigate({ name: "account" })} className="mt-6 bg-[#29251f] px-8 py-3.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#faf8f4]">
            Go to my orders
          </button>
        </div>
      ) : (
        <>
          <div className="text-center">
            <CheckCircle2 size={52} className="mx-auto text-[#c5a46d]" />
            <h1 className="font-display mt-4 text-4xl font-medium sm:text-5xl">
              Thank you — order confirmed.
            </h1>
            <p className="mx-auto mt-3 max-w-md font-light text-[#81796e]">
              Your order has been saved and our studio is preparing it. Please
              keep <strong className="font-medium text-[#29251f]">{formatRs(order.total)}</strong>{" "}
              {order.paymentMethod === "advance"
                ? "ready for advance payment — we will contact you to arrange payment before dispatch."
                : "ready for Cash on Delivery."}
            </p>
            <p className="mt-4 inline-block border border-[#c5a46d] px-4 py-2 text-sm tracking-[0.14em]">
              ORDER <span className="font-semibold">{order.orderNumber}</span>
            </p>
            <p
              className={`mx-auto mt-4 max-w-md border px-4 py-2.5 text-[13px] font-light ${
                order.supabaseSaved
                  ? "border-[#b9cdb4] bg-[#f2f6f0] text-[#4c6b4f]"
                  : "border-[#e8e2d8] bg-[#f1ede5] text-[#81796e]"
              }`}
              role="status"
            >
              {order.supabaseSaved
                ? "Saved in Supabase — this order is stored in your Supabase project."
                : order.supabaseNote}
            </p>
          </div>

          <div className="mt-10 grid gap-6 sm:grid-cols-2">
            <section className="border border-[#e8e2d8] bg-white p-6">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#a98850]">Deliver to</h2>
              <p className="mt-3 font-medium">{order.customerName}</p>
              <p className="font-light text-[#5c554b]">
                {order.street}
                <br />
                {order.city}
                {order.postalCode ? ` — ${order.postalCode}` : ""}
                <br />
                {order.phone}
                <br />
                {order.email}
              </p>
              {order.instructions && (
                <p className="mt-2 text-sm font-light italic text-[#81796e]">“{order.instructions}”</p>
              )}
            </section>
            <section className="border border-[#e8e2d8] bg-white p-6">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#a98850]">Payment</h2>
              <p className="mt-3 font-medium">
                {order.paymentMethod === "advance"
                  ? order.paymentStatus === "paid"
                    ? "Advance Payment — received"
                    : "Advance Payment — payment first, before dispatch"
                  : "Cash on Delivery"}
              </p>
              <p className="font-light text-[#5c554b]">
                Status: {orderStatusLabel(order.status)}
                <br />
                {order.etaMinDays != null && order.etaMaxDays != null
                  ? `Estimated delivery: ${order.etaMinDays}–${order.etaMaxDays} days after dispatch.`
                  : "Track your order below — the estimated delivery time appears here once your order is dispatched."}
              </p>
            </section>
          </div>

          <section className="mt-6 border border-[#e8e2d8] bg-white p-6">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#a98850]">Track your order</h2>
            <OrderTracking order={order} />
          </section>

          <section className="mt-6 border border-[#e8e2d8] bg-white p-6">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#a98850]">Order summary</h2>
            <ul className="mt-4 divide-y divide-[#f1ede5]">
              {order.items.map((item) => (
                <li key={`${item.productId}-${item.productName}`} className="flex items-center gap-3 py-3">
                  <img src={img(item.imageKey)} alt="" className="h-14 object-cover" style={{ width: 44 }} />
                  <span className="flex-1 text-sm">
                    <span className="block font-medium">{item.productName}</span>
                    <span className="text-[#81796e]">Qty {item.quantity} × {formatRs(item.unitPrice)}</span>
                  </span>
                  <span className="text-sm font-medium">{formatRs(item.unitPrice * item.quantity)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-4 space-y-2 border-t border-[#e8e2d8] pt-4 text-sm">
              <div className="flex justify-between"><dt className="font-light text-[#81796e]">Subtotal</dt><dd>{formatRs(order.subtotal)}</dd></div>
              {order.discount > 0 && (
                <div className="flex justify-between text-[#4c6b4f]"><dt className="font-light">Coupon ({order.couponCode})</dt><dd>− {formatRs(order.discount)}</dd></div>
              )}
              <div className="flex justify-between"><dt className="font-light text-[#81796e]">Delivery</dt><dd>{order.deliveryFee === 0 ? "Complimentary" : formatRs(order.deliveryFee)}</dd></div>
              <div className="flex justify-between border-t border-[#e8e2d8] pt-3 text-base font-semibold"><dt>Total</dt><dd>{formatRs(order.total)}</dd></div>
            </dl>
          </section>

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={() => navigate({ name: "shop" })} className="bg-[#29251f] px-8 py-3.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#faf8f4]">
              Continue shopping
            </button>
            <button type="button" onClick={() => navigate({ name: "account" })} className="px-8 py-3.5 text-[11px] font-semibold uppercase tracking-[0.2em] ring-1 ring-[#29251f]">
              View my orders
            </button>
          </div>
        </>
      )}
    </main>
  );
}

// ------------------------------------------------------- guest tracking

export function TrackOrderPage() {
  const { navigate } = useStore();
  const [orderNumber, setOrderNumber] = useState("");
  const [contact, setContact] = useState("");
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  const track = useMutation({
    mutationFn: () =>
      api.trackOrder({ orderNumber: orderNumber.trim(), contact: contact.trim() }),
    onSuccess: (res) => {
      if (res.order) {
        setOrder(res.order);
        setError(null);
      } else {
        setOrder(null);
        setError(
          "We could not find an order with that number and email/phone. Please check both and try again.",
        );
      }
    },
    onError: (err) =>
      setError(err instanceof Error ? err.message : "Tracking is unavailable just now. Please try again."),
  });
  return (
    <main className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <Eyebrow>Order tracking</Eyebrow>
      <h1 className="font-display mt-2 text-4xl font-medium">Track My Order</h1>
      <p className="mt-3 font-light text-[#81796e]">
        No account needed — enter your order number and the email or phone
        number you used at checkout.
      </p>
      <form
        className="mt-8 space-y-4 border border-[#e8e2d8] bg-white p-6"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (orderNumber.trim().length < 4) return setError("Please enter your order number (for example YJH-XXXXXX).");
          if (contact.trim().length < 3) return setError("Please enter the email or phone number used at checkout.");
          setError(null);
          track.mutate();
        }}
      >
        <div>
          <label htmlFor="track-number" className={labelCls}>Order number</label>
          <input id="track-number" {...FIELDS.trackOrder.orderNumber} value={orderNumber} onChange={(e) => setOrderNumber(e.target.value.toUpperCase())} placeholder="YJH-XXXXXX" className={inputCls} autoComplete="off" />
        </div>
        <div>
          <label htmlFor="track-contact" className={labelCls}>Email or phone used at checkout</label>
          <input id="track-contact" {...FIELDS.trackOrder.contact} value={contact} onChange={(e) => setContact(e.target.value)} placeholder="you@example.com or 03xx xxxxxxx" className={inputCls} autoComplete="email" />
        </div>
        {error && <p role="alert" className="text-sm text-[#9c3d2e]">{error}</p>}
        <button type="submit" disabled={track.isPending} className="w-full bg-[#29251f] py-4 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#faf8f4] transition hover:bg-[#c5a46d] disabled:opacity-60">
          {track.isPending ? "Finding your order…" : "Track order"}
        </button>
      </form>
      {order && (
        <section className="mt-6 border border-[#e8e2d8] bg-white p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-2xl font-medium">Order {order.orderNumber}</h2>
            <p className="text-sm text-[#81796e]">
              {orderStatusLabel(order.status)} · {formatRs(order.total)}
            </p>
          </div>
          <OrderTracking order={order} />
          <ul className="mt-5 divide-y divide-[#f1ede5]">
            {order.items.map((item) => (
              <li key={`${item.productId}-${item.productName}`} className="flex items-center gap-3 py-3">
                <img src={img(item.imageKey)} alt="" className="h-14 object-cover" style={{ width: 44 }} />
                <span className="flex-1 text-sm">
                  <span className="block font-medium">{item.productName}</span>
                  <span className="text-[#81796e]">Qty {item.quantity} × {formatRs(item.unitPrice)}</span>
                </span>
                <span className="text-sm font-medium">{formatRs(item.unitPrice * item.quantity)}</span>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => navigate({ name: "shop" })} className="mt-6 bg-[#29251f] px-8 py-3.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#faf8f4]">
            Continue shopping
          </button>
        </section>
      )}
    </main>
  );
}

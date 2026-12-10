// Client store: routing, session, cart and wishlist state for the shop.
//
// The cart persists in localStorage (guest-friendly) and is re-validated
// against database prices and stock by the placeOrder action at checkout.
// The wishlist persists server-side for signed-in customers; guests keep a
// local list that is merged into their account the first time they sign in.
//
// Accounts: browsing and the bag work as a guest, but placing an order
// needs an account. Once a customer has created an account (or signed
// in) the session is kept on this device — the token lives in
// localStorage and the session is restored on every visit, so they
// never have to sign in again unless they sign out themselves.

import {
createContext,
useCallback,
useContext,
useEffect,
useMemo,
useRef,
useState,
type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "../api";
import {
  trackMetaAddToCart,
  type MetaPixelProduct,
} from "../metaPixel";

export type Customer = ApiResponse<typeof api, "getSession">["customer"];
export type Product = ApiResponse<typeof api, "listProducts">["products"][number];
export type Order = ApiResponse<typeof api, "listMyOrders">["orders"][number];
export type Category = ApiResponse<typeof api, "getStorefront">["categories"][number];

export type AdminSection =
  | "overview"
  | "homepage"
  | "stories"
  | "products"
  | "categories"
  | "orders"
  | "customers"
  | "coupons"
  | "reviews"
  | "inbox"
  | "settings";

export type Route =
  | { name: "home" }
  | { name: "shop"; category?: string; search?: string }
  | { name: "product"; slug: string }
  | { name: "cart" }
  | { name: "wishlist" }
  | { name: "checkout" }
  | { name: "confirmation"; orderNumber: string }
  | { name: "account" }
  | { name: "track" }
  | { name: "supabase" }
  | { name: "deploy" }
  | { name: "admin-login" }
  | { name: "admin"; section: AdminSection }
  | { name: "login"; next?: Route }
  | { name: "register"; next?: Route }
  | { name: "forgot" }
  | { name: "reset"; token: string }
  | {
      name: "info";
      page:
        | "about"
        | "contact"
        | "faq"
        | "shipping"
        | "returns"
        | "privacy"
        | "terms";
    };

export interface CartLine {
  productId: number;
  qty: number;
}

interface StoreValue {
  route: Route;
  navigate: (route: Route) => void;
  token: string;
  customer: NonNullable<Customer>;
  isSignedIn: boolean;
  // True while the saved session is still being restored on load.
  // Pages that require an account (profile, checkout) wait for this
  // instead of treating a signed-in customer as a guest.
  sessionLoading: boolean;
  signIn: (token: string) => void;
  signOut: () => Promise<void>;
  // Orders need an account: signed-in customers go straight to
  // checkout; guests go to sign in (or create their account) first
  // and land back on checkout afterwards, bag intact.
  goToCheckout: () => void;
  cart: CartLine[];
  cartCount: number;
  pendingCoupon: string;
  setPendingCoupon: (code: string) => void;
  addToCart: (
    productId: number,
    qty?: number,
    maxStock?: number,
    trackingProduct?: MetaPixelProduct,
  ) => void;
  setQty: (productId: number, qty: number, maxStock?: number) => void;
  removeFromCart: (productId: number) => void;
  clearCart: () => void;
  wishlistIds: number[];
  toggleWishlist: (product: Product) => void;
  toast: string | null;
  showToast: (message: string) => void;
}

const StoreContext = createContext<StoreValue | null>(null);

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

// A saved bag must never hold two lines for the same product: duplicate
// lines made the cart show double the real price while checkout (which
// merges server-side) showed the correct one. Merge on load, always.
export function normalizeCart(lines: CartLine[]): CartLine[] {
  const merged = new Map<number, number>();
  for (const l of lines) {
    if (!l || typeof l.productId !== "number" || typeof l.qty !== "number") continue;
    merged.set(
      l.productId,
      Math.min(100_000, (merged.get(l.productId) ?? 0) + l.qty),
    );
  }
  return [...merged.entries()].map(([productId, qty]) => ({ productId, qty }));
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [route, setRoute] = useState<Route>({ name: "home" });
  const [token, setToken] = useState<string>(() => read("yjh-token", ""));
  const [cart, setCart] = useState<CartLine[]>(() =>
    normalizeCart(read<CartLine[]>("yjh-cart", [])),
  );
  const [pendingCoupon, setPendingCouponState] = useState<string>(() =>
    read("yjh-coupon", ""),
  );
  const [guestWishlist, setGuestWishlist] = useState<number[]>(() =>
    read("yjh-wishlist", []),
  );
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  // The saved session is restored on every visit: this query always
  // runs on load (even with no local token, so a persisted account
  // session is picked back up), and account-only pages wait for it
  // via sessionLoading instead of bouncing a signed-in customer to
  // the login page. Signing in once is enough — the customer stays
  // signed in on this device until they sign out.
  const session = useQuery({
    queryKey: ["session", token],
    queryFn: () => api.getSession({ token }),
  });
  const customer = session.data?.customer ?? null;
  const sessionLoading = session.isPending;

  // A saved token that no longer resolves to an account is dropped,
  // so the store never shows a half-signed-in state.
  useEffect(() => {
    if (token && session.isSuccess && !session.data.customer) {
      setToken("");
    }
  }, [token, session.isSuccess, session.data]);

  const serverWishlist = useQuery({
    queryKey: ["wishlist", token],
    queryFn: () => api.getWishlist({ token }),
    enabled: Boolean(customer),
  });

  const wishlistIds = customer
    ? (serverWishlist.data?.productIds ?? [])
    : guestWishlist;

  useEffect(() => {
    localStorage.setItem("yjh-cart", JSON.stringify(cart));
  }, [cart]);
  useEffect(() => {
    if (pendingCoupon) localStorage.setItem("yjh-coupon", pendingCoupon);
    else localStorage.removeItem("yjh-coupon");
  }, [pendingCoupon]);

  const setPendingCoupon = useCallback((code: string) => {
    setPendingCouponState(code.trim().toUpperCase());
  }, []);
  useEffect(() => {
    localStorage.setItem("yjh-wishlist", JSON.stringify(guestWishlist));
  }, [guestWishlist]);
  useEffect(() => {
    if (token) localStorage.setItem("yjh-token", token);
    else localStorage.removeItem("yjh-token");
  }, [token]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const navigate = useCallback((next: Route) => {
    setRoute(next);
    // The artifact shell scrolls an inner container, not the window —
    // reset every plausible scroller, now and after the new page renders,
    // so each page opens at the top.
    const reset = () => {
      window.scrollTo(0, 0);
      const els: Array<Element | null> = [
        document.scrollingElement,
        document.documentElement,
        document.body,
        document.querySelector("[data-generated-space-root]"),
        document.querySelector("[data-hatch-space-root]"),
      ];
      for (const el of els) {
        if (el) {
          el.scrollTop = 0;
          el.scrollTo({ top: 0 });
        }
      }
    };
    reset();
    requestAnimationFrame(() => requestAnimationFrame(reset));
  }, []);

  const goToCheckout = useCallback(() => {
    // While the saved session is still restoring, go to checkout and
    // let that page wait — a signed-in customer must never be sent
    // to login by a half-loaded session.
    if (customer || sessionLoading) {
      navigate({ name: "checkout" });
    } else {
      navigate({ name: "login", next: { name: "checkout" } });
    }
  }, [customer, sessionLoading, navigate]);

  const signIn = useCallback(
    (newToken: string) => {
      setToken(newToken);
      // Merge any guest wishlist picks into the account once it loads.
      const pending = read<number[]>("yjh-wishlist", []);
      if (pending.length > 0) {
        void (async () => {
          const sessionRes = await api.getSession({ token: newToken });
          if (!sessionRes.customer) return;
          const current = await api.getWishlist({ token: newToken });
          for (const id of pending) {
            if (!current.productIds.includes(id)) {
              await api.toggleWishlist({ token: newToken, productId: id });
            }
          }
          setGuestWishlist([]);
          void queryClient.invalidateQueries({ queryKey: ["wishlist"] });
        })();
      }
    },
    [queryClient],
  );

  const signOut = useCallback(async () => {
    if (token) {
      try {
        await api.logout({ token });
      } catch {
        // Session is dropped locally regardless.
      }
    }
    setToken("");
    setRoute({ name: "home" });
  }, [token]);

  const addToCart = useCallback(
    (
      productId: number,
      qty = 1,
      maxStock?: number,
      trackingProduct?: MetaPixelProduct,
    ) => {
      // Stock is a hard ceiling: the bag can never hold more of a piece
      // than the store has. Callers that know the product pass its stock;
      // for a product the admin marked for unlimited orders they pass
      // no ceiling at all. The server re-validates at checkout anyway.
      const cap = maxStock ?? Number.POSITIVE_INFINITY;
      if (maxStock !== undefined && maxStock <= 0) {
        showToast("This piece is out of stock right now.");
        return;
      }
      const existing = cart.find((l) => l.productId === productId);
      if (existing && existing.qty >= cap) {
        showToast(`Only ${cap} in stock — your bag already holds the maximum.`);
        return;
      }
      const addedQty = Math.max(
        0,
        Math.min(qty, cap - (existing?.qty ?? 0)),
      );
      const capped = addedQty < qty;
      setCart((prev) => {
        const line = prev.find((l) => l.productId === productId);
        if (line) {
          return prev.map((l) =>
            l.productId === productId
              ? { ...l, qty: Math.min(cap, l.qty + qty) }
              : l,
          );
        }
        return [...prev, { productId, qty: Math.min(cap, qty) }];
      });
      // Meta Pixel AddToCart — only for the quantity that actually
      // entered the bag (never for a stock-capped no-op).
      if (trackingProduct && addedQty > 0) {
        trackMetaAddToCart(trackingProduct, addedQty);
      }
      showToast(
        capped
          ? `Added — only ${cap} in stock, so your bag holds all of them.`
          : "Added to your bag",
      );
    },
    [cart, showToast],
  );

  const setQty = useCallback(
    (productId: number, qty: number, maxStock?: number) => {
      // Same hard ceiling as addToCart: a bag line can never be set
      // above the stock the store holds (cart/checkout pass the live
      // stock as maxStock; unlimited-orders products pass no ceiling).
      // The server re-validates at checkout too.
      const cap = maxStock ?? Number.POSITIVE_INFINITY;
      const cappedQty = Math.min(qty, cap);
      setCart((prev) =>
        cappedQty <= 0
          ? prev.filter((l) => l.productId !== productId)
          : prev.map((l) =>
              l.productId === productId ? { ...l, qty: cappedQty } : l,
            ),
      );
    },
    [],
  );

  const removeFromCart = useCallback((productId: number) => {
    setCart((prev) => prev.filter((l) => l.productId !== productId));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const toggleWishlist = useCallback(
    (product: Product) => {
      if (!customer) {
        setGuestWishlist((prev) => {
          const has = prev.includes(product.id);
          showToast(
            has
              ? "Removed from wishlist"
              : "Saved to wishlist — sign in to keep it on every device",
          );
          return has
            ? prev.filter((id) => id !== product.id)
            : [...prev, product.id];
        });
        return;
      }
      void api
        .toggleWishlist({ token, productId: product.id })
        .then((res) => {
          showToast(
            res.inWishlist ? "Saved to your wishlist" : "Removed from wishlist",
          );
          void queryClient.invalidateQueries({ queryKey: ["wishlist"] });
        })
        .catch(() => showToast("Could not update your wishlist. Please try again."));
    },
    [customer, token, queryClient, showToast],
  );

  const value = useMemo<StoreValue>(
    () => ({
      route,
      navigate,
      token,
      customer: customer as NonNullable<Customer>,
      isSignedIn: Boolean(customer),
      sessionLoading,
      signIn,
      signOut,
      goToCheckout,
      cart,
      cartCount: cart.reduce((sum, l) => sum + l.qty, 0),
      pendingCoupon,
      setPendingCoupon,
      addToCart,
      setQty,
      removeFromCart,
      clearCart,
      wishlistIds,
      toggleWishlist,
      toast,
      showToast,
    }),
    [
      route,
      navigate,
      token,
      customer,
      sessionLoading,
      signIn,
      signOut,
      goToCheckout,
      cart,
      pendingCoupon,
      setPendingCoupon,
      addToCart,
      setQty,
      removeFromCart,
      clearCart,
      wishlistIds,
      toggleWishlist,
      toast,
      showToast,
    ],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}

export function formatRs(amount: number): string {
  return `Rs. ${amount.toLocaleString("en-PK")}`;
}

export function effectivePrice(product: Product): number {
  return product.salePrice ?? product.price;
}

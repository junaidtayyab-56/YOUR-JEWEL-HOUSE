// Client store: routing, session, cart and wishlist state for the shop.
//
// The cart persists in localStorage (guest-friendly) and is re-validated
// against database prices and stock by the placeOrder action at checkout.
// The wishlist persists server-side for signed-in customers; guests keep a
// local list that is merged into their account the first time they sign in.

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
  signIn: (token: string) => void;
  signOut: () => Promise<void>;
  cart: CartLine[];
  cartCount: number;
  pendingCoupon: string;
  setPendingCoupon: (code: string) => void;
  addToCart: (productId: number, qty?: number, maxStock?: number) => void;
  setQty: (productId: number, qty: number) => void;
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
    merged.set(l.productId, Math.min(20, (merged.get(l.productId) ?? 0) + l.qty));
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

  const session = useQuery({
    queryKey: ["session", token],
    queryFn: () => api.getSession({ token }),
    enabled: token.length > 0,
  });
  const customer = session.data?.customer ?? null;

  const serverWishlist = useQuery({
    queryKey: ["wishlist", token],
    queryFn: () => api.getWishlist({ token }),
    enabled: Boolean(token && customer),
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
    (productId: number, qty = 1, maxStock?: number) => {
      // Stock is a hard ceiling: the bag can never hold more of a piece
      // than the store has. Callers that know the product pass its stock;
      // the server re-validates everything again at checkout regardless.
      const cap = Math.min(20, maxStock ?? 20);
      if (maxStock !== undefined && maxStock <= 0) {
        showToast("This piece is out of stock right now.");
        return;
      }
      const existing = cart.find((l) => l.productId === productId);
      if (existing && existing.qty >= cap) {
        showToast(`Only ${cap} in stock — your bag already holds the maximum.`);
        return;
      }
      const capped = existing
        ? existing.qty + qty > cap
        : qty > cap;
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
      showToast(
        capped
          ? `Added — only ${cap} in stock, so your bag holds all of them.`
          : "Added to your bag",
      );
    },
    [cart, showToast],
  );

  const setQty = useCallback((productId: number, qty: number) => {
    setCart((prev) =>
      qty <= 0
        ? prev.filter((l) => l.productId !== productId)
        : prev.map((l) => (l.productId === productId ? { ...l, qty } : l)),
    );
  }, []);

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
      signIn,
      signOut,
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
      signIn,
      signOut,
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

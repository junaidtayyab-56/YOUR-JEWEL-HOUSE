// App shell + URL routing for the standalone build.
//
// Pages navigate through the store's typed Route objects (the same
// navigation model the UI was built with); RouteSync below keeps those
// routes and real browser URLs in step via React Router, so every page
// has a shareable URL — /shop, /product/:slug, /admin/products, … —
// and refreshes/deep links land on the right screen.

import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { Footer, Header } from "./components";
import { StoreAssistant } from "./Assistant";
import { trackMetaPageView } from "./metaPixel";
import { StoreProvider, useStore, type AdminSection, type Route } from "./context/store";
import { HomePage } from "./pages/Home";
import { ProductPage, ShopPage } from "./pages/Shop";
import { CartPage, CheckoutPage, ConfirmationPage, TrackOrderPage, WishlistPage } from "./pages/Commerce";
import {
  AccountPage,
  ForgotPage,
  LoginPage,
  RegisterPage,
  ResetPage,
} from "./pages/Account";
import { InfoPage } from "./pages/Info";
import { SupabasePage } from "./pages/SupabaseSetup";
import { DeployPage } from "./pages/Deploy";
import { AdminLoginPage, AdminShell } from "./pages/Admin";

const ADMIN_SECTIONS: AdminSection[] = [
  "overview",
  "homepage",
  "stories",
  "products",
  "categories",
  "orders",
  "customers",
  "coupons",
  "reviews",
  "inbox",
  "settings",
];

const INFO_PAGES = ["about", "contact", "faq", "shipping", "returns", "privacy", "terms"] as const;
type InfoPageName = (typeof INFO_PAGES)[number];

export function routeToPath(route: Route): string {
  switch (route.name) {
    case "home":
      return "/";
    case "shop": {
      const params = new URLSearchParams();
      if (route.category) params.set("category", route.category);
      if (route.search) params.set("search", route.search);
      const qs = params.toString();
      return qs ? `/shop?${qs}` : "/shop";
    }
    case "product":
      return `/product/${route.slug}`;
    case "cart":
      return "/cart";
    case "wishlist":
      return "/wishlist";
    case "checkout":
      return "/checkout";
    case "confirmation":
      return `/order-confirmation/${route.orderNumber}`;
    case "account":
      return "/account";
    case "track":
      return "/track-order";
    case "supabase":
      return "/supabase-setup";
    case "deploy":
      return "/deploy";
    case "admin-login":
      return "/admin/login";
    case "admin":
      return `/admin/${route.section}`;
    case "login":
      return "/login";
    case "register":
      return "/register";
    case "forgot":
      return "/forgot-password";
    case "reset":
      return "/reset-password";
    case "info":
      return `/${route.page}`;
  }
}

export function pathToRoute(pathname: string, search: string): Route {
  const parts = pathname.split("/").filter(Boolean);
  const params = new URLSearchParams(search);
  if (parts.length === 0) return { name: "home" };
  const [head, tail] = parts;
  switch (head) {
    case "shop":
      return {
        name: "shop",
        category: params.get("category") ?? undefined,
        search: params.get("search") ?? undefined,
      };
    case "product":
      return tail ? { name: "product", slug: tail } : { name: "shop" };
    case "cart":
      return { name: "cart" };
    case "wishlist":
      return { name: "wishlist" };
    case "checkout":
      return { name: "checkout" };
    case "order-confirmation":
      return tail ? { name: "confirmation", orderNumber: tail } : { name: "home" };
    case "account":
      return { name: "account" };
    case "track-order":
      return { name: "track" };
    case "supabase-setup":
      return { name: "supabase" };
    case "deploy":
      return { name: "deploy" };
    case "admin":
      if (!tail || tail === "login") return { name: "admin-login" };
      return {
        name: "admin",
        section: ADMIN_SECTIONS.includes(tail as AdminSection)
          ? (tail as AdminSection)
          : "overview",
      };
    case "login":
      return { name: "login" };
    case "register":
      return { name: "register" };
    case "forgot-password":
      return { name: "forgot" };
    case "reset-password":
      // Supabase recovery links carry their tokens in the URL hash,
      // which the Supabase client consumes itself (detectSessionInUrl).
      return { name: "reset", token: params.get("token") ?? "recovery" };
    default:
      if (INFO_PAGES.includes(head as InfoPageName)) {
        return { name: "info", page: head as InfoPageName };
      }
      return { name: "home" };
  }
}

function RouteSync() {
  const { route, navigate } = useStore();
  const location = useLocation();
  const routerNavigate = useNavigate();
  // JSON of the last route both sides agreed on. The previous two-effect
  // version raced on first load: the store still held its initial "home"
  // route and pushed "/" over a real deep link (/shop, /supabase-setup)
  // before the URL -> store effect could apply it. One effect with an
  // explicit first-sync rule removes the race: on first load the URL
  // always wins.
  const syncedJson = useRef<string | null>(null);
  const lastPageViewKey = useRef<string | null>(null);

  // Meta Pixel PageView for the first storefront page and every URL
  // change after it. Owner-only screens (Admin, setup/deploy) and the
  // password-reset screen (its URL can carry a recovery token) are
  // never counted as customer page views.
  useEffect(() => {
    const excluded =
      location.pathname === "/admin" ||
      location.pathname.startsWith("/admin/") ||
      location.pathname === "/supabase-setup" ||
      location.pathname === "/deploy" ||
      location.pathname === "/reset-password";
    if (excluded) {
      lastPageViewKey.current = null;
      return;
    }
    const key = location.pathname + location.search;
    if (lastPageViewKey.current === key) return;
    lastPageViewKey.current = key;
    trackMetaPageView();
  }, [location.pathname, location.search]);

  useEffect(() => {
    const parsed = pathToRoute(location.pathname, location.search);
    const parsedJson = JSON.stringify(parsed);
    const routeJson = JSON.stringify(route);
    if (syncedJson.current === null) {
      // First sync — deep link / refresh: the URL wins.
      syncedJson.current = parsedJson;
      if (parsedJson !== routeJson) navigate(parsed);
      return;
    }
    if (routeJson !== syncedJson.current) {
      // In-app navigation changed the route: push it to the URL.
      syncedJson.current = routeJson;
      const path = routeToPath(route);
      const current = location.pathname + location.search;
      if (path !== current) routerNavigate(path);
      return;
    }
    if (parsedJson !== syncedJson.current) {
      // Back/forward or an external URL change: the URL wins.
      syncedJson.current = parsedJson;
      navigate(parsed);
    }
  }, [route, location.pathname, location.search, navigate, routerNavigate]);

  return null;
}

function Toast() {
  const { toast } = useStore();
  if (!toast) return null;
  return (
    <div
      role="status"
      className="fade-in fixed inset-x-0 bottom-6 z-[60] flex justify-center px-4 pb-safe"
    >
      <p className="flex items-center gap-2 bg-[#29251f] px-5 py-3.5 text-sm text-[#faf8f4] shadow-xl">
        <CheckCircle2 size={17} className="shrink-0 text-[#c5a46d]" />
        {toast}
      </p>
    </div>
  );
}

function Shell() {
  const { route } = useStore();
  // The Admin Panel has its own sidebar layout and its own session; it
  // never renders inside the storefront header/footer.
  if (route.name === "admin") {
    return (
      <div className="bg-[#faf8f4] text-[#29251f]">
        <AdminShell section={route.section} />
        {/* AI agent — bottom-right, same as the storefront. */}
        <StoreAssistant />
        <Toast />
      </div>
    );
  }
  if (route.name === "admin-login") {
    return (
      <div className="flex min-h-screen flex-col bg-[#faf8f4] text-[#29251f]">
        <div className="flex-1">
          <AdminLoginPage />
        </div>
        {/* AI agent — bottom-right, same as the storefront. */}
        <StoreAssistant />
        <Toast />
      </div>
    );
  }
  return (
    <div className="premium-light-background flex min-h-screen flex-col text-[#29251f]">
      <Header />
      <div className="flex-1">
        {route.name === "home" && <HomePage />}
        {route.name === "shop" && (
          <ShopPage
            key={`${route.category ?? "all"}-${route.search ?? ""}`}
            initialCategory={route.category}
            initialSearch={route.search}
          />
        )}
        {route.name === "product" && <ProductPage slug={route.slug} />}
        {route.name === "cart" && <CartPage />}
        {route.name === "wishlist" && <WishlistPage />}
        {route.name === "checkout" && <CheckoutPage />}
        {route.name === "confirmation" && (
          <ConfirmationPage orderNumber={route.orderNumber} />
        )}
        {route.name === "account" && <AccountPage />}
        {route.name === "track" && <TrackOrderPage />}
        {route.name === "supabase" && <SupabasePage />}
        {route.name === "deploy" && <DeployPage />}
        {route.name === "login" && <LoginPage next={route.next} />}
        {route.name === "register" && <RegisterPage next={route.next} />}
        {route.name === "forgot" && <ForgotPage />}
        {route.name === "reset" && <ResetPage token={route.token} />}
        {route.name === "info" && <InfoPage page={route.page} />}
      </div>
      <Footer />
      <StoreAssistant />
      <Toast />
    </div>
  );
}

export function App() {
  return (
    <StoreProvider>
      <RouteSync />
      <Shell />
    </StoreProvider>
  );
}

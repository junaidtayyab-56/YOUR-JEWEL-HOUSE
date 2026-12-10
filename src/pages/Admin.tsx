// Admin Panel (Phase 2) — YOUR JEWEL HOUSE.
//
// Security model: this UI is only a convenience layer. Every admin action
// re-verifies the session server-side and requires profiles.is_admin.
// There is no public admin registration: the setup form below renders
// only while the server reports that zero admins exist, and the setup
// action itself refuses once any admin exists. Admins can also be
// promoted by the owner directly in Supabase (profiles.is_admin = true).

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
Area,
AreaChart,
Bar,
BarChart,
CartesianGrid,
Cell,
Pie,
PieChart,
ResponsiveContainer,
Tooltip,
XAxis,
YAxis,
} from "recharts";
import {
AlertTriangle,
ArrowLeft,
BarChart3,
CheckCircle2,
Clapperboard,
Eye,
EyeOff,
FolderTree,
Gem,
Image as ImageIcon,
Inbox,
LayoutDashboard,
LogOut,
Menu,
MessageSquare,
Package,
Settings as SettingsIcon,
ShieldCheck,
ShoppingBag,
Star,
Tag,
TrendingUp,
Users,
X,
} from "lucide-react";
import { api, type ApiResponse } from "../api";
import { FIELDS } from "../fields";
import { img } from "../images";
import { formatRs, useStore, type AdminSection } from "../context/store";
import { AError, aInput, aLabel, orderStatusStyle } from "./AdminShared";
import {
CategoriesSection,
CouponsSection,
CustomersSection,
HomepageSection,
InboxSection,
OrdersSection,
ProductsSection,
ReviewsSection,
SettingsSection,
StoriesSection,
} from "./AdminSections";

type Admin = ApiResponse<typeof api, "adminGetSession">["admin"];
type Dashboard = ApiResponse<typeof api, "adminDashboard">;

const ADMIN_TOKEN_KEY = "yjh-admin-token";

function readAdminToken(): string {
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}
function writeAdminToken(token: string) {
  try {
    if (token) localStorage.setItem(ADMIN_TOKEN_KEY, token);
    else localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    // storage unavailable — session simply won't persist
  }
}



// ================================================================ LOGIN

export function AdminLoginPage() {
  const { navigate, showToast } = useStore();
  const setup = useQuery({
    queryKey: ["admin-setup-check"],
    queryFn: () => api.adminCheckSetup({}),
  });
  const [mode] = useState<"login" | "setup">("login");
  const showSetup = setup.data ? !setup.data.hasAdmin || mode === "setup" : false;

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finish = (token: string, name: string) => {
    writeAdminToken(token);
    showToast(`Welcome to the Admin Panel, ${name.split(" ")[0]}.`);
    navigate({ name: "admin", section: "overview" });
  };

  const login = useMutation({
    mutationFn: () => api.adminLogin({ email: email.trim(), password }),
    onSuccess: (res) => finish(res.token, res.admin.fullName),
    onError: (err) =>
      setError(err instanceof Error ? err.message : "Admin sign-in failed. Please try again."),
  });
  const createAdmin = useMutation({
    mutationFn: () =>
      api.adminSetupFirstAdmin({
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
      }),
    onSuccess: (res) => finish(res.token, res.admin.fullName),
    onError: (err) =>
      setError(err instanceof Error ? err.message : "Could not create the admin account."),
  });

  return (
    <main className="mx-auto max-w-md px-4 pb-28 pt-12 sm:px-6">
      <button
        type="button"
        onClick={() => navigate({ name: "home" })}
        className="mb-6 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#81796e] transition hover:text-[#29251f]"
      >
        <ArrowLeft size={14} /> Back to store
      </button>
      <div className="border border-[#e8e2d8] bg-white px-6 py-9 sm:px-9">
        <div className="text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#f7f1e3]">
            <ShieldCheck size={22} className="text-[#a98850]" />
          </span>
          <p className="mt-4 text-[11px] font-medium uppercase tracking-[0.28em] text-[#a98850]">
            YOUR JEWEL HOUSE
          </p>
          <h1 className="font-display mt-2 text-3xl font-medium">
            {showSetup ? "Create the Admin Account" : "Admin Sign In"}
          </h1>
          <p className="mt-2 text-sm font-light leading-relaxed text-[#81796e]">
            {showSetup
              ? "No administrator exists yet. Create the first admin account below — this setup closes permanently as soon as one admin exists."
              : "This area is restricted to administrators. Customer accounts cannot sign in here; every action is re-verified on the server."}
          </p>
        </div>

        {setup.isPending ? (
          <p className="mt-8 text-center text-sm font-light text-[#81796e]">Checking admin status…</p>
        ) : (
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              setError(null);
              if (showSetup) {
                if (fullName.trim().length < 2) return setError("Please enter the admin's full name.");
                if (password.length < 8) return setError("Please choose a password of at least 8 characters.");
                createAdmin.mutate();
              } else {
                login.mutate();
              }
            }}
            className="mt-8 space-y-4"
          >
            {showSetup && (
              <>
                <div>
                  <label htmlFor="admin-name" className={aLabel}>Full name</label>
                  <input id="admin-name" {...FIELDS.adminSetupFirstAdmin.fullName} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Store Owner" className={aInput} autoComplete="name" />
                </div>
                <div>
                  <label htmlFor="admin-phone" className={aLabel}>Phone (optional)</label>
                  <input id="admin-phone" {...FIELDS.adminSetupFirstAdmin.phone} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="03xx xxxxxxx" className={aInput} autoComplete="tel" />
                </div>
              </>
            )}
            <div>
              <label htmlFor="admin-email" className={aLabel}>Admin email</label>
              {showSetup ? (
                <input
                  id="admin-email"
                  {...FIELDS.adminSetupFirstAdmin.email}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@yourjewelhouse.pk"
                  className={aInput}
                  autoComplete="email"
                />
              ) : (
                <input
                  id="admin-email"
                  {...FIELDS.adminLogin.email}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@yourjewelhouse.pk"
                  className={aInput}
                  autoComplete="email"
                />
              )}
            </div>
            <div>
              <label htmlFor="admin-password" className={aLabel}>Password</label>
              <div className="relative">
                {showSetup ? (
                  <input
                    id="admin-password"
                    {...FIELDS.adminSetupFirstAdmin.password}
                    type={showPw ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={`${aInput} pr-12`}
                    autoComplete="new-password"
                  />
                ) : (
                  <input
                    id="admin-password"
                    {...FIELDS.adminLogin.password}
                    type={showPw ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={`${aInput} pr-12`}
                    autoComplete="current-password"
                  />
                )}
                <button
                  type="button"
                  aria-label={showPw ? "Hide password" : "Show password"}
                  onClick={() => setShowPw((v) => !v)}
                  className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center text-[#81796e]"
                >
                  {showPw ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>
            <AError message={error} />
            <button
              type="submit"
              disabled={login.isPending || createAdmin.isPending}
              className="inline-flex w-full items-center justify-center bg-[#29251f] py-3.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#faf8f4] transition hover:bg-[#c5a46d] disabled:opacity-60"
            >
              {showSetup
                ? createAdmin.isPending
                  ? "Creating admin…"
                  : "Create admin & sign in"
                : login.isPending
                  ? "Signing in…"
                  : "Sign in to Admin Panel"}
            </button>
          </form>
        )}

        {setup.data?.hasAdmin && (
          <p className="mt-6 border-t border-[#f1ede5] pt-5 text-center text-[13px] font-light leading-relaxed text-[#81796e]">
            Already an admin in Supabase? The same role applies here — the store
            mirrors <span className="font-medium text-[#29251f]">profiles.is_admin</span>.
            The owner can grant access in the Supabase Table Editor, or an
            existing admin can promote an account from Admin → Customers.
          </p>
        )}
        {!setup.data?.hasAdmin && setup.data && (
          <p className="mt-6 border-t border-[#f1ede5] pt-5 text-center text-[13px] font-light leading-relaxed text-[#81796e]">
            Prefer Supabase? Create your user in Supabase Auth, then set{" "}
            <span className="font-medium text-[#29251f]">is_admin = true</span> on
            its row in <span className="font-medium text-[#29251f]">public.profiles</span> —
            and register the same email and password in the store.
          </p>
        )}
      </div>
    </main>
  );
}

// ================================================================ SHELL

const NAV_ITEMS: Array<{ section: AdminSection; label: string; icon: typeof LayoutDashboard }> = [
  { section: "overview", label: "Overview", icon: LayoutDashboard },
  { section: "homepage", label: "Homepage", icon: ImageIcon },
  { section: "stories", label: "Stories", icon: Clapperboard },
  { section: "products", label: "Products", icon: Gem },
  { section: "categories", label: "Categories", icon: FolderTree },
  { section: "orders", label: "Orders", icon: ShoppingBag },
  { section: "customers", label: "Customers", icon: Users },
  { section: "coupons", label: "Coupons", icon: Tag },
  { section: "reviews", label: "Reviews", icon: Star },
  { section: "inbox", label: "Inbox", icon: Inbox },
  { section: "settings", label: "Settings", icon: SettingsIcon },
];

export function AdminShell({ section }: { section: AdminSection }) {
  const { navigate, showToast } = useStore();
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string>(() => readAdminToken());
  const [drawer, setDrawer] = useState(false);

  const session = useQuery({
    queryKey: ["admin-session", token],
    queryFn: () => api.adminGetSession({ token }),
    enabled: token.length > 0,
  });
  const admin: Admin = session.data?.admin ?? null;

  useEffect(() => {
    if (!token || (session.data && !session.data.admin)) {
      navigate({ name: "admin-login" });
    }
  }, [token, session.data, navigate]);

  const signOutAdmin = async () => {
    if (token) {
      try {
        await api.logout({ token });
      } catch {
        // drop locally regardless
      }
    }
    writeAdminToken("");
    setToken("");
    void queryClient.removeQueries({ queryKey: ["admin-session"] });
    showToast("Signed out of the Admin Panel.");
    navigate({ name: "home" });
  };

  if (!token || session.isPending) {
    return (
      <main className="mx-auto max-w-md px-4 py-20 text-center">
        <ShieldCheck size={36} className="mx-auto text-[#c5a46d]" />
        <p className="mt-4 font-light text-[#81796e]">Verifying your admin session…</p>
      </main>
    );
  }
  if (!admin) return null;

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="border-b border-[#e8e2d8] px-6 py-6">
        <p className="font-display text-[19px] font-semibold uppercase leading-none tracking-[0.16em] text-[#29251f]">
          YOUR JEWEL HOUSE
        </p>
        <p className="mt-1.5 text-[9px] uppercase tracking-[0.42em] text-[#a98850]">Admin Panel</p>
      </div>
      <nav aria-label="Admin" className="flex-1 overflow-y-auto px-3 py-4">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.section}
            type="button"
            onClick={() => {
              setDrawer(false);
              navigate({ name: "admin", section: item.section });
            }}
            aria-current={section === item.section ? "page" : undefined}
            className={`mb-1 flex w-full items-center gap-3 px-3.5 py-2.5 text-left text-[13px] font-medium tracking-wide transition ${
              section === item.section
                ? "bg-[#29251f] text-[#faf8f4]"
                : "text-[#5c554b] hover:bg-[#f1ede5] hover:text-[#29251f]"
            }`}
          >
            <item.icon size={17} className={section === item.section ? "text-[#c5a46d]" : "text-[#a98850]"} />
            {item.label}
          </button>
        ))}
      </nav>
      <div className="border-t border-[#e8e2d8] px-6 py-5">
        <p className="truncate text-sm font-medium text-[#29251f]">{admin.fullName}</p>
        <p className="truncate text-xs font-light text-[#81796e]">{admin.email}</p>
        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => navigate({ name: "home" })}
            className="inline-flex items-center gap-2 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-[#a98850] transition hover:text-[#29251f]"
          >
            <ArrowLeft size={13} /> View store
          </button>
          <button
            type="button"
            onClick={() => void signOutAdmin()}
            className="inline-flex items-center gap-2 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9c3d2e] transition hover:opacity-80"
          >
            <LogOut size={13} /> Sign out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#faf8f4] text-[#29251f]">
      {/* desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-[#e8e2d8] bg-white lg:block">
        {sidebar}
      </aside>
      {/* mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-[#29251f]/40" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 w-[84%] max-w-xs bg-white shadow-xl">
            <button
              type="button"
              aria-label="Close admin menu"
              onClick={() => setDrawer(false)}
              className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center"
            >
              <X size={20} />
            </button>
            {sidebar}
          </aside>
        </div>
      )}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 border-b border-[#e8e2d8] bg-[#faf8f4]/95 pt-safe backdrop-blur">
          <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Open admin menu"
                onClick={() => setDrawer(true)}
                className="flex h-10 w-10 items-center justify-center lg:hidden"
              >
                <Menu size={20} />
              </button>
              <div>
                <h1 className="font-display text-xl font-medium leading-none sm:text-2xl">
                  {NAV_ITEMS.find((i) => i.section === section)?.label ?? "Admin"}
                </h1>
                <p className="mt-1 hidden text-xs font-light text-[#81796e] sm:block">
                  Manage the entire YOUR JEWEL HOUSE business from one place.
                </p>
              </div>
            </div>
            <span className="hidden items-center gap-2 border border-[#e8e2d8] bg-white px-3.5 py-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#a98850] sm:inline-flex">
              <ShieldCheck size={14} /> Admin · {admin.fullName.split(" ")[0]}
            </span>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 pb-28 pt-7 sm:px-6">
          {section === "overview" && <OverviewSection token={token} />}
          {section === "homepage" && <HomepageSection token={token} />}
          {section === "stories" && <StoriesSection token={token} />}
          {section === "products" && <ProductsSection token={token} />}
          {section === "categories" && <CategoriesSection token={token} />}
          {section === "orders" && <OrdersSection token={token} />}
          {section === "customers" && <CustomersSection token={token} />}
          {section === "coupons" && <CouponsSection token={token} />}
          {section === "reviews" && <ReviewsSection token={token} />}
          {section === "inbox" && <InboxSection token={token} />}
          {section === "settings" && <SettingsSection token={token} />}
        </main>
      </div>
    </div>
  );
}

// ================================================================ SHARED

function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  tone = "gold",
}: {
  label: string;
  value: string;
  sub?: string;
  icon: typeof TrendingUp;
  tone?: "gold" | "red" | "green";
}) {
  return (
    <div className="border border-[#e8e2d8] bg-white p-5 transition hover:border-[#c5a46d]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#81796e]">{label}</p>
          <p className="font-display mt-2 text-[32px] font-medium leading-none text-[#29251f]">{value}</p>
          {sub && <p className="mt-2 text-xs font-light text-[#81796e]">{sub}</p>}
        </div>
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
            tone === "red" ? "bg-[#faf1ee] text-[#9c3d2e]" : tone === "green" ? "bg-[#eef4ee] text-[#4c6b4f]" : "bg-[#f7f1e3] text-[#a98850]"
          }`}
        >
          <Icon size={18} />
        </span>
      </div>
    </div>
  );
}

function Panel({ title, icon: Icon, action, children }: { title: string; icon: typeof BarChart3; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="border border-[#e8e2d8] bg-white p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.2em] text-[#a98850]">
          <Icon size={15} /> {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="py-8 text-center text-sm font-light text-[#81796e]">{children}</p>;
}

// ================================================================ OVERVIEW

function OverviewSection({ token }: { token: string }) {
  const { navigate } = useStore();
  const dash = useQuery({
    queryKey: ["admin-dashboard", token],
    queryFn: () => api.adminDashboard({ token }),
  });
  if (dash.isPending) return <p className="font-light text-[#81796e]">Loading your business overview…</p>;
  if (dash.isError || !dash.data) {
    return <AError message={dash.error instanceof Error ? dash.error.message : "The dashboard could not load."} />;
  }
  const d: Dashboard = dash.data;
  const pieData = d.ordersByStatus.map((s) => ({ name: s.status, value: s.count }));
  const PIE_COLORS = ["#c5a46d", "#29251f", "#81796e", "#a98850", "#9c3d2e", "#4c6b4f", "#d8d0c0"];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Revenue" value={formatRs(d.totalRevenue)} sub={`Avg. order ${formatRs(d.averageOrderValue)}`} icon={TrendingUp} />
        <StatCard label="Total Orders" value={String(d.totalOrders)} sub={`${d.cancelledOrders} cancelled`} icon={ShoppingBag} />
        <StatCard label="Total Products" value={String(d.totalProducts)} sub={`${d.outOfStockCount} out of stock`} icon={Gem} />
        <StatCard label="Total Customers" value={String(d.totalCustomers)} sub={`${d.newsletterCount} newsletter subscribers`} icon={Users} />
        <StatCard label="Pending Orders" value={String(d.pendingOrders)} sub="Placed, confirmed or processing" icon={Package} tone="gold" />
        <StatCard label="Completed Orders" value={String(d.completedOrders)} sub="Delivered to customers" icon={CheckCircle2} tone="green" />
        <StatCard
          label="Low Stock Products"
          value={String(d.lowStockCount)}
          sub={d.lowStockCount > 0 ? "Needs restocking — see list below" : "Stock levels are healthy"}
          icon={AlertTriangle}
          tone={d.lowStockCount > 0 ? "red" : "green"}
        />
        <StatCard label="Reviews & Messages" value={String(d.totalReviews)} sub={`${d.unreadMessages} contact messages`} icon={MessageSquare} />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <Panel title="Revenue — last 14 days" icon={BarChart3}>
            {d.revenueByDay.every((x) => x.revenue === 0) ? (
              <EmptyNote>No revenue in the last 14 days yet. New Cash on Delivery orders will appear here as they are placed.</EmptyNote>
            ) : (
              <div className="h-64 w-full" role="img" aria-label="Bar chart of revenue over the last 14 days">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={d.revenueByDay} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#c5a46d" stopOpacity={0.45} />
                        <stop offset="100%" stopColor="#c5a46d" stopOpacity={0.04} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="#f1ede5" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#81796e" }} axisLine={{ stroke: "#e8e2d8" }} tickLine={false} interval="preserveStartEnd" />
                    <YAxis tick={{ fontSize: 11, fill: "#81796e" }} axisLine={false} tickLine={false} tickFormatter={(v: number) => `Rs. ${v >= 1000 ? `${Math.round(v / 100) / 10}k` : v}`} width={64} />
                    <Tooltip formatter={(value) => [formatRs(Number(value ?? 0)), "Revenue"]} labelFormatter={(l) => `Day: ${String(l)}`} contentStyle={{ border: "1px solid #e8e2d8", fontSize: 13 }} />
                    <Area type="monotone" dataKey="revenue" stroke="#a98850" strokeWidth={2} fill="url(#revFill)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </Panel>
        </div>
        <Panel title="Orders by status" icon={ShoppingBag}>
          {pieData.length === 0 ? (
            <EmptyNote>No orders yet.</EmptyNote>
          ) : (
            <>
              <div className="h-44 w-full" role="img" aria-label="Chart of orders by status">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={72} paddingAngle={2} stroke="#ffffff">
                      {pieData.map((entry, i) => (
                        <Cell key={entry.name} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value, name) => [`${Number(value ?? 0)} orders`, String(name)]} contentStyle={{ border: "1px solid #e8e2d8", fontSize: 13 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="mt-2 space-y-1.5">
                {pieData.map((s, i) => (
                  <li key={s.name} className="flex items-center justify-between text-sm">
                    <span className="inline-flex items-center gap-2 capitalize">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                      {s.name}
                    </span>
                    <span className="font-medium">{s.value}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel
          title="Low stock — restock soon"
          icon={AlertTriangle}
          action={
            <button type="button" onClick={() => navigate({ name: "admin", section: "products" })} className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#a98850] underline underline-offset-4">
              Manage products
            </button>
          }
        >
          {d.lowStockProducts.length === 0 ? (
            <EmptyNote>Nothing is low on stock. Every published piece has more than 5 units.</EmptyNote>
          ) : (
            <ul className="divide-y divide-[#f1ede5]">
              {d.lowStockProducts.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-2.5">
                  <img src={img(p.images[0])} alt="" className="h-11 w-9 object-cover" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{p.name}</span>
                    <span className="text-xs font-light text-[#81796e]">{p.categoryName} · {formatRs(p.salePrice ?? p.price)}</span>
                  </span>
                  <span className={`px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.1em] ${p.stock <= 0 ? "bg-[#faf1ee] text-[#9c3d2e]" : "bg-[#f7f1e3] text-[#a98850]"}`}>
                    {p.stock <= 0 ? "Out of stock" : `${p.stock} left`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Category performance" icon={FolderTree}>
          <div className="h-56 w-full" role="img" aria-label="Bar chart of revenue by category">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={d.categoryPerformance} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#f1ede5" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#81796e" }} axisLine={{ stroke: "#e8e2d8" }} tickLine={false} interval={0} angle={-18} textAnchor="end" height={52} />
                <YAxis tick={{ fontSize: 11, fill: "#81796e" }} axisLine={false} tickLine={false} width={56} tickFormatter={(v: number) => `Rs. ${v >= 1000 ? `${Math.round(v / 100) / 10}k` : v}`} />
                <Tooltip formatter={(value, name) => [name === "revenue" ? formatRs(Number(value ?? 0)) : Number(value ?? 0), name === "revenue" ? "Revenue" : "Units sold"]} contentStyle={{ border: "1px solid #e8e2d8", fontSize: 13 }} />
                <Bar dataKey="revenue" fill="#c5a46d" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <ul className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-[13px] sm:grid-cols-3">
            {d.categoryPerformance.map((c) => (
              <li key={c.slug} className="flex justify-between gap-2 border-b border-[#f1ede5] pb-1.5">
                <span className="font-light text-[#5c554b]">{c.name}</span>
                <span className="font-medium">{c.products}{" "}{c.products === 1 ? "piece" : "pieces"}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel
        title="Recent orders"
        icon={ShoppingBag}
        action={
          <button type="button" onClick={() => navigate({ name: "admin", section: "orders" })} className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#a98850] underline underline-offset-4">
            View all orders
          </button>
        }
      >
        {d.recentOrders.length === 0 ? (
          <EmptyNote>No orders have been placed yet. Orders from the storefront will appear here in real time.</EmptyNote>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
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
                {d.recentOrders.map((o) => (
                  <tr key={o.id} className="border-b border-[#f1ede5]">
                    <td className="py-3 pr-3 font-medium">{o.orderNumber}</td>
                    <td className="py-3 pr-3 font-light">{o.customerName}</td>
                    <td className="py-3 pr-3 font-light text-[#81796e]">{new Date(o.createdAt).toLocaleDateString("en-PK", { day: "numeric", month: "short" })}</td>
                    <td className="py-3 pr-3">
                      <span className={`px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.1em] ${orderStatusStyle(o.status)}`}>{o.status}</span>
                    </td>
                    <td className="py-3 text-right font-medium">{formatRs(o.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {d.topProducts.length > 0 && (
          <div className="mt-5 border-t border-[#f1ede5] pt-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#81796e]">Best sellers by revenue</p>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {d.topProducts.map((p) => (
                <li key={p.productId} className="flex items-center gap-3">
                  <img src={img(p.imageKey)} alt="" className="h-10 w-8 object-cover" />
                  <span className="min-w-0 flex-1 truncate text-sm">{p.name}</span>
                  <span className="text-xs font-light text-[#81796e]">{p.unitsSold}{" "}sold</span>
                  <span className="text-sm font-medium">{formatRs(p.revenue)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Panel>
    </div>
  );
}

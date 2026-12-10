// Authentication (sign in, register, forgot/reset password) and the
// customer account dashboard: profile, orders, addresses, password.

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
Eye,
EyeOff,
LogOut,
MapPin,
Package,
Trash2,
User,
} from "lucide-react";
import { api } from "../api";
import { FIELDS } from "../fields";
import { img } from "../images";
import { Eyebrow, OrderTracking, orderStatusLabel } from "../components";
import {
formatRs,
useStore,
type Order,
type Route,
} from "../context/store";

export const inputCls =
  "h-12 w-full border border-[#e8e2d8] bg-white px-4 text-sm outline-none placeholder:text-[#a89e8f] focus:border-[#c5a46d]";
export const labelCls =
  "mb-1.5 block text-xs font-medium uppercase tracking-[0.14em] text-[#81796e]";
export const primaryBtn =
  "inline-flex w-full items-center justify-center bg-[#29251f] py-3.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#faf8f4] transition hover:bg-[#c5a46d] disabled:opacity-60";

function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto max-w-md px-4 py-14 sm:px-6">
      <div className="border border-[#e8e2d8] bg-white px-6 py-9 sm:px-9">
        <div className="text-center">
          <Eyebrow>YOUR JEWEL HOUSE</Eyebrow>
          <h1 className="font-display mt-2 text-3xl font-medium">{title}</h1>
          <p className="mt-2 text-sm font-light text-[#81796e]">{subtitle}</p>
        </div>
        <div className="mt-7">{children}</div>
      </div>
    </main>
  );
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  spread,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  spread?: Record<string, unknown>;
}) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label htmlFor={id} className={labelCls}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          {...spread}
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`${inputCls} pr-12`}
          autoComplete={autoComplete}
        />
        <button
          type="button"
          aria-label={show ? "Hide password" : "Show password"}
          onClick={() => setShow((v) => !v)}
          className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center text-[#81796e]"
        >
          {show ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
    </div>
  );
}

function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="border border-[#e5c4bb] bg-[#faf1ee] px-4 py-3 text-sm text-[#9c3d2e]">
      {message}
    </p>
  );
}

// -------------------------------------------------------------------- auth

export function LoginPage({ next }: { next?: Route }) {
  const { navigate, signIn, showToast, isSignedIn, sessionLoading } =
    useStore();
  // Already signed in on this device: never ask again.
  useEffect(() => {
    if (!sessionLoading && isSignedIn) navigate(next ?? { name: "account" });
  }, [sessionLoading, isSignedIn, navigate, next]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const login = useMutation({
    mutationFn: () => api.login({ email: email.trim(), password }),
    onSuccess: (res) => {
      signIn(res.token);
      showToast(`Welcome back, ${res.customer.fullName.split(" ")[0]}.`);
      navigate(next ?? { name: "account" });
    },
    onError: (err) =>
      setError(err instanceof Error ? err.message : "Sign in failed. Please try again."),
  });
  return (
    <AuthShell
      title="Welcome Back"
      subtitle={
        next?.name === "checkout"
          ? "Sign in to place your order. New here? Create your account first — your bag stays saved, and you stay signed in on this device."
          : "Sign in to track orders and manage your wishlist. You stay signed in on this device."
      }
    >
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          setError(null);
          login.mutate();
        }}
        className="space-y-4"
      >
        <div>
          <label htmlFor="login-email" className={labelCls}>Email</label>
          <input id="login-email" {...FIELDS.login.email} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={inputCls} autoComplete="email" />
        </div>
        <PasswordField id="login-password" label="Password" value={password} onChange={setPassword} autoComplete="current-password" spread={FIELDS.login.password} />
        <FormError message={error} />
        <button type="submit" disabled={login.isPending} className={primaryBtn}>
          {login.isPending ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <div className="mt-5 flex items-center justify-between text-sm">
        <button type="button" onClick={() => navigate({ name: "forgot" })} className="font-light text-[#a98850] underline underline-offset-4">
          Forgot password?
        </button>
        <button type="button" onClick={() => navigate({ name: "register", next })} className="font-light text-[#a98850] underline underline-offset-4">
          Create an account
        </button>
      </div>
      <p className="mt-8 text-center text-xs font-light text-[#81796e]">
        Store owner?{" "}
        <button type="button" onClick={() => navigate({ name: "admin-login" })} className="text-[#a98850] underline underline-offset-4">
          Admin sign in
        </button>
      </p>
    </AuthShell>
  );
}

export function RegisterPage({ next }: { next?: Route }) {
  const { navigate, signIn, showToast, isSignedIn, sessionLoading } =
    useStore();
  // Already signed in on this device: never ask again.
  useEffect(() => {
    if (!sessionLoading && isSignedIn) navigate(next ?? { name: "account" });
  }, [sessionLoading, isSignedIn, navigate, next]);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const register = useMutation({
    mutationFn: () =>
      api.register({
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
      }),
    onSuccess: (res) => {
      signIn(res.token);
      showToast("Your account is ready. Welcome to YOUR JEWEL HOUSE.");
      navigate(next ?? { name: "account" });
    },
    onError: (err) =>
      setError(err instanceof Error ? err.message : "Registration failed. Please try again."),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) return setError("Please enter your full name.");
    if (password.length < 8) return setError("Please choose a password of at least 8 characters.");
    setError(null);
    register.mutate();
  };
  return (
    <AuthShell
      title="Create Your Account"
      subtitle={
        next?.name === "checkout"
          ? "Create your account to place your order — your bag stays saved, and once made, you stay signed in on this device."
          : "One account to place orders, track them from your profile, and keep a wishlist that follows you. You stay signed in on this device."
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="reg-name" className={labelCls}>Full name</label>
          <input id="reg-name" {...FIELDS.register.fullName} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Ayesha Khan" className={inputCls} autoComplete="name" />
        </div>
        <div>
          <label htmlFor="reg-email" className={labelCls}>Email</label>
          <input id="reg-email" {...FIELDS.register.email} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={inputCls} autoComplete="email" />
        </div>
        <div>
          <label htmlFor="reg-phone" className={labelCls}>Phone (optional)</label>
          <input id="reg-phone" {...FIELDS.register.phone} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="03xx xxxxxxx" className={inputCls} autoComplete="tel" />
        </div>
        <PasswordField id="reg-password" label="Password (8+ characters)" value={password} onChange={setPassword} autoComplete="new-password" spread={FIELDS.register.password} />
        <FormError message={error} />
        <button type="submit" disabled={register.isPending} className={primaryBtn}>
          {register.isPending ? "Creating account…" : "Create account"}
        </button>
      </form>
      <p className="mt-5 text-center text-sm font-light text-[#81796e]">
        Already have an account?{" "}
        <button type="button" onClick={() => navigate({ name: "login", next })} className="text-[#a98850] underline underline-offset-4">
          Sign in
        </button>
      </p>
    </AuthShell>
  );
}

export function ForgotPage() {
  const { navigate } = useStore();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<{ token: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const request = useMutation({
    mutationFn: () => api.requestPasswordReset({ email: email.trim() }),
    onSuccess: (res) => setSent({ token: res.resetToken }),
    onError: (err) =>
      setError(err instanceof Error ? err.message : "Please check the email and try again."),
  });
  return (
    <AuthShell title="Reset Your Password" subtitle="Enter the email you registered with and we will prepare a reset link for your account.">
      {sent ? (
        <div className="space-y-4 text-center">
          <p className="text-sm font-light leading-relaxed text-[#5c554b]">
            If an account exists for <strong className="font-medium">{email}</strong>, a
            password reset has been prepared. Email delivery is being connected
            with our mail provider, so for now use the secure reset button below
            — it expires in one hour.
          </p>
          {sent.token ? (
            <button
              type="button"
              onClick={() => navigate({ name: "reset", token: sent.token! })}
              className={primaryBtn}
            >
              Set a new password
            </button>
          ) : (
            <button type="button" onClick={() => navigate({ name: "login" })} className={primaryBtn}>
              Back to sign in
            </button>
          )}
        </div>
      ) : (
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            setError(null);
            request.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="forgot-email" className={labelCls}>Email</label>
            <input id="forgot-email" {...FIELDS.requestPasswordReset.email} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={inputCls} autoComplete="email" />
          </div>
          <FormError message={error} />
          <button type="submit" disabled={request.isPending} className={primaryBtn}>
            {request.isPending ? "Preparing…" : "Send reset link"}
          </button>
          <p className="text-center text-sm">
            <button type="button" onClick={() => navigate({ name: "login" })} className="font-light text-[#a98850] underline underline-offset-4">
              Back to sign in
            </button>
          </p>
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPage({ token }: { token: string }) {
  const { navigate, showToast } = useStore();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const reset = useMutation({
    mutationFn: () => api.resetPassword({ resetToken: token, newPassword: password }),
    onSuccess: () => {
      showToast("Your password has been updated. Please sign in.");
      navigate({ name: "login" });
    },
    onError: (err) =>
      setError(err instanceof Error ? err.message : "The reset could not be completed."),
  });
  return (
    <AuthShell title="Set a New Password" subtitle="Choose a new password of at least 8 characters.">
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (password.length < 8) return setError("Please choose at least 8 characters.");
          if (password !== confirm) return setError("The two passwords do not match.");
          setError(null);
          reset.mutate();
        }}
        className="space-y-4"
      >
        <PasswordField id="reset-password" label="New password" value={password} onChange={setPassword} autoComplete="new-password" spread={FIELDS.resetPassword.newPassword} />
        <PasswordField id="reset-confirm" label="Confirm new password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
        <FormError message={error} />
        <button type="submit" disabled={reset.isPending} className={primaryBtn}>
          {reset.isPending ? "Updating…" : "Update password"}
        </button>
      </form>
    </AuthShell>
  );
}

// ----------------------------------------------------------------- account

type Tab = "profile" | "orders" | "addresses" | "password";

function statusLabel(order: Order): string {
  return orderStatusLabel(order.status);
}

export function AccountPage() {
  const {
    customer,
    isSignedIn,
    sessionLoading,
    token,
    signOut,
    navigate,
    showToast,
  } = useStore();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("profile");

  const orders = useQuery({
    queryKey: ["my-orders", token],
    queryFn: () => api.listMyOrders({ token }),
    enabled: isSignedIn && tab === "orders",
  });
  const addresses = useQuery({
    queryKey: ["addresses", token],
    queryFn: () => api.listAddresses({ token }),
    enabled: isSignedIn && tab === "addresses",
  });

  const [name, setName] = useState<string | null>(null);
  const [phone, setPhone] = useState<string | null>(null);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const profileMutation = useMutation({
    mutationFn: () =>
      api.updateProfile({
        token,
        fullName: (name ?? customer?.fullName ?? "").trim(),
        phone: (phone ?? customer?.phone ?? "").trim(),
      }),
    onSuccess: () => {
      setProfileMsg("Profile saved.");
      void queryClient.invalidateQueries({ queryKey: ["session"] });
    },
    onError: (err) =>
      setProfileMsg(err instanceof Error ? err.message : "Could not save your profile."),
  });

  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const pwMutation = useMutation({
    mutationFn: () =>
      api.changePassword({ token, currentPassword: currentPw, newPassword: newPw }),
    onSuccess: () => {
      setPwMsg("Password updated.");
      setCurrentPw("");
      setNewPw("");
    },
    onError: (err) =>
      setPwMsg(err instanceof Error ? err.message : "Could not change your password."),
  });

  const [addrForm, setAddrForm] = useState({
    label: "Home",
    fullName: "",
    phone: "",
    street: "",
    city: "",
    postalCode: "",
    instructions: "",
  });
  const [addrMsg, setAddrMsg] = useState<string | null>(null);
  const addrMutation = useMutation({
    mutationFn: () =>
      api.addAddress({
        token,
        label: addrForm.label.trim() || "Home",
        fullName: addrForm.fullName.trim(),
        phone: addrForm.phone.trim(),
        street: addrForm.street.trim(),
        city: addrForm.city.trim(),
        postalCode: addrForm.postalCode.trim(),
        instructions: addrForm.instructions.trim(),
        makeDefault: false,
      }),
    onSuccess: () => {
      setAddrMsg("Address saved.");
      setAddrForm({ label: "Home", fullName: "", phone: "", street: "", city: "", postalCode: "", instructions: "" });
      void queryClient.invalidateQueries({ queryKey: ["addresses"] });
    },
    onError: (err) =>
      setAddrMsg(err instanceof Error ? err.message : "Could not save the address."),
  });
  const deleteAddr = useMutation({
    mutationFn: (id: number) => api.deleteAddress({ token, addressId: id }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["addresses"] }),
    onError: (err) => showToast(err instanceof Error ? err.message : "Could not delete."),
  });

  // The saved session is still restoring: wait, rather than asking
  // a signed-in customer to sign in again.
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
        <User size={40} className="mx-auto text-[#c5a46d]" />
        <h1 className="font-display mt-4 text-3xl font-medium">Your account</h1>
        <p className="mt-2 font-light text-[#81796e]">
          Sign in to see your orders, saved addresses and profile. Once
          your account is made, you stay signed in on this device.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <button type="button" onClick={() => navigate({ name: "login" })} className="bg-[#29251f] px-7 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#faf8f4]">
            Sign in
          </button>
          <button type="button" onClick={() => navigate({ name: "register" })} className="px-7 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] ring-1 ring-[#29251f]">
            Register
          </button>
        </div>
      </main>
    );
  }

  const tabs: Array<{ key: Tab; label: string; icon: typeof User }> = [
    { key: "profile", label: "Profile", icon: User },
    { key: "orders", label: "My Orders", icon: Package },
    { key: "addresses", label: "Addresses", icon: MapPin },
    { key: "password", label: "Password", icon: Eye },
  ];

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow>My Account</Eyebrow>
          <h1 className="font-display mt-2 text-4xl font-medium">
            Assalam-o-Alaikum, {customer?.fullName.split(" ")[0]}
          </h1>
          <p className="mt-1 font-light text-[#81796e]">{customer?.email}</p>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="inline-flex items-center gap-2 border border-[#e8e2d8] bg-white px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] transition hover:border-[#9c3d2e] hover:text-[#9c3d2e]"
        >
          <LogOut size={14} /> Sign out
        </button>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[210px_1fr]">
        <nav aria-label="Account" className="flex flex-wrap gap-2 lg:flex-col lg:flex-nowrap">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              aria-current={tab === t.key ? "page" : undefined}
              className={`flex shrink-0 items-center gap-2.5 px-4 py-3 text-left text-[12px] font-medium uppercase tracking-[0.14em] transition ${
                tab === t.key
                  ? "bg-[#29251f] text-[#faf8f4]"
                  : "bg-white text-[#5c554b] ring-1 ring-[#e8e2d8] hover:ring-[#c5a46d]"
              }`}
            >
              <t.icon size={15} /> {t.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => navigate({ name: "wishlist" })}
            className="flex shrink-0 items-center gap-2.5 bg-white px-4 py-3 text-left text-[12px] font-medium uppercase tracking-[0.14em] text-[#5c554b] ring-1 ring-[#e8e2d8] transition hover:ring-[#c5a46d]"
          >
            <Package size={15} className="hidden" /> My Wishlist
          </button>
        </nav>

        <section className="min-w-0">
          {tab === "profile" && (
            <div className="border border-[#e8e2d8] bg-white p-6 sm:p-8">
              <h2 className="font-display text-2xl font-medium">Profile Information</h2>
              <form
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  profileMutation.mutate();
                }}
                className="mt-6 grid max-w-lg gap-4"
              >
                <div>
                  <label htmlFor="prof-name" className={labelCls}>Full name</label>
                  <input id="prof-name" {...FIELDS.updateProfile.fullName} value={name ?? customer?.fullName ?? ""} onChange={(e) => setName(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label htmlFor="prof-email" className={labelCls}>Email (cannot be changed)</label>
                  <input id="prof-email" value={customer?.email ?? ""} readOnly className={`${inputCls} bg-[#f1ede5] text-[#81796e]`} />
                </div>
                <div>
                  <label htmlFor="prof-phone" className={labelCls}>Phone</label>
                  <input id="prof-phone" {...FIELDS.updateProfile.phone} value={phone ?? customer?.phone ?? ""} onChange={(e) => setPhone(e.target.value)} className={inputCls} />
                </div>
                {profileMsg && <p role="status" className="text-sm text-[#4c6b4f]">{profileMsg}</p>}
                <button type="submit" disabled={profileMutation.isPending} className="w-fit bg-[#29251f] px-8 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#faf8f4] disabled:opacity-60">
                  {profileMutation.isPending ? "Saving…" : "Save changes"}
                </button>
              </form>
            </div>
          )}

          {tab === "orders" && (
            <div>
              <h2 className="font-display text-2xl font-medium">My Orders</h2>
              {orders.isPending ? (
                <p className="mt-4 font-light text-[#81796e]">Loading your orders…</p>
              ) : (orders.data?.orders.length ?? 0) === 0 ? (
                <div className="mt-4 border border-[#e8e2d8] bg-white px-6 py-12 text-center">
                  <Package size={34} className="mx-auto text-[#c5a46d]" />
                  <p className="font-display mt-3 text-2xl">No orders yet</p>
                  <p className="mt-1 font-light text-[#81796e]">When you place an order it will appear here with its status.</p>
                  <button type="button" onClick={() => navigate({ name: "shop" })} className="mt-5 bg-[#29251f] px-7 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#faf8f4]">
                    Start shopping
                  </button>
                </div>
              ) : (
                <ul className="mt-5 space-y-4">
                  {(orders.data?.orders ?? []).map((order) => (
                    <li key={order.id} className="border border-[#e8e2d8] bg-white p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-medium tracking-wide">
                          {order.orderNumber}
                          <span className="ml-3 text-sm font-light text-[#81796e]">
                            {new Date(order.createdAt).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" })}
                          </span>
                        </p>
                        <span className="bg-[#f1ede5] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#a98850]">
                          {statusLabel(order)}
                        </span>
                      </div>
                      <OrderTracking order={order} />
                      <ul className="mt-3 divide-y divide-[#f1ede5]">
                        {order.items.map((item) => (
                          <li key={`${item.productId}-${item.productName}`} className="flex items-center gap-3 py-2.5">
                            <img src={img(item.imageKey)} alt="" style={{ width: 40 }} className="h-12 object-cover" />
                            <span className="flex-1 text-sm">{item.productName} <span className="text-[#81796e]">× {item.quantity}</span></span>
                            <span className="text-sm font-medium">{formatRs(item.unitPrice * item.quantity)}</span>
                          </li>
                        ))}
                      </ul>
                      <div className="mt-3 flex flex-wrap justify-between gap-2 border-t border-[#f1ede5] pt-3 text-sm">
                        <span className="font-light text-[#81796e]">
                          {order.city} · {order.paymentMethod === "advance" ? (order.paymentStatus === "paid" ? "Advance Payment — received" : "Advance Payment — payment first") : "Cash on Delivery"}
                          {order.discount > 0 ? ` · Coupon ${order.couponCode ?? ""} applied` : ""}
                        </span>
                        <span className="font-semibold">Total {formatRs(order.total)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {tab === "addresses" && (
            <div>
              <h2 className="font-display text-2xl font-medium">Saved Addresses</h2>
              {addresses.isPending ? (
                <p className="mt-4 font-light text-[#81796e]">Loading addresses…</p>
              ) : (
                <ul className="mt-5 grid gap-4 sm:grid-cols-2">
                  {(addresses.data?.addresses ?? []).map((a) => (
                    <li key={a.id} className="relative border border-[#e8e2d8] bg-white p-5">
                      <p className="flex items-center gap-2 font-medium">
                        {a.label}
                        {a.isDefault && (
                          <span className="bg-[#c5a46d] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-white">Default</span>
                        )}
                      </p>
                      <p className="mt-2 text-sm font-light leading-relaxed text-[#5c554b]">
                        {a.fullName}
                        <br />
                        {a.street}, {a.city}
                        {a.postalCode ? ` — ${a.postalCode}` : ""}
                        <br />
                        {a.phone}
                      </p>
                      <button
                        type="button"
                        aria-label={`Delete address ${a.label}`}
                        onClick={() => deleteAddr.mutate(a.id)}
                        className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center text-[#81796e] hover:text-[#9c3d2e]"
                      >
                        <Trash2 size={16} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <form
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  if (addrForm.fullName.trim().length < 2) return setAddrMsg("Please enter the name for this address.");
                  if (addrForm.street.trim().length < 5) return setAddrMsg("Please enter the street address.");
                  if (addrForm.city.trim().length < 2) return setAddrMsg("Please enter the city.");
                  setAddrMsg(null);
                  addrMutation.mutate();
                }}
                className="mt-8 border border-[#e8e2d8] bg-white p-6"
              >
                <h3 className="font-display text-xl font-medium">Add a new address</h3>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="addr-label" className={labelCls}>Label</label>
                    <input id="addr-label" {...FIELDS.addAddress.label} value={addrForm.label} onChange={(e) => setAddrForm({ ...addrForm, label: e.target.value })} className={inputCls} placeholder="Home / Office" />
                  </div>
                  <div>
                    <label htmlFor="addr-name" className={labelCls}>Full name</label>
                    <input id="addr-name" {...FIELDS.addAddress.fullName} value={addrForm.fullName} onChange={(e) => setAddrForm({ ...addrForm, fullName: e.target.value })} className={inputCls} />
                  </div>
                  <div>
                    <label htmlFor="addr-phone" className={labelCls}>Phone</label>
                    <input id="addr-phone" {...FIELDS.addAddress.phone} value={addrForm.phone} onChange={(e) => setAddrForm({ ...addrForm, phone: e.target.value })} className={inputCls} />
                  </div>
                  <div>
                    <label htmlFor="addr-city" className={labelCls}>City</label>
                    <input id="addr-city" {...FIELDS.addAddress.city} value={addrForm.city} onChange={(e) => setAddrForm({ ...addrForm, city: e.target.value })} className={inputCls} />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="addr-street" className={labelCls}>Street address</label>
                    <input id="addr-street" {...FIELDS.addAddress.street} value={addrForm.street} onChange={(e) => setAddrForm({ ...addrForm, street: e.target.value })} className={inputCls} />
                  </div>
                  <div>
                    <label htmlFor="addr-postal" className={labelCls}>Postal code (optional)</label>
                    <input id="addr-postal" {...FIELDS.addAddress.postalCode} value={addrForm.postalCode} onChange={(e) => setAddrForm({ ...addrForm, postalCode: e.target.value })} className={inputCls} />
                  </div>
                  <div>
                    <label htmlFor="addr-notes" className={labelCls}>Instructions (optional)</label>
                    <input id="addr-notes" {...FIELDS.addAddress.instructions} value={addrForm.instructions} onChange={(e) => setAddrForm({ ...addrForm, instructions: e.target.value })} className={inputCls} />
                  </div>
                </div>
                {addrMsg && <p role="status" className="mt-4 text-sm text-[#4c6b4f]">{addrMsg}</p>}
                <button type="submit" disabled={addrMutation.isPending} className="mt-5 bg-[#29251f] px-8 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#faf8f4] disabled:opacity-60">
                  {addrMutation.isPending ? "Saving…" : "Save address"}
                </button>
              </form>
            </div>
          )}

          {tab === "password" && (
            <div className="border border-[#e8e2d8] bg-white p-6 sm:p-8">
              <h2 className="font-display text-2xl font-medium">Change Password</h2>
              <form
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  if (newPw.length < 8) return setPwMsg("Your new password needs at least 8 characters.");
                  setPwMsg(null);
                  pwMutation.mutate();
                }}
                className="mt-6 grid max-w-lg gap-4"
              >
                <PasswordField id="pw-current" label="Current password" value={currentPw} onChange={setCurrentPw} autoComplete="current-password" spread={FIELDS.changePassword.currentPassword} />
                <PasswordField id="pw-new" label="New password" value={newPw} onChange={setNewPw} autoComplete="new-password" spread={FIELDS.changePassword.newPassword} />
                {pwMsg && <p role="status" className="text-sm text-[#4c6b4f]">{pwMsg}</p>}
                <button type="submit" disabled={pwMutation.isPending} className="w-fit bg-[#29251f] px-8 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#faf8f4] disabled:opacity-60">
                  {pwMutation.isPending ? "Updating…" : "Update password"}
                </button>
              </form>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

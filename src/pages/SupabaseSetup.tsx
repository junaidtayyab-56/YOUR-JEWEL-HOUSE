// Supabase connection page: live project status, the one-time setup SQL
// and the catalogue sync. The store is configured with the project's URL
// and public anon key only — the service_role secret is never used here.

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
CheckCircle2,
Copy,
Database,
Download,
ExternalLink,
RefreshCw,
ShieldCheck,
TriangleAlert,
} from "lucide-react";
import { api } from "../api";
import { Eyebrow } from "../components";

export function SupabasePage() {
  const status = useQuery({
    queryKey: ["supabase-status"],
    queryFn: () => api.getSupabaseStatus({}),
    retry: false,
  });
  const sql = useQuery({
    queryKey: ["supabase-sql"],
    queryFn: () => api.getSupabaseSetupSql({}),
  });
  const [copied, setCopied] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  const sync = useMutation({
    mutationFn: () => api.syncCatalogToSupabase({}),
    onSuccess: (res) => {
      setSyncMsg(res.message);
      void status.refetch();
    },
    onError: (err) =>
      setSyncMsg(
        err instanceof Error ? err.message : "The sync could not run. Please try again.",
      ),
  });

  const copySql = async () => {
    const text = sql.data?.sql ?? "";
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const downloadSql = () => {
    const text = sql.data?.sql ?? "";
    const url = URL.createObjectURL(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "your-jewel-house-supabase-setup.sql";
    a.click();
    URL.revokeObjectURL(url);
  };

  const data = status.data;
  const readyCount = data?.tables.filter((t) => t.exists).length ?? 0;

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Eyebrow>Database connection</Eyebrow>
      <h1 className="font-display mt-2 text-4xl font-medium">Supabase Setup</h1>
      <p className="mt-3 max-w-2xl font-light leading-relaxed text-[#5c554b]">
        This store is configured for your Supabase project{" "}
        <strong className="font-medium text-[#29251f]">YOUR JEWEL HOUSE</strong>{" "}
        using its Project URL and public anon key. Row Level Security in the
        project guards every table, and the secret service_role key is never
        used or exposed in this store.
      </p>

      {/* ---------------------------------------------------------- status */}
      <section className="mt-8 border border-[#e8e2d8] bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#a98850]">
              <Database size={15} /> Live connection status
            </h2>
            {status.isPending ? (
              <p className="mt-3 text-sm font-light text-[#81796e]">
                Checking your Supabase project…
              </p>
            ) : status.isError ? (
              <p role="alert" className="mt-3 text-sm text-[#9c3d2e]">
                The status check could not run. Please try again.
              </p>
            ) : (
              <>
                <p className="mt-3 flex items-start gap-2 text-sm leading-relaxed">
                  {data?.schemaReady ? (
                    <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-[#4c6b4f]" />
                  ) : (
                    <TriangleAlert size={18} className="mt-0.5 shrink-0 text-[#a98850]" />
                  )}
                  <span>{data?.message}</span>
                </p>
                <dl className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
                  <div className="flex justify-between gap-4 border-b border-[#f1ede5] pb-2">
                    <dt className="font-light text-[#81796e]">Project URL</dt>
                    <dd className="break-all text-right font-medium">{data?.projectUrl}</dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-[#f1ede5] pb-2">
                    <dt className="font-light text-[#81796e]">Project ref</dt>
                    <dd className="font-medium">{data?.projectRef}</dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-[#f1ede5] pb-2">
                    <dt className="font-light text-[#81796e]">Supabase Auth</dt>
                    <dd className="font-medium">
                      {data?.authReachable ? "Reachable" : "Not reachable"}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-[#f1ede5] pb-2">
                    <dt className="font-light text-[#81796e]">Tables ready</dt>
                    <dd className="font-medium">
                      {readyCount} of {data?.tables.length ?? 13}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-[#f1ede5] pb-2">
                    <dt className="font-light text-[#81796e]">Atomic order placement</dt>
                    <dd className="font-medium">
                      {data?.placeOrderReady ? "Installed" : "Not installed yet"}
                    </dd>
                  </div>
                </dl>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => void status.refetch()}
            className="inline-flex items-center gap-2 border border-[#29251f] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] transition hover:bg-[#29251f] hover:text-[#faf8f4]"
          >
            <RefreshCw size={14} /> Re-check
          </button>
        </div>

        {data && (
          <ul className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {data.tables.map((t) => (
              <li
                key={t.name}
                className="flex items-center justify-between border border-[#f1ede5] bg-[#faf8f4] px-3 py-2 text-[13px]"
              >
                <span className="font-medium">{t.name}</span>
                {t.exists ? (
                  <span className="inline-flex items-center gap-1 text-[#4c6b4f]">
                    <CheckCircle2 size={13} />
                    {t.rows != null ? `${t.rows} rows` : "live"}
                  </span>
                ) : (
                  <span className="text-[#a98850]">not created</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ------------------------------------------------------ what's wired */}
      <section className="mt-6 border border-[#e8e2d8] bg-white p-6">
        <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#a98850]">
          <ShieldCheck size={15} /> How the store uses Supabase
        </h2>
        <ul className="mt-4 space-y-3 text-sm font-light leading-relaxed text-[#5c554b]">
          <li>
            <strong className="font-medium text-[#29251f]">Authentication —</strong>{" "}
            registering and signing in also create and link your Supabase Auth
            account, and the store keeps the Supabase session server-side so
            private data syncs under your own identity.
          </li>
          <li>
            <strong className="font-medium text-[#29251f]">Products —</strong>{" "}
            the catalogue (7 categories, 16 pieces, images, coupon and site
            settings) is seeded into Supabase by the setup SQL and can be
            re-verified any time with the sync button below.
          </li>
          <li>
            <strong className="font-medium text-[#29251f]">Orders &amp; newsletter —</strong>{" "}
            every order and subscription is written to Supabase as well as the
            store database. An order confirmation only says “saved in
            Supabase” when that write actually succeeded.
          </li>
          <li>
            <strong className="font-medium text-[#29251f]">Wishlist —</strong>{" "}
            signed-in customers' wishlists mirror to their Supabase wishlist
            under Row Level Security, so only they can read them.
          </li>
          <li>
            <strong className="font-medium text-[#29251f]">Security —</strong>{" "}
            RLS is enabled on all tables: visitors can only view published
            products, customers only their own profile, addresses, orders and
            wishlist, and only admin accounts (profiles.is_admin) can write
            the catalogue or upload images to the public buckets
            (product-images, category-images, brand-assets).
          </li>
        </ul>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={sync.isPending}
            onClick={() => sync.mutate()}
            className="inline-flex items-center gap-2 bg-[#29251f] px-6 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#faf8f4] transition hover:bg-[#c5a46d] disabled:opacity-60"
          >
            <RefreshCw size={14} />
            {sync.isPending ? "Syncing…" : "Sync catalogue to Supabase"}
          </button>
          {syncMsg && (
            <p role="status" className="max-w-xl text-sm font-light text-[#5c554b]">
              {syncMsg}
            </p>
          )}
        </div>
        {sync.data && sync.data.results.length > 0 && (
          <ul className="mt-4 space-y-1.5 text-[13px]">
            {sync.data.results.map((r) => (
              <li key={r.table} className="flex flex-wrap gap-x-3">
                <span className="w-44 shrink-0 font-medium">{r.table}</span>
                <span className="font-light text-[#81796e]">{r.note}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* --------------------------------------------------------- setup SQL */}
      <section className="mt-6 border border-[#e8e2d8] bg-white p-6">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#a98850]">
          One-time setup — finish in about a minute
        </h2>
        <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm font-light leading-relaxed text-[#5c554b]">
          <li>
            Open your Supabase project and go to{" "}
            <strong className="font-medium text-[#29251f]">SQL Editor → New query</strong>.
          </li>
          <li>Copy the SQL below and paste it into the editor.</li>
          <li>
            Press <strong className="font-medium text-[#29251f]">Run</strong>. It
            creates all 13 tables with UUID keys, foreign keys, indexes and
            timestamps, enables Row Level Security, creates the three public
            image buckets with admin-only writes, and seeds the full
            catalogue. It is safe to re-run.
          </li>
          <li>Come back here and press Re-check — every table should turn live.</li>
        </ol>
        <p className="mt-3 text-sm font-light text-[#5c554b]">
          Why a manual step? Creating tables and buckets needs a privileged
          key. This store deliberately never holds your secret service_role
          key, so the one-time schema runs under your own dashboard login
          instead — everything after that works through the public anon key
          and your customers' own sessions.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void copySql()}
            disabled={!sql.data}
            className="inline-flex items-center gap-2 bg-[#29251f] px-6 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#faf8f4] transition hover:bg-[#c5a46d] disabled:opacity-60"
          >
            <Copy size={14} /> {copied ? "Copied" : "Copy setup SQL"}
          </button>
          <button
            type="button"
            onClick={downloadSql}
            disabled={!sql.data}
            className="inline-flex items-center gap-2 border border-[#29251f] px-6 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] transition hover:bg-[#29251f] hover:text-[#faf8f4] disabled:opacity-60"
          >
            <Download size={14} /> Download .sql file
          </button>
          <a
            href="https://supabase.com/dashboard/project/ubwejecxsgcodjpbwcxd/sql/new"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 px-2 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#a98850] underline decoration-[#c5a46d] decoration-2 underline-offset-8"
          >
            Open SQL Editor <ExternalLink size={13} />
          </a>
        </div>
        {sql.isPending ? (
          <p className="mt-4 text-sm font-light text-[#81796e]">Preparing the setup SQL…</p>
        ) : sql.data ? (
          <pre className="mt-4 max-h-96 overflow-auto border border-[#e8e2d8] bg-[#29251f] p-4 text-left text-[11px] leading-relaxed text-[#e8e2d8]">
            {sql.data.sql}
          </pre>
        ) : null}
      </section>
    </main>
  );
}

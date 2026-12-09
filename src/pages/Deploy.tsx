// GitHub & Vercel deploy guide (standalone build).
//
// This page ships inside the exported source itself: once the project
// is running on Vercel, it documents how it got there and how to
// redeploy. No secrets appear here — only the public Supabase URL and
// a placeholder for the anon key.

import { CheckCircle2, ExternalLink, GitBranch, Rocket, ShieldCheck } from "lucide-react";
import { Eyebrow } from "../components";

const REPO_URL = "https://github.com/junaidtayyab-56/YOUR-JEWEL-HOUSE";
const SUPABASE_URL = "https://ubwejecxsgcodjpbwcxd.supabase.co";

export function DeployPage() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Eyebrow>GitHub &amp; Vercel</Eyebrow>
      <h1 className="font-display mt-2 text-4xl font-medium">This project on GitHub &amp; Vercel</h1>
      <p className="mt-3 max-w-2xl font-light leading-relaxed text-[#5c554b]">
        This store is a standard React + Vite project. Its source lives in{" "}
        <a href={REPO_URL} target="_blank" rel="noreferrer" className="font-medium text-[#29251f] underline decoration-[#c5a46d] decoration-2 underline-offset-4">
          junaidtayyab-56/YOUR-JEWEL-HOUSE
        </a>{" "}
        and it deploys to the Vercel project <strong className="font-medium text-[#29251f]">your-jewel-house</strong> on
        every push to <strong className="font-medium text-[#29251f]">main</strong>.
      </p>

      <section className="mt-8 grid gap-4 sm:grid-cols-3">
        {[
          { icon: GitBranch, title: "1 — Push to GitHub", body: "Clone the repo, copy this project in (src/, public/, index.html, package.json, vite.config.ts, vercel.json, .env.example, supabase/), commit and push to main." },
          { icon: Rocket, title: "2 — Import on Vercel", body: "vercel.com/new → Import the repo → Framework: Vite → add the two Supabase env vars → Deploy. After that, every push to main auto-deploys." },
          { icon: ShieldCheck, title: "3 — Safe by design", body: "Only VITE_SUPABASE_URL + the anon public key go to Vercel. The service_role secret is never in this repo or in frontend code." },
        ].map((c) => (
          <div key={c.title} className="border border-[#e8e2d8] bg-white p-5">
            <c.icon size={20} className="text-[#a98850]" />
            <h2 className="mt-3 text-sm font-semibold">{c.title}</h2>
            <p className="mt-1.5 text-[13px] font-light leading-relaxed text-[#5c554b]">{c.body}</p>
          </div>
        ))}
      </section>

      <section className="mt-8 border border-[#e8e2d8] bg-white p-6">
        <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#a98850]">
          <Rocket size={15} /> Vercel settings for this project
        </h2>
        <ul className="mt-4 space-y-2.5 text-sm font-light leading-relaxed text-[#5c554b]">
          <li>Framework Preset: <strong className="font-medium text-[#29251f]">Vite</strong> (also pinned in vercel.json)</li>
          <li>Build Command: <code>npm run build</code> · Output Directory: <code>dist</code> · Install: <code>npm install</code></li>
          <li>Environment Variables (Production + Preview):
            <ul className="mt-2 space-y-1.5">
              <li className="border border-[#f1ede5] bg-[#faf8f4] px-3 py-2 font-mono text-[12px]">VITE_SUPABASE_URL = {SUPABASE_URL}</li>
              <li className="border border-[#f1ede5] bg-[#faf8f4] px-3 py-2 font-mono text-[12px]">VITE_SUPABASE_ANON_KEY = &lt;anon public key — Supabase → Settings → API Keys&gt;</li>
            </ul>
          </li>
          <li>In Supabase → Authentication → URL Configuration, add the Vercel URL to Site URL / Redirect URLs so password-reset emails return to the live site.</li>
          <li>If the Supabase tables do not exist yet, run <code>supabase/setup.sql</code> once in the SQL Editor.</li>
          <li>Stock is enforced inside Supabase at order placement by the <code>place_order</code> function in <code>supabase/setup.sql</code> — it checks stock, deducts it and saves the order in one transaction, and refuses any order above stock. Re-run that file once whenever it changes; it only creates what is missing.</li>
          <li>Order tracking (Admin → Orders dispatch delivery time + customer message, shown in the customer&apos;s My Orders) needs the tracking columns on the <code>orders</code> table — re-run <code>supabase/setup.sql</code> once in the SQL Editor to add them.</li>
          <li>Email notifications (new order / new contact message → admin Gmail via Resend): re-run the updated <code>supabase/setup.sql</code> once (adds the triggers + notification log), deploy the <code>notify-admin</code> Edge Function from <code>supabase/functions/notify-admin/</code> with &ldquo;Verify JWT&rdquo; turned off, and add the <code>RESEND_API_KEY</code> secret (Sending access) in Supabase → Edge Functions → Secrets. The sender is <code>onboarding@resend.dev</code>, so the admin Gmail must be the same email as the Resend account. Then use Admin → Settings → Email notifications → Send test email to confirm.</li>
        </ul>
        <p className="mt-4 flex items-start gap-2 text-sm font-light text-[#5c554b]">
          <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-[#4c6b4f]" />
          Full setup instructions are in README.md at the root of the repo.
        </p>
        <a href={REPO_URL} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#a98850] underline decoration-[#c5a46d] decoration-2 underline-offset-8">
          Open the GitHub repo <ExternalLink size={13} />
        </a>
      </section>
    </main>
  );
}

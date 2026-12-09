// YOUR JEWEL HOUSE — admin email notifications (Supabase Edge Function).
//
// Sends an email to the store admin(s) through Resend whenever a new
// order or a new contact message arrives. The database triggers in
// supabase/setup.sql call this function with { kind, ref } right after
// the row is inserted; the function then re-reads the row itself (with
// the service role) so the email always matches what was really saved,
// and records the attempt in public.email_notifications so the same
// order/message is never emailed twice.
//
// Secrets (Supabase dashboard -> Edge Functions -> Secrets, or
// `supabase secrets set ...`). Nothing secret lives in this file:
//   RESEND_API_KEY    (required) your Resend API key
//   NOTIFY_FROM_EMAIL (optional) e.g. "YOUR JEWEL HOUSE <orders@yourdomain.pk>"
//                     Until a domain is verified in Resend, the default
//                     onboarding@resend.dev sender only delivers to the
//                     email address that owns the Resend account — so
//                     sign up to Resend with the same Gmail that should
//                     receive the notifications, or verify a domain and
//                     set this secret.
//   NOTIFY_TO_EMAIL   (optional) comma-separated recipients; when unset,
//                     every profiles row with is_admin = true is emailed.
// SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY are
// provided automatically by the Edge Functions runtime.
//
// Deploy with JWT verification OFF (the database trigger calls without a
// user token; supabase/config.toml already sets verify_jwt = false):
//   supabase functions deploy notify-admin --no-verify-jwt
// The "test" kind still requires a signed-in admin's token, checked
// below, so nobody else can use this function to send mail.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const FROM_EMAIL =
  Deno.env.get("NOTIFY_FROM_EMAIL") ?? "YOUR JEWEL HOUSE <onboarding@resend.dev>";
const TO_OVERRIDE = Deno.env.get("NOTIFY_TO_EMAIL") ?? "";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatRs(amount: number): string {
  return `Rs. ${amount.toLocaleString("en-PK")}`;
}

// PostgREST call with the service role (bypasses RLS — server-side only).
async function rest(
  path: string,
  init: { method?: string; body?: unknown; prefer?: string } = {},
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: init.method ?? "GET",
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
      ...(init.prefer ? { Prefer: init.prefer } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const data: unknown = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

function firstRow(data: unknown): Record<string, unknown> | null {
  if (Array.isArray(data) && data.length > 0) {
    const row = data[0];
    if (row && typeof row === "object") return row as Record<string, unknown>;
  }
  return null;
}

async function recipients(): Promise<string[]> {
  const override = TO_OVERRIDE.split(",")
    .map((e) => e.trim())
    .filter((e) => e.includes("@"));
  if (override.length > 0) return override;
  const { data } = await rest(
    "profiles?select=email&is_admin=eq.true&order=created_at.asc",
  );
  if (!Array.isArray(data)) return [];
  return data
    .map((r) =>
      r && typeof r === "object"
        ? String((r as Record<string, unknown>)["email"] ?? "")
        : "",
    )
    .filter((e) => e.includes("@"));
}

// Claim the (kind, ref) pair so one order/message produces one email,
// even if the trigger and a manual retry race. A previously FAILED
// attempt may be claimed again; a sent or in-flight one may not.
async function claim(
  kind: string,
  ref: string,
): Promise<"claimed" | "already_sent" | "in_progress"> {
  const inserted = await rest("email_notifications?on_conflict=kind,ref_key", {
    method: "POST",
    prefer: "resolution=ignore-duplicates,return=representation",
    body: [{ kind, ref_key: ref, status: "pending" }],
  });
  if (firstRow(inserted.data)) return "claimed";
  const existing = await rest(
    `email_notifications?select=status&kind=eq.${encodeURIComponent(kind)}&ref_key=eq.${encodeURIComponent(ref)}&limit=1`,
  );
  const status = String(firstRow(existing.data)?.["status"] ?? "");
  if (status === "sent") return "already_sent";
  if (status === "failed") {
    await rest(
      `email_notifications?kind=eq.${encodeURIComponent(kind)}&ref_key=eq.${encodeURIComponent(ref)}`,
      {
        method: "PATCH",
        prefer: "return=minimal",
        body: { status: "pending", detail: "", updated_at: new Date().toISOString() },
      },
    );
    return "claimed";
  }
  // Table missing (setup SQL not re-run yet) or a send already in flight:
  // still try to send when we could not record the claim at all.
  return inserted.ok ? "in_progress" : "claimed";
}

async function finish(
  kind: string,
  ref: string,
  status: "sent" | "failed",
  detail: string,
  to: string[],
): Promise<void> {
  await rest(
    `email_notifications?kind=eq.${encodeURIComponent(kind)}&ref_key=eq.${encodeURIComponent(ref)}`,
    {
      method: "PATCH",
      prefer: "return=minimal",
      body: {
        status,
        detail: detail.slice(0, 500),
        recipient: to.join(", ").slice(0, 500),
        updated_at: new Date().toISOString(),
      },
    },
  ).catch(() => undefined);
}

async function sendViaResend(args: {
  to: string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}): Promise<{ sent: boolean; detail: string }> {
  if (!RESEND_API_KEY) {
    return {
      sent: false,
      detail:
        "RESEND_API_KEY secret is not set on the notify-admin Edge Function.",
    };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to: args.to,
        subject: args.subject,
        html: args.html,
        text: args.text,
        ...(args.replyTo ? { reply_to: args.replyTo } : {}),
      }),
    });
    const data: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const message =
        data && typeof data === "object"
          ? String(
              (data as Record<string, unknown>)["message"] ??
                `Resend refused the email (${res.status}).`,
            )
          : `Resend refused the email (${res.status}).`;
      return { sent: false, detail: message };
    }
    const id =
      data && typeof data === "object"
        ? String((data as Record<string, unknown>)["id"] ?? "")
        : "";
    return { sent: true, detail: id ? `Resend id ${id}` : "Sent via Resend." };
  } catch {
    return { sent: false, detail: "Could not reach Resend." };
  }
}

function shell(title: string, rowsHtml: string, footer: string): string {
  return `<div style="font-family:Georgia,serif;background:#faf8f4;padding:32px 16px;color:#29251f">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e8e2d8;padding:28px">
    <p style="letter-spacing:.18em;font-size:11px;color:#a98850;margin:0 0 6px">YOUR JEWEL HOUSE</p>
    <h1 style="font-size:24px;font-weight:500;margin:0 0 18px">${escapeHtml(title)}</h1>
    ${rowsHtml}
    <p style="font-size:13px;color:#81796e;margin:22px 0 0">${escapeHtml(footer)}</p>
  </div>
</div>`;
}

function row(label: string, value: string): string {
  return `<p style="margin:0 0 8px;font-size:15px"><span style="color:#81796e">${escapeHtml(label)}:</span> ${escapeHtml(value)}</p>`;
}

async function orderEmail(orderNumber: string) {
  const { data } = await rest(
    `orders?select=*&order_number=eq.${encodeURIComponent(orderNumber)}&limit=1`,
  );
  const order = firstRow(data);
  if (!order) return null;
  const itemsRes = await rest(
    `order_items?select=product_name,quantity,unit_price&order_id=eq.${encodeURIComponent(String(order["id"]))}&order=created_at.asc`,
  );
  const items = Array.isArray(itemsRes.data) ? itemsRes.data : [];
  const itemLines = items.map((raw) => {
    const i = raw as Record<string, unknown>;
    return `${String(i["product_name"] ?? "Piece")} × ${Number(i["quantity"] ?? 1)} — ${formatRs(Number(i["unit_price"] ?? 0) * Number(i["quantity"] ?? 1))}`;
  });
  const total = Number(order["total"] ?? 0);
  const subject = `New order ${orderNumber} — ${formatRs(total)} | YOUR JEWEL HOUSE`;
  const text = [
    `New order ${orderNumber}`,
    "",
    `Customer: ${String(order["customer_name"] ?? "")}`,
    `Phone: ${String(order["phone"] ?? "")}`,
    `Email: ${String(order["email"] ?? "")}`,
    `City: ${String(order["city"] ?? "")}`,
    `Address: ${String(order["street"] ?? "")}`,
    "",
    ...itemLines,
    "",
    `Subtotal: ${formatRs(Number(order["subtotal"] ?? 0))}`,
    ...(Number(order["discount"] ?? 0) > 0
      ? [`Discount: −${formatRs(Number(order["discount"]))}`]
      : []),
    `Delivery: ${formatRs(Number(order["delivery_fee"] ?? 0))}`,
    `Total (Cash on Delivery): ${formatRs(total)}`,
    "",
    "Open Admin → Orders to confirm and dispatch it.",
  ].join("\n");
  const html = shell(
    `New order ${orderNumber}`,
    [
      row("Customer", String(order["customer_name"] ?? "")),
      row("Phone", String(order["phone"] ?? "")),
      row("Email", String(order["email"] ?? "")),
      row("City", String(order["city"] ?? "")),
      row("Address", String(order["street"] ?? "")),
      `<div style="border-top:1px solid #e8e2d8;margin:16px 0;padding-top:14px">${itemLines
        .map((l) => `<p style="margin:0 0 6px;font-size:15px">${escapeHtml(l)}</p>`)
        .join("")}</div>`,
      row("Subtotal", formatRs(Number(order["subtotal"] ?? 0))),
      ...(Number(order["discount"] ?? 0) > 0
        ? [row("Discount", `−${formatRs(Number(order["discount"]))}`)]
        : []),
      row("Delivery", formatRs(Number(order["delivery_fee"] ?? 0))),
      `<p style="margin:12px 0 0;font-size:17px"><strong>Total (Cash on Delivery): ${escapeHtml(formatRs(total))}</strong></p>`,
    ].join(""),
    "Open Admin → Orders to confirm and dispatch this order.",
  );
  return { subject, html, text, replyTo: String(order["email"] ?? "") || undefined, createdAt: String(order["created_at"] ?? "") };
}

async function messageEmail(id: string) {
  const { data } = await rest(
    `contact_messages?select=*&id=eq.${encodeURIComponent(id)}&limit=1`,
  );
  const msg = firstRow(data);
  if (!msg) return null;
  const name = String(msg["name"] ?? "Customer");
  const subjectLine = String(msg["subject"] ?? "").trim();
  const subject = `New message from ${name}${subjectLine ? ` — ${subjectLine}` : ""} | YOUR JEWEL HOUSE`;
  const text = [
    `New contact message from ${name}`,
    "",
    `Email: ${String(msg["email"] ?? "")}`,
    ...(subjectLine ? [`Subject: ${subjectLine}`] : []),
    "",
    String(msg["message"] ?? ""),
    "",
    "Reply to this email to answer the customer, or open Admin → Inbox.",
  ].join("\n");
  const html = shell(
    `New message from ${name}`,
    [
      row("Email", String(msg["email"] ?? "")),
      ...(subjectLine ? [row("Subject", subjectLine)] : []),
      `<p style="font-size:15px;line-height:1.6;white-space:pre-wrap;margin:16px 0 0">${escapeHtml(String(msg["message"] ?? ""))}</p>`,
    ].join(""),
    "Reply to this email to answer the customer, or open Admin → Inbox.",
  );
  return { subject, html, text, replyTo: String(msg["email"] ?? "") || undefined, createdAt: String(msg["created_at"] ?? "") };
}

// The test email may only be triggered by a signed-in admin.
async function callerIsAdmin(req: Request): Promise<boolean> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return false;
  try {
    const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: ANON_KEY || SERVICE_KEY, Authorization: auth },
    });
    if (!userRes.ok) return false;
    const user: unknown = await userRes.json().catch(() => null);
    const id =
      user && typeof user === "object"
        ? String((user as Record<string, unknown>)["id"] ?? "")
        : "";
    if (!id) return false;
    const { data } = await rest(
      `profiles?select=is_admin&id=eq.${encodeURIComponent(id)}&limit=1`,
    );
    return firstRow(data)?.["is_admin"] === true;
  } catch {
    return false;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method === "GET") {
    // Health/config probe for Admin → Settings. Reveals no secrets.
    return json({ ok: true, resendConfigured: Boolean(RESEND_API_KEY) });
  }
  if (req.method !== "POST") return json({ sent: false, message: "Method not allowed." }, 405);

  let payload: Record<string, unknown> = {};
  try {
    const parsed: unknown = await req.json();
    if (parsed && typeof parsed === "object") {
      payload = parsed as Record<string, unknown>;
    }
  } catch {
    return json({ sent: false, message: "Invalid request body." }, 400);
  }
  const kind = String(payload["kind"] ?? "");
  const ref = String(payload["ref"] ?? "").trim();

  if (kind === "test") {
    if (!(await callerIsAdmin(req))) {
      return json(
        { sent: false, message: "Please sign in as an admin to send a test email." },
        401,
      );
    }
    const to = await recipients();
    if (to.length === 0) {
      return json({
        sent: false,
        message: "No admin email found — no profile has is_admin = true yet.",
      });
    }
    const testRef = `test-${Date.now()}`;
    await claim("test", testRef);
    const result = await sendViaResend({
      to,
      subject: "Test email | YOUR JEWEL HOUSE notifications",
      html: shell(
        "Email notifications are working",
        `<p style="font-size:15px;line-height:1.6;margin:0">This is a test from your store. From now on, every new order and every new contact message will email you here automatically.</p>`,
        "Sent by the notify-admin function through Resend.",
      ),
      text: "Email notifications are working. Every new order and every new contact message will email you here automatically.",
    });
    await finish("test", testRef, result.sent ? "sent" : "failed", result.detail, to);
    return json({
      sent: result.sent,
      message: result.sent
        ? `Test email sent to ${to.join(", ")}. Check your inbox (and spam folder).`
        : `Test email could not be sent: ${result.detail}`,
    });
  }

  if ((kind !== "order" && kind !== "message") || !ref) {
    return json({ sent: false, message: "Unknown notification kind." }, 400);
  }

  const email = kind === "order" ? await orderEmail(ref) : await messageEmail(ref);
  if (!email) {
    return json({ sent: false, message: "That order/message was not found." }, 404);
  }
  // Only notify for fresh rows, so an old order number can never be
  // replayed into the admin's inbox later.
  const createdMs = Date.parse(email.createdAt);
  if (Number.isFinite(createdMs) && Date.now() - createdMs > 30 * 24 * 60 * 60 * 1000) {
    return json({ sent: false, message: "That row is too old to notify about." });
  }

  const claimState = await claim(kind, ref);
  if (claimState !== "claimed") {
    return json({
      sent: claimState === "already_sent",
      message:
        claimState === "already_sent"
          ? "Notification already sent for this row."
          : "Notification already in progress for this row.",
    });
  }
  const to = await recipients();
  if (to.length === 0) {
    await finish(kind, ref, "failed", "No admin email found (no is_admin profile).", to);
    return json({ sent: false, message: "No admin email found." });
  }
  const result = await sendViaResend({
    to,
    subject: email.subject,
    html: email.html,
    text: email.text,
    replyTo: email.replyTo,
  });
  await finish(kind, ref, result.sent ? "sent" : "failed", result.detail, to);
  return json({
    sent: result.sent,
    message: result.sent
      ? `Notification emailed to ${to.join(", ")}.`
      : `Notification could not be emailed: ${result.detail}`,
  });
});

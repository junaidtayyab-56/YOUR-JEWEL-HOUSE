// YOUR JEWEL HOUSE — AI store assistant (Supabase Edge Function).
//
// Powers the floating chat on the storefront: it answers customer
// questions (products, prices, delivery, Cash on Delivery / advance
// payment, coupons) AND suggests matching pieces. The function
// re-reads the live catalogue, settings and coupons from Supabase on
// every message and grounds the AI model in those facts only, so it
// can never invent a price, stock count or policy. Suggested product
// slugs are validated against the published catalogue before return.
//
// Secret (Supabase dashboard -> Edge Functions -> Secrets):
//   GEMINI_API_KEY  (required for AI answers) a Google AI Studio key.
//                   Without it this function returns 503 and the
//                   storefront chat answers from the same live data
//                   with its built-in grounded assistant instead.
//   GEMINI_MODEL    (optional) defaults to gemini-2.0-flash.
// SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are provided automatically.
//
// Deploy with JWT verification OFF (guests use the chat too;
// supabase/config.toml already sets verify_jwt = false):
//   supabase functions deploy store-assistant --no-verify-jwt

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const GEMINI_MODEL = Deno.env.get("GEMINI_MODEL") ?? "gemini-2.0-flash";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function rest(path: string): Promise<unknown> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
    },
  });
  if (!res.ok) return null;
  return await res.json().catch(() => null);
}

interface ProductRow {
  slug: string;
  name: string;
  description: string;
  material: string;
  colour: string;
  price: number;
  sale_price: number | null;
  stock: number;
  unlimited_orders?: boolean | null;
  payment_option?: string | null;
  is_featured: boolean;
  is_bestseller: boolean;
  category_id: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!GEMINI_API_KEY) return json({ error: "not_configured" }, 503);

  let message = "";
  let history: Array<{ role: string; content: string }> = [];
  try {
    const body = await req.json();
    message = String(body?.message ?? "").trim().slice(0, 500);
    if (Array.isArray(body?.history)) {
      history = body.history
        .filter(
          (m: { role?: unknown; content?: unknown }) =>
            (m?.role === "user" || m?.role === "assistant") &&
            typeof m?.content === "string",
        )
        .slice(-10)
        .map((m: { role: string; content: string }) => ({
          role: m.role,
          content: m.content.slice(0, 1000),
        }));
    }
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  if (!message) return json({ error: "bad_request" }, 400);

  const [productsRaw, categoriesRaw, settingsRaw, couponsRaw] =
    await Promise.all([
      rest("products?select=*&is_published=eq.true"),
      rest("categories?select=id,name,slug"),
      rest("site_settings?select=key,value"),
      rest("coupons?select=*&is_active=eq.true"),
    ]);
  const products = (Array.isArray(productsRaw) ? productsRaw : []) as ProductRow[];
  const categories = new Map<string, string>(
    (Array.isArray(categoriesRaw) ? categoriesRaw : []).map(
      (c: { id: string; name: string }) => [c.id, c.name] as const,
    ),
  );
  const settings: Record<string, string> = {};
  for (const row of (Array.isArray(settingsRaw) ? settingsRaw : []) as Array<{
    key: string;
    value: string;
  }>) {
    settings[row.key] = row.value;
  }
  const coupons = (
    (Array.isArray(couponsRaw) ? couponsRaw : []) as Array<{
      code: string;
      description: string;
      discount_type: string;
      discount_value: number;
      min_subtotal: number;
      expires_at: string | null;
      first_order_only: boolean | null;
    }>
  ).filter((c) => !c.expires_at || new Date(c.expires_at).getTime() > Date.now());

  const fee = Number(settings["delivery_fee"] ?? "250") || 0;
  const freeAbove = Number(settings["free_delivery_above"] ?? "5000") || 0;
  const storeName = settings["store_name"] || "YOUR JEWEL HOUSE";
  const catalog = products
    .map((p) => {
      const price = p.sale_price ?? p.price;
      const stock = p.unlimited_orders
        ? "in stock (unlimited orders)"
        : p.stock > 0
          ? `in stock (${p.stock} left)`
          : "SOLD OUT";
      const tags = [
        p.is_bestseller ? "best seller" : "",
        p.is_featured ? "featured" : "",
        p.sale_price != null ? `on sale, was Rs. ${p.price}` : "",
      ]
        .filter(Boolean)
        .join(", ");
      return `- slug=${p.slug} | ${p.name} | ${categories.get(p.category_id) ?? ""} | Rs. ${price} | ${stock} | payment: ${p.payment_option === "advance" ? "ADVANCE payment (pay before dispatch, no COD)" : "Cash on Delivery"} | material: ${p.material || "gold-plated alloy"} | colour: ${p.colour || "-"}${tags ? ` | ${tags}` : ""} | ${p.description}`;
    })
    .join("\n");
  const couponText = coupons.length
    ? coupons
        .map(
          (c) =>
            `- ${c.code}: ${c.discount_type === "percent" ? `${c.discount_value}% off` : `Rs. ${c.discount_value} off`}${c.min_subtotal > 0 ? ` on orders over Rs. ${c.min_subtotal}` : ""}${c.first_order_only ? ", first order only" : ""}${c.description ? ` (${c.description})` : ""}`,
        )
        .join("\n")
    : "- No active coupon right now.";
  const historyText = history
    .map((m) => `${m.role === "user" ? "Customer" : "Assistant"}: ${m.content}`)
    .join("\n");

  const prompt = [
    `You are the friendly AI store assistant for ${storeName}, a premium artificial jewellery store in Pakistan. Answer the customer's question AND suggest products when relevant — both jobs are yours.`,
    `Reply in the customer's own language: English, Roman Urdu, or Urdu script, matching their message. Keep the reply short and warm (2-5 sentences), prices in Rs.`,
    `Use ONLY the store facts and catalogue below. Never invent a product, price, stock count, discount, delivery time or policy. If something is not in the facts, say so honestly and point to the Contact page.`,
    `When suggesting products, pick only in-stock pieces matching the request (category, budget, occasion), best first, at most 4, and put their exact slugs in productSlugs. Never suggest a sold-out piece as available. For pure policy questions productSlugs may be empty.`,
    `You cannot place orders, check a specific order's status, or take payment — guide the customer to the product page, checkout, or Track My Order. Never ask for card details, passwords or OTPs.`,
    ``,
    `STORE FACTS:`,
    `- Premium artificial jewellery (gold-plated alloy, anti-tarnish finish — NOT real gold), online store in Lahore, delivering across Pakistan.`,
    `- Delivery: flat Rs. ${fee}; complimentary on orders over Rs. ${freeAbove}. Dispatch within 1-2 working days, typically arrives in 2-4 working days nationwide.`,
    `- Payment: most pieces Cash on Delivery. Pieces marked ADVANCE payment must be paid first, before dispatch — no COD for them; a bag containing any advance piece is an advance-payment order as a whole. Online card payment is not connected yet.`,
    `- Coupons (enter in the bag or at checkout):\n${couponText}`,
    `- Damaged on arrival: tell the store within 48 hours of delivery with a photo for a replacement or refund.`,
    `- Care: keep dry, away from perfume and water, store in the pouch provided. Every order arrives in a gift-ready box with a care pouch at no extra charge.`,
    `- Accounts and ordering: browsing and the bag work as a guest, but placing an order needs a YOUR JEWEL HOUSE account — at checkout the customer creates their account or signs in first (bag stays saved), and once the account is made they stay signed in on that device.`,
    `- Order tracking: Track My Order with order number plus checkout email or phone, or see orders in the profile.`,
    settings["contact_email"] ? `- Contact email: ${settings["contact_email"]}.` : "",
    settings["contact_phone"] &&
    settings["contact_phone"] !== "+92 300 123 4567"
      ? `- Contact phone/WhatsApp: ${settings["contact_phone"]}.`
      : `- For anything you cannot answer, direct the customer to the Contact page.`,
    ``,
    `CATALOGUE (live prices and stock):`,
    catalog || "- The catalogue is empty right now.",
    ``,
    historyText ? `CONVERSATION SO FAR:\n${historyText}\n` : "",
    `Customer's new message: ${message}`,
  ]
    .filter(Boolean)
    .join("\n");

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.4,
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              reply: { type: "STRING" },
              productSlugs: {
                type: "ARRAY",
                items: { type: "STRING" },
                maxItems: 4,
              },
            },
            required: ["reply", "productSlugs"],
          },
        },
      }),
    },
  );
  if (!res.ok) return json({ error: "ai_unavailable" }, 502);
  const data = await res.json().catch(() => null);
  const text =
    data?.candidates?.[0]?.content?.parts
      ?.map((part: { text?: string }) => part.text ?? "")
      .join("") ?? "";
  let parsed: { reply?: unknown; productSlugs?: unknown };
  try {
    parsed = JSON.parse(text);
  } catch {
    return json({ error: "ai_unavailable" }, 502);
  }
  const reply = typeof parsed.reply === "string" ? parsed.reply.trim() : "";
  if (!reply) return json({ error: "ai_unavailable" }, 502);
  const validSlugs = new Set(products.map((p) => p.slug));
  const productSlugs = (
    Array.isArray(parsed.productSlugs) ? parsed.productSlugs : []
  )
    .filter(
      (slug: unknown): slug is string =>
        typeof slug === "string" && validSlugs.has(slug),
    )
    .slice(0, 4);
  return json({ reply, productSlugs });
});

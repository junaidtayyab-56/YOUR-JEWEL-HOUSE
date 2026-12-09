// Supabase client for YOUR JEWEL HOUSE (standalone Vite build).
//
// Uses ONLY the public anon key from the environment. Row Level Security
// in the database (see supabase/setup.sql) is what protects every table —
// the service_role secret key is never used in frontend code.

import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

if (!url || !anonKey) {
  // Surfaced in the console and by the Supabase Setup page in the app.
  console.warn(
    "YOUR JEWEL HOUSE: VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set. " +
      "Copy .env.example to .env.local and fill in your Supabase project's URL and anon public key.",
  );
}

export const SUPABASE_URL = url ?? "https://ubwejecxsgcodjpbwcxd.supabase.co";
export const SUPABASE_PROJECT_REF = "ubwejecxsgcodjpbwcxd";

export const supabase = createClient(SUPABASE_URL, anonKey ?? "", {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true, // password-reset / email links land back here
  },
});

export const SUPABASE_TABLES = [
  "profiles",
  "categories",
  "products",
  "product_images",
  "orders",
  "order_items",
  "addresses",
  "wishlists",
  "wishlist_items",
  "reviews",
  "coupons",
  "newsletter_subscribers",
  "site_settings",
  "stories",
  "contact_messages",
] as const;

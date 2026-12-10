# YOUR JEWEL HOUSE — Complete Source Code

Premium artificial jewellery e-commerce store — Minimal Luxury design
(#FAF8F4 ivory, #C5A46D champagne gold), prices in PKR (Rs.).

This is the **complete, real source code** for the store: the customer
storefront **and** the Phase 2 Admin Panel, as a standard
React + Vite + TypeScript project that talks directly to Supabase.
There is no custom backend server — Supabase (PostgreSQL + Auth +
Storage) with Row Level Security is the backend.

## What's inside

- **Customer storefront** — Home ("Elegance in Every Detail"), Shop
  with category / price / availability filters, search and sorting,
  Product pages with gallery, specs, reviews and related products,
  Cart, Wishlist, Checkout (Cash on Delivery; Online Payment shown as
  coming soon until a provider is connected), Order Confirmation,
  Customer Account (profile, orders, addresses, change password),
  About / Contact / FAQs / Shipping / Returns / Privacy / Terms.
- **Accounts & ordering** — browsing and the bag work as a guest,
  but placing an order requires a customer account: at checkout the
  customer creates their account or signs in first (bag stays
  saved) and lands back on checkout. Once the account is made the
  session persists on that device — no re-login unless they sign
  out. Enforced in the UI, in `placeOrder`, and inside Supabase's
  `place_order` (`ACCOUNT_REQUIRED` for anon callers; the order is
  recorded for `auth.uid()`).
- **Automatic Stock Management** — quantity is capped at available
  stock everywhere (product cards, product pages, cart, checkout):
  the + button disables at the limit, stock 0 shows "Out of Stock"
  with Add to Bag / Buy Now disabled, cart/checkout warn and block
  when stock changed, and `placeOrder` re-reads stock from Supabase
  and deducts via the `decrement_stock` SECURITY DEFINER function.
- **Brand name colours** — the storefront header wordmark colours
  YOUR #C19A55, JEWEL #702F43, HOUSE #392D29 (typography unchanged).
- **Stories (no expiry)** — Instagram-style stories on the homepage
  (circular thumbnails, full-screen viewer, progress, auto-advance,
  product/collection links) managed in Admin → Stories with image /
  video uploads to the `story-media` bucket. Stories NEVER expire
  automatically — they stay live until the admin hides or deletes
  them. Requires the `stories` table + `story-media` bucket from
  `supabase/setup.sql` (re-run the updated SQL once if your project
  predates Stories).
- **Admin Panel** — dedicated admin login at `/admin/login`,
  role-based access via `profiles.is_admin` enforced by Supabase RLS
  (no public admin registration, no self-promotion), Overview
  analytics (revenue, orders, products, customers, pending/completed,
  low stock, 14-day revenue chart, orders by status, category
  performance, best sellers), Products, Categories, Orders, Customers,
  Coupons, Reviews moderation, Inbox, Store Settings.
- **Supabase backend** — 14 tables (+ `contact_messages`), RLS
  policies, storage buckets, and the seed catalogue (7 categories,
  16 products, WELCOME10 coupon) in `supabase/setup.sql`.
- **Meta Pixel (Meta Ads)** — pixel `1147282478088783` ("YOUR JEWEL
  HOUSE") on the live store domain, firing PageView, ViewContent,
  AddToCart, InitiateCheckout and Purchase (PKR values, product
  slugs as content IDs). See "Meta Pixel" below.

## Tech stack

React 19 + Vite 6 + TypeScript, Tailwind CSS v4, React Router DOM,
TanStack Query, Recharts, Lucide React, Supabase JS v2.

## Project structure

```
index.html                  Vite entry page
package.json                Scripts + dependencies
vite.config.ts              Vite + React + Tailwind, "@" → src alias
vercel.json                 Vercel: Vite framework, dist output, SPA rewrites
.env.example                Copy to .env.local (placeholders only)
public/favicon.svg
supabase/setup.sql          One-time schema + RLS + buckets + seed
supabase/config.toml        notify-admin function settings (verify_jwt off)
supabase/functions/notify-admin/index.ts
                            Order/message email notifications via Resend
supabase/functions/store-assistant/index.ts
                            Optional AI chat (Gemini) for the store assistant
src/
  main.tsx                  React root: QueryClient + BrowserRouter
  App.tsx                   Shell + URL ↔ route sync (React Router)
  index.css                 Tailwind v4 + Minimal Luxury theme tokens
  api.ts                    Re-exports the service layer (stable import path)
  fields.ts                 Form-field constraints mirroring validation
  images.ts                 Image-key → bundled photography map
  components.tsx            Header, Footer, ProductCard, shared UI
  metaPixel.ts              Meta Pixel base code + standard events
  context/store.tsx         Store context: routing state, session, cart, wishlist
  hooks/useDebouncedValue.ts
  lib/
    supabase.ts             Supabase client (anon key only) + project constants
    types.ts                Shared data shapes (Product, Order, …)
    setupSql.ts             setup.sql contents, for the in-app Setup page
  services/
    api.ts                  The whole data layer on Supabase (catalogue,
                            auth, addresses, wishlist, orders, reviews,
                            coupons, newsletter, admin) — see its header
    seed.ts                 Starter catalogue (mirrors the SQL seed)
  pages/
    Home.tsx  Shop.tsx  Commerce.tsx (cart / wishlist / checkout /
    confirmation)  Account.tsx  Info.tsx  SupabaseSetup.tsx
    Deploy.tsx  Admin.tsx  AdminSections.tsx  AdminShared.tsx
  assets/                   The store's jewellery photography (18 images)
```

### How the data layer works

The screens were built against an `api` object (method names +
response shapes). `src/services/api.ts` implements that exact contract
directly on Supabase:

- **Auth** — Supabase Auth (sign up / sign in / password reset email).
  Profiles live in `public.profiles`, linked by the auth user UUID.
- **Numeric ids** — Supabase uses UUID primary keys; the UI was
  designed with numeric ids, so the service layer keeps a session
  registry mapping UUID ↔ number. Slugs are used in URLs.
- **Orders** — prices and stock are re-read from the database at
  checkout, coupons re-validated, and the order is only shown as
  confirmed after the `orders` + `order_items` inserts succeed.
- **Admin** — every admin method checks `profiles.is_admin` and RLS
  enforces it in the database. Marking an order delivered marks COD
  orders paid; cancelling restocks.
- **Before setup.sql runs** — catalogue reads fall back to the bundled
  starter catalogue (`src/services/seed.ts`) so a fresh clone still
  renders the store; accounts, checkout and admin require the real
  tables and say so clearly.

## 1. Local setup

```bash
git clone https://github.com/junaidtayyab-56/YOUR-JEWEL-HOUSE.git
cd YOUR-JEWEL-HOUSE
npm install
cp .env.example .env.local
# Edit .env.local — paste your anon public key from
# Supabase → Settings → API Keys (Project URL + anon public key).
npm run dev
```

## 2. Supabase one-time setup (required for accounts/orders/admin)

1. Open your Supabase project → **SQL Editor** → New query.
2. Paste the full contents of `supabase/setup.sql` and run it once.
   It creates all tables with UUID keys, foreign keys and indexes,
   enables RLS (public read of published products only; customers see
   only their own profiles/addresses/wishlists/orders/reviews;
   catalogue and settings writes admin-only), creates the
   `product-images`, `category-images` and `brand-assets` storage
   buckets, an `auth.users → profiles` trigger, and seeds the
   catalogue.
3. Reload the store — the footer **Supabase Setup** page shows every
   table live.

### Becoming the first admin

There is deliberately no public admin registration. Options:

- Visit `/admin/login` and use the one-time first-admin setup (only
  offered while no admin exists), **or**
- Register a normal customer account, then in Supabase → Table Editor
  → `profiles` set `is_admin = true` on your row, then sign in at
  `/admin/login`.

Further admins are promoted from Admin → Customers.

### Email notifications (new order / new message → admin Gmail)

Database triggers in `setup.sql` call the `notify-admin` Edge Function
whenever an order or contact message is saved; it emails every admin
profile through [Resend](https://resend.com). One-time setup:

1. Re-run the updated `supabase/setup.sql` once (adds the triggers,
   `contact_messages` and the `email_notifications` log).
2. Deploy the function with JWT verification **off** (the trigger calls
   it without a user token; `supabase/config.toml` already sets this):
   `supabase functions deploy notify-admin --no-verify-jwt`
   — or paste `supabase/functions/notify-admin/index.ts` into
   Supabase → Edge Functions → Deploy a new function, named
   `notify-admin`, with "Verify JWT" turned off.
3. In Supabase → Edge Functions → **Secrets**, add
   `RESEND_API_KEY` = your Resend API key (Sending access). The key
   lives only in that secret — never in this repo or the app code.
4. Sender is `onboarding@resend.dev`, which Resend only allows to email
   the Resend account's own address — so the admin Gmail must be the
   same email as the Resend account (confirmed for this store; no
   domain verification needed). To send to a different address later,
   verify a domain in Resend and set the `NOTIFY_FROM_EMAIL` secret.
5. Admin → Settings → **Email notifications** shows the setup status
   and has a **Send test email** button.

### AI store assistant (chat bot)

The floating **Ask Assistant** chat answers customer questions
(products, prices, delivery, Cash on Delivery / advance payment,
coupons) and suggests matching pieces, in English or Roman Urdu. It
works out of the box from the live catalogue, settings and coupons.
For full AI answers, optionally:

1. Deploy `supabase/functions/store-assistant/index.ts` as an Edge
   Function named `store-assistant` with "Verify JWT" **off**
   (`supabase functions deploy store-assistant --no-verify-jwt`).
2. In Supabase → Edge Functions → **Secrets**, add `GEMINI_API_KEY` =
   a Google AI Studio API key. The key lives only in that secret —
   never in this repo or the app code.

The function re-reads the live catalogue on every message and answers
only from those facts; suggested products are validated against the
published catalogue. Without the function/key, the chat automatically
uses its built-in grounded answers from the same live data.

### Meta Pixel (Meta Ads)

Pixel ID `1147282478088783` ("YOUR JEWEL HOUSE", created in Meta
Events Manager for https://your-jewel-house.vercel.app) is installed
in `src/metaPixel.ts`. It fires the standard events:

- **PageView** — every storefront page, including in-app navigation
- **ViewContent** — product pages (slug, name, category, PKR price)
- **AddToCart** — pieces actually added to the bag, with quantity/value
- **InitiateCheckout** — when a signed-in customer reaches checkout
- **Purchase** — on the order-confirmation screen, once per order,
  with the saved order total in PKR

The pixel only loads on the live domain
(`your-jewel-house.vercel.app`) — local development, Vercel previews
and the Admin Panel never send activity into the ads data. Events
carry product slugs, quantities and PKR values only; no customer
name, email, phone or address is sent. If the store moves to a
custom domain, update `META_PIXEL_HOSTNAME` in `src/metaPixel.ts`.
After deploying, verify in Meta Events Manager → Test Events by
browsing the live store.

## 3. Deploy on Vercel

Project: **your-jewel-house**

1. Push this project to GitHub (`main` branch of
   `junaidtayyab-56/YOUR-JEWEL-HOUSE`).
2. Vercel → New Project → Import the repo (or use the existing
   `your-jewel-house` project). Framework Preset: **Vite**
   (vercel.json pins build `npm run build`, output `dist`).
3. Environment Variables (Production + Preview):
   - `VITE_SUPABASE_URL` = `https://ubwejecxsgcodjpbwcxd.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = your anon public key
4. Deploy. Every push to `main` auto-deploys afterwards.
5. In Supabase → Authentication → URL Configuration, add your Vercel
   URL to Site URL / Redirect URLs so password-reset emails return to
   the live site.

## Security notes

- Only the **anon public key** is used in frontend code. The
  **service_role secret is never** in this repo — `.env.example`
  contains placeholders only, and `.env.local` is git-ignored.
- All data protection is enforced by RLS policies in
  `supabase/setup.sql`, not by hiding UI.
- Online Payment is intentionally not faked: checkout completes only
  Cash on Delivery orders until a real payment provider is connected.

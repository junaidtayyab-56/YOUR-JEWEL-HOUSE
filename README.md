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
- **Admin Panel** — dedicated admin login at `/admin/login`,
  role-based access via `profiles.is_admin` enforced by Supabase RLS
  (no public admin registration, no self-promotion), Overview
  analytics (revenue, orders, products, customers, pending/completed,
  low stock, 14-day revenue chart, orders by status, category
  performance, best sellers), Products, Categories, Orders, Customers,
  Coupons, Reviews moderation, Inbox, Store Settings.
- **Supabase backend** — 13 tables (+ `contact_messages`), RLS
  policies, storage buckets, and the seed catalogue (7 categories,
  16 products, WELCOME10 coupon) in `supabase/setup.sql`.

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
src/
  main.tsx                  React root: QueryClient + BrowserRouter
  App.tsx                   Shell + URL ↔ route sync (React Router)
  index.css                 Tailwind v4 + Minimal Luxury theme tokens
  api.ts                    Re-exports the service layer (stable import path)
  fields.ts                 Form-field constraints mirroring validation
  images.ts                 Image-key → bundled photography map
  components.tsx            Header, Footer, ProductCard, shared UI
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

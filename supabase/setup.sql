-- ============================================================
-- YOUR JEWEL HOUSE — Supabase setup (run once in SQL Editor)
-- Project: ubwejecxsgcodjpbwcxd
-- Safe to re-run: creates anything missing, never drops data.
-- ============================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------- profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null unique,
  phone text not null default '',
  is_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------- categories
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null default '',
  image_key text not null default '',
  image_url text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------- products
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  category_id uuid not null references public.categories(id) on delete restrict,
  name text not null,
  description text not null default '',
  material text not null default '',
  colour text not null default '',
  specifications jsonb not null default '{}'::jsonb,
  price integer not null check (price >= 0),
  sale_price integer check (sale_price is null or sale_price >= 0),
  stock integer not null default 0 check (stock >= 0),
  unlimited_orders boolean not null default false,
  payment_option text not null default 'cod' check (payment_option in ('cod', 'advance')),
  is_published boolean not null default true,
  is_featured boolean not null default false,
  is_bestseller boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists products_category_idx on public.products (category_id);
create index if not exists products_published_idx on public.products (is_published);
-- Admin "Unlimited orders" option, next to the stock quantity: when
-- true, orders for that product come unlimited and the stock quantity
-- neither limits nor is deducted by an order. When false (default),
-- only as many can be ordered as the stock allows, no more. Added
-- idempotently so existing installs gain it on a setup.sql re-run.
alter table public.products
  add column if not exists unlimited_orders boolean not null default false;
-- Admin payment choice per product: 'cod' = Cash on Delivery (pay
-- when the order arrives, the default), 'advance' = payment first,
-- before dispatch. The admin decides per product; an order that
-- contains any 'advance' product is an advance-payment order as a
-- whole (place_order below derives this from the products table,
-- never from the client). Added idempotently for existing installs.
alter table public.products
  add column if not exists payment_option text not null default 'cod';
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'products_payment_option_check'
       and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_payment_option_check
      check (payment_option in ('cod', 'advance'));
  end if;
end $$;

-- ---------------------------------------------------------- product_images
create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  image_key text not null default '',
  image_url text not null default '',
  alt_text text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists product_images_product_idx on public.product_images (product_id);

-- ---------------------------------------------------------- addresses
create table if not exists public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null default 'Home',
  full_name text not null,
  phone text not null,
  street text not null,
  city text not null,
  postal_code text not null default '',
  instructions text not null default '',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists addresses_user_idx on public.addresses (user_id);

-- ---------------------------------------------------------- wishlists
create table if not exists public.wishlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.wishlist_items (
  id uuid primary key default gen_random_uuid(),
  wishlist_id uuid not null references public.wishlists(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (wishlist_id, product_id)
);
create index if not exists wishlist_items_wishlist_idx on public.wishlist_items (wishlist_id);

-- ---------------------------------------------------------- orders
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  customer_id uuid references public.profiles(id) on delete set null,
  customer_name text not null,
  email text not null,
  phone text not null,
  street text not null,
  city text not null,
  postal_code text not null default '',
  instructions text not null default '',
  subtotal integer not null,
  discount integer not null default 0,
  coupon_code text,
  delivery_fee integer not null default 0,
  total integer not null,
  payment_method text not null default 'cod' check (payment_method in ('cod', 'online', 'advance')),
  payment_status text not null default 'pay_on_delivery',
  status text not null default 'placed',
  -- Order tracking shown to the customer in My Orders: when the admin
  -- dispatches the order they set an estimated delivery window in days
  -- (e.g. 4–6, customisable) and may write a custom message.
  dispatched_at timestamptz,
  delivered_at timestamptz,
  eta_min_days integer check (eta_min_days is null or eta_min_days between 1 and 60),
  eta_max_days integer check (eta_max_days is null or eta_max_days between 1 and 60),
  tracking_message text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Order-tracking columns for projects whose orders table already exists.
alter table public.orders add column if not exists dispatched_at timestamptz;
alter table public.orders add column if not exists delivered_at timestamptz;
alter table public.orders add column if not exists eta_min_days integer;
alter table public.orders add column if not exists eta_max_days integer;
alter table public.orders add column if not exists tracking_message text not null default '';
-- Orders may now be advance-payment orders (payment_method 'advance',
-- payment_status 'advance_pending' until the admin marks it paid).
-- Replace any older payment_method check that only allowed
-- 'cod'/'online' so advance orders can be saved.
do $$
declare
  v_con record;
begin
  for v_con in
    select conname from pg_constraint
     where conrelid = 'public.orders'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) like '%payment_method%'
  loop
    execute format('alter table public.orders drop constraint %I', v_con.conname);
  end loop;
  alter table public.orders
    add constraint orders_payment_method_check
    check (payment_method in ('cod', 'online', 'advance'));
end $$;
create index if not exists orders_customer_idx on public.orders (customer_id);
create index if not exists orders_created_idx on public.orders (created_at desc);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  product_name text not null,
  image_key text not null default '',
  unit_price integer not null,
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now()
);
create index if not exists order_items_order_idx on public.order_items (order_id);

-- ---------------------------------------------------------- reviews
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  customer_id uuid not null references public.profiles(id) on delete cascade,
  author_name text not null,
  rating integer not null check (rating between 1 and 5),
  title text not null default '',
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists reviews_product_idx on public.reviews (product_id);

-- ---------------------------------------------------------- coupons
create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  description text not null default '',
  discount_type text not null default 'percent' check (discount_type in ('percent', 'fixed')),
  discount_value numeric not null,
  min_subtotal integer not null default 0,
  is_active boolean not null default true,
  expires_at timestamptz,
  first_order_only boolean not null default false,
  usage_limit integer check (usage_limit is null or usage_limit > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Coupon rule columns for projects whose coupons table already exists.
alter table public.coupons add column if not exists expires_at timestamptz;
alter table public.coupons add column if not exists first_order_only boolean not null default false;
alter table public.coupons add column if not exists usage_limit integer;

-- ---------------------------------------------------------- newsletter
create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------- site_settings
create table if not exists public.site_settings (
  key text primary key,
  value text not null
);

-- Homepage stories (Instagram-style). Media lives in the public
-- story-media bucket (media_url) or names a store picture key
-- (media_key). Stories never expire automatically: they stay public
-- while published, and only an admin hide or delete removes them.
create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  caption text not null default '',
  media_type text not null default 'image' check (media_type in ('image', 'video')),
  media_key text not null default '',
  media_url text not null default '',
  link_type text not null default 'none' check (link_type in ('none', 'product', 'category')),
  link_slug text not null default '',
  is_published boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Story view counts, kept in their own table so the count is never
-- exposed with the public stories read: only an admin can read it
-- (RLS below), and customers only increment it through the narrow
-- record_story_view function. Deleting a story deletes its count.
create table if not exists public.story_views (
  story_id uuid primary key references public.stories (id) on delete cascade,
  view_count bigint not null default 0 check (view_count >= 0),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------- contact messages
-- Messages from the storefront Contact page (Admin -> Inbox). Anyone may
-- send one; only an admin may read or delete them (RLS below). Every new
-- message also emails the admin through the notify-admin Edge Function
-- (trigger at the end of this file).
create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  subject text not null default '',
  message text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------- email notifications
-- One row per notification email attempted by the notify-admin Edge
-- Function (new order / new contact message / admin test). The unique
-- (kind, ref_key) pair is what stops the same order or message from
-- being emailed twice. Only an admin may read the log (RLS below); the
-- function writes it with the service role. The Resend API key is an
-- Edge Function secret (RESEND_API_KEY) — it is never stored here or
-- anywhere in this SQL.
create table if not exists public.email_notifications (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('order', 'message', 'test')),
  ref_key text not null,
  recipient text not null default '',
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  detail text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (kind, ref_key)
);

-- ---------------------------------------------------------- updated_at trigger
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['profiles','categories','products','addresses','wishlists','orders','coupons','stories']
  loop
    execute format('drop trigger if exists %I on public.%I', 'touch_' || t, t);
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', 'touch_' || t, t);
  end loop;
end;
$$;

-- ---------------------------------------------------------- admin helper
-- Admins are profiles with is_admin = true (set by the owner in the
-- dashboard). SECURITY DEFINER so policies can call it without recursion.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin);
$$;

-- ---------------------------------------------------------- profile on signup
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'phone', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.addresses enable row level security;
alter table public.wishlists enable row level security;
alter table public.wishlist_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.reviews enable row level security;
alter table public.coupons enable row level security;
alter table public.newsletter_subscribers enable row level security;
alter table public.site_settings enable row level security;
alter table public.stories enable row level security;

-- profiles: own row only (admins see all)
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select using (auth.uid() = id or public.is_admin());
drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert with check (auth.uid() = id);
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);
drop policy if exists profiles_admin_all on public.profiles;
create policy profiles_admin_all on public.profiles
  for all using (public.is_admin()) with check (public.is_admin());

-- categories: public read, admin write
drop policy if exists categories_public_read on public.categories;
create policy categories_public_read on public.categories
  for select using (true);
drop policy if exists categories_admin_write on public.categories;
create policy categories_admin_write on public.categories
  for all using (public.is_admin()) with check (public.is_admin());

-- products: public reads PUBLISHED only, admin write
drop policy if exists products_public_read on public.products;
create policy products_public_read on public.products
  for select using (is_published = true or public.is_admin());
drop policy if exists products_admin_write on public.products;
create policy products_admin_write on public.products
  for all using (public.is_admin()) with check (public.is_admin());

-- product_images: public read for published products, admin write
drop policy if exists product_images_public_read on public.product_images;
create policy product_images_public_read on public.product_images
  for select using (
    public.is_admin()
    or exists (select 1 from public.products p where p.id = product_id and p.is_published = true)
  );
drop policy if exists product_images_admin_write on public.product_images;
create policy product_images_admin_write on public.product_images
  for all using (public.is_admin()) with check (public.is_admin());

-- addresses: strictly own
drop policy if exists addresses_own on public.addresses;
create policy addresses_own on public.addresses
  for all using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

-- wishlists: strictly own
drop policy if exists wishlists_own on public.wishlists;
create policy wishlists_own on public.wishlists
  for all using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

-- wishlist_items: via parent wishlist ownership
drop policy if exists wishlist_items_own on public.wishlist_items;
create policy wishlist_items_own on public.wishlist_items
  for all using (
    public.is_admin()
    or exists (select 1 from public.wishlists w where w.id = wishlist_id and w.user_id = auth.uid())
  )
  with check (
    public.is_admin()
    or exists (select 1 from public.wishlists w where w.id = wishlist_id and w.user_id = auth.uid())
  );

-- orders: NO direct inserts. Orders are created only by the
-- place_order() SECURITY DEFINER function below, which locks the
-- product rows, re-checks live stock, decrements it and inserts the
-- order in one transaction — so no order can ever exceed the stock
-- on hand, whatever the client sends. (The old direct-insert policy
-- let any holder of the anon key write an order row without the
-- stock check; dropping it closes that bypass. Re-running this SQL
-- removes the policy from projects that still have it.)
-- Customers read only their own orders; prices/status can only be
-- changed by admins afterwards.
drop policy if exists orders_insert_checkout on public.orders;
drop policy if exists orders_select_own on public.orders;
create policy orders_select_own on public.orders
  for select using (customer_id = auth.uid() or public.is_admin());
drop policy if exists orders_admin_update on public.orders;
create policy orders_admin_update on public.orders
  for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists orders_admin_delete on public.orders;
create policy orders_admin_delete on public.orders
  for delete using (public.is_admin());

-- order_items: written only by place_order() (see orders above) or
-- by an admin (order_items_admin_write below). No direct checkout
-- inserts — an item row must never exist without the atomic stock
-- check and decrement that place_order performs.
drop policy if exists order_items_insert_checkout on public.order_items;
drop policy if exists order_items_select_own on public.order_items;
create policy order_items_select_own on public.order_items
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.orders o
      where o.id = order_id and (o.customer_id is null or o.customer_id = auth.uid())
    )
  );
drop policy if exists order_items_admin_write on public.order_items;
create policy order_items_admin_write on public.order_items
  for all using (public.is_admin()) with check (public.is_admin());

-- reviews: public read, signed-in customers write their own
drop policy if exists reviews_public_read on public.reviews;
create policy reviews_public_read on public.reviews
  for select using (true);
drop policy if exists reviews_insert_own on public.reviews;
create policy reviews_insert_own on public.reviews
  for insert with check (customer_id = auth.uid());
drop policy if exists reviews_modify_own on public.reviews;
create policy reviews_modify_own on public.reviews
  for update using (customer_id = auth.uid() or public.is_admin())
  with check (customer_id = auth.uid() or public.is_admin());
drop policy if exists reviews_delete_own on public.reviews;
create policy reviews_delete_own on public.reviews
  for delete using (customer_id = auth.uid() or public.is_admin());

-- coupons: public can read ACTIVE coupons (needed to validate at checkout)
drop policy if exists coupons_public_read_active on public.coupons;
create policy coupons_public_read_active on public.coupons
  for select using (is_active = true or public.is_admin());
drop policy if exists coupons_admin_write on public.coupons;
create policy coupons_admin_write on public.coupons
  for all using (public.is_admin()) with check (public.is_admin());

-- newsletter: anyone may subscribe; only admins may read the list
drop policy if exists newsletter_insert_public on public.newsletter_subscribers;
create policy newsletter_insert_public on public.newsletter_subscribers
  for insert with check (true);
drop policy if exists newsletter_admin_read on public.newsletter_subscribers;
create policy newsletter_admin_read on public.newsletter_subscribers
  for select using (public.is_admin());
drop policy if exists newsletter_admin_delete on public.newsletter_subscribers;
create policy newsletter_admin_delete on public.newsletter_subscribers
  for delete using (public.is_admin());

-- site_settings: public read, admin write
drop policy if exists site_settings_public_read on public.site_settings;
create policy site_settings_public_read on public.site_settings
  for select using (true);
drop policy if exists site_settings_admin_write on public.site_settings;
create policy site_settings_admin_write on public.site_settings
  for all using (public.is_admin()) with check (public.is_admin());

-- stories: public read of published stories only; admin write
drop policy if exists stories_public_read on public.stories;
create policy stories_public_read on public.stories
  for select using (is_published);
drop policy if exists stories_admin_write on public.stories;
create policy stories_admin_write on public.stories
  for all using (public.is_admin()) with check (public.is_admin());

-- story_views: admin read only — the count never reaches the store.
-- There is deliberately no public insert/update policy; the
-- record_story_view function below is the only way to add a view.
alter table public.story_views enable row level security;
drop policy if exists story_views_admin_read on public.story_views;
create policy story_views_admin_read on public.story_views
  for select using (public.is_admin());

-- contact_messages: anyone may send, only an admin may read/delete
alter table public.contact_messages enable row level security;
drop policy if exists contact_messages_insert_public on public.contact_messages;
create policy contact_messages_insert_public on public.contact_messages
  for insert with check (true);
drop policy if exists contact_messages_admin_read on public.contact_messages;
create policy contact_messages_admin_read on public.contact_messages
  for select using (public.is_admin());
drop policy if exists contact_messages_admin_delete on public.contact_messages;
create policy contact_messages_admin_delete on public.contact_messages
  for delete using (public.is_admin());

-- email_notifications: admin-only read; the notify-admin Edge Function
-- writes with the service role, so there is no public write policy.
alter table public.email_notifications enable row level security;
drop policy if exists email_notifications_admin_read on public.email_notifications;
create policy email_notifications_admin_read on public.email_notifications
  for select using (public.is_admin());

-- Adds one view to a published story. SECURITY DEFINER so a guest
-- customer can record a view without any write access to the tables;
-- it can only ever increment the count of a live story by one.
create or replace function public.record_story_view(p_story_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.story_views (story_id, view_count, updated_at)
  select s.id, 1, now()
  from public.stories s
  where s.id = p_story_id and s.is_published
  on conflict (story_id) do update
    set view_count = public.story_views.view_count + 1,
        updated_at = now();
end;
$$;
revoke all on function public.record_story_view(uuid) from public;
grant execute on function public.record_story_view(uuid) to anon, authenticated;

-- ============================================================
-- STORAGE — public image buckets, admin-only writes
-- ============================================================
insert into storage.buckets (id, name, public)
values
  ('product-images', 'product-images', true),
  ('category-images', 'category-images', true),
  ('brand-assets', 'brand-assets', true),
  ('story-media', 'story-media', true)
on conflict (id) do nothing;

drop policy if exists yjh_images_public_read on storage.objects;
create policy yjh_images_public_read on storage.objects
  for select using (bucket_id in ('product-images', 'category-images', 'brand-assets', 'story-media'));
drop policy if exists yjh_images_admin_insert on storage.objects;
create policy yjh_images_admin_insert on storage.objects
  for insert with check (
    bucket_id in ('product-images', 'category-images', 'brand-assets', 'story-media') and public.is_admin()
  );
drop policy if exists yjh_images_admin_update on storage.objects;
create policy yjh_images_admin_update on storage.objects
  for update using (
    bucket_id in ('product-images', 'category-images', 'brand-assets', 'story-media') and public.is_admin()
  );
drop policy if exists yjh_images_admin_delete on storage.objects;
create policy yjh_images_admin_delete on storage.objects
  for delete using (
    bucket_id in ('product-images', 'category-images', 'brand-assets', 'story-media') and public.is_admin()
  );

-- ============================================================
-- SEED — site settings + launch coupon
-- ============================================================
insert into public.site_settings (key, value) values
  ('store_name', 'YOUR JEWEL HOUSE'),
  ('announcement', 'Complimentary delivery across Pakistan on orders over Rs. 5,000'),
  ('delivery_fee', '250'),
  ('free_delivery_above', '5000'),
  ('contact_email', 'care@yourjewelhouse.pk'),
  ('contact_phone', ''),
  ('hero_image_key', 'hero'),
  ('hero_image_source', 'library'),
  ('hero_image_url', ''),
  ('hero_visible', 'true'),
  ('hero_eyebrow', 'The New Collection'),
  ('hero_title_top', 'Elegance in'),
  ('hero_title_accent', 'Detail.'),
  ('hero_subtitle', 'Hand-finished artificial jewellery in warm champagne gold — necklaces, earrings, rings and sets designed to be worn, loved and kept. Delivered across Pakistan — Cash on Delivery or advance payment, as marked on each piece.'),
  ('hero_caption_kicker', 'As worn'),
  ('hero_caption', 'The Layered Gold Edit'),
  ('logo_source', 'default'),
  ('logo_image_key', ''),
  ('logo_image_url', '')
on conflict (key) do nothing;

-- Clear only the old placeholder phone number. A real number entered
-- by the owner in Admin -> Settings is never touched by re-running this.
update public.site_settings
   set value = ''
 where key = 'contact_phone'
   and value = '+92 300 123 4567';

-- Qualify only the old seed-default hero subtitle (payment is now the
-- admin's per-product choice). Hero text the owner edited themselves
-- in Admin -> Homepage is never touched by re-running this.
update public.site_settings
   set value = 'Hand-finished artificial jewellery in warm champagne gold — necklaces, earrings, rings and sets designed to be worn, loved and kept. Delivered across Pakistan — Cash on Delivery or advance payment, as marked on each piece.'
 where key = 'hero_subtitle'
   and value = 'Hand-finished artificial jewellery in warm champagne gold — necklaces, earrings, rings and sets designed to be worn, loved and kept. Delivered across Pakistan, payable on delivery.';

-- The advertised launch coupon. If it was deleted, re-running this SQL
-- restores it; an existing row (including one the admin switched off)
-- is left exactly as the admin set it.
insert into public.coupons (code, description, discount_type, discount_value, min_subtotal, is_active, first_order_only)
values ('WELCOME10', '10% off your first order over Rs. 2,000', 'percent', 10, 2000, true, true)
on conflict (code) do nothing;

-- ============================================================
-- SEED — categories (7)
-- ============================================================
insert into public.categories (slug, name, description, image_key, sort_order) values
  ('earrings', 'Earrings', 'Drops, hoops and studs that catch the light.', 'earrings-oval', 0),
  ('necklaces', 'Necklaces', 'Delicate chains and pendants, layered or alone.', 'necklace-flora', 1),
  ('rings', 'Rings', 'Sculpted bands and signets in warm gold tones.', 'ring-band', 2),
  ('bracelets', 'Bracelets', 'Cuffs and chains made to be worn every day.', 'bracelet-cuff', 3),
  ('bangles', 'Bangles', 'Stacks and singles with a soft, musical shine.', 'bangles-stack', 4),
  ('jewellery-sets', 'Jewellery Sets', 'Matched necklace and earring sets for occasions.', 'set-bridal', 5),
  ('anklets', 'Anklets', 'Fine chains and charms for a finishing touch.', 'anklet-leaf', 6)
on conflict (slug) do nothing;

-- ============================================================
-- SEED — products (16 pieces)
-- ============================================================
with seed (slug, cat, name, description, material, colour, price, sale_price, stock, featured, bestseller) as (
  values
  ('aurelia-oval-drop-earrings', 'earrings', 'Aurelia Oval Drop Earrings', 'A small polished stud linked to a larger hollow oval drop, finished with a soft brushed texture. Light on the ear and quietly sculptural — the pair that finishes both everyday tailoring and evening silk.', 'Gold-plated alloy, nickel-free posts', 'Champagne Gold', 2450, 1899, 24, true, false),
  ('meher-linked-hoop-earrings', 'earrings', 'Meher Linked Hoop Earrings', 'Two interlocked oval hoops in a high-polish finish, photographed here on stone and silk. They move gently as you do, catching light from every angle.', 'Gold-plated alloy, nickel-free posts', 'Champagne Gold', 1950, null::integer, 31, false, false),
  ('leafline-drop-earrings', 'earrings', 'Leafline Abstract Drop Earrings', 'Openwork leaf forms with a single bead at the centre of each tier — an artistic, gallery-like silhouette in polished gold tone.', 'Gold-plated alloy', 'Yellow Gold', 2750, 2199, 0, false, true),
  ('flora-circle-drop-necklace', 'necklaces', 'Flora Circle-Drop Necklace', 'Interconnected circular links with diamond-accented floral details, ending in a circle-drop pendant set with sparkling cubic zirconia. Delicate at the collarbone, luminous in the evening.', 'Gold-plated alloy with cubic zirconia', 'Champagne Gold', 3450, 2799, 18, true, true),
  ('golden-bead-y-necklace', 'necklaces', 'Golden Bead Y Necklace', 'Alternating smooth and filigree beads converge into a graceful Y-drop. A traditional silhouette refined for modern necklines.', 'Gold-plated alloy beads', 'Yellow Gold', 3950, null::integer, 12, false, false),
  ('sculpted-gold-band-ring', 'rings', 'Engraved Motif Ring', 'A signet-style ring whose face carries an engraved geometric pattern of diamonds and triangles, catching warm light with every turn of the hand. Photographed here on draped silk with dried blossoms.', 'Gold-plated alloy', 'Yellow Gold', 1650, 1299, 40, false, true),
  ('rope-twist-ring', 'rings', 'Rope Twist Ring', 'A continuous braided rope texture wraps the entire band, giving a simple ring unusual depth and movement.', 'Gold-plated alloy', 'Champagne Gold', 1450, null::integer, 35, false, false),
  ('heritage-signet-ring', 'rings', 'Heritage Signet Ring', 'A bold abstract signet with a smooth domed face on a polished band — a modern heirloom for the index finger or thumb.', 'Gold-plated alloy', 'Yellow Gold', 1850, 1499, 22, false, false),
  ('aria-cuff-bracelet-duo', 'bracelets', 'Aria Cuff Bracelet Duo', 'Two open cuffs with a diamond-cut texture and spherical ends, paired with beaded closed bangles. Wear the duo together or split them across both wrists.', 'Gold-plated metal', 'Champagne Gold', 2250, null::integer, 16, true, false),
  ('classic-bangle-stack', 'bangles', 'Classic Bangle Stack — Set of 12', 'A dozen fine bangles with a dotted, light-catching edge, fanned here on silk. The complete stack, ready for festive dressing.', 'Gold-plated alloy', 'Yellow Gold', 2950, 2399, 20, false, true),
  ('traditional-etched-bangles', 'bangles', 'Traditional Etched Bangles', 'Daily-wear bangles in a traditional gold-plated design with fine etched detailing — made to be stacked, gifted and kept.', 'Gold-plated alloy', 'Yellow Gold', 2650, null::integer, 14, false, false),
  ('bridal-teardrop-necklace-set', 'jewellery-sets', 'Bridal Teardrop Necklace Set', 'A floral-link necklace with a pavé teardrop pendant and matching drop earrings, presented on a linen bust. Made for the wedding season — luminous without ever shouting.', 'Gold-plated alloy with cubic zirconia', 'Champagne Gold', 6950, 5499, 8, true, true),
  ('geometric-luxe-necklace-set', 'jewellery-sets', 'Geometric Luxe Necklace Set', 'Polished gold bars engraved with leaf motifs, twin rows of clear stones and an asymmetric pendant cluster, with matching earrings. Contemporary geometry, festive light.', 'Gold-plated alloy with cubic zirconia', 'Yellow Gold', 5950, null::integer, 10, false, false),
  ('celeste-zirconia-necklace-set', 'jewellery-sets', 'Celeste Zirconia Necklace Set', 'Floral motifs set with clear zirconia lead to a teardrop pendant, with matching stud-drop earrings — arranged here on white satin, exactly as it arrives in its gift box.', 'Gold-plated alloy with cubic zirconia', 'Champagne Gold', 4950, 3999, 15, false, false),
  ('leaf-motif-anklet-pair', 'anklets', 'Leaf Motif Anklet Pair', 'A repeating leaf motif along a fine chain, finished with tiny bells on one ankle. Photographed worn — the way anklets are meant to be seen.', 'Gold-plated alloy', 'Yellow Gold', 1750, 1399, 28, false, false),
  ('charm-chain-anklet-pair', 'anklets', 'Charm Chain Anklet Pair', 'A delicate chain with ornate charms spaced along the front of the foot and a small charm at the clasp. Subtle, bright and endlessly giftable.', 'Gold-plated alloy', 'Champagne Gold', 1550, null::integer, 26, false, false)
)
insert into public.products (slug, category_id, name, description, material, colour, specifications, price, sale_price, stock, is_published, is_featured, is_bestseller)
select
  s.slug, c.id, s.name, s.description, s.material, s.colour,
  jsonb_build_object(
    'Material', s.material,
    'Colour', s.colour,
    'Finish', 'High-polish, anti-tarnish coating',
    'Care', 'Keep dry; store in the pouch provided'
  ),
  s.price, s.sale_price, s.stock, true, s.featured, s.bestseller
from seed s
join public.categories c on c.slug = s.cat
on conflict (slug) do nothing;

-- ============================================================
-- SEED — product images (2 per piece, keyed to the store assets)
-- ============================================================
with imgs (slug, image_key, sort_order) as (
  values
  ('aurelia-oval-drop-earrings', 'earrings-oval', 0), ('aurelia-oval-drop-earrings', 'earrings-hoop', 1),
  ('meher-linked-hoop-earrings', 'earrings-hoop', 0), ('meher-linked-hoop-earrings', 'earrings-oval', 1),
  ('leafline-drop-earrings', 'earrings-leaf', 0), ('leafline-drop-earrings', 'earrings-oval', 1),
  ('flora-circle-drop-necklace', 'necklace-flora', 0), ('flora-circle-drop-necklace', 'necklace-bead', 1),
  ('golden-bead-y-necklace', 'necklace-bead', 0), ('golden-bead-y-necklace', 'necklace-flora', 1),
  ('sculpted-gold-band-ring', 'ring-band', 0), ('sculpted-gold-band-ring', 'ring-signet', 1),
  ('rope-twist-ring', 'ring-rope', 0), ('rope-twist-ring', 'ring-band', 1),
  ('heritage-signet-ring', 'ring-signet', 0), ('heritage-signet-ring', 'ring-rope', 1),
  ('aria-cuff-bracelet-duo', 'bracelet-cuff', 0), ('aria-cuff-bracelet-duo', 'bangles-stack', 1),
  ('classic-bangle-stack', 'bangles-stack', 0), ('classic-bangle-stack', 'bracelet-cuff', 1),
  ('traditional-etched-bangles', 'bangles-trad', 0), ('traditional-etched-bangles', 'bangles-stack', 1),
  ('bridal-teardrop-necklace-set', 'set-bridal', 0), ('bridal-teardrop-necklace-set', 'set-zirconia', 1),
  ('geometric-luxe-necklace-set', 'set-geometric', 0), ('geometric-luxe-necklace-set', 'set-bridal', 1),
  ('celeste-zirconia-necklace-set', 'set-zirconia', 0), ('celeste-zirconia-necklace-set', 'set-geometric', 1),
  ('leaf-motif-anklet-pair', 'anklet-leaf', 0), ('leaf-motif-anklet-pair', 'anklet-charm', 1),
  ('charm-chain-anklet-pair', 'anklet-charm', 0), ('charm-chain-anklet-pair', 'anklet-leaf', 1)
)
insert into public.product_images (product_id, image_key, alt_text, sort_order)
select p.id, i.image_key, p.name, i.sort_order
from imgs i
join public.products p on p.slug = i.slug
where not exists (
  select 1 from public.product_images pi
  where pi.product_id = p.id and pi.sort_order = i.sort_order
);

-- ------------------------------------------------- stock decrement
-- Kept for compatibility with older clients, but NOT executable by
-- anon/authenticated any more: stock changes only inside
-- place_order()'s transaction (and by admins editing products).
-- Letting the public key call decrement/release directly would let
-- anyone drain or inflate stock outside an order.
create or replace function public.decrement_stock(p_slug text, p_qty integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  updated_rows integer;
begin
  if p_qty is null or p_qty <= 0 then
    return false;
  end if;
  -- Unlimited-orders products always succeed and keep their stock
  -- quantity untouched; stock-limited products deduct only when the
  -- stock on hand covers the quantity.
  update public.products
     set stock = case when unlimited_orders then stock else stock - p_qty end
   where slug = p_slug
     and (unlimited_orders or stock >= p_qty);
  get diagnostics updated_rows = row_count;
  return updated_rows = 1;
end;
$$;

revoke all on function public.decrement_stock(text, integer) from public;
revoke all on function public.decrement_stock(text, integer) from anon, authenticated;

-- ------------------------------------------------- release stock
-- Companion to decrement_stock: puts units back. Like
-- decrement_stock it is no longer executable by anon/authenticated
-- (see above) — public stock inflation must be impossible.
create or replace function public.release_stock(p_slug text, p_qty integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  updated_rows integer;
begin
  if p_qty is null or p_qty <= 0 then
    return false;
  end if;
  -- Never inflate an unlimited-orders product: its stock was not
  -- deducted, so there is nothing to put back (still report success
  -- when the product exists).
  update public.products
     set stock = stock + p_qty
   where slug = p_slug
     and not unlimited_orders;
  get diagnostics updated_rows = row_count;
  if updated_rows = 1 then
    return true;
  end if;
  return exists (
    select 1 from public.products
     where slug = p_slug and unlimited_orders
  );
end;
$$;

revoke all on function public.release_stock(text, integer) from public;
revoke all on function public.release_stock(text, integer) from anon, authenticated;

-- ------------------------------------------------- coupon validation
-- One shared rule set for coupon checks at the bag/checkout and inside
-- place_order: active, not expired, usage limit, first-order-only and
-- minimum subtotal. The discount is always computed here from the
-- coupons table — a client-supplied discount is never trusted.
create or replace function public.coupon_discount_amount(
  p_code text,
  p_subtotal integer,
  p_customer_id uuid,
  p_email text
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coupon public.coupons%rowtype;
  v_used integer;
begin
  select * into v_coupon
    from public.coupons
   where code = upper(trim(coalesce(p_code, '')))
   for update;
  if not found or not v_coupon.is_active then
    raise exception 'COUPON_INVALID';
  end if;
  if v_coupon.expires_at is not null and v_coupon.expires_at <= now() then
    raise exception 'COUPON_EXPIRED';
  end if;
  if v_coupon.usage_limit is not null and v_coupon.usage_limit > 0 then
    select count(*) into v_used
      from public.orders
     where coupon_code = v_coupon.code and status <> 'cancelled';
    if v_used >= v_coupon.usage_limit then
      raise exception 'COUPON_FULLY_USED';
    end if;
  end if;
  if v_coupon.first_order_only and exists (
    select 1 from public.orders
     where status <> 'cancelled'
       and (
         (p_customer_id is not null and customer_id = p_customer_id)
         or (coalesce(trim(p_email), '') <> '' and lower(email) = lower(trim(p_email)))
       )
  ) then
    raise exception 'COUPON_FIRST_ORDER_ONLY';
  end if;
  if coalesce(p_subtotal, 0) < v_coupon.min_subtotal then
    raise exception 'COUPON_MIN_SUBTOTAL:%', v_coupon.min_subtotal;
  end if;
  if v_coupon.discount_type = 'percent' then
    return floor(coalesce(p_subtotal, 0) * v_coupon.discount_value / 100)::integer;
  end if;
  return least(floor(v_coupon.discount_value)::integer, coalesce(p_subtotal, 0));
end;
$$;

revoke all on function public.coupon_discount_amount(text, integer, uuid, text) from public;
-- Not granted to anon/authenticated directly: validate_coupon and
-- place_order (both SECURITY DEFINER) are the public entry points.

create or replace function public.validate_coupon(
  p_code text,
  p_subtotal integer,
  p_customer_id uuid,
  p_email text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coupon public.coupons%rowtype;
  v_discount integer;
begin
  v_discount := public.coupon_discount_amount(p_code, p_subtotal, p_customer_id, p_email);
  select * into v_coupon from public.coupons where code = upper(trim(coalesce(p_code, '')));
  return jsonb_build_object(
    'code', v_coupon.code,
    'description', v_coupon.description,
    'discount', v_discount
  );
end;
$$;

revoke all on function public.validate_coupon(text, integer, uuid, text) from public;
grant execute on function public.validate_coupon(text, integer, uuid, text) to anon, authenticated;

create or replace function public.list_active_coupons()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(to_jsonb(c) order by c.created_at), '[]'::jsonb)
    from public.coupons c
   where c.is_active
     and (c.expires_at is null or c.expires_at > now())
     and (
       c.usage_limit is null
       or c.usage_limit <= 0
       or (
         select count(*) from public.orders o
          where o.coupon_code = c.code and o.status <> 'cancelled'
       ) < c.usage_limit
     );
$$;

revoke all on function public.list_active_coupons() from public;
grant execute on function public.list_active_coupons() to anon, authenticated;

-- --------------------------------------- atomic order placement
-- place_order is the one safe way to place an order, and only for
-- a signed-in account (ACCOUNT_REQUIRED otherwise — an order
-- happens only after the customer has created their account). In a
-- SINGLE transaction it locks every ordered product row, verifies
-- that live stock covers every line, prices the order from the
-- products table itself, decrements stock, and only then inserts
-- the order and its items. If any line's quantity exceeds the available
-- stock it raises INSUFFICIENT_STOCK:<available>:<product name>
-- and the whole transaction rolls back — no order row, no order
-- items, no stock change. Stock can never go below zero: the
-- guarded updates re-check the quantity while the row lock is held,
-- and the products_stock_nonnegative constraint below is a second
-- net for any other write path.
create or replace function public.place_order(
  p_order_number text,
  p_customer_id uuid,
  p_customer_name text,
  p_email text,
  p_phone text,
  p_street text,
  p_city text,
  p_postal_code text,
  p_instructions text,
  p_coupon_code text,
  p_discount integer,
  p_delivery_fee integer,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_product public.products%rowtype;
  v_qty integer;
  v_subtotal integer := 0;
  v_discount integer := 0;
  v_delivery_fee integer := 0;
  v_fee_setting integer;
  v_free_above integer;
  v_order public.orders%rowtype;
  v_lines jsonb := '[]'::jsonb;
  v_advance boolean := false;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_ORDER';
  end if;
  if coalesce(p_discount, 0) < 0 or coalesce(p_delivery_fee, 0) < 0 then
    raise exception 'INVALID_TOTALS';
  end if;
  -- An order happens only after the customer has created their
  -- account: the signed-in account (auth.uid()) is required, and
  -- the order is recorded for that account. An anon caller cannot
  -- place an order at all, and a client-supplied p_customer_id can
  -- never place an order in someone else's name. (The EMPTY_ORDER
  -- check above runs first so the store's installed-function probe,
  -- which sends an empty item list, still answers as before.)
  if auth.uid() is null then
    raise exception 'ACCOUNT_REQUIRED';
  end if;

  -- Lock every ordered product first, in slug order so concurrent
  -- orders lock in the same sequence and cannot deadlock. Nothing
  -- is written in this loop: a raise anywhere aborts everything.
  for v_item in
    select value from jsonb_array_elements(p_items) order by value ->> 'slug'
  loop
    v_qty := coalesce((v_item ->> 'quantity')::integer, 0);
    if v_qty <= 0 then
      raise exception 'INVALID_QUANTITY:%', coalesce(v_item ->> 'slug', '');
    end if;
    select * into v_product
      from public.products
     where slug = v_item ->> 'slug' and is_published
     for update;
    if not found then
      raise exception 'ITEM_UNAVAILABLE:%', coalesce(v_item ->> 'slug', '');
    end if;
    -- Unlimited-orders products (admin option) are exempt from the
    -- stock limit; every other product may only be ordered up to
    -- the stock on hand.
    if not v_product.unlimited_orders and v_product.stock < v_qty then
      raise exception 'INSUFFICIENT_STOCK:%:%', v_product.stock, v_product.name;
    end if;
    -- Payment is the admin's per-product choice, read from the
    -- locked product row itself: any advance-payment product makes
    -- the whole order an advance-payment order.
    if v_product.payment_option = 'advance' then
      v_advance := true;
    end if;
    v_subtotal := v_subtotal + coalesce(v_product.sale_price, v_product.price) * v_qty;
    v_lines := v_lines || jsonb_build_object(
      'product_id', v_product.id,
      'slug', v_product.slug,
      'product_name', v_product.name,
      'image_key', coalesce(v_item ->> 'image_key', ''),
      'unit_price', coalesce(v_product.sale_price, v_product.price),
      'quantity', v_qty,
      'unlimited_orders', v_product.unlimited_orders
    );
  end loop;

  -- Coupon is optional. With no code the discount is exactly zero;
  -- with a code every rule (expiry, usage limit, first-order-only,
  -- minimum subtotal) is enforced here and the amount is computed
  -- from the coupons table, never taken from p_discount.
  if coalesce(trim(p_coupon_code), '') <> '' then
    v_discount := public.coupon_discount_amount(
      p_coupon_code, v_subtotal, auth.uid(), p_email
    );
  end if;

  -- Delivery fee also comes from the store settings, not the client.
  select nullif(value, '')::integer into v_fee_setting
    from public.site_settings where key = 'delivery_fee';
  select nullif(value, '')::integer into v_free_above
    from public.site_settings where key = 'free_delivery_above';
  v_delivery_fee := case
    when v_subtotal - v_discount >= coalesce(v_free_above, 5000) then 0
    else coalesce(v_fee_setting, 250)
  end;

  -- Decrement every stock-limited line while its row lock is held.
  -- Unlimited-orders lines keep their stock quantity untouched.
  for v_item in select value from jsonb_array_elements(v_lines)
  loop
    if coalesce((v_item ->> 'unlimited_orders')::boolean, false) then
      continue;
    end if;
    update public.products
       set stock = stock - (v_item ->> 'quantity')::integer
     where id = (v_item ->> 'product_id')::uuid
       and stock >= (v_item ->> 'quantity')::integer;
    if not found then
      raise exception 'INSUFFICIENT_STOCK:0:%', v_item ->> 'product_name';
    end if;
  end loop;

  insert into public.orders (
    order_number, customer_id, customer_name, email, phone, street,
    city, postal_code, instructions, subtotal, discount, coupon_code,
    delivery_fee, total, payment_method, payment_status, status
  ) values (
    p_order_number, auth.uid(), p_customer_name, p_email, p_phone,
    p_street, p_city, coalesce(p_postal_code, ''),
    coalesce(p_instructions, ''), v_subtotal, v_discount,
    nullif(upper(trim(coalesce(p_coupon_code, ''))), ''), v_delivery_fee,
    v_subtotal - v_discount + v_delivery_fee,
    case when v_advance then 'advance' else 'cod' end,
    case when v_advance then 'advance_pending' else 'pay_on_delivery' end,
    'placed'
  )
  returning * into v_order;

  insert into public.order_items (order_id, product_id, product_name, image_key, unit_price, quantity)
  select v_order.id,
         (l ->> 'product_id')::uuid,
         l ->> 'product_name',
         coalesce(l ->> 'image_key', ''),
         (l ->> 'unit_price')::integer,
         (l ->> 'quantity')::integer
    from jsonb_array_elements(v_lines) as l;

  return jsonb_build_object('order', to_jsonb(v_order), 'items', v_lines);
end;
$$;

revoke all on function public.place_order(text, uuid, text, text, text, text, text, text, text, text, integer, integer, jsonb) from public;
grant execute on function public.place_order(text, uuid, text, text, text, text, text, text, text, text, integer, integer, jsonb) to anon, authenticated;

-- ------------------------------------------------- guest order tracking
-- A guest can track an order with its order number plus the email or
-- phone used at checkout — no account needed. Anything else returns
-- null, so order details are never exposed by order number alone.
create or replace function public.track_order(
  p_order_number text,
  p_contact text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_contact_digits text;
  v_phone_digits text;
  v_items jsonb;
begin
  select * into v_order
    from public.orders
   where order_number = upper(trim(coalesce(p_order_number, '')));
  if not found then
    return null;
  end if;
  v_contact_digits := regexp_replace(coalesce(p_contact, ''), '[^0-9]', '', 'g');
  v_phone_digits := regexp_replace(coalesce(v_order.phone, ''), '[^0-9]', '', 'g');
  if left(v_contact_digits, 2) = '92' then
    v_contact_digits := '0' || substr(v_contact_digits, 3);
  end if;
  if left(v_phone_digits, 2) = '92' then
    v_phone_digits := '0' || substr(v_phone_digits, 3);
  end if;
  if lower(trim(coalesce(p_contact, ''))) <> lower(trim(v_order.email))
     and not (length(v_contact_digits) >= 7 and v_contact_digits = v_phone_digits) then
    return null;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'product_id', oi.product_id,
           'product_name', oi.product_name,
           'image_key', oi.image_key,
           'unit_price', oi.unit_price,
           'quantity', oi.quantity
         ) order by oi.created_at), '[]'::jsonb)
    into v_items
    from public.order_items oi
   where oi.order_id = v_order.id;
  return jsonb_build_object('order', to_jsonb(v_order), 'items', v_items);
end;
$$;

revoke all on function public.track_order(text, text) from public;
grant execute on function public.track_order(text, text) to anon, authenticated;

-- Stock can never go below zero, whatever writes to the table.
do $$
begin
  alter table public.products add constraint products_stock_nonnegative check (stock >= 0);
exception when duplicate_object then null;
end;
$$;

-- ---------------------------------------------------------- email notifications
-- Whenever a new order or a new contact message is saved, email the
-- admin (their Gmail) through the notify-admin Edge Function, which
-- sends via Resend. The trigger only passes the kind + reference; the
-- function re-reads the saved row, so the email always matches the
-- database, and public.email_notifications stops duplicates. pg_net
-- queues the HTTP call, so checkout/contact never wait for the email,
-- and any failure here can never block an order or a message.
-- One-time owner setup (see Admin -> Settings -> Email notifications):
-- deploy supabase/functions/notify-admin with JWT verification off and
-- add the RESEND_API_KEY secret (Sending access) in Edge Functions ->
-- Secrets. The key never appears in this SQL or in the app code.
create extension if not exists pg_net;

create or replace function public.notify_admin_email()
returns trigger
language plpgsql
security definer
set search_path = public, net
as $$
declare
  v_kind text;
  v_ref text;
begin
  if tg_table_name = 'orders' then
    v_kind := 'order';
    v_ref := new.order_number;
  else
    v_kind := 'message';
    v_ref := new.id::text;
  end if;
  begin
    perform net.http_post(
      url := 'https://ubwejecxsgcodjpbwcxd.supabase.co/functions/v1/notify-admin',
      body := jsonb_build_object('kind', v_kind, 'ref', v_ref),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 10000
    );
  exception when others then
    -- Notifications must never break checkout or the contact form.
    null;
  end;
  return new;
end;
$$;

drop trigger if exists orders_notify_admin_email on public.orders;
create trigger orders_notify_admin_email
  after insert on public.orders
  for each row execute function public.notify_admin_email();

drop trigger if exists contact_messages_notify_admin_email on public.contact_messages;
create trigger contact_messages_notify_admin_email
  after insert on public.contact_messages
  for each row execute function public.notify_admin_email();

-- Refresh the PostgREST schema cache so the API sees the new tables.
notify pgrst, 'reload schema';

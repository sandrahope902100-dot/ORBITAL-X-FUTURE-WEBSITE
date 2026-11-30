-- ORBITAL PUBLISHING commerce foundation
-- Isolated tables and a private bucket. Existing OXF directory and Sasha AI tables are untouched.

create table if not exists public.orbital_products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  title text not null check (char_length(btrim(title)) between 2 and 180),
  subtitle text not null default '',
  description text not null default '',
  price numeric(10,2) not null check (price >= 0),
  currency text not null check (currency in ('USD','JMD')),
  file_bucket text not null default 'orbital-publications',
  file_path text,
  file_mime_type text not null default 'application/pdf',
  status text not null default 'draft' check (status in ('draft','published','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orbital_products_file_required_when_published
    check (status <> 'published' or (file_path is not null and char_length(file_path) > 0))
);

create table if not exists public.orbital_orders (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.orbital_products(id) on delete restrict,
  buyer_email text not null check (char_length(btrim(buyer_email)) between 5 and 254),
  amount numeric(10,2) not null check (amount > 0),
  currency text not null check (currency in ('USD','JMD')),
  status text not null default 'pending' check (status in ('pending','paid','failed','refunded')),
  paypal_order_id text unique,
  paypal_capture_id text unique,
  paypal_payer_id text,
  paid_at timestamptz,
  download_count integer not null default 0 check (download_count >= 0),
  download_limit integer not null default 5 check (download_limit between 1 and 20),
  last_download_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.orbital_webhook_events (
  event_id text primary key,
  event_type text not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  processing_status text not null default 'received' check (processing_status in ('received','processed','ignored','failed'))
);

create index if not exists orbital_orders_status_created_idx
  on public.orbital_orders (status, created_at desc);
create index if not exists orbital_orders_buyer_email_idx
  on public.orbital_orders (lower(buyer_email), created_at desc);

alter table public.orbital_products enable row level security;
alter table public.orbital_orders enable row level security;
alter table public.orbital_webhook_events enable row level security;

revoke all on public.orbital_products from anon, authenticated;
revoke all on public.orbital_orders from anon, authenticated;
revoke all on public.orbital_webhook_events from anon, authenticated;
grant all on public.orbital_products to service_role;
grant all on public.orbital_orders to service_role;
grant all on public.orbital_webhook_events to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('orbital-publications', 'orbital-publications', false, 52428800, array['application/pdf','application/epub+zip'])
on conflict (id) do update
set public = false,
    file_size_limit = 52428800,
    allowed_mime_types = array['application/pdf','application/epub+zip'];

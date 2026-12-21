-- Безопасная SQL-схема RD Tuning CRM (Supabase -> SQL Editor -> Run)
-- Без DROP-операций: никаких жёлтых предупреждений и permission denied

create table if not exists public.detailing_orders (
  id text primary key,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  studio_brand text default 'RD Tuning',
  car_model text not null,
  car_plate text default '',
  car_vin text default '',
  car_color text default '',
  car_image text default '',
  client_name text not null,
  client_phone text default '',
  services jsonb default '[]'::jsonb,
  stage text not null default 'new',
  bay_id integer,
  master_name text default '',
  price numeric default 0,
  roll_id text default '',
  film_meters numeric default 0,
  film_waste_meters numeric default 0,
  film_cost_per_m numeric default 4800,
  consumables_cost numeric default 0,
  master_pct numeric default 30,
  due_date text default '',
  source text default 'CRM',
  bitrix_id text default '',
  notes text default '',
  defects jsonb default '{}'::jsonb,
  checklist jsonb default '[]'::jsonb,
  photos jsonb default '[]'::jsonb
);

create table if not exists public.film_rolls (
  id text primary key,
  updated_at timestamptz default now(),
  name text not null,
  brand text default '',
  width_m numeric default 1.52,
  cost_per_m numeric default 4500,
  total_m numeric default 15,
  used_m numeric default 0
);

create table if not exists public.detailing_clients (
  id text primary key,
  created_at timestamptz default now(),
  name text not null,
  phone text default '',
  car text not null,
  plate text default '',
  ltv numeric default 0,
  visits integer default 1,
  last_service text default '',
  last_visit_date text default '',
  next_touch_days integer default 14,
  vip boolean default false
);

create index if not exists idx_rd_orders_stage on public.detailing_orders(stage);
create index if not exists idx_rd_orders_updated on public.detailing_orders(updated_at desc);

grant usage on schema public to anon, authenticated;
grant all on table public.detailing_orders to anon, authenticated;
grant all on table public.film_rolls to anon, authenticated;
grant all on table public.detailing_clients to anon, authenticated;

alter table public.detailing_orders enable row level security;
alter table public.film_rolls enable row level security;
alter table public.detailing_clients enable row level security;

do $$ begin
  create policy "allow_all_orders" on public.detailing_orders for all using (true) with check (true);
exception when duplicate_object then null; end $$;

do $$ begin
  create policy "allow_all_rolls" on public.film_rolls for all using (true) with check (true);
exception when duplicate_object then null; end $$;

do $$ begin
  create policy "allow_all_clients" on public.detailing_clients for all using (true) with check (true);
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.detailing_orders;
exception when duplicate_object then null; end $$;

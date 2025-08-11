
-- Idempotent schema for Finance Desk
create table if not exists public.shops (
  id bigserial primary key,
  name text unique not null
);

-- SALES
create table if not exists public.sales (
  id bigserial primary key,
  date date not null default current_date,
  shop_id bigint references public.shops(id) on delete set null,
  currency text check (currency in ('PHP','USD')) not null,
  amount numeric(14,2) not null,
  notes text,
  created_at timestamptz default now()
);

-- EXPENSES
create table if not exists public.expenses (
  id bigserial primary key,
  date date not null default current_date,
  category text not null,
  currency text check (currency in ('PHP','USD')) not null,
  amount numeric(14,2) not null,
  notes text,
  created_at timestamptz default now()
);

-- CASH (in/out)
create table if not exists public.cash (
  id bigserial primary key,
  date date not null default current_date,
  type text check (type in ('cash_in','cash_out')) not null,
  currency text check (currency in ('PHP','USD')) not null,
  amount numeric(14,2) not null,
  notes text,
  created_at timestamptz default now()
);

-- MONTHLY GOALS
create table if not exists public.monthly_goals (
  id bigserial primary key,
  month int not null check (month between 1 and 12),
  year int not null,
  goal_amount numeric(14,2) not null,
  currency text not null,
  unique (year, month)
);

-- Seed shops if empty
insert into public.shops (name)
select name from (values ('Shopify'),('Shopee'),('Lazada'),('TikTok Shop'),('Etsy')) v(name)
where not exists (select 1 from public.shops);

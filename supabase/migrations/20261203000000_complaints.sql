-- Complaints & bugs (owner, 3 Dec 2026).
--
-- One queue for buyer / seller / visitor reports that are NOT order-specific
-- (those stay in `disputes`): platform bugs, product complaints and anything
-- else someone needs to tell Kwaravend. Written by two API routes:
--   * storefront  /api/complaints      (public, rate-limited, service role)
--   * admin       /api/admin/complaints (console-created, audited)
-- Both also email kwaravend@gmail.com. RLS is on with no public policies, so
-- only the service role (the API routes) can read or write.

create table if not exists public.complaints (
  id uuid primary key default gen_random_uuid(),
  type text not null default 'complaint' check (type in ('complaint', 'dispute', 'bug')),
  title text not null check (char_length(title) between 3 and 160),
  message text not null check (char_length(message) between 5 and 4000),
  reporter_role text not null default 'visitor' check (reporter_role in ('buyer', 'seller', 'visitor')),
  reporter_email text check (char_length(reporter_email) <= 160),
  reporter_phone text check (char_length(reporter_phone) <= 20),
  store_id uuid references public.stores(id) on delete set null,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'critical')),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  admin_note text not null default '' check (char_length(admin_note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists complaints_status_idx on public.complaints (status, created_at desc);
create index if not exists complaints_type_idx on public.complaints (type, created_at desc);
create index if not exists complaints_created_idx on public.complaints (created_at desc);

alter table public.complaints enable row level security;

-- No policies on purpose: the queue is staff-only and reached through the
-- service role from the admin console; the public write path is the
-- rate-limited storefront API route, which also uses the service role.

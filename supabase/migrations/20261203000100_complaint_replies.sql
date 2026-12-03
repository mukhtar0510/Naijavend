-- Complaint replies (3 Dec 2026).
--
-- Threaded conversation on a complaint. Admins reply from the console; the
-- reporter is emailed when an address was supplied. Written only through the
-- admin complaint API (service role) — RLS on, no public policies.

create table if not exists public.complaint_replies (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  author text not null default 'admin' check (author in ('admin', 'reporter')),
  author_email text check (char_length(author_email) <= 160),
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists complaint_replies_complaint_idx
  on public.complaint_replies (complaint_id, created_at);

alter table public.complaint_replies enable row level security;

-- No policies on purpose: replies are staff-only, reached through the service
-- role from the admin console.

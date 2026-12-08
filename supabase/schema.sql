-- ════════════════════════════════════════════════════════════════════════════
--  supabase/schema.sql — CSN Events (Supabase migration)
--
--  Run this ONCE in the Supabase Dashboard → SQL Editor.
--  Safe to re-run (idempotent).
--
--  Tables:
--    events   — one row per event (Vegas Night, ...), poster URL + prices jsonb
--    bookings — one row per booking, UTR-unique, status PENDING/APPROVED/REJECTED
--
--  Storage:
--    bucket "posters" (public read) — upload vegas-night.jpg there and point
--    the event's poster_url at it.
--
--  The app only talks to Supabase with the SERVICE ROLE key, server-side.
--  RLS is ON with zero public policies → the anon key can read nothing.
-- ════════════════════════════════════════════════════════════════════════════

-- ─── Events ─────────────────────────────────────────────────────────────────
create table if not exists public.events (
  id             uuid primary key default gen_random_uuid(),
  slug           text unique not null,
  title          text not null,
  date           text not null,                 -- display date, e.g. '2026-12-12'
  time           text not null,                 -- display time, e.g. '8:00 PM Onwards'
  venue          text not null,
  description    text not null,
  phone1         text not null,                 -- WhatsApp contact 1
  phone2         text,                          -- WhatsApp contact 2 (optional)
  poster_url     text not null,                 -- public URL of the 1200x1500 poster
  prices         jsonb not null,                -- {"Female Pass": 999, ...}
  upi_id         text not null,
  upi_payee_name text not null,
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);

alter table public.events enable row level security;

-- ─── Bookings ────────────────────────────────────────────────────────────────
create table if not exists public.bookings (
  id              text primary key,             -- 'csn-<10 hex>'
  event_id        uuid not null references public.events(id) on delete cascade,
  name            text not null,
  phone           text not null,
  pass_tier       text not null,
  quantity        int  not null check (quantity between 1 and 10),
  expected_amount int  not null check (expected_amount >= 0),
  utr             text not null unique,         -- replay protection at DB level
  status          text not null default 'PENDING'
                    check (status in ('PENDING','APPROVED','REJECTED')),
  pass_issued_at  timestamptz,                  -- set when pass generated/regenerated
  checked_in      boolean not null default false,
  checked_in_at   timestamptz,
  created_at      timestamptz not null default now()
);

alter table public.bookings enable row level security;

create index if not exists bookings_event_id_idx   on public.bookings(event_id);
create index if not exists bookings_status_idx     on public.bookings(status);
create index if not exists bookings_checked_in_idx on public.bookings(checked_in);

-- ─── Storage bucket for posters ─────────────────────────────────────────────
insert into storage.buckets (id, name, public)
values ('posters', 'posters', true)
on conflict (id) do nothing;

-- ════════════════════════════════════════════════════════════════════════════
--  SEED — 777 Vegas Night (REAL details: Sat 12 Dec 2026, TERRA)
--
--  UPSERT: safe to re-run — an existing 'vegas-night' row is UPDATED with
--  these values (fix a typo = edit here + re-run). poster_url and active
--  are NOT overwritten, so an uploaded poster / an /eventclose state survives.
--
--  ⚠️ ONE THING TO EDIT:
--    • poster_url — after uploading the poster to the "posters" bucket:
--        https://<PROJECT_REF>.supabase.co/storage/v1/object/public/posters/vegas-night.jpg
--      (replace <PROJECT_REF> with your project ref)
-- ════════════════════════════════════════════════════════════════════════════
insert into public.events
  (slug, title, date, time, venue, description, phone1, phone2,
   poster_url, prices, upi_id, upi_payee_name, active)
values
  ('vegas-night',
   '777 VEGAS NIGHT',
   '2026-12-12',
   '8:00 PM Onwards',
   'TERRA, Chhatrapati Sambhajinagar',
   'The Vegas vibe is calling. 777 — a casino-inspired themed party: chips, tables, headline DJ set. Early bird passes, limited availability. Full cover on every tier.',
   '9545915160',
   '8767942663',
   'REPLACE_WITH_POSTER_URL',
   '{"Couple Pass": 1999, "Male Pass": 1799, "Female Pass": 999}'::jsonb,
   '9923973380-2@ybl',
   'CSN Signature Events',
   true)
on conflict (slug) do update set
  title          = excluded.title,
  date           = excluded.date,
  time           = excluded.time,
  venue          = excluded.venue,
  description    = excluded.description,
  phone1         = excluded.phone1,
  phone2         = excluded.phone2,
  prices         = excluded.prices,
  upi_id         = excluded.upi_id,
  upi_payee_name = excluded.upi_payee_name;

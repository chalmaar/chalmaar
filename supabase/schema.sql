-- ════════════════════════════════════════════════════════════════════════════
--  supabase/schema.sql — CSN Events (Supabase migration)
--
--  Run this in the Supabase Dashboard → SQL Editor.
--  Safe to re-run (idempotent).
--
--  THIS FILE DRIVES A NEW EVENT — all per-event text, prices, tiers, UPI and
--  theme live in the seed block at the bottom. Edit those values, re-run,
--  and the site + passes + Telegram messages all update instantly. No code
--  changes and no redeploy are needed for a new event.
--
--  Tables:
--    events   — one row per event; text/prices/tiers/theme/poster/UPI
--    bookings — one row per booking, UTR-unique, status PENDING/APPROVED/REJECTED
--
--  Storage:
--    bucket "posters" (public read) — upload the event poster there and point
--    the event's poster_url at it (see supabase/set-poster.sql).
--
--  The app only talks to Supabase with the SERVICE ROLE key, server-side.
--  RLS is ON with zero public policies → the anon key can read nothing.
-- ════════════════════════════════════════════════════════════════════════════

-- ─── Events ─────────────────────────────────────────────────────────────────
create table if not exists public.events (
  id             uuid primary key default gen_random_uuid(),
  slug           text unique not null,
  title          text not null,
  date           text not null,                 -- display date, e.g. '2026-12-25'
  time           text not null,                 -- display time, e.g. '7:00 PM Onwards'
  venue          text not null,
  description    text not null,
  phone1         text not null,                 -- WhatsApp contact 1
  phone2         text,                          -- WhatsApp contact 2 (optional)
  poster_url     text not null,                 -- public URL of the 4:5 poster
  prices         jsonb not null,                -- {"Male Pass": 2000, ...}
  upi_id         text not null,
  upi_payee_name text not null,
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);

-- ─── Per-event display fields (added v3 — all optional, code falls back) ────
alter table public.events add column if not exists tiers         jsonb;  -- ordered [{name, price, kind}]
alter table public.events add column if not exists theme         jsonb;  -- {bg, panel, gold, red, cream, ink}
alter table public.events add column if not exists badge_text    text;   -- pill on the poster, e.g. 'FIRST EVER · TICKETS LIVE'
alter table public.events add column if not exists cover_note    text;   -- line under the tier buttons
alter table public.events add column if not exists brand_line    text;   -- header brand pill, e.g. '[ CSN SIGNATURE EVENTS ® ]'
alter table public.events add column if not exists footer_line   text;   -- right side of the footer strip
alter table public.events add column if not exists disclaimer    text;   -- small print at the bottom
alter table public.events add column if not exists footnote      text;   -- extra credit, e.g. 'Exclusive sound by SUDHANSHU'
alter table public.events add column if not exists instagram_url text;   -- Instagram link (header + closed state)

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
--  STEP 1 — Retire the previous event (idempotent)
-- ════════════════════════════════════════════════════════════════════════════
update public.events set active = false where slug = 'vegas-night';

-- ════════════════════════════════════════════════════════════════════════════
--  STEP 2 — SEED: BOILER ROOM · Christmas Edition
--  UNAA Sky Bar, Beed Bypass Road, Chh. Sambhajinagar
--  Fri 25 December 2026, 7:00 PM · CSN Signature Events
--
--  UPSERT: safe to re-run — an existing 'boiler-room-xmas' row is UPDATED
--  with these values (fix a typo = edit here + re-run). poster_url and
--  active are NOT overwritten, so an uploaded poster and an /eventclose
--  state survive a re-run.
--
--  ⚠️ ONE THING TO EDIT AFTER UPLOADING THE POSTER (see set-poster.sql):
--    • poster_url — the public URL of the poster in the "posters" bucket:
--      https://<PROJECT_REF>.supabase.co/storage/v1/object/public/posters/boiler-room-xmas.jpg
-- ════════════════════════════════════════════════════════════════════════════
insert into public.events
  (slug, title, date, time, venue, description, phone1, phone2,
   poster_url, prices, tiers, theme,
   badge_text, cover_note, brand_line, footer_line, disclaimer, footnote,
   instagram_url, upi_id, upi_payee_name, active)
values
  ('boiler-room-xmas',
   'BOILER ROOM',
   '2026-12-25',
   '7:00 PM Onwards',
   'UNAA Sky Bar, Beed Bypass Road, Chhatrapati Sambhajinagar',
   'This Christmas, the first-ever Boiler Room experience lands in Chh. Sambhajinagar. One night of raw sound at UNAA Sky Bar — entry passes and table bookings, full cover on every tier.',
   '9923973380',
   '8180044118',
   'REPLACE_WITH_POSTER_URL',
   '{"Male Pass": 2000, "Couple Pass": 2500, "Female Pass": 1000, "Standing Table": 20000, "Seating Table": 40000}'::jsonb,
   '[{"name":"Male Pass","price":2000,"kind":"entry"},{"name":"Couple Pass","price":2500,"kind":"entry"},{"name":"Female Pass","price":1000,"kind":"entry"},{"name":"Standing Table","price":20000,"kind":"table"},{"name":"Seating Table","price":40000,"kind":"table"}]'::jsonb,
   '{"bg":"#07130D","panel":"#0C2318","gold":"#D4AF37","red":"#C8102E","cream":"#FFF6E3","ink":"#0B1D13"}'::jsonb,
   'FIRST EVER · TICKETS LIVE',
   'FULL COVER ON ALL PASSES & TABLES · LIMITED AVAILABILITY',
   '[ CSN SIGNATURE EVENTS ® ]',
   'UPI VERIFIED · PASSES ON WHATSAPP',
   'Boiler Room is a themed music party organized purely for entertainment and fun. Entry subject to venue rules; management reserves the right of admission.',
   'Exclusive sound by SUDHANSHU',
   'https://www.instagram.com/csnsignaturevents/',
   '9359248812@ybl',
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
  tiers          = excluded.tiers,
  theme          = excluded.theme,
  badge_text     = excluded.badge_text,
  cover_note     = excluded.cover_note,
  brand_line     = excluded.brand_line,
  footer_line    = excluded.footer_line,
  disclaimer     = excluded.disclaimer,
  footnote       = excluded.footnote,
  instagram_url  = excluded.instagram_url,
  upi_id         = excluded.upi_id,
  upi_payee_name = excluded.upi_payee_name;

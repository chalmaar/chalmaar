# CSN Signature Events — Booking Site

Ticketing site for CSN Signature Events parties: pass sales with UPI payment,
UTR verification, Telegram-approved passes with signed QR gate check-in.

**Live:** https://elitevents.vercel.app · **Current event:** BOILER ROOM — Fri 25 Dec 2026, 7:00 PM, UNAA Sky Bar

## Stack

- Next.js 16 (App Router) + TypeScript, plain CSS (no Tailwind)
- Supabase (Postgres + Storage) — `events` + `bookings` tables, RLS on
- Telegram Bot API — admin approval flow + gate-scan check-in
- HMAC-signed pass QR codes (`QR_SIGNING_SECRET`)

## How to run a NEW event — no code changes needed

Everything per-event lives in the `events` database row. For a new event:

1. **Edit the seed** at the bottom of `supabase/schema.sql` (or copy the block
   and change the slug): title, date, time, venue, description, phones,
   `prices` + `tiers` (entry and/or table tiers), `badge_text`, `cover_note`,
   `brand_line`, `footer_line`, `disclaimer`, `footnote`, `instagram_url`,
   `theme` colors, `upi_id`, `upi_payee_name`.
2. **Run it** in Supabase → SQL Editor. It closes the previous event and
   inserts/updates the new one (idempotent, safe to re-run).
3. **Upload the poster** to Storage → `posters` bucket (4:5 JPEG), then run
   `supabase/set-poster.sql` with the copied public URL.

The site, share previews, payment QR, passes and Telegram messages all pick
the new event up immediately — no deploy, no GitHub push.

Fix a typo? Edit the seed values and re-run the SQL — `poster_url` and the
`active` flag are never overwritten by the upsert.

## Local development

```bash
cp .env.example .env      # fill in the keys (Supabase, Telegram, QR secret)
npm install
npm run dev               # http://localhost:3000
npm run typecheck
npm test                  # unit + HTTP tests (DB tests need Supabase keys)
```

Without Supabase keys the page shows the built-in fallback (display only) and
DB tests are skipped.

## Deploy (Vercel)

Project name `elitevents` → https://elitevents.vercel.app. Environment
variables from `.env.example` (all 7), then re-register the Telegram webhook:

```
https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://elitevents.vercel.app/api/telegram&secret_token=<TELEGRAM_WEBHOOK_SECRET>
```

## Admin bot commands

- `/status` — bookings by status + approved revenue
- `/eventclose` / `/eventopen` — hide/reopen the latest event
- `/regenerate <bookingId>` — reissue a pass
- Send a photo of a guest's QR at the gate → check-in

## Security notes

- Prices and UPI ID are server-side only; `/api/book` recomputes the amount.
- UTR uniqueness is enforced at the DB level (replay protection).
- Pass URLs and QR payloads are HMAC-signed (`QR_SIGNING_SECRET`).
- RLS is on with zero public policies; only the service role key (server-side) reads.

# 777 Vegas Night — ELITE EVENTS × CSN Signature

Ticketing + Telegram approval workflow for 777 Vegas Night — Saturday,
12 December 2026 at TERRA, Chh. Sambhajinagar. Presented by ELITE EVENTS
in association with CSN Signature Events. Guests book on the site, pay via UPI,
submit their UTR;
the admin approves in Telegram; passes are generated with signed QR codes and
checked in at the gate by scanning the pass photo.

## Stack

- **Next.js 16** (App Router, no Tailwind — plain CSS)
- **Supabase** (Postgres + Storage) — see `supabase/schema.sql`
- **Telegram Bot API** — approval workflow + gate scanner
- **sharp + qrcode + jsqr** — pass generation / QR decode

## API

| Route | What it does |
| --- | --- |
| `GET /api/event` | Active event (poster URL, tiers, UPI ID) |
| `GET /api/qr?pa=&am=` | 300×300 PNG UPI payment QR |
| `POST /api/book` | Create booking `{name, phone, passTier, quantity, utr}` — server recomputes the amount |
| `POST /api/telegram` | Telegram webhook: Approve/Reject buttons, `/status`, `/eventclose`, `/eventopen`, `/regenerate`, photo QR check-in |
| `GET /api/pass/<id>?sig=` | HMAC-signed pass JPEG (APPROVED bookings only) |
| `GET /api/test-pass` | Debug: generate a pass for a fake booking |

## Telegram commands

```
/status              bookings by status + approved revenue
/eventclose          hide latest event, reject new bookings
/eventopen           reopen latest event (works after close)
/regenerate <id>     reissue a pass
[photo]              scan a guest pass QR → check-in
```

## Setup

1. **Supabase**: create a project, run `supabase/schema.sql` in the SQL
   editor, upload the poster to the `posters` bucket, put its public URL in
   the seeded event row.
2. **Env vars** (Vercel → Settings → Environment Variables, or `.env` locally
   — see `.env.example`):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `QR_SIGNING_SECRET`
   - `TELEGRAM_BOT_TOKEN`
   - `TELEGRAM_ADMIN_CHAT_ID`
   - optional: `TELEGRAM_WEBHOOK_SECRET`, `PUBLIC_URL`
3. **Deploy** to Vercel, then re-register the webhook:
   `https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<domain>/api/telegram&secret_token=<TELEGRAM_WEBHOOK_SECRET>`
4. Verify: `GET /api/test-pass` renders a pass; `/api/event` returns the event.

## Tests

```
npm test        # 15-scenario suite (needs .env with real keys for DB tests)
```

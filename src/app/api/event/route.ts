import { NextResponse } from 'next/server'
import { getActiveEvent, SupabaseNotConfiguredError } from '@/lib/db'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * GET /api/event
 * Returns the ACTIVE event (title, date, venue, prices, UPI ID, poster URL,
 * posters array) or { ok: true, event: null } when no event is live.
 *
 * SECURITY: prices + UPI ID come from the server's own event row. The client
 * can never influence them, and /api/book recomputes the amount server-side.
 */
export async function GET() {
  try {
    const event = await getActiveEvent()
    return NextResponse.json({ ok: true, event })
  } catch (err) {
    if (err instanceof SupabaseNotConfiguredError) {
      return NextResponse.json(
        { ok: false, error: 'SUPABASE_NOT_CONFIGURED', event: null },
        { status: 503 }
      )
    }
    console.error('[/api/event] error:', err)
    return NextResponse.json(
      { ok: false, error: 'SERVER_ERROR', event: null },
      { status: 500 }
    )
  }
}

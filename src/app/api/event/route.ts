import { NextResponse } from 'next/server'
import { getActiveEvent, eventTiers } from '../../../lib/db'

// Cache the response at the edge for 60 seconds. First visitor after
// expiry triggers a background re-fetch; everyone else gets the cached
// JSON instantly.
export const revalidate = 60

export async function GET() {
  try {
    const event = await getActiveEvent()
    if (!event) {
      return NextResponse.json({ ok: true, event: null })
    }
    return NextResponse.json({
      ok: true,
      event: {
        title: event.title,
        date: event.date,
        time: event.time,
        venue: event.venue,
        description: event.description,
        phone1: event.phone1,
        phone2: event.phone2,
        posterUrl: event.posterUrl,
        posters: event.posters,
        tiers: eventTiers(event),
        prices: event.prices,
        upiId: event.upiId,
        upiPayeeName: event.upiPayeeName,
        badgeText: event.badgeText,
        coverNote: event.coverNote,
        brandLine: event.brandLine,
        footerLine: event.footerLine,
        disclaimer: event.disclaimer,
        footnote: event.footnote,
        instagramUrl: event.instagramUrl,
        theme: event.theme,
      },
    })
  } catch {
    return NextResponse.json(
      { ok: false, error: 'SERVER_ERROR' },
      { status: 500 }
    )
  }
}

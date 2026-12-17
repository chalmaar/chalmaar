import HomeClient, { type EventConfig } from './home-client'
import { getActiveEvent, eventTiers } from '../lib/db'

// ISR: rebuild the HTML at most once per 60 seconds.
export const revalidate = 60

export default async function Page() {
  let initialEvent: EventConfig | null = null

  try {
    const event = await getActiveEvent()
    if (event) {
      initialEvent = {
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
      }
    }
    // If event is null → initialEvent stays null → HomeClient shows "House Closed".
  } catch {
    // DB unreachable — treat as no active event (safer than showing stale data).
    initialEvent = null
  }

  return <HomeClient initialEvent={initialEvent} />
}

import HomeClient from './home-client'
import { getActiveEvent, eventTiers } from '../lib/db'

export const revalidate = 60

type InitialEvent = {
  title: string
  date: string
  time: string
  venue: string
  description: string
  phone1: string
  phone2: string | null
  posterUrl: string
  posters: { src: string; alt: string }[]
  tiers: { name: string; price: number; kind: 'entry' | 'table' }[]
  upiId: string
  upiPayeeName: string
  badgeText: string | null
  coverNote: string | null
  brandLine: string | null
  footerLine: string | null
  disclaimer: string | null
  footnote: string | null
  instagramUrl: string | null
  theme: {
    bg?: string
    panel?: string
    gold?: string
    red?: string
    cream?: string
    ink?: string
  } | null
}

export default async function Page() {
  let initialEvent: InitialEvent | null = null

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
  } catch {
    initialEvent = null
  }

  return <HomeClient initialEvent={initialEvent} />
}

import type { Metadata } from 'next'
import { getActiveEvent } from '@/lib/db'
import HomeClient from './home-client'

// SSR on every request so the metadata (share previews on WhatsApp/Instagram)
// always reflects the current event in the database — no redeploy needed.
export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  try {
    const e = await getActiveEvent()
    if (e) {
      return {
        title: `${e.title} — CSN Signature Events | ${e.venue}`,
        description: `${e.title} — ${e.date}, ${e.time} at ${e.venue}. ${e.description} Book online: UPI-verified payment, passes on WhatsApp.`,
      }
    }
  } catch {
    // DB not configured (local dev without keys) — fall through to generic.
  }
  return {
    title: 'CSN Signature Events — Book Passes',
    description:
      'Book passes for the next CSN Signature Events night. UPI-verified booking, passes delivered on WhatsApp.',
  }
}

export default function Page() {
  return <HomeClient />
}

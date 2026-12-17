import { NextResponse } from 'next/server'
import { getActiveEventPublic, getEventPublicBySlug } from '@/lib/event-config'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const url = new URL(req.url)
    const slug = url.searchParams.get('slug')

    const event = slug
      ? await getEventPublicBySlug(slug)
      : await getActiveEventPublic()

    if (!event) {
      return NextResponse.json(
        { ok: false, error: 'NO_ACTIVE_EVENT' },
        { status: 404 }
      )
    }

    return NextResponse.json({ ok: true, event })
  } catch (err) {
    console.error('[/api/event] error:', err)
    return NextResponse.json(
      { ok: false, error: 'SERVER_ERROR' },
      { status: 500 }
    )
  }
}

import { NextRequest, NextResponse } from 'next/server'
import { randomBytes, createHash } from 'node:crypto'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { createProfileGroup, initializeGoogleConnection, listGooglePlacements } from '@/lib/postproxy/server'

export const dynamic = 'force-dynamic'
const table = 'reviewr_postproxy_connections'
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return json({ error: 'Please sign in.' }, 401)
  try {
    const admin = createAdminClient()
    const { data: row, error } = await admin.from(table).select('*').eq('user_id', user.id).maybeSingle()
    if (error) throw error
    if (row?.business_id) return json({ connected: true })
    if (!row?.group_id || !row?.profile_id) return json({ connected: false, placements: [] })
    const placements = await listGooglePlacements(row.group_id, row.profile_id)
    return json({ connected: false, ready: true, placements: placements.map(p => ({ id: p.id, name: p.name })) })
  } catch {
    return json({ error: 'Could not load Google Business connection. Please try again.' }, 503)
  }
}

export async function POST(request: NextRequest) {
  if (request.headers.get('origin') !== request.nextUrl.origin) return json({ error: 'Invalid origin.' }, 403)
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return json({ error: 'Please sign in.' }, 401)
  try {
    const body = await request.json()
    const admin = createAdminClient()
    const { data: row, error } = await admin.from(table).select('*').eq('user_id', user.id).maybeSingle()
    if (error) throw error
    if (row?.business_id) return json({ connected: true })

    if (body.action === 'start') {
      // Do not create a second provider connection for existing legacy businesses.
      const existing = await admin.from('businesses').select('id').eq('user_id', user.id).limit(1)
      if (existing.error) throw existing.error
      if (existing.data?.length) return json({ error: 'Your existing business needs to be migrated first.' }, 409)
      let groupId = row?.group_id
      if (!row) {
        const reservation = await admin.from(table).insert({ user_id: user.id })
        if (reservation.error) return json({ error: 'Connection setup already started. Refresh and retry.' }, 409)
        try {
          const group = await createProfileGroup('Reviewr ' + user.id)
          const saved = await admin.from(table).update({ group_id: group.id }).eq('user_id', user.id)
          if (saved.error) throw saved.error
          groupId = group.id
        } catch {
          // A provider timeout can leave an orphaned group; do not blindly create another.
          return json({ error: 'Connection setup needs support before retrying.' }, 503)
        }
      }
      if (!groupId) return json({ error: 'Connection setup is pending. Please contact support if it persists.' }, 409)
      if (row?.profile_id) return json({ ready: true })
      const state = randomBytes(32).toString('hex')
      const callback = new URL('/api/postproxy/callback', process.env.NEXT_PUBLIC_APP_URL)
      callback.searchParams.set('state', state)
      const saved = await admin.from(table).update({
        oauth_state_hash: hash(state), oauth_expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      }).eq('user_id', user.id).is('profile_id', null).select('user_id').maybeSingle()
      if (saved.error || !saved.data) return json({ error: 'Connection changed. Refresh and retry.' }, 409)
      const url = await initializeGoogleConnection(groupId, callback.toString())
      return json({ url })
    }

    if (body.action === 'select' && typeof body.placementId === 'string') {
      if (!row?.group_id || !row?.profile_id) return json({ error: 'Connect Google first.' }, 409)
      const placements = await listGooglePlacements(row.group_id, row.profile_id)
      const selected = placements.find(p => p.id === body.placementId)
      if (!selected) return json({ error: 'Location is not available in your account.' }, 403)
      const result = await admin.rpc('reviewr_bind_postproxy_location', {
        p_user: user.id, p_group: row.group_id, p_profile: row.profile_id,
        p_placement: selected.id, p_name: selected.name, p_email: user.email ?? null,
      })
      if (result.error) return json({ error: 'Could not connect this location. It may already be connected.' }, 409)
      return json({ connected: true })
    }
    return json({ error: 'Invalid action.' }, 400)
  } catch {
    return json({ error: 'Google Business connection unavailable. Please try again.' }, 503)
  }
}

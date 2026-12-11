import { NextRequest, NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { listGoogleProfiles } from '@/lib/postproxy/server'

export const dynamic = 'force-dynamic'
export async function GET(request: NextRequest) {
  const fail = () => NextResponse.redirect(new URL('/connect?error=postproxy', request.url))
  const state = request.nextUrl.searchParams.get('state')
  const profileId = request.nextUrl.searchParams.get('id')
  if (!state || !/^[a-f0-9]{64}$/.test(state) || !profileId) return fail()
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.redirect(new URL('/login', request.url))
    const admin = createAdminClient()
    const digest = createHash('sha256').update(state).digest('hex')
    const { data: row, error } = await admin.from('reviewr_postproxy_connections')
      .select('*').eq('user_id', user.id).eq('oauth_state_hash', digest)
      .gt('oauth_expires_at', new Date().toISOString()).is('profile_id', null).maybeSingle()
    if (error || !row?.group_id) return fail()
    const profiles = await listGoogleProfiles(row.group_id)
    if (!profiles.some(p => p.id === profileId)) return fail()
    const { data: saved, error: saveError } = await admin.from('reviewr_postproxy_connections')
      .update({ profile_id: profileId, oauth_state_hash: null, oauth_expires_at: null })
      .eq('user_id', user.id).eq('oauth_state_hash', digest).is('profile_id', null)
      .select('user_id').maybeSingle()
    if (saveError || !saved) return fail()
    return NextResponse.redirect(new URL('/connect', request.url))
  } catch {
    return fail()
  }
}

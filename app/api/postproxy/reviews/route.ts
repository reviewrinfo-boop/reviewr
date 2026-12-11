import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { listReviews } from '@/lib/postproxy/server'

export const dynamic = 'force-dynamic'
export async function GET(request: NextRequest) {
  const json = (body: unknown, status = 200) =>
    NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return json({ error: 'Unauthorized' }, 401)
  const page = Number(request.nextUrl.searchParams.get('page') ?? '1')
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) return json({ error: 'Invalid page' }, 400)
  try {
    const admin = createAdminClient()
    const { data: c, error } = await admin.from('reviewr_postproxy_connections')
      .select('group_id,profile_id,placement_id,business_id').eq('user_id', user.id).maybeSingle()
    if (error) throw error
    if (!c?.group_id || !c.profile_id || !c.placement_id || !c.business_id) {
      return json({ error: 'Connect Google Business first' }, 409)
    }
    const business = await admin.from('businesses').select('id').eq('id', c.business_id)
      .eq('user_id', user.id).eq('active', true).maybeSingle()
    if (business.error) throw business.error
    if (!business.data) return json({ error: 'Business not active' }, 403)
    const result = await listReviews(c, page, 20)
    const beta = (process.env.REVIEWR_BETA_USER_IDS ?? '').split(',').map(s=>s.trim()).includes(user.id)
    const drafts = new Map<string,{status:string;draft:string|null;approvedText:string|null}>()
    if (beta && result.data.length) {
      const ledger = await admin.from('reviewr_postproxy_replies').select('review_id,status,draft,approved_text')
        .eq('user_id',user.id).eq('placement_id',c.placement_id).in('review_id',result.data.map(r=>r.id))
      if (ledger.error) throw ledger.error
      for (const row of ledger.data ?? []) drafts.set(row.review_id,{
        status:row.status,draft:row.draft,approvedText:row.approved_text,
      })
    }
    return json({
      beta, liveReplies: beta && process.env.REVIEWR_ENABLE_LIVE_REPLIES === 'true',
      total: result.total, page: result.page, perPage: result.per_page,
      reviews: result.data.map(r => ({
        id: r.id, rating: r.platform_data?.star_rating ?? null, text: r.body,
        reviewer: r.author_username, date: r.posted_at ?? r.created_at,
        draftState: drafts.get(r.id) ?? null,
        replies: (r.replies ?? []).map(reply => ({
          id: reply.id, text: reply.body, status: reply.status,
        })),
      })),
    })
  } catch {
    return json({ error: 'Unable to load reviews. Please try again.' }, 503)
  }
}

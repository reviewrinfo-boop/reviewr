import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import type { ReviewAction } from '@/lib/types'

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: { action: ReviewAction; final_reply?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const { action, final_reply } = body

  if (!['approve', 'edit_and_post', 'edit_save', 'discard'].includes(action)) {
    return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
  }

  // Fetch review and verify ownership
  const { data: review, error: reviewError } = await supabase
    .from('reviews')
    .select('*, businesses!inner(user_id)')
    .eq('id', params.id)
    .single()

  if (reviewError || !review) {
    return NextResponse.json({ error: 'Review not found' }, { status: 404 })
  }

  const isOwner = review.businesses.user_id === user.id

  // Allow managers (team members) to act on behalf of the owner
  if (!isOwner) {
    const { data: membership } = await supabase
      .from('team_members')
      .select('id')
      .eq('member_user_id', user.id)
      .eq('owner_id', review.businesses.user_id)
      .not('accepted_at', 'is', null)
      .maybeSingle()

    if (!membership) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
  }

  const now = new Date().toISOString()

  if (action === 'discard') {
    await supabase
      .from('reviews')
      .update({ status: 'discarded', discarded_at: now })
      .eq('id', params.id)

    return NextResponse.json({ ok: true })
  }

  if (action === 'edit_save') {
    await supabase
      .from('reviews')
      .update({ draft_reply: final_reply, edited_at: now })
      .eq('id', params.id)

    return NextResponse.json({ ok: true })
  }

  // Legacy publishing is disabled on this migration branch. Never mark a review
  // as posted merely because a webhook was reached. The Postproxy approval
  // endpoint will track the provider's actual published status.
  return NextResponse.json({ error: 'Publishing is unavailable until the verified Google connection is ready.' }, { status: 503 })
}

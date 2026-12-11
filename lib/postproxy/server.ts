// Server-side Postproxy client. Never import from a client component.
const BASE = 'https://api.postproxy.dev/api'

export type PostproxyComment = {
  id: string
  external_id: string | null
  parent_external_id: string | null
  placement_id: string
  body: string | null
  status: 'synced' | 'pending' | 'published' | 'failed' | 'failed_waiting_for_retry'
  error?: string | null
  author_username: string | null
  platform_data?: { star_rating?: number; update_time?: string } | null
  posted_at: string | null
  created_at: string
  replies?: PostproxyComment[]
}

export type Connection = {
  group_id: string
  profile_id: string
  placement_id: string
}

export class PostproxyError extends Error {
  constructor(public readonly status: number) {
    super('Postproxy request failed (' + status + ')')
  }
}

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const key = process.env.POSTPROXY_API_KEY
  if (!key) throw new Error('Postproxy is not configured')
  const response = await fetch(BASE + path, {
    method,
    headers: {
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw new PostproxyError(response.status)
  return await response.json() as T
}

const enc = encodeURIComponent
function commentsPath(connection: Connection, id?: string, params: Record<string, string> = {}) {
  const query = new URLSearchParams({ ...params, profile_group_id: connection.group_id })
  return '/profiles/' + enc(connection.profile_id) + '/comments' +
    (id ? '/' + enc(id) : '') + '?' + query.toString()
}

export async function createProfileGroup(name: string) {
  return request<{ id: string; name: string }>('/profile_groups', 'POST', { profile_group: { name } })
}

export async function initializeGoogleConnection(groupId: string, redirectUrl: string) {
  const result = await request<{ success: boolean; url: string }>(
    '/profile_groups/' + enc(groupId) + '/initialize_connection',
    'POST',
    { platform: 'google_business', redirect_url: redirectUrl },
  )
  const url = new URL(result.url)
  if (!result.success || url.protocol !== 'https:' ||
      !['app.postproxy.dev', 'postproxy.dev'].includes(url.hostname)) {
    throw new Error('Invalid Postproxy connection URL')
  }
  return url.toString()
}

export async function listReviews(connection: Connection, page = 1, perPage = 20) {
  const result = await request<{ total: number; page: number; per_page: number; data: PostproxyComment[] }>(
    commentsPath(connection, undefined, { placement_id: connection.placement_id, page: String(page), per_page: String(perPage) }),
  )
  if (!Array.isArray(result.data) || result.data.some(review => review.placement_id !== connection.placement_id)) {
    throw new Error('Unexpected review location')
  }
  return result
}

export async function getReview(connection: Connection, id: string) {
  const review = await request<PostproxyComment>(commentsPath(connection, id))
  if (review.placement_id !== connection.placement_id || review.parent_external_id !== null) {
    throw new Error('Review does not belong to this location')
  }
  return review
}

// Call only after explicit authenticated owner approval and a durable duplicate-send guard.
export async function createReply(connection: Connection, reviewId: string, body: string) {
  const review = await getReview(connection, reviewId)
  if (review.replies?.length) throw new Error('Review already has a reply or pending reply')
  const reply = await request<PostproxyComment>(commentsPath(connection), 'POST', {
    parent_id: review.id, body,
  })
  if (reply.placement_id !== connection.placement_id) throw new Error('Unexpected reply location')
  return reply
}

export async function getReply(connection: Connection, replyId: string) {
  const reply = await request<PostproxyComment>(commentsPath(connection, replyId))
  if (reply.placement_id !== connection.placement_id || !reply.parent_external_id) {
    throw new Error('Reply does not belong to this location')
  }
  return reply
}

export type PostproxyProfile = { id: string; name: string; platform: string; profile_group_id: string; status?: string }
export type PostproxyPlacement = { id: string; name: string; profile_group_id?: string; metadata?: { place_id?: string } }

export async function listGoogleProfiles(groupId: string) {
  const result = await request<{ data?: PostproxyProfile[]; targets?: PostproxyProfile[] }>(
    '/profiles?' + new URLSearchParams({ profile_group_id: groupId }),
  )
  const profiles = result.data ?? result.targets
  if (!Array.isArray(profiles)) throw new Error('Unexpected profiles response')
  return profiles.filter(p => p.platform === 'google_business' && p.profile_group_id === groupId &&
    (!p.status || p.status === 'active'))
}

export async function listGooglePlacements(groupId: string, profileId: string) {
  const profiles = await listGoogleProfiles(groupId)
  if (!profiles.some(p => p.id === profileId)) throw new Error('Profile not in this group')
  const result = await request<{ data?: PostproxyPlacement[]; placements?: PostproxyPlacement[] }>(
    '/profiles/' + enc(profileId) + '/placements?' + new URLSearchParams({ profile_group_id: groupId }),
  )
  const placements = result.data ?? result.placements
  if (!Array.isArray(placements)) throw new Error('Unexpected placements response')
  return placements.filter(p => typeof p.id === 'string' &&
    /^accounts\/[^/]+\/locations\/[^/]+$/.test(p.id) &&
    (!p.profile_group_id || p.profile_group_id === groupId))
}

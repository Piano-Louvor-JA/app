/**
 * Cliente de rede das rotas novas (PLAN §3-A). Nunca lança: devolve estado.
 * Rotas públicas = sem Authorization. Fila/decisão = Bearer (GM, fail-closed 403).
 */
import { customApiUrl, customHeaders } from '../../media/services/custom-catalog'

import type { DecideBody, PublicEditDetail, PublicEditList, QueueEdit } from './edits-types'

const publicHeaders = (): Record<string, string> => {
  const { authorization: _a, Authorization: _b, ...rest } = customHeaders() as Record<string, string>
  return rest
}

export async function listPublicEdits(q: {
  cursor?: string
  limit?: number
  musicId?: number
}): Promise<PublicEditList & { error?: string }> {
  const p = new URLSearchParams()
  if (q.cursor) p.set('cursor', q.cursor)
  if (q.limit) p.set('limit', String(q.limit))
  if (q.musicId != null) p.set('musicId', String(q.musicId))
  const qs = p.toString()
  try {
    const res = await fetch(customApiUrl(`/edits/public${qs ? `?${qs}` : ''}`), { headers: publicHeaders() })
    if (!res.ok) return { edits: [], nextCursor: null, error: `api error ${res.status}` }
    return (await res.json()) as PublicEditList
  } catch (e) {
    return { edits: [], nextCursor: null, error: e instanceof Error ? e.message : 'network error' }
  }
}

export async function getPublicEdit(id: number): Promise<PublicEditDetail | null> {
  try {
    const res = await fetch(customApiUrl(`/edits/${id}/public`), { headers: publicHeaders() })
    return res.ok ? ((await res.json()) as PublicEditDetail) : null
  } catch {
    return null
  }
}

const auth = (token: string): Record<string, string> => ({
  ...customHeaders(),
  authorization: `Bearer ${token}`,
  'content-type': 'application/json',
})

export type QueueResult = { ok: boolean; forbidden?: boolean; edits: QueueEdit[]; error?: string }

export async function listQueue(token: string): Promise<QueueResult> {
  try {
    const res = await fetch(customApiUrl('/edits?status=published'), { headers: auth(token) })
    if (res.status === 403) return { ok: false, forbidden: true, edits: [] }
    if (!res.ok) return { ok: false, edits: [], error: `api error ${res.status}` }
    const body = (await res.json()) as { edits?: QueueEdit[] } | QueueEdit[]
    return { ok: true, edits: Array.isArray(body) ? body : (body.edits ?? []) }
  } catch (e) {
    return { ok: false, edits: [], error: e instanceof Error ? e.message : 'network error' }
  }
}

export async function decideEdit(
  token: string,
  id: number,
  body: DecideBody,
): Promise<{ ok: true } | { ok: false; status?: number; error?: string }> {
  try {
    const res = await fetch(customApiUrl(`/edits/${id}/decide`), {
      method: 'POST',
      headers: auth(token),
      body: JSON.stringify(body),
    })
    return res.ok ? { ok: true } : { ok: false, status: res.status }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'network error' }
  }
}

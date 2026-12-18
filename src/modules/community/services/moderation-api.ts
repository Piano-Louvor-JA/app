/**
 * F5 — cliente da API de moderação. Contrato = fatia A (feat/f5-moderacao-api).
 * Regras: autorização é do SERVIDOR (isto só é transporte); erro HTTP/rede
 * NUNCA vira sucesso — sempre lança ModerationApiError com status + code.
 */
import { authTokenAsync } from '@modules/media/services/auth-client'
import { communityBaseUrl, communityRequest } from './community-http'

export const LIGHT_CATEGORIES = ['spam', 'outro'] as const
export const GRAVE_CATEGORIES = ['doutrina', 'improprio', 'copyright'] as const
export type ReportCategory = (typeof LIGHT_CATEGORIES)[number] | (typeof GRAVE_CATEGORIES)[number]
export type TargetType = 'collection' | 'music' | 'edit'

/** Espelha src/v1/custom/coc-items.ts da API (BD-4: texto final validado no Release). */
export const COC_ITEMS = [
  '1.1', '1.2', '1.3', '1.4', '1.5', '1.6',
  '2.doutrina', '2.improprio', '2.copyright', '2.spam', '2.conduta',
] as const
export type CocItem = (typeof COC_ITEMS)[number]

export const isGraveCategory = (c: string): boolean => (GRAVE_CATEGORIES as readonly string[]).includes(c)

export class ModerationApiError extends Error {
  override name = 'ModerationApiError'
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`${status} ${code}`)
  }
}

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = await authTokenAsync()
  if (!token) throw new ModerationApiError(401, 'session-required')
  let res: Response
  try {
    res = await fetch(
      `${communityBaseUrl()}${path}`,
      communityRequest({
        method: init.method ?? 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
        },
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      }),
    )
  } catch {
    throw new ModerationApiError(0, 'network')
  }
  if (!res.ok) {
    let code = `http-${res.status}`
    try {
      const j = (await res.json()) as { error?: unknown }
      if (typeof j.error === 'string') code = j.error
    } catch {
      /* corpo não-JSON: mantém http-<status> */
    }
    throw new ModerationApiError(res.status, code)
  }
  return (await res.json()) as T
}

// ───────────── reportar (RF-1.x) ─────────────

export function reportContent(i: {
  targetType: TargetType
  targetId: number
  category: ReportCategory
  reason?: string
}): Promise<{ ok: boolean; duplicate?: boolean }> {
  return call('/reports', {
    method: 'POST',
    body: {
      target_type: i.targetType,
      target_id: i.targetId,
      category: i.category,
      ...(i.reason ? { reason: i.reason } : {}),
    },
  })
}

// ───────────── fila do GM (RF-2.x) ─────────────

export type CaseStatus = 'open' | 'aguardando_segundo_parecer' | 'escalado_admin' | 'mantido' | 'removido'
export type CasePriority = 'grave' | 'tres' | 'leve'

export interface QueueItem {
  id: number
  target_type: TargetType
  target_id: number
  priority: CasePriority
  status: CaseStatus
  hidden: boolean
  opened_at: string
  due_at: string
  overdue: boolean
  reports_count: number
}
export interface QueuePage {
  items: QueueItem[]
  count: number
  oldest_age_days: number
  next_cursor: string | null
}
export interface CaseReport {
  /** Só existe no painel GM/admin (RF-2.2): nunca renderizar fora dele. */
  reporter_id: number
  category: ReportCategory
  reason: string | null
  status: string
  created_at: string
}
export interface CaseOpinion {
  gm_user_id: number
  decision: 'mantido' | 'removido'
  coc_item: string
  note: string
  created_at: string
}
export interface CaseDetail {
  id: number
  target: { type: TargetType; id: number; preview: Record<string, unknown> | null }
  priority: CasePriority
  status: CaseStatus
  hidden: boolean
  opened_at: string
  due_at: string
  reports: CaseReport[]
  opinions: CaseOpinion[]
  author_history: { user_id: number | null; strikes: number; removed_items: number }
  suggested_coc_item: CocItem
}
export interface MyOpinion {
  case_id: number
  my_decision: 'mantido' | 'removido'
  final_status: CaseStatus
  coc_item: string
  note: string
  created_at: string
  target_type: TargetType
  target_id: number
  diverged: boolean
}

export function fetchQueue(q: {
  type?: TargetType
  category?: ReportCategory
  cursor?: string
  limit?: number
}): Promise<QueuePage> {
  const p = new URLSearchParams()
  if (q.type) p.set('type', q.type)
  if (q.category) p.set('category', q.category)
  if (q.cursor) p.set('cursor', q.cursor)
  if (q.limit) p.set('limit', String(q.limit))
  const qs = p.toString()
  return call(`/moderation/queue${qs ? `?${qs}` : ''}`)
}

export const fetchCaseDetail = (id: number): Promise<CaseDetail> => call(`/moderation/${id}`)

export const fetchMine = (): Promise<{ items: MyOpinion[] }> => call('/moderation/mine')

export function decideCase(
  id: number,
  i: { decision: 'mantido' | 'removido'; note: string; cocItem: string },
): Promise<{ ok: boolean; status: CaseStatus }> {
  return call(`/moderation/${id}/decide`, {
    method: 'POST',
    body: { decision: i.decision, note: i.note, coc_item: i.cocItem },
  })
}

// ───────────── strikes e recurso (RF-4.x) ─────────────

export interface Strike {
  id: number
  level: 1 | 2 | 3
  kind?: string
  reason: string
  coc_item: string | null
  status: 'active' | 'appealed' | 'revoked' | 'upheld'
  created_at: string
  expires_at: string | null
  appeal_status?: string | null
}
export interface PublishBlock {
  blocked: boolean
  level?: 1 | 2 | 3
  until?: string | null
  reason?: string
}

export const fetchMyStrikes = (): Promise<{ items: Strike[]; block: PublishBlock }> => call('/strikes/mine')

export const appealStrike = (id: number, text: string): Promise<{ ok: boolean; id: number }> =>
  call(`/strikes/${id}/appeal`, { method: 'POST', body: { text } })

// ───────────── governança (admin, RF-5.x) ─────────────

export interface GovernanceGm {
  user_id: number
  display_name: string
  status: 'active' | 'paused'
  term_end: string | null
  granted_via: string
  decided: number
  overdue: number
  avg_hours: number | null
  divergence_rate: number | null
}
export interface GovernanceAlert {
  code: 'board_below_minimum' | 'queue_overdue' | 'gm_inactive' | string
  detail?: Record<string, unknown>
}
export interface GovernanceOverview {
  seats: { total: number; occupied: number; vacant: number }
  gms: GovernanceGm[]
  alerts: GovernanceAlert[]
}
export type RoleAction = 'grant' | 'pause' | 'revoke' | 'renew'

export const fetchOverview = (): Promise<GovernanceOverview> => call('/governance/overview')

export const operateRole = (i: {
  email: string
  action: RoleAction
  reason: string
}): Promise<{ ok: boolean; changed: boolean }> =>
  call('/governance/roles', { method: 'POST', body: { email: i.email, role: 'gm', action: i.action, reason: i.reason } })

export interface Transparency {
  month: string
  reports_total: number
  kept: number
  removed: number
  appeals: number
}
/** Público (sem auth). Falha → lança; quem chama decide como degradar. */
export async function fetchTransparency(): Promise<Transparency> {
  let res: Response
  try {
    res = await fetch(`${communityBaseUrl()}/transparency/monthly`, communityRequest())
  } catch {
    throw new ModerationApiError(0, 'network')
  }
  if (!res.ok) throw new ModerationApiError(res.status, `http-${res.status}`)
  return (await res.json()) as Transparency
}

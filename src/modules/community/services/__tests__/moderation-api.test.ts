/**
 * F5 — cliente da API de moderação (contrato da fatia A, branch
 * feat/f5-moderacao-api). Regra dura: erro HTTP NUNCA vira sucesso.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@modules/media/services/auth-client', () => ({
  authTokenAsync: vi.fn(async () => 'tok'),
}))

import {
  appealStrike,
  decideCase,
  fetchQueue,
  fetchCaseDetail,
  fetchMine,
  fetchMyStrikes,
  fetchOverview,
  operateRole,
  reportContent,
  ModerationApiError,
  COC_ITEMS,
  GRAVE_CATEGORIES,
  LIGHT_CATEGORIES,
} from '../moderation-api'

function mockFetch(status: number, body: unknown) {
  const f = vi.fn().mockResolvedValue({ ok: status >= 200 && status < 300, status, json: async () => body })
  vi.stubGlobal('fetch', f)
  return f
}

beforeEach(() => vi.stubGlobal('fetch', vi.fn()))
afterEach(() => vi.unstubAllGlobals())

describe('categorias e itens do CoC (contrato A)', () => {
  it('leves = spam/outro; graves = doutrina/improprio/copyright', () => {
    expect([...LIGHT_CATEGORIES]).toEqual(['spam', 'outro'])
    expect([...GRAVE_CATEGORIES]).toEqual(['doutrina', 'improprio', 'copyright'])
  })
  it('lista fechada de itens do CoC espelha coc-items.ts da API', () => {
    expect([...COC_ITEMS]).toEqual([
      '1.1', '1.2', '1.3', '1.4', '1.5', '1.6',
      '2.doutrina', '2.improprio', '2.copyright', '2.spam', '2.conduta',
    ])
  })
})

describe('reportContent', () => {
  it('POST /reports com Bearer + X-Tenant e corpo do contrato', async () => {
    const f = mockFetch(200, { ok: true, duplicate: false })
    const r = await reportContent({ targetType: 'collection', targetId: 9, category: 'doutrina', reason: 'x' })
    expect(r).toEqual({ ok: true, duplicate: false })
    const [url, init] = f.mock.calls[0]!
    expect(String(url)).toMatch(/\/v1\/custom\/reports$/)
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok', 'X-Tenant': 'piano' })
    expect(JSON.parse(init.body)).toEqual({ target_type: 'collection', target_id: 9, category: 'doutrina', reason: 'x' })
  })
  it('omite reason vazio', async () => {
    const f = mockFetch(200, { ok: true })
    await reportContent({ targetType: 'music', targetId: 1, category: 'spam' })
    expect(JSON.parse(f.mock.calls[0]![1].body)).toEqual({ target_type: 'music', target_id: 1, category: 'spam' })
  })
  it.each([
    [403, 'account-too-new'],
    [403, 'own-content'],
    [429, 'rate-limit'],
    [404, 'not-found'],
  ])('HTTP %i (%s) lança ModerationApiError com status e code — nunca sucesso', async (status, code) => {
    mockFetch(status, { error: code })
    await expect(reportContent({ targetType: 'collection', targetId: 1, category: 'spam' })).rejects.toMatchObject({
      name: 'ModerationApiError',
      status,
      code,
    })
  })
  it('sem sessão → 401 session-required, sem chamar a rede', async () => {
    const mod = await import('@modules/media/services/auth-client')
    vi.mocked(mod.authTokenAsync).mockResolvedValueOnce(null)
    const f = mockFetch(200, {})
    await expect(reportContent({ targetType: 'edit', targetId: 1, category: 'outro', reason: 'dez caracteres ok' })).rejects.toMatchObject({ status: 401, code: 'session-required' })
    expect(f).not.toHaveBeenCalled()
  })
  it('corpo de erro sem JSON vira code http-<status>', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 502, json: async () => { throw new Error('x') } }))
    await expect(reportContent({ targetType: 'edit', targetId: 1, category: 'spam' })).rejects.toMatchObject({ code: 'http-502' })
  })
  it('falha de rede vira ModerationApiError network (nunca sucesso)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    const e = await reportContent({ targetType: 'edit', targetId: 1, category: 'spam' }).catch((x) => x)
    expect(e).toBeInstanceOf(ModerationApiError)
    expect(e.code).toBe('network')
  })
})

describe('fila e detalhe do GM', () => {
  it('fetchQueue monta querystring com filtros e cursor', async () => {
    const f = mockFetch(200, { items: [], count: 0, oldest_age_days: 0, next_cursor: null })
    await fetchQueue({ type: 'music', category: 'copyright', cursor: 'abc', limit: 10 })
    const url = String(f.mock.calls[0]![0])
    expect(url).toMatch(/\/moderation\/queue\?/)
    expect(url).toContain('type=music')
    expect(url).toContain('category=copyright')
    expect(url).toContain('cursor=abc')
    expect(url).toContain('limit=10')
  })
  it('fetchQueue sem filtros não manda querystring', async () => {
    const f = mockFetch(200, { items: [], count: 0, oldest_age_days: 0, next_cursor: null })
    await fetchQueue({})
    expect(String(f.mock.calls[0]![0])).toMatch(/\/moderation\/queue$/)
  })
  it('403 do papel é propagado (guarda real = servidor)', async () => {
    mockFetch(403, { error: 'forbidden' })
    await expect(fetchQueue({})).rejects.toMatchObject({ status: 403 })
  })
  it('fetchCaseDetail: 403 conflict-of-interest preservado no code', async () => {
    mockFetch(403, { error: 'conflict-of-interest' })
    await expect(fetchCaseDetail(5)).rejects.toMatchObject({ status: 403, code: 'conflict-of-interest' })
  })
  it('fetchMine devolve items', async () => {
    mockFetch(200, { items: [{ case_id: 1, my_decision: 'removido', diverged: true }] })
    expect((await fetchMine()).items[0]).toMatchObject({ case_id: 1, diverged: true })
  })
})

describe('decideCase (parecer)', () => {
  it('POST /moderation/:id/decide com decision+note+coc_item', async () => {
    const f = mockFetch(200, { ok: true, status: 'aguardando_segundo_parecer' })
    const r = await decideCase(7, { decision: 'removido', note: 'n'.repeat(20), cocItem: '2.doutrina' })
    expect(r.status).toBe('aguardando_segundo_parecer')
    const [url, init] = f.mock.calls[0]!
    expect(String(url)).toMatch(/\/moderation\/7\/decide$/)
    expect(JSON.parse(init.body)).toEqual({ decision: 'removido', note: 'n'.repeat(20), coc_item: '2.doutrina' })
  })
  it.each([[403, 'conflict-of-interest'], [409, 'already-opined'], [422, 'note-too-short']])('HTTP %i %s → erro', async (s, c) => {
    mockFetch(s, { error: c })
    await expect(decideCase(1, { decision: 'mantido', note: 'x', cocItem: '1.6' })).rejects.toMatchObject({ status: s, code: c })
  })
})

describe('strikes e recurso', () => {
  it('fetchMyStrikes devolve items + block', async () => {
    mockFetch(200, { items: [{ id: 1, level: 2 }], block: { blocked: true, until: '2026-12-25T00:00:00Z', level: 2 } })
    const r = await fetchMyStrikes()
    expect(r.block.blocked).toBe(true)
    expect(r.items).toHaveLength(1)
  })
  it('appealStrike POST /strikes/:id/appeal {text}', async () => {
    const f = mockFetch(200, { ok: true, id: 3 })
    await appealStrike(4, 't'.repeat(20))
    expect(String(f.mock.calls[0]![0])).toMatch(/\/strikes\/4\/appeal$/)
    expect(JSON.parse(f.mock.calls[0]![1].body)).toEqual({ text: 't'.repeat(20) })
  })
  it('recurso 429 → erro (limite 3/dia)', async () => {
    mockFetch(429, { error: 'appeal-rate-limit' })
    await expect(appealStrike(4, 't'.repeat(20))).rejects.toMatchObject({ status: 429, code: 'appeal-rate-limit' })
  })
})

describe('governança (admin)', () => {
  it('fetchOverview GET /governance/overview', async () => {
    const f = mockFetch(200, { seats: { total: 12, occupied: 1, vacant: 11 }, gms: [], alerts: [] })
    expect((await fetchOverview()).seats.total).toBe(12)
    expect(String(f.mock.calls[0]![0])).toMatch(/\/governance\/overview$/)
  })
  it('operateRole POST /governance/roles {email,role:gm,action,reason}', async () => {
    const f = mockFetch(200, { ok: true, changed: true })
    await operateRole({ email: 'a@b.c', action: 'grant', reason: 'motivo valido' })
    expect(JSON.parse(f.mock.calls[0]![1].body)).toEqual({ email: 'a@b.c', role: 'gm', action: 'grant', reason: 'motivo valido' })
  })
  it('13º GM → 409 seat-limit NÃO vira sucesso', async () => {
    mockFetch(409, { error: 'seat-limit' })
    await expect(operateRole({ email: 'a@b.c', action: 'grant', reason: 'motivo valido' })).rejects.toMatchObject({ status: 409, code: 'seat-limit' })
  })
})

// @vitest-environment jsdom
/**
 * F5 F5-5 — Governança (admin): 12 cadeiras, carga, conceder/pausar/revogar/
 * renovar com motivo, alertas, transparência. Erro de API nunca vira sucesso.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const m = vi.hoisted(() => ({ fetchOverview: vi.fn(), operateRole: vi.fn(), fetchTransparency: vi.fn() }))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${Object.values(p).join(' ')}` : k),
    locale: { value: 'pt-BR' },
  }),
}))
vi.mock('../../services/moderation-api', async (orig) => {
  const real = await orig<typeof import('../../services/moderation-api')>()
  return { ...real, fetchOverview: m.fetchOverview, operateRole: m.operateRole, fetchTransparency: m.fetchTransparency }
})
vi.mock('vue-router', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }))

import GovernanceView from '../GovernanceView.vue'
import { ModerationApiError } from '../../services/moderation-api'

const overview = {
  seats: { total: 12, occupied: 2, vacant: 10 },
  gms: [
    { user_id: 1, display_name: 'Ana', status: 'active', term_end: '2027-12-01', granted_via: 'nomination', decided: 5, overdue: 0, avg_hours: null, divergence_rate: 0.2 },
    { user_id: 2, display_name: 'Beto', status: 'paused', term_end: null, granted_via: 'seed', decided: 0, overdue: 1, avg_hours: null, divergence_rate: null },
  ],
  alerts: [
    { code: 'board_below_minimum', detail: { active: 2, minimum: 7 } },
    { code: 'queue_overdue', detail: { overdue: 3 } },
  ],
}

async function open() {
  const w = mount(GovernanceView, { attachTo: document.body })
  await flushPromises()
  return w
}

beforeEach(() => {
  vi.clearAllMocks()
  document.body.innerHTML = ''
  m.fetchOverview.mockResolvedValue(overview)
  m.fetchTransparency.mockResolvedValue({ month: '2026-12', reports_total: 9, kept: 4, removed: 3, appeals: 1 })
})

describe('12 cadeiras e carga', () => {
  it('renderiza 12 cadeiras: ocupadas com nome/status/carga e vagas rotuladas', async () => {
    const w = await open()
    const seats = w.findAll('[data-testid^="seat-"]')
    expect(seats).toHaveLength(12)
    expect(w.find('[data-testid="seat-0"]').text()).toContain('Ana')
    expect(w.find('[data-testid="seat-0"]').text()).toContain('5')
    expect(w.find('[data-testid="seat-1"]').text()).toContain('moderation.governance.status.paused')
    expect(w.find('[data-testid="seat-2"]').text()).toContain('moderation.governance.vacant')
  })
  it('taxa de divergência exibida em % e "—" quando sem dados', async () => {
    const w = await open()
    expect(w.find('[data-testid="seat-0"]').text()).toContain('20%')
    expect(w.find('[data-testid="seat-1"]').text()).toContain('—')
  })
  it('alertas listados por código, com texto (não só cor)', async () => {
    const w = await open()
    const a = w.find('[data-testid="gov-alerts"]')
    expect(a.text()).toContain('moderation.governance.alert.board_below_minimum')
    expect(a.text()).toContain('moderation.governance.alert.queue_overdue')
  })
})

describe('transparência (agregado público)', () => {
  it('exibe números do mês sem identificar reportantes', async () => {
    const w = await open()
    const t = w.find('[data-testid="gov-transparency"]')
    expect(t.text()).toContain('9')
    expect(t.text()).toContain('2026-12')
  })
  it('falha da transparência não derruba a tela (degrada com aviso)', async () => {
    m.fetchTransparency.mockRejectedValue(new ModerationApiError(500, 'http-500'))
    const w = await open()
    expect(w.find('[data-testid="gov-transparency-error"]').exists()).toBe(true)
    expect(w.find('[data-testid="seat-0"]').exists()).toBe(true)
  })
})

describe('conceder/pausar/revogar/renovar exigem motivo', () => {
  async function pick(w: Awaited<ReturnType<typeof open>>, action: string) {
    await w.find('[data-testid="gov-email"]').setValue('novo@gm.org')
    await w.find(`[data-testid="gov-action-${action}"]`).setValue(true)
  }
  it('motivo < 10 chars mantém desabilitado', async () => {
    const w = await open()
    await pick(w, 'grant')
    await w.find('[data-testid="gov-reason"]').setValue('curto')
    expect(w.find('[data-testid="gov-submit"]').attributes('disabled')).toBeDefined()
  })
  it('e-mail inválido mantém desabilitado', async () => {
    const w = await open()
    await w.find('[data-testid="gov-email"]').setValue('sem-arroba')
    await w.find('[data-testid="gov-action-grant"]').setValue(true)
    await w.find('[data-testid="gov-reason"]').setValue('motivo suficiente')
    expect(w.find('[data-testid="gov-submit"]').attributes('disabled')).toBeDefined()
  })
  it.each(['grant', 'pause', 'revoke', 'renew'])('%s envia {email, action, reason} e recarrega', async (action) => {
    m.operateRole.mockResolvedValue({ ok: true, changed: true })
    const w = await open()
    await pick(w, action)
    await w.find('[data-testid="gov-reason"]').setValue('motivo suficiente')
    await w.find('[data-testid="gov-submit"]').trigger('click')
    await flushPromises()
    expect(m.operateRole).toHaveBeenCalledWith({ email: 'novo@gm.org', action, reason: 'motivo suficiente' })
    expect(m.fetchOverview).toHaveBeenCalledTimes(2)
    expect(w.find('[data-testid="gov-ok"]').exists()).toBe(true)
  })
  it.each([
    [409, 'seat-limit', 'moderation.error.seat-limit'],
    [404, 'user-not-found', 'moderation.error.user-not-found'],
    [403, 'forbidden', 'moderation.error.forbidden'],
  ])('erro %i %s NUNCA vira sucesso', async (s, c, key) => {
    m.operateRole.mockRejectedValue(new ModerationApiError(s, c))
    const w = await open()
    await pick(w, 'grant')
    await w.find('[data-testid="gov-reason"]').setValue('motivo suficiente')
    await w.find('[data-testid="gov-submit"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="gov-error"]').text()).toContain(key)
    expect(w.find('[data-testid="gov-ok"]').exists()).toBe(false)
    expect(m.fetchOverview).toHaveBeenCalledTimes(1)
  })
})

describe('acesso', () => {
  it('403 no overview (papel revogado) mostra acesso negado e nenhuma cadeira', async () => {
    m.fetchOverview.mockRejectedValue(new ModerationApiError(403, 'forbidden'))
    const w = await open()
    expect(w.find('[data-testid="gov-denied"]').exists()).toBe(true)
    expect(w.find('[data-testid="seat-0"]').exists()).toBe(false)
  })
  it('falha geral do overview mostra erro + retry, nunca 12 vagas falsas', async () => {
    m.fetchOverview.mockRejectedValue(new ModerationApiError(500, 'http-500'))
    const w = await open()
    expect(w.find('[data-testid="gov-error-load"]').exists()).toBe(true)
    expect(w.find('[data-testid="seat-0"]').exists()).toBe(false)
  })
})

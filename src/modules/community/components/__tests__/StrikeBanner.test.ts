// @vitest-environment jsdom
/**
 * F5 RF-4.5 / AC-9,10 — banner de transparência para o AUTOR: strikes
 * ativos, motivo, item do CoC e botão Recorrer; aviso de publicação suspensa
 * (prazo) sem apagar nada. Erro de API nunca vira sucesso.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const m = vi.hoisted(() => ({ fetchMyStrikes: vi.fn(), appealStrike: vi.fn(), suspension: null as null | { until: string | null; level: 2 | 3 } }))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${Object.values(p).join(' ')}` : k),
    locale: { value: 'pt-BR' },
  }),
}))
vi.mock('../../services/moderation-api', async (orig) => {
  const real = await orig<typeof import('../../services/moderation-api')>()
  return { ...real, fetchMyStrikes: m.fetchMyStrikes, appealStrike: m.appealStrike }
})
vi.mock('@modules/media/services/publish-suspension', () => ({
  getPublishSuspension: () => m.suspension,
}))

import StrikeBanner from '../StrikeBanner.vue'
import { ModerationApiError } from '../../services/moderation-api'

const strike = (o: Record<string, unknown> = {}) => ({
  id: 1, level: 1, reason: 'Conteúdo removido (item 2.doutrina). fere a doutrina', coc_item: '2.doutrina',
  status: 'active', created_at: '2026-12-10T00:00:00Z', expires_at: null, appeal_status: null, ...o,
})
async function open() {
  const w = mount(StrikeBanner, { attachTo: document.body })
  await flushPromises()
  return w
}

beforeEach(() => {
  vi.clearAllMocks()
  document.body.innerHTML = ''
  m.suspension = null
  m.fetchMyStrikes.mockResolvedValue({ items: [], block: { blocked: false } })
})

describe('visibilidade', () => {
  it('sem strikes e sem suspensão: não renderiza nada (sem ruído)', async () => {
    const w = await open()
    expect(w.find('[data-testid="strike-banner"]').exists()).toBe(false)
  })
  it('falha da API não derruba nem mostra banner falso', async () => {
    m.fetchMyStrikes.mockRejectedValue(new ModerationApiError(500, 'http-500'))
    const w = await open()
    expect(w.find('[data-testid="strike-banner"]').exists()).toBe(false)
  })
  it('strike revogado não aparece (só ativos/em recurso)', async () => {
    m.fetchMyStrikes.mockResolvedValue({ items: [strike({ id: 2, status: 'revoked' })], block: { blocked: false } })
    const w = await open()
    expect(w.find('[data-testid="strike-2"]').exists()).toBe(false)
  })
})

describe('transparência (RF-4.5)', () => {
  it('mostra nível, motivo, item do CoC e botão Recorrer', async () => {
    m.fetchMyStrikes.mockResolvedValue({ items: [strike()], block: { blocked: false } })
    const w = await open()
    const s = w.find('[data-testid="strike-1"]')
    expect(s.text()).toContain('moderation.strike.level 1')
    expect(s.text()).toContain('fere a doutrina')
    expect(s.text()).toContain('moderation.coc.2_doutrina')
    expect(w.find('[data-testid="strike-appeal-1"]').exists()).toBe(true)
  })
  it('motivo de usuário é texto (sem v-html)', async () => {
    m.fetchMyStrikes.mockResolvedValue({ items: [strike({ reason: '<i>x</i>' })], block: { blocked: false } })
    const w = await open()
    expect(w.find('[data-testid="strike-1"] i').exists()).toBe(false)
    expect(w.find('[data-testid="strike-1"]').text()).toContain('<i>x</i>')
  })
  it('em recurso: sem botão Recorrer, com rótulo "em análise"', async () => {
    m.fetchMyStrikes.mockResolvedValue({ items: [strike({ status: 'appealed', appeal_status: 'pending' })], block: { blocked: false } })
    const w = await open()
    expect(w.find('[data-testid="strike-appeal-1"]').exists()).toBe(false)
    expect(w.find('[data-testid="strike-1"]').text()).toContain('moderation.strike.underReview')
  })
})

describe('suspensão de publicar (AC-9)', () => {
  it('nível 2 com prazo: informa data e que NADA foi apagado', async () => {
    m.fetchMyStrikes.mockResolvedValue({ items: [strike({ level: 2 })], block: { blocked: true, level: 2, until: '2026-12-25T12:00:00.000Z' } })
    const w = await open()
    const b = w.find('[data-testid="strike-block"]')
    expect(b.text()).toContain('moderation.strike.suspendedUntil')
    expect(b.text()).toContain('moderation.strike.queueKept')
  })
  it('prazo é mostrado como DATA legível, nunca ISO cru (achado no Electron)', async () => {
    m.fetchMyStrikes.mockResolvedValue({ items: [strike({ level: 2 })], block: { blocked: true, level: 2, until: '2026-12-25T12:00:00.000Z' } })
    const w = await open()
    const txt = w.find('[data-testid="strike-block"]').text()
    expect(txt).not.toContain('2026-12-25T12:00:00')
    expect(txt).toMatch(/25/)
  })
  it('prazo inválido não vira "Invalid Date": cai no texto genérico sem data', async () => {
    m.fetchMyStrikes.mockResolvedValue({ items: [strike({ level: 2 })], block: { blocked: true, level: 2, until: 'lixo' } })
    const w = await open()
    expect(w.find('[data-testid="strike-block"]').text()).not.toContain('Invalid')
  })
  it('nível 3 (ban) sem prazo: mensagem própria, consumo continua', async () => {
    m.fetchMyStrikes.mockResolvedValue({ items: [strike({ level: 3 })], block: { blocked: true, level: 3, until: null } })
    const w = await open()
    expect(w.find('[data-testid="strike-block"]').text()).toContain('moderation.strike.banned')
  })
  it('aviso aparece mesmo sem rede se o outbox registrou a suspensão', async () => {
    m.suspension = { until: '2026-12-25T12:00:00.000Z', level: 2 }
    m.fetchMyStrikes.mockRejectedValue(new ModerationApiError(0, 'network'))
    const w = await open()
    expect(w.find('[data-testid="strike-block"]').exists()).toBe(true)
  })
})

describe('Recorrer', () => {
  async function toAppeal() {
    m.fetchMyStrikes.mockResolvedValue({ items: [strike()], block: { blocked: false } })
    const w = await open()
    await w.find('[data-testid="strike-appeal-1"]').trigger('click')
    return w
  }
  it('texto < 20 chars mantém envio desabilitado', async () => {
    const w = await toAppeal()
    await w.find('[data-testid="appeal-text"]').setValue('curto')
    expect(w.find('[data-testid="appeal-submit"]').attributes('disabled')).toBeDefined()
  })
  it('envia o texto e marca "em análise"', async () => {
    m.appealStrike.mockResolvedValue({ ok: true, id: 5 })
    const w = await toAppeal()
    await w.find('[data-testid="appeal-text"]').setValue('Peço revisão: o conteúdo respeita o Código.')
    await w.find('[data-testid="appeal-submit"]').trigger('click')
    await flushPromises()
    expect(m.appealStrike).toHaveBeenCalledWith(1, 'Peço revisão: o conteúdo respeita o Código.')
    expect(w.find('[data-testid="appeal-ok"]').exists()).toBe(true)
  })
  it.each([
    [429, 'appeal-rate-limit', 'moderation.error.appeal-rate-limit'],
    [409, 'already-decided', 'moderation.error.already-decided'],
    [404, 'not-found', 'moderation.error.not-found'],
    [422, 'text-too-short', 'moderation.error.text-too-short'],
  ])('erro %i %s NUNCA vira sucesso', async (s, c, key) => {
    m.appealStrike.mockRejectedValue(new ModerationApiError(s, c))
    const w = await toAppeal()
    await w.find('[data-testid="appeal-text"]').setValue('Peço revisão: o conteúdo respeita o Código.')
    await w.find('[data-testid="appeal-submit"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="appeal-error"]').text()).toContain(key)
    expect(w.find('[data-testid="appeal-ok"]').exists()).toBe(false)
  })
})

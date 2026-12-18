// @vitest-environment jsdom
/**
 * F5 RF-1.5 — Reportar na Comunidade: o botão de bandeira do cartão abre o
 * ContentReportDialog (categoria leve/grave + CoC) e reporta via API nova
 * (`target_type: collection`). Falha NUNCA vira "sucesso" e o cartão só some
 * da lista se o servidor de fato ocultou (recarga). Sem sessão → aviso.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  reportContent: vi.fn(),
  push: vi.fn(),
  session: vi.fn(() => ({ token: 'tok', user: { id_user: 4 } })),
}))

vi.mock('@shared/composables/useMinimizablePage', () => ({
  useMinimizablePage: () => ({ minimize: vi.fn(), prepare: vi.fn(), takeRestoredState: () => null }),
}))
vi.mock('../../services/notifications', () => ({ getNotifications: vi.fn(async () => []), markAllRead: vi.fn() }))
vi.mock('../../services/community-catalog', () => ({
  listCommunityCollectionsPage: mocks.list,
  saveCommunityCopy: vi.fn(),
  sortByRecentFirst: (x: unknown[]) => x,
}))
vi.mock('../../services/weekly-tasks', () => ({ getWeeklyTasks: vi.fn(async () => null), completeWeeklyTask: vi.fn() }))
vi.mock('../../services/ranking', () => ({
  getRanking: vi.fn(async () => ({ data: [] })),
  registerUse: vi.fn(),
  reportCollection: vi.fn(async () => true),
}))
vi.mock('../../services/seasonal-event', () => ({ getSeasonalEvent: vi.fn(async () => null) }))
vi.mock('../../services/moderation-api', async (orig) => {
  const real = await orig<typeof import('../../services/moderation-api')>()
  return { ...real, reportContent: mocks.reportContent, fetchMyStrikes: vi.fn(async () => ({ items: [], block: { blocked: false } })) }
})
vi.mock('@modules/media/services/auth-client', () => ({
  getAuthSession: mocks.session,
  authTokenAsync: async () => mocks.session()?.token ?? null,
}))
vi.mock('@modules/auth/services/firebase-client', () => ({ getAuthReadiness: vi.fn(async () => null) }))
vi.mock('@design-system/index', () => ({
  GlassCard: { name: 'GlassCard', template: '<div class="glass-card-mock"><slot /></div>' },
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: mocks.push, back: vi.fn() }), useRoute: () => ({ name: 'community' }) }))
vi.mock('@modules/media/services/custom-catalog', () => ({
  toCustomCollectionId: (id: number) => id + 2_000_000,
  updateCustomCollection: vi.fn(),
  deleteCustomCollection: vi.fn(),
}))
vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (k: string) => k, locale: { value: 'pt-BR' } }),
  createI18n: () => ({ global: { locale: 'pt-BR', t: (k: string) => k } }),
}))

import CommunityView from '../CommunityView.vue'
import { ModerationApiError } from '../../services/moderation-api'

const page = (items: unknown[]) => ({ items, page: 1, lastPage: 1, total: items.length })
const col = { id: 9, name: 'Coletânea X', authorName: 'Ana', ownerId: 77, musicsCount: 3, visibility: 'public', coverUrl: null }

beforeEach(() => {
  vi.clearAllMocks()
  document.body.innerHTML = ''
  Element.prototype.scrollTo = (() => {}) as never
  setActivePinia(createPinia())
  mocks.session.mockReturnValue({ token: 'tok', user: { id_user: 4 } })
  mocks.list.mockResolvedValue(page([col]))
})

async function mountView() {
  const w = mount(CommunityView, { attachTo: document.body })
  await flushPromises()
  await flushPromises()
  return w
}
const q = <T extends Element>(s: string) => document.body.querySelector(s) as T | null

describe('Comunidade → Reportar (F5)', () => {
  it('a bandeira do cartão abre o ContentReportDialog (categorias, não o textarea legado)', async () => {
    const w = await mountView()
    await w.find('.community-view__report-btn[aria-label="ranking.report"]').trigger('click')
    await flushPromises()
    expect(q('[data-testid="report-dialog"]')).not.toBeNull()
    expect(q('[data-testid="report-cat-doutrina"]')).not.toBeNull()
    expect(q('.report-dialog')).toBeNull()
  })
  it('envia target_type=collection com o id do cartão e a categoria escolhida', async () => {
    mocks.reportContent.mockResolvedValue({ ok: true })
    const w = await mountView()
    await w.find('.community-view__report-btn[aria-label="ranking.report"]').trigger('click')
    await flushPromises()
    const r = q<HTMLInputElement>('[data-testid="report-cat-copyright"]')!
    r.checked = true
    r.dispatchEvent(new Event('change', { bubbles: true }))
    await flushPromises()
    q<HTMLButtonElement>('[data-testid="report-submit"]')!.click()
    await flushPromises()
    expect(mocks.reportContent).toHaveBeenCalledWith({ targetType: 'collection', targetId: 9, category: 'copyright' })
  })
  it('sucesso: fecha o dialog, recarrega a lista (servidor decide se oculta) e avisa', async () => {
    mocks.reportContent.mockResolvedValue({ ok: true })
    const w = await mountView()
    await w.find('.community-view__report-btn[aria-label="ranking.report"]').trigger('click')
    await flushPromises()
    const r = q<HTMLInputElement>('[data-testid="report-cat-spam"]')!
    r.checked = true
    r.dispatchEvent(new Event('change', { bubbles: true }))
    await flushPromises()
    q<HTMLButtonElement>('[data-testid="report-submit"]')!.click()
    await flushPromises()
    expect(q('[data-testid="report-dialog"]')).toBeNull()
    expect(mocks.list).toHaveBeenCalledTimes(2)
    expect(w.find('[data-testid="community-owner-toast"]').exists() || w.text().includes('moderation.report.sent')).toBe(true)
  })
  it('erro (ex.: conta nova) mantém o dialog aberto com a mensagem e NÃO recarrega', async () => {
    mocks.reportContent.mockRejectedValue(new ModerationApiError(403, 'account-too-new'))
    const w = await mountView()
    await w.find('.community-view__report-btn[aria-label="ranking.report"]').trigger('click')
    await flushPromises()
    const r = q<HTMLInputElement>('[data-testid="report-cat-spam"]')!
    r.checked = true
    r.dispatchEvent(new Event('change', { bubbles: true }))
    await flushPromises()
    q<HTMLButtonElement>('[data-testid="report-submit"]')!.click()
    await flushPromises()
    expect(q('[data-testid="report-dialog"]')).not.toBeNull()
    expect(q('[data-testid="report-error"]')!.textContent).toContain('moderation.error.account-too-new')
    expect(mocks.list).toHaveBeenCalledTimes(1)
  })
  it('regressão: dono NÃO vê a bandeira do próprio cartão', async () => {
    mocks.list.mockResolvedValue(page([{ ...col, ownerId: 4 }]))
    const w = await mountView()
    expect(w.find('.community-view__report-btn[aria-label="ranking.report"]').exists()).toBe(false)
  })
})

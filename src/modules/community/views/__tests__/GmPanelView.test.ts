// @vitest-environment jsdom
/**
 * F5 F5-2 / AC-4,5,6,12 — Painel do GM no app: fila por prioridade, SLA,
 * detalhe, parecer (note≥20 + item do CoC), 2º parecer, impedimento,
 * "Meus pareceres". Reportante só existe aqui (RF-2.2). Teclado completo.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const m = vi.hoisted(() => ({
  fetchQueue: vi.fn(),
  fetchCaseDetail: vi.fn(),
  fetchMine: vi.fn(),
  decideCase: vi.fn(),
  hasRole: vi.fn((_r: string) => true),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${Object.values(p).join(' ')}` : k), locale: { value: 'pt-BR' } }),
}))
vi.mock('../../services/moderation-api', async (orig) => {
  const real = await orig<typeof import('../../services/moderation-api')>()
  return { ...real, fetchQueue: m.fetchQueue, fetchCaseDetail: m.fetchCaseDetail, fetchMine: m.fetchMine, decideCase: m.decideCase }
})
vi.mock('@modules/media/services/auth-client', () => ({
  hasCommunityRole: m.hasRole,
  refreshRoles: vi.fn(async () => undefined),
  getAuthSession: () => ({ token: 't', user: { id_user: 1 } }),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }))

import GmPanelView from '../GmPanelView.vue'
import { ModerationApiError } from '../../services/moderation-api'

const iso = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString()

const queue = {
  items: [
    { id: 11, target_type: 'collection', target_id: 5, priority: 'grave', status: 'open', hidden: true, opened_at: iso(9), due_at: iso(2), overdue: true, reports_count: 1 },
    { id: 12, target_type: 'music', target_id: 6, priority: 'tres', status: 'aguardando_segundo_parecer', hidden: true, opened_at: iso(2), due_at: iso(-5), overdue: false, reports_count: 3 },
    { id: 13, target_type: 'edit', target_id: 7, priority: 'leve', status: 'escalado_admin', hidden: false, opened_at: iso(1), due_at: iso(-6), overdue: false, reports_count: 1 },
  ],
  count: 3,
  oldest_age_days: 9,
  next_cursor: null,
}
const detail = {
  id: 11,
  target: { type: 'collection', id: 5, preview: { name: 'Coletânea X', description: 'desc' } },
  priority: 'grave', status: 'open', hidden: true, opened_at: iso(9), due_at: iso(2),
  reports: [{ reporter_id: 42, category: 'doutrina', reason: 'fere a doutrina', status: 'open', created_at: iso(9) }],
  opinions: [],
  author_history: { user_id: 8, strikes: 1, removed_items: 2 },
  suggested_coc_item: '2.doutrina',
}

async function open() {
  const w = mount(GmPanelView, { attachTo: document.body })
  await flushPromises()
  return w
}

beforeEach(() => {
  vi.clearAllMocks()
  document.body.innerHTML = ''
  m.hasRole.mockReturnValue(true)
  m.fetchQueue.mockResolvedValue(queue)
  m.fetchCaseDetail.mockResolvedValue(detail)
  m.fetchMine.mockResolvedValue({ items: [] })
})

describe('fila', () => {
  it('lista por prioridade na ordem do servidor, com rótulo (não só cor) e contador aria-live', async () => {
    const w = await open()
    const rows = w.findAll('[data-testid^="gm-case-"]')
    expect(rows.map((r) => r.attributes('data-testid'))).toEqual(['gm-case-11', 'gm-case-12', 'gm-case-13'])
    expect(rows[0]!.text()).toContain('moderation.gm.priority.grave')
    expect(w.find('[data-testid="gm-count"]').attributes('aria-live')).toBe('polite')
    expect(w.find('[data-testid="gm-count"]').text()).toContain('3')
  })
  it('SLA: vencido (>7 dias) destacado com rótulo textual; idade do mais antigo exibida', async () => {
    const w = await open()
    expect(w.find('[data-testid="gm-case-11"]').text()).toContain('moderation.gm.overdue')
    expect(w.find('[data-testid="gm-case-12"]').text()).not.toContain('moderation.gm.overdue')
    expect(w.find('[data-testid="gm-oldest"]').text()).toContain('9')
  })
  it('estados do caso visíveis: aguardando 2º parecer e escalado ao admin', async () => {
    const w = await open()
    expect(w.find('[data-testid="gm-case-12"]').text()).toContain('moderation.gm.status.aguardando_segundo_parecer')
    expect(w.find('[data-testid="gm-case-13"]').text()).toContain('moderation.gm.status.escalado_admin')
  })
  it('fila vazia mostra estado vazio', async () => {
    m.fetchQueue.mockResolvedValue({ items: [], count: 0, oldest_age_days: 0, next_cursor: null })
    const w = await open()
    expect(w.find('[data-testid="gm-empty"]').exists()).toBe(true)
  })
  it('falha da API NUNCA vira fila vazia/sucesso: mostra erro e retry', async () => {
    m.fetchQueue.mockRejectedValue(new ModerationApiError(500, 'http-500'))
    const w = await open()
    expect(w.find('[data-testid="gm-error"]').exists()).toBe(true)
    expect(w.find('[data-testid="gm-empty"]').exists()).toBe(false)
    expect(w.find('[data-testid="gm-retry"]').exists()).toBe(true)
  })
  it('403 na fila (papel revogado) mostra acesso negado, sem lista', async () => {
    m.fetchQueue.mockRejectedValue(new ModerationApiError(403, 'forbidden'))
    const w = await open()
    expect(w.find('[data-testid="gm-denied"]').exists()).toBe(true)
    expect(w.find('[data-testid="gm-case-11"]').exists()).toBe(false)
  })
  it('filtros repassam tipo e categoria ao servidor', async () => {
    const w = await open()
    await w.find('[data-testid="gm-filter-type"]').setValue('music')
    await w.find('[data-testid="gm-filter-category"]').setValue('copyright')
    await flushPromises()
    expect(m.fetchQueue).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'music', category: 'copyright' }))
  })
  it('Carregar mais usa o cursor e acrescenta itens', async () => {
    m.fetchQueue.mockResolvedValueOnce({ ...queue, next_cursor: 'cur1' }).mockResolvedValueOnce({
      items: [{ ...queue.items[0], id: 99 }], count: 4, oldest_age_days: 9, next_cursor: null,
    })
    const w = await open()
    await w.find('[data-testid="gm-more"]').trigger('click')
    await flushPromises()
    expect(m.fetchQueue).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'cur1' }))
    expect(w.find('[data-testid="gm-case-99"]').exists()).toBe(true)
    expect(w.find('[data-testid="gm-more"]').exists()).toBe(false)
  })
})

describe('teclado (AC-13)', () => {
  it('↓/↑ movem o foco entre itens e Enter abre o detalhe', async () => {
    const w = await open()
    const list = w.find('[data-testid="gm-list"]')
    await list.trigger('keydown', { key: 'ArrowDown' })
    expect(w.find('[data-testid="gm-case-12"]').attributes('aria-selected')).toBe('true')
    await list.trigger('keydown', { key: 'ArrowUp' })
    expect(w.find('[data-testid="gm-case-11"]').attributes('aria-selected')).toBe('true')
    await list.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(m.fetchCaseDetail).toHaveBeenCalledWith(11)
  })
  it('aria-activedescendant aponta para o item selecionado (leitor de tela anuncia; achado no Electron)', async () => {
    const w = await open()
    const list = w.find('[data-testid="gm-list"]')
    const id0 = list.attributes('aria-activedescendant')
    expect(id0).toBeTruthy()
    expect(w.find('[data-testid="gm-case-11"]').attributes('id')).toBe(id0)
    await list.trigger('keydown', { key: 'ArrowDown' })
    expect(list.attributes('aria-activedescendant')).toBe(w.find('[data-testid="gm-case-12"]').attributes('id'))
  })
  it('abas: ←/→ movem entre abas (padrão tablist), Home/End vão às pontas; só a ativa tem tabindex 0', async () => {
    const w = await open()
    const reports = w.find('[data-testid="gm-tab-reports"]')
    const mine = w.find('[data-testid="gm-tab-mine"]')
    expect(reports.attributes('tabindex')).toBe('0')
    expect(mine.attributes('tabindex')).toBe('-1')
    await reports.trigger('keydown', { key: 'ArrowRight' })
    await flushPromises()
    expect(mine.attributes('aria-selected')).toBe('true')
    expect(mine.attributes('tabindex')).toBe('0')
    await mine.trigger('keydown', { key: 'ArrowRight' }) // circular
    await flushPromises()
    expect(reports.attributes('aria-selected')).toBe('true')
    await reports.trigger('keydown', { key: 'End' })
    await flushPromises()
    expect(mine.attributes('aria-selected')).toBe('true')
    await mine.trigger('keydown', { key: 'Home' })
    await flushPromises()
    expect(reports.attributes('aria-selected')).toBe('true')
  })
  it('lista é listbox com itens option (a11y)', async () => {
    const w = await open()
    expect(w.find('[data-testid="gm-list"]').attributes('role')).toBe('listbox')
    expect(w.find('[data-testid="gm-case-11"]').attributes('role')).toBe('option')
  })
})

describe('detalhe', () => {
  async function openDetail() {
    const w = await open()
    await w.find('[data-testid="gm-case-11"]').trigger('click')
    await flushPromises()
    return w
  }
  it('mostra conteúdo, reports (com categoria/motivo), histórico do autor e item do CoC sugerido', async () => {
    const w = await openDetail()
    const d = w.find('[data-testid="gm-detail"]')
    expect(d.text()).toContain('Coletânea X')
    expect(d.text()).toContain('fere a doutrina')
    expect(d.text()).toContain('moderation.category.doutrina')
    expect(w.find('[data-testid="gm-author-history"]').text()).toMatch(/1.*2|2.*1/)
    expect((w.find('[data-testid="gm-coc-item"]').element as HTMLSelectElement).value).toBe('2.doutrina')
  })
  it('reportante é exibido SÓ no painel (RF-2.2) — id do reportante aparece no detalhe', async () => {
    const w = await openDetail()
    expect(w.find('[data-testid="gm-reporter-0"]').exists()).toBe(true)
  })
  it('texto de usuário é escapado (sem v-html): <b> vira texto', async () => {
    m.fetchCaseDetail.mockResolvedValue({ ...detail, reports: [{ ...detail.reports[0], reason: '<b>x</b>' }] })
    const w = await openDetail()
    expect(w.find('[data-testid="gm-detail"] b').exists()).toBe(false)
    expect(w.find('[data-testid="gm-detail"]').text()).toContain('<b>x</b>')
  })
  it('403 conflict-of-interest: mensagem + SEM botão de decidir (RF-2.5, AC-6)', async () => {
    m.fetchCaseDetail.mockRejectedValue(new ModerationApiError(403, 'conflict-of-interest'))
    const w = await openDetail()
    expect(w.find('[data-testid="gm-conflict"]').exists()).toBe(true)
    expect(w.find('[data-testid="gm-decide-submit"]').exists()).toBe(false)
    expect(w.find('[data-testid="gm-reporter-0"]').exists()).toBe(false)
  })
})

describe('parecer (AC-4/5)', () => {
  async function openDetail() {
    const w = await open()
    await w.find('[data-testid="gm-case-11"]').trigger('click')
    await flushPromises()
    return w
  }
  it('justificativa < 20 chars mantém o envio desabilitado', async () => {
    const w = await openDetail()
    await w.find('[data-testid="gm-note"]').setValue('curta')
    expect(w.find('[data-testid="gm-decide-submit"]').attributes('disabled')).toBeDefined()
  })
  it('envia decision + note + coc_item e recarrega a fila', async () => {
    m.decideCase.mockResolvedValue({ ok: true, status: 'removido' })
    const w = await openDetail()
    await w.find('[data-testid="gm-decision-removido"]').setValue(true)
    await w.find('[data-testid="gm-note"]').setValue('Conteúdo fere o item 2 do Código de Conduta.')
    await w.find('[data-testid="gm-decide-submit"]').trigger('click')
    await flushPromises()
    expect(m.decideCase).toHaveBeenCalledWith(11, {
      decision: 'removido',
      note: 'Conteúdo fere o item 2 do Código de Conduta.',
      cocItem: '2.doutrina',
    })
    expect(m.fetchQueue).toHaveBeenCalledTimes(2)
  })
  it('1º parecer de remoção grave → informa "aguardando 2º parecer" (continua oculto)', async () => {
    m.decideCase.mockResolvedValue({ ok: true, status: 'aguardando_segundo_parecer' })
    const w = await openDetail()
    await w.find('[data-testid="gm-decision-removido"]').setValue(true)
    await w.find('[data-testid="gm-note"]').setValue('Conteúdo fere o item 2 do Código de Conduta.')
    await w.find('[data-testid="gm-decide-submit"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="gm-result"]').text()).toContain('moderation.gm.result.aguardando_segundo_parecer')
  })
  it.each([
    [403, 'conflict-of-interest', 'moderation.error.conflict-of-interest'],
    [409, 'already-opined', 'moderation.error.already-opined'],
    [422, 'note-too-short', 'moderation.error.note-too-short'],
  ])('erro %i %s NUNCA vira sucesso: mensagem mapeada e nada de "result"', async (s, c, key) => {
    m.decideCase.mockRejectedValue(new ModerationApiError(s, c))
    const w = await openDetail()
    await w.find('[data-testid="gm-decision-mantido"]').setValue(true)
    await w.find('[data-testid="gm-note"]').setValue('Justificativa com mais de vinte caracteres.')
    await w.find('[data-testid="gm-decide-submit"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="gm-decide-error"]').text()).toContain(key)
    expect(w.find('[data-testid="gm-result"]').exists()).toBe(false)
  })
  it('item do CoC só aceita a lista fechada', async () => {
    const w = await openDetail()
    const opts = w.findAll('[data-testid="gm-coc-item"] option').map((o) => (o.element as HTMLOptionElement).value)
    expect(opts).toEqual(['1.1', '1.2', '1.3', '1.4', '1.5', '1.6', '2.doutrina', '2.improprio', '2.copyright', '2.spam', '2.conduta'])
  })
})

describe('Meus pareceres (RF-2.7)', () => {
  it('lista histórico próprio e marca divergência com a decisão final', async () => {
    m.fetchMine.mockResolvedValue({
      items: [{ case_id: 3, my_decision: 'removido', final_status: 'mantido', coc_item: '2.spam', note: 'n', created_at: iso(1), target_type: 'music', target_id: 9, diverged: true }],
    })
    const w = await open()
    await w.find('[data-testid="gm-tab-mine"]').trigger('click')
    await flushPromises()
    const row = w.find('[data-testid="gm-mine-3"]')
    expect(row.text()).toContain('moderation.gm.diverged')
    expect(row.text()).toContain('moderation.gm.status.mantido')
  })
})

describe('contêiner de abas (uma entrada: Reports | Correções)', () => {
  it('sem conteúdo no slot "corrections" NÃO mostra aba Correções (sem aba vazia)', async () => {
    const w = await open()
    expect(w.find('[data-testid="gm-tab-corrections"]').exists()).toBe(false)
    expect(w.find('[data-testid="gm-tab-reports"]').exists()).toBe(true)
  })
  it('com slot "corrections" (fatia do Editor) aparece a aba e renderiza o slot', async () => {
    const w = mount(GmPanelView, { attachTo: document.body, slots: { corrections: '<p data-testid="slot-c">fila de correções</p>' } })
    await flushPromises()
    await w.find('[data-testid="gm-tab-corrections"]').trigger('click')
    expect(w.find('[data-testid="slot-c"]').exists()).toBe(true)
  })
})

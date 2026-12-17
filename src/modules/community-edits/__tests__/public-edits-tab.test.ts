import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (k: string, p?: Record<string, unknown>) => (p ? `${k}|${JSON.stringify(p)}` : k), locale: { value: 'pt-BR' } }),
}))

const api = vi.hoisted(() => ({ listPublicEdits: vi.fn(), getPublicEdit: vi.fn() }))
vi.mock('../services/edits-api', () => api)

import PublicEditsTab from '../components/PublicEditsTab.vue'

const item = (id: number, over: Record<string, unknown> = {}) => ({
  id, musicId: 100 + id, displayName: `Autor ${id}`, createdAt: '2026-12-10T10:00:00Z', changedStanzas: 2, stale: false, ...over,
})
const names = (id: number) => `Música ${id}`
const mk = () => mount(PublicEditsTab, { props: { resolveName: names }, attachTo: document.body })

beforeEach(() => {
  document.body.innerHTML = ''
  vi.clearAllMocks()
  api.listPublicEdits.mockResolvedValue({ edits: [item(1), item(2)], nextCursor: null })
  api.getPublicEdit.mockResolvedValue({
    id: 1, musicId: 101, displayName: 'Autor 1', createdAt: '2026-12-10T10:00:00Z', status: 'published', stale: false,
    official: [{ lyric: 'a', time: 1 }, { lyric: 'b', time: 5 }],
    proposed: [{ lyric: 'a', time: 1 }, { lyric: 'b2', time: 5.5 }],
  })
})

describe('PublicEditsTab (RF-8)', () => {
  it('lista published por música: nome, autor (apelido), nº de estrofes alteradas', async () => {
    const w = mk()
    await flushPromises()
    const row = w.find('[data-testid="public-edit-1"]')
    expect(row.text()).toContain('Música 101')
    expect(row.text()).toContain('Autor 1')
    expect(row.text()).toContain('"n":2')
  })

  it('SOMENTE LEITURA: nenhum botão de aplicar/aprovar/rejeitar para terceiros', async () => {
    const w = mk()
    await flushPromises()
    expect(w.find('[data-testid^="public-apply"]').exists()).toBe(false)
    expect(w.text()).not.toContain('gm.approve')
    expect(w.find('[data-testid="public-readonly-note"]').exists()).toBe(true)
  })

  it('Ver diferenças abre o diff do detalhe e NÃO aplica nada no catálogo local', async () => {
    const w = mk()
    await flushPromises()
    await w.find('[data-testid="public-edit-1-diff"]').trigger('click')
    await flushPromises()
    expect(api.getPublicEdit).toHaveBeenCalledWith(1)
    expect(document.querySelector('[data-testid="lyric-edit-diff"]')).not.toBeNull()
    expect(window.localStorage.getItem('louvorja.local-edits.v1')).toBeNull()
  })

  it('vazio mostra mensagem; erro mostra mensagem acionável', async () => {
    api.listPublicEdits.mockResolvedValueOnce({ edits: [], nextCursor: null })
    let w = mk()
    await flushPromises()
    expect(w.find('[data-testid="public-empty"]').exists()).toBe(true)
    api.listPublicEdits.mockResolvedValueOnce({ edits: [], nextCursor: null, error: 'api error 500' })
    w = mk()
    await flushPromises()
    expect(w.find('[data-testid="public-error"]').exists()).toBe(true)
  })

  it('paginação por cursor: "Carregar mais" pede a próxima página e concatena', async () => {
    api.listPublicEdits.mockResolvedValueOnce({ edits: [item(1)], nextCursor: 'c1' }).mockResolvedValueOnce({ edits: [item(2)], nextCursor: null })
    const w = mk()
    await flushPromises()
    await w.find('[data-testid="public-more"]').trigger('click')
    await flushPromises()
    expect(api.listPublicEdits).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'c1' }))
    expect(w.findAll('[data-testid^="public-edit-"][data-testid$="-diff"]')).toHaveLength(2)
    expect(w.find('[data-testid="public-more"]').exists()).toBe(false)
  })

  it('desatualizada (stale) recebe selo', async () => {
    api.listPublicEdits.mockResolvedValueOnce({ edits: [item(1, { stale: true })], nextCursor: null })
    const w = mk()
    await flushPromises()
    expect(w.find('[data-testid="public-edit-1-stale"]').exists()).toBe(true)
  })
})

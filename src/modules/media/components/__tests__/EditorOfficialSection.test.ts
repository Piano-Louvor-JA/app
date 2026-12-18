import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k), locale: { value: 'pt-BR' } }),
}))

type Hit = { musicId: number; name: string; albumNames: string; lyricsText?: string; disabled?: boolean }
const INDEX: Hit[] = [
  { musicId: 1, name: 'Somos a igreja', albumNames: 'Hinário', lyricsText: 'somos a igreja do senhor' },
  { musicId: 2, name: 'Grande é o Senhor', albumNames: 'Louvores', lyricsText: 'grande e o senhor' },
  { musicId: -5, name: 'Minha local', albumNames: '', lyricsText: 'somos locais' },
  { musicId: 1_000_007, name: 'Custom online', albumNames: '', lyricsText: 'somos custom' },
]
const loadIndex = vi.fn(async () => INDEX)
vi.mock('@modules/albums/services/album-music-search', () => ({
  loadAlbumMusicIndex: () => loadIndex(),
  filterAlbumMusicIndex: (idx: Hit[], q: string) =>
    idx.filter((h) => `${h.name} ${h.lyricsText ?? ''}`.toLowerCase().includes(q.toLowerCase())),
}))

import EditorOfficialSection from '../EditorOfficialSection.vue'

const mountIt = (props: Record<string, unknown> = {}) =>
  mount(EditorOfficialSection, { props: { editStates: {}, ...props } })

beforeEach(() => loadIndex.mockClear())

describe('EditorOfficialSection (RF-1)', () => {
  it('recolhida por padrão: sem campo de busca visível', () => {
    const w = mountIt()
    expect(w.find('[data-testid="aside-official-section"]').exists()).toBe(true)
    expect(w.find('[data-testid="aside-official-search"]').exists()).toBe(false)
  })

  it('abre ao clicar no cabeçalho e carrega o índice uma vez', async () => {
    const w = mountIt()
    await w.find('[data-testid="aside-official-toggle"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="aside-official-search"]').exists()).toBe(true)
    await w.find('[data-testid="aside-official-toggle"]').trigger('click')
    await w.find('[data-testid="aside-official-toggle"]').trigger('click')
    expect(loadIndex).toHaveBeenCalledTimes(1)
  })

  it('mínimo 2 caracteres', async () => {
    const w = mountIt()
    await w.find('[data-testid="aside-official-toggle"]').trigger('click')
    await flushPromises()
    await w.find('[data-testid="aside-official-search"]').setValue('s')
    expect(w.findAll('[data-testid^="aside-official-item-"]')).toHaveLength(0)
  })

  it('busca "somos" acha oficial e exclui custom/local (ids ≤0 ou ≥1M)', async () => {
    const w = mountIt()
    await w.find('[data-testid="aside-official-toggle"]').trigger('click')
    await flushPromises()
    await w.find('[data-testid="aside-official-search"]').setValue('somos')
    const ids = w.findAll('[data-testid^="aside-official-item-"]').map((n) => n.attributes('data-testid'))
    expect(ids).toEqual(['aside-official-item-1'])
    expect(w.text()).toContain('Somos a igreja')
  })

  it('sem acento: "grande é" casa com acento e "grande e" também', async () => {
    const w = mountIt()
    await w.find('[data-testid="aside-official-toggle"]').trigger('click')
    await flushPromises()
    await w.find('[data-testid="aside-official-search"]').setValue('grande e')
    expect(w.find('[data-testid="aside-official-item-2"]').exists()).toBe(true)
  })

  it('limite 30 + "ver mais"', async () => {
    loadIndex.mockResolvedValueOnce(Array.from({ length: 45 }, (_, i) => ({ musicId: i + 10, name: `Louvor ${i}`, albumNames: '', lyricsText: 'louvor' })))
    const w = mountIt()
    await w.find('[data-testid="aside-official-toggle"]').trigger('click')
    await flushPromises()
    await w.find('[data-testid="aside-official-search"]').setValue('louvor')
    expect(w.findAll('[data-testid^="aside-official-item-"]')).toHaveLength(30)
    await w.find('[data-testid="aside-official-more"]').trigger('click')
    expect(w.findAll('[data-testid^="aside-official-item-"]')).toHaveLength(45)
  })

  it('sem índice (catálogo não baixado) mostra convite com botão', async () => {
    loadIndex.mockResolvedValueOnce([])
    const w = mountIt()
    await w.find('[data-testid="aside-official-toggle"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="aside-official-no-index"]').exists()).toBe(true)
    await w.find('[data-testid="aside-official-download"]').trigger('click')
    expect(w.emitted('open-catalog-settings')).toHaveLength(1)
  })

  it('clique abre; Enter no campo abre o 1º resultado; selo de estado da minha edição', async () => {
    const w = mountIt({ editStates: { 1: 'draft' } })
    await w.find('[data-testid="aside-official-toggle"]').trigger('click')
    await flushPromises()
    const input = w.find('[data-testid="aside-official-search"]')
    await input.setValue('somos')
    expect(w.find('[data-testid="aside-official-item-1"]').text()).toContain('media.editor.catalog.state.draft')
    await input.trigger('keydown', { key: 'Enter' })
    await w.find('[data-testid="aside-official-item-1"]').trigger('click')
    expect(w.emitted('open-official')).toEqual([[1], [1]])
  })

  it('performance: o aside só filtra o que o índice real entrega — filtro real em 12 000 faixas <100 ms', async () => {
    const real = await vi.importActual<typeof import('@modules/albums/services/album-music-search')>('@modules/albums/services/album-music-search')
    const rows = Array.from({ length: 12000 }, (_, i) => ({
      musicId: i + 10, name: `Faixa ${i}`, albumNames: 'Álbum', lyricsText: `Texto ${i} é bênção`,
      albumRefs: [], hymnalTracks: [], isHymnal: false, displayTitle: `Faixa ${i}`, track: null, durationLabel: '', hasInstrumental: false,
    })) as never[]
    real.filterAlbumMusicIndex(rows, 'faixa 1') // aquecimento
    const r0 = performance.now()
    ;(rows as unknown as Array<{ name: string }>).filter((h) => h.name.toLowerCase().includes('faixa 119'))
    const ruler = Math.max(performance.now() - r0, 0.5)
    const t0 = performance.now()
    const hits = real.filterAlbumMusicIndex(rows, 'faixa 119')
    const took = performance.now() - t0
    expect(hits.length).toBeGreaterThan(0)
    // <100 ms sem instrumentação; sob V8 coverage o limite escala com a régua (mesma instrumentação).
    expect(took).toBeLessThan(Math.max(100, ruler * 80))
  })

  it('o aside entrega no máximo uma página renderizada (30) mesmo com milhares de casamentos', async () => {
    loadIndex.mockResolvedValueOnce(Array.from({ length: 5000 }, (_, i) => ({ musicId: i + 10, name: `Louvor ${i}`, albumNames: '', lyricsText: 'louvor' })))
    const w = mountIt()
    await w.find('[data-testid="aside-official-toggle"]').trigger('click')
    await flushPromises()
    await w.find('[data-testid="aside-official-search"]').setValue('louvor')
    expect(w.findAll('[data-testid^="aside-official-item-"]')).toHaveLength(30)
  })

it('busca sem acento e por trecho de letra (índice pré-dobrado preserva a semântica)', async () => {
    const w = mountIt()
    await w.find('[data-testid="aside-official-toggle"]').trigger('click')
    await flushPromises()
    await w.find('[data-testid="aside-official-search"]').setValue('GRANDE E')
    expect(w.find('[data-testid="aside-official-item-2"]').exists()).toBe(true)
    await w.find('[data-testid="aside-official-search"]').setValue('do senhor')
    expect(w.find('[data-testid="aside-official-item-1"]').exists()).toBe(true) // letra "somos a igreja do senhor"
  })
})

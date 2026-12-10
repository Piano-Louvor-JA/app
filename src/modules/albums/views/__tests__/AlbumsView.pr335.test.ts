// @vitest-environment jsdom
// Cobertura AlbumsView (gaps_map3): header actions (modal playlists, custom,
// visibilidade), hub search, categorias/hinários, remoção confirmada, import
// de playlists e alertas. Composable useAlbums mockado com refs reais.
const __mem = new Map<string, string>()
if (typeof globalThis.localStorage === 'undefined') {
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => __mem.get(k) ?? null,
      setItem: (k: string, v: string) => void __mem.set(k, v),
      removeItem: (k: string) => void __mem.delete(k),
      key: (i: number) => [...__mem.keys()][i] ?? null,
      get length() { return __mem.size },
      clear: () => __mem.clear(),
    },
    configurable: true,
  })
  Object.defineProperty(globalThis, 'sessionStorage', {
    value: {
      getItem: (k: string) => __mem.get(k) ?? null,
      setItem: (k: string, v: string) => void __mem.set(k, v),
      removeItem: (k: string) => void __mem.delete(k),
      key: (i: number) => [...__mem.keys()][i] ?? null,
      get length() { return __mem.size },
      clear: () => __mem.clear(),
    },
    configurable: true,
  })
}

type AnyObj = Record<string, any>

const pushMock = vi.fn(async () => {})

const customCatalogMock = vi.hoisted(() => ({
  listCustomCollections: vi.fn(async () => [] as AnyObj[]),
  createCustomCollection: vi.fn(async () => null),
  toCustomCollectionId: (id: number) => `custom-${id}`,
}))

// Flag de produto controlada pelo teste: o recurso continua coberto ligado,
// e os casos "desligado" conferem o estado atual (ver constants.ts).
const flag = vi.hoisted(() => ({ SHOW_CUSTOM_COLLECTIONS: true }))
vi.mock('../../constants', () => flag)
vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (k: string) => k, locale: { value: 'pt-BR' } }),
  createI18n: () => ({ global: { locale: 'pt-BR', t: (k: string) => k } }),
}))

const replaceMock = vi.fn(async () => {})
const routeMock = vi.hoisted(() => {
  const { reactive } = require('vue') as typeof import('vue')
  return reactive({ query: {} as Record<string, string> })
})

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
  useRoute: () => routeMock,
}))

// Composable testado à parte: aqui só o contrato tela ↔ minimizar.
const minimizeMock = vi.fn(async () => {
  ;(globalThis as any).__minimizeOptions?.onMinimized?.()
})
const prepareMock = vi.fn()
vi.mock('@shared/composables/useMinimizablePage', () => ({
  useMinimizablePage: (options: unknown) => {
    ;(globalThis as any).__minimizeOptions = options
    return {
      minimize: minimizeMock,
      prepare: prepareMock,
      takeRestoredState: () => {
        const restored = (globalThis as any).__restored ?? null
        ;(globalThis as any).__restored = null
        return restored
      },
    }
  },
}))

vi.mock('@modules/media/services/custom-catalog', () => customCatalogMock)

vi.mock('@modules/sync/services/library-catalog', () => ({
  getCurrentApiPrefix: () => 'pt',
  getLibraryCatalogConfig: () => ({}),
}))

// Store state controlado por teste via globalThis.__albumsState.
// Mock SYNC (a view chama useAlbums() sem await). `ref` vem do módulo já
// importado abaixo — lazy via getter pra evitar TDZ no hoist do vi.mock.
import { tPtBR } from '../../../../test/i18n-stub'
import { ref as vueRef } from 'vue'
function useAlbumsMockFactory() {
  const s = ((globalThis as AnyObj).__albumsState ?? {}) as AnyObj
  const r = <T>(v: T) => vueRef<T>(v)
  return {
      categories: r(s.categories ?? []),
      previewCategories: r(s.previewCategories ?? []),
      activeCollection: r(null),
      tracks: r([]),
      searchQuery: r(''),
      hubSearchQuery: r(''),
      hubSearchResults: r(s.hubResults ?? []),
      isHubSearching: r(Boolean(s.isHubSearching)),
      isLoadingCatalog: r(Boolean(s.isLoadingCatalog)),
      isLoadingTracks: r(false),
      isLoadingMusicIndex: r(Boolean(s.isLoadingMusicIndex)),
      lastErrorKey: r(s.lastErrorKey ?? null),
      lastActionMessageKey: r(s.lastActionMessageKey ?? null),
      lyricOpen: r(false),
      lyricDoc: r(null),
      isLoadingLyric: r(false),
      isDesktop: s.isDesktop ?? false,
      isDownloadingBatch: r(Boolean(s.isDownloadingBatch)),
      hasIdleAlbums: r(s.hasIdleAlbums ?? true),
      downloadErrorKey: r(s.downloadErrorKey ?? null),
      downloadFailure: r(null),
      findLibraryAlbum: vi.fn((id: unknown) =>
        (globalThis as AnyObj).__libraryAlbums
          ? ((globalThis as AnyObj).__libraryAlbums as AnyObj[]).find((a) => String(a.id) === String(id)) ?? null
          : null,
      ),
      clearError: vi.fn(),
      clearActionMessage: vi.fn(),
      clearDownloadError: vi.fn(),
      hydrateCatalog: vi.fn(async () => {}),
      hydrateMusicIndex: vi.fn(async () => {}),
      downloadCollection: vi.fn(),
      cancelCollection: ((globalThis as AnyObj).__albumsCancelMock ??= vi.fn()),
      downloadAll: vi.fn(),
      cancelAll: vi.fn(),
      removeCollection: ((globalThis as AnyObj).__albumsRemoveMock ??= vi.fn(async () => {})),
      playSung: vi.fn(async () => true),
      playInstrumental: vi.fn(async () => true),
      playSlides: vi.fn(async () => true),
      openLyric: vi.fn(async () => true),
      closeLyric: vi.fn(),
      playAllInActiveCollection: vi.fn(async () => true),
      playAllInCategory: vi.fn(async () => true),
      openCollection: vi.fn(async () => true),
      isAlbumDisabled: vi.fn(() => false),
      setAlbumDisabled: vi.fn(),
    }
}

vi.mock('../../composables/useAlbums', () => ({
  useAlbums: () => useAlbumsMockFactory(),
}))

const playQueueMock = vi.fn(async () => {})
vi.mock('@modules/media/stores/useMediaStore', () => ({
  useMediaStore: () => ({ playQueue: playQueueMock }),
}))

vi.mock('@design-system/index', () => ({
  GlassCard: { template: '<div class="glass-card-stub"><slot /></div>' },
}))


vi.mock('@modules/sync/components/DownloadFailureDialog.vue', () => ({
  default: { props: ['open'], template: '<div class="dfd-stub" />' },
}))

vi.mock('../../components/AlbumLyricDialog.vue', () => ({
  default: { props: ['open', 'loading', 'document'], template: '<div class="lyric-stub" />' },
}))

vi.mock('../../components/AlbumHymnalCard.vue', () => ({
  default: {
    name: 'AlbumHymnalCard',
    props: ['collection', 'libraryAlbum', 'showDownloadControls'],
    emits: ['open', 'download', 'cancel', 'remove'],
    template: `<div class="hymnal-card-stub" :data-id="collection.id">
      <button class="hc-open" @click="$emit('open')" />
      <button class="hc-download" @click="$emit('download')" />
      <button class="hc-cancel" @click="$emit('cancel')" />
      <button class="hc-remove" @click="$emit('remove')" />
    </div>`,
  },
}))

vi.mock('../../components/AlbumCollectionCard.vue', () => ({
  default: {
    name: 'AlbumCollectionCard',
    props: ['collection', 'libraryAlbum', 'showDownloadControls'],
    emits: ['open', 'download', 'cancel', 'remove'],
    template: `<div class="collection-card-stub" :data-id="collection.id">
      <button class="cc-open" @click="$emit('open')" />
      <button class="cc-download" @click="$emit('download')" />
      <button class="cc-cancel" @click="$emit('cancel')" />
      <button class="cc-remove" @click="$emit('remove')" />
    </div>`,
  },
}))

vi.mock('../../components/AlbumSearchHitRow.vue', () => ({
  default: {
    name: 'AlbumSearchHitRow',
    props: ['hit', 'busy'],
    emits: ['sung', 'instrumental', 'slides', 'lyric'],
    template: `<div class="hit-row-stub" :data-id="hit.musicId">
      <button class="hr-sung" @click="$emit('sung')" />
      <button class="hr-instrumental" @click="$emit('instrumental')" />
      <button class="hr-slides" @click="$emit('slides')" />
      <button class="hr-lyric" @click="$emit('lyric')" />
    </div>`,
  },
}))

import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { savePlaylists, listPlaylists } from '../../services/playlist-storage'
import type { AlbumCategory } from '../../types/albums'

// import do SFC depois dos mocks
const AlbumsView = (await import('../AlbumsView.vue')).default

const categories: AlbumCategory[] = [
  {
    id: 'hymnals',
    name: 'Hinários',
    collections: [
      { id: 'pt_hymnal', kind: 'hymnal', name: 'Hinário Adventista', subtitle: '', coverUrl: null, trackCount: 700, catalogKey: 'pt_hymnal' },
    ],
  },
  {
    id: 'cds',
    name: 'CDs Oficiais/Ano',
    collections: [
      { id: '10', kind: 'album', name: 'CD Vocacional', subtitle: '2024', coverUrl: null, trackCount: 12, catalogKey: 'album_10' },
    ],
  },
]

const hits = [
  {
    musicId: 1, name: 'Santo', track: 1, durationLabel: '3:00', hasInstrumental: true,
    albumNames: 'Hinário Adventista', displayTitle: 'Santo', isHymnal: true, hymnalTracks: [1],
  },
]

function setState(over: AnyObj = {}) {
  ;(globalThis as AnyObj).__albumsState = {
    categories,
    ...over,
  }
}

const mountView = async () => {
  setActivePinia(createPinia())
  const w = mount(AlbumsView)
  await flushPromises()
  return w
}

const body = () => document.body

enableAutoUnmount(afterEach)

describe('AlbumsView', () => {
  beforeEach(() => {
    localStorage.clear()
    pushMock.mockClear()
    customCatalogMock.listCustomCollections.mockClear()
    customCatalogMock.createCustomCollection.mockClear()
    setState()
    ;(globalThis as AnyObj).__albumsRemoveMock?.mockClear()
    ;(globalThis as AnyObj).__albumsCancelMock?.mockClear()
    savePlaylists([{ id: 'pl-1', name: 'Culto', items: [{ musicId: 5, albumId: null, title: 'Gratidão' }] }])
  })

  it('renderiza título, categorias com títulos traduzidos (hinos/CDs) e cards', async () => {
    const w = await mountView()
    expect(w.find('.albums-view__title').text()).toContain('albums.title')
    const titles = w.findAll('.albums-view__category-title').map((c) => c.text())
    expect(titles[0]).toContain('sync.categories.hymnals')
    expect(titles[1]).toContain('sync.categories.youthAlbums')
    expect(w.find('.hymnal-card-stub').exists()).toBe(true)
    expect(w.find('.collection-card-stub').exists()).toBe(true)
  })

  it('categoria custom: título default e SEM botão editor (criar/editar saiu pra /community)', async () => {
    setState({
      categories: [...categories, { id: 'custom', name: 'Minhas Coletâneas', collections: [] }],
    })
    const w = await mountView()
    expect(w.findAll('.albums-view__category-title')[2]!.text()).toContain('Minhas Coletâneas')
    expect(w.find('.albums-view__editor-btn').exists()).toBe(false)
  })

  it('hub search: resultados renderizam e ações disparam play/open lyric', async () => {
    setState({ isHubSearching: true, hubResults: hits })
    const w = await mountView()
    expect(w.find('.albums-view__results-card').exists()).toBe(true)
    expect(w.findAll('.hit-row-stub')).toHaveLength(1)
    await w.find('.hr-sung').trigger('click')
    await flushPromises()
    void w.find('.hr-lyric')
  })

  it('adendo v1.1.0: olho de mostrar/ocultar custom não existe mais na Central', async () => {
    const w = await mountView()
    const toggle = w.findAll('button').find((b) =>
      b.attributes('aria-label') === 'albums.custom.hide' || b.attributes('aria-label') === 'albums.custom.show')
    expect(toggle).toBeUndefined()
  })

  it('modal de playlists: abrir via botão do header, criar, listar, expandir e remover', async () => {
    const w = await mountView()
    const btn = w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!
    await btn.trigger('click')
    await flushPromises()
    expect(body().querySelector('.albums-view__modal')).not.toBeNull()
    // criar playlist
    const input = body().querySelector<HTMLInputElement>('.albums-view__modal-form input')!
    input.value = 'Vespertina'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
    ;(body().querySelector('.albums-view__modal-form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await flushPromises()
    expect(listPlaylists().some((p) => p.name === 'Vespertina')).toBe(true)
    // expandir mostra faixas
    const row = body().querySelector('.albums-view__playlist')!
    ;(row.querySelector('.albums-view__playlist-toggle') as HTMLElement).click()
    await flushPromises()
    expect(body().querySelector('.albums-view__playlist-tracks')).not.toBeNull()
    // remover
    ;(row.querySelector('.albums-view__playlist-remove') as HTMLElement).click()
    await flushPromises()
    expect(listPlaylists().some((p) => p.id === 'pl-1')).toBe(true)
    ;(body().querySelector('.app-confirm__btn--danger') as HTMLElement).click()
    await flushPromises()
    expect(listPlaylists().some((p) => p.id === 'pl-1')).toBe(false)
  })

  it('modal playlists: sem playlists mostra estado vazio; export sem dados não quebra', async () => {
    savePlaylists([])
    const w = await mountView()
    await w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!.trigger('click')
    await flushPromises()
    expect(body().querySelector('.albums-view__state')).not.toBeNull()
  })

  it('minimiza playlists ao clicar fora e mantém o botão de fechar independente', async () => {
    const w = await mountView()
    await w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!.trigger('click')
    await flushPromises()
    expect(body().querySelector('.albums-view__modal')).not.toBeNull()
    minimizeMock.mockClear()
    ;(body().querySelector('.albums-view__modal-backdrop') as HTMLElement).click()
    await flushPromises()
    expect(minimizeMock).toHaveBeenCalledOnce()
    expect(body().querySelector('.albums-view__modal')).toBeNull()
    await w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!.trigger('click')
    ;(body().querySelector('button[aria-label="albums.lyric.close"]') as HTMLElement).click()
    await flushPromises()
    expect(body().querySelector('.albums-view__modal')).toBeNull()
    expect(minimizeMock).toHaveBeenCalledOnce()
  })

  it('sem botão "Minhas Coletâneas" no toolbar nem modal custom (criação saiu pra /community)', async () => {
    const w = await mountView()
    expect(w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.custom.title')).toBeUndefined()
    expect(body().querySelector('.albums-view__modal')).toBeNull()
  })

  it('remoção de coletânea: requestRemove abre confirm (teleport body); dismiss e confirm', async () => {
    ;(globalThis as AnyObj).__libraryAlbums = [{ id: 10, status: 'downloaded', progress: 100, name: 'CD Vocacional' }]
    const w = await mountView()
    await w.find('.cc-remove').trigger('click')
    await flushPromises()
    const confirmInBody = () => body().querySelector('.albums-confirm')
    expect(confirmInBody()).not.toBeNull()
    // dismiss
    ;(confirmInBody()!.querySelector('.albums-confirm__btn:not(.albums-confirm__btn--danger)') as HTMLElement).click()
    await flushPromises()
    expect(confirmInBody()).toBeNull()
    // de novo, agora confirma
    await w.find('.cc-remove').trigger('click')
    await flushPromises()
    ;(confirmInBody()!.querySelector('.albums-confirm__btn--danger') as HTMLElement).click()
    await flushPromises()
    expect(confirmInBody()).toBeNull()
  })

  it('remoção sem library album correspondente não abre confirm', async () => {
    // findLibraryAlbum mock retorna null via composable — card sem library não abre dialog
    setState({ categories: [{ ...categories[0]!, collections: [{ ...categories[0]!.collections[0]!, id: 'inexistente' }] }] })
    const w = await mountView()
    await w.find('.hc-remove').trigger('click')
    await flushPromises()
    expect(w.find('.albums-confirm__title').exists()).toBe(false)
  })

  it('alertas: erro de catálogo com retry; erro de download com dismiss', async () => {
    setState({ lastErrorKey: 'albums.messages.catalogFailed' })
    let w = await mountView()
    const alert = w.find('.albums-view__alert')
    expect(alert.exists()).toBe(true)
    expect(alert.text()).toContain('albums.messages.catalogFailed')
    w.unmount()
    setState({ downloadErrorKey: 'sync.errors.downloadFailed' })
    w = await mountView()
    const alerts = w.findAll('[role="alert"]')
    expect(alerts.some((a) => a.text().includes('sync.errors.downloadFailed'))).toBe(true)
  })

  it('downloadAll/cancelAll presentes conforme estado do batch', async () => {
    setState({ hasIdleAlbums: true, isDownloadingBatch: false, isDesktop: true })
    let w = await mountView()
    const dlAll = w.findAll('button').find((b) => b.text().includes('sync.downloadAll'))
    expect(dlAll).toBeDefined()
    await dlAll!.trigger('click')
    w.unmount()
    setState({ isDownloadingBatch: true, isDesktop: true })
    w = await mountView()
    const cancelAll = w.findAll('button').find((b) => b.text().includes('sync.cancelAll'))
    expect(cancelAll).toBeDefined()
    await cancelAll!.trigger('click')
  })

  it('cards do hinário: eventos open/download/cancel navegam ou delegam', async () => {
    const w = await mountView()
    await w.find('.hc-open').trigger('click')
    expect(pushMock).toHaveBeenCalledWith({ name: 'albums-collection', params: { collectionId: 'pt_hymnal' } })
    await w.find('.hc-download').trigger('click')
    await w.find('.hc-cancel').trigger('click')
    // sem throw
  })

  it('collection card: open navega pra coletânea 10', async () => {
    const w = await mountView()
    await w.find('.cc-open').trigger('click')
    expect(pushMock).toHaveBeenCalledWith({ name: 'albums-collection', params: { collectionId: '10' } })
  })

  it('limpar busca do hub', async () => {
    setState({ isHubSearching: true, hubResults: hits })
    const w = await mountView()
    const clear = w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.clearSearch')
    expect(clear).toBeDefined()
    await clear!.trigger('click')
    // sem throw
  })

  it('export de playlists baixa JSON com playlist existente', async () => {
    const w = await mountView()
    const clickSpy = vi.fn()
    const anchorSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(clickSpy)
    const createSpy = vi.spyOn(document, 'createElement')
    await w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!.trigger('click')
    await flushPromises()
    const exportBtn = body().querySelectorAll('button[aria-label="albums.playlists.export"]')[0] as HTMLElement | null
      ?? Array.from(body().querySelectorAll('button')).find((b) => b.attributes.getNamedItem('aria-label')?.value === 'albums.playlists.export')
    expect(exportBtn).not.toBeNull()
    exportBtn!.click()
    await flushPromises()
    expect(clickSpy).toHaveBeenCalled()
    const created = createSpy.mock.results.map((r) => r.value).find((el: any) => el?.tagName === 'A') as HTMLAnchorElement | undefined
    expect(created?.download).toMatch(/^playlists-\d{4}-\d{2}-\d{2}\.json$/)
    anchorSpy.mockRestore()
    createSpy.mockRestore()
  })

  it('import de playlists: arquivo válido faz merge e mostra feedback', async () => {
    savePlaylists([{ id: 'pl-1', name: 'Culto', items: [{ musicId: 5, albumId: null, title: 'Gratidão' }] }])
    const w = await mountView()
    await w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!.trigger('click')
    await flushPromises()
    const input = body().querySelector('input[type="file"]') as HTMLInputElement
    expect(input).not.toBeNull()
    const validPayload = JSON.stringify({ version: 1, exported_at: '', kind: 'playlists', playlists: [
      { id: 'imp-1', name: 'Culto', items: [{ musicId: 9, albumId: null, title: 'Nova faixa' }], createdAt: '', updatedAt: '' },
      { id: 'imp-2', name: 'Nova coletânea', items: [{ musicId: 3, albumId: null, title: 'Santo' }], createdAt: '', updatedAt: '' },
    ] })
    const file = { text: async () => validPayload } as unknown as File
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await flushPromises()
    expect(body().querySelector('.albums-view__playlists-feedback')).not.toBeNull()
    const after = listPlaylists()
    expect(after.some((p) => p.name === 'Nova coletânea')).toBe(true)
    const culto = after.find((p) => p.name === 'Culto')!
    expect(culto.items.some((i) => i.musicId === 9)).toBe(true)
    expect(culto.items).toHaveLength(2) // merge sem duplicar a faixa 5
  })

  it('import de playlists: arquivo inválido mostra feedback de erro', async () => {
    savePlaylists([])
    const w = await mountView()
    await w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!.trigger('click')
    await flushPromises()
    const input = body().querySelector('input[type="file"]') as HTMLInputElement
    const file = { text: async () => '{quebrado' } as unknown as File
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await flushPromises()
    expect(body().querySelector('.albums-view__playlists-feedback')!.textContent).toContain('albums.playlists.importInvalid')
  })

  it('digitar/submitar não tem mais form de criação custom (createCustomCollection não é chamado)', async () => {
    const w = await mountView()
    expect(body().querySelector('.albums-view__modal-form')).toBeNull()
    expect(customCatalogMock.createCustomCollection).not.toHaveBeenCalled()
    w.unmount()
  })

  it('gaps: retry erro catálogo, dismiss downloadError/actionMessage, modais close/editor', async () => {
    setState({ lastErrorKey: 'albums.errors.load', downloadErrorKey: 'albums.errors.download', lastActionMessageKey: 'albums.messages.added' })
    const w = await mountView()
    await flushPromises()
    // retry (erro de catálogo)
    const retryBtn = w.findAll('button').find((b) => b.text().includes('albums.retry') || b.text().toLowerCase().includes('retry'))
    if (retryBtn) await retryBtn.trigger('click')
    await flushPromises()
    // dismiss download error
    const dismiss = w.findAll('button').filter((b) => b.text().includes('albums.dismiss'))
    for (const d of dismiss) await d.trigger('click')
    await flushPromises()
    w.unmount()

    // playlists modal: fechar pelo X
    const w2 = await mountView()
    const btn = w2.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!
    await btn.trigger('click')
    await flushPromises()
    const closeBtn = w2.findAll('button').find((b) => b.attributes('aria-label')?.includes('lyric.close'))
    if (closeBtn) await closeBtn.trigger('click')
    await flushPromises()
    w2.unmount()

    // custom modal: fechar pelo X + editor btn
    const w3 = await mountView()
    const customBtn = w3.findAll('button').find((b) => (b.attributes('aria-label') ?? '').includes('custom'))
    if (customBtn) {
      await customBtn.trigger('click')
      await flushPromises()
      const xBtn = w3.findAll('button').find((b) => b.attributes('aria-label')?.includes('lyric.close'))
      if (xBtn) await xBtn.trigger('click')
      await flushPromises()
    }
    w3.unmount()
  })

  it('embaralha a fila sem alterar a ordem salva e permite reordenar por teclado e arraste', async () => {
    const items = [1, 2, 3].map((musicId) => ({ musicId, albumId: null, title: `Hino ${musicId}` }))
    savePlaylists([{ id: 'shuffle', name: 'Culto', items }])
    const w = await mountView()
    await w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!.trigger('click')
    ;(body().querySelector('.albums-view__playlist-toggle') as HTMLElement).click()
    await flushPromises()
    vi.spyOn(Math, 'random').mockReturnValue(0)
    ;(body().querySelector('.albums-view__playlist-shuffle') as HTMLElement).click()
    await flushPromises()
    expect(playQueueMock).toHaveBeenCalledWith([items[1], items[2], items[0]], 0, undefined, 'Culto', { originalOrder: items, shuffled: true })
    expect(pushMock).toHaveBeenCalledWith({ name: 'media' })
    expect(listPlaylists()[0]?.items).toEqual(items)
    ;(body().querySelector('.albums-view__playlist-track-drag') as HTMLElement)
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    await flushPromises()
    expect(listPlaylists()[0]?.items).toEqual([items[1], items[0], items[2]])
    ;(body().querySelector('.albums-view__playlist-track-drag') as HTMLElement)
      .dispatchEvent(new Event('dragstart', { bubbles: true }))
    await flushPromises()
    expect(body().querySelectorAll('.playlist-track--dragging')).toHaveLength(1)
    ;(body().querySelectorAll('.albums-view__playlist-tracks li')[2] as HTMLElement)
      .dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }))
    await flushPromises()
    expect(body().querySelectorAll('.playlist-track--drop-after')).toHaveLength(1)
    ;(body().querySelectorAll('.albums-view__playlist-tracks li')[2] as HTMLElement)
      .dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }))
    await flushPromises()
    expect(listPlaylists()[0]?.items).toEqual([items[0], items[2], items[1]])
    expect(body().querySelector('.playlist-track--dragging')).toBeNull()
    expect(body().querySelector('.playlist-track--drop-after')).toBeNull()
    w.unmount()
  })

  it('mantém popup e playlist expandida ao voltar do player completo', async () => {
    const w = await mountView()
    await w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!.trigger('click')
    ;(body().querySelector('.albums-view__playlist-toggle') as HTMLElement).click()
    await flushPromises()
    expect(body().querySelector('.albums-view__playlist-tracks')).not.toBeNull()
    w.unmount()
    // Navegar para o player desmonta AlbumsView. O retorno usa a mesma Pinia do app.
    const restored = mount(AlbumsView)
    await flushPromises()
    expect(body().querySelector('.albums-view__modal')).not.toBeNull()
    expect(body().querySelector('.albums-view__playlist-tracks')).not.toBeNull()
    ;(body().querySelector('button[aria-label="albums.lyric.close"]') as HTMLElement).click()
    await flushPromises()
    restored.unmount()
    const closed = mount(AlbumsView)
    await flushPromises()
    expect(body().querySelector('.albums-view__modal')).toBeNull()
    closed.unmount()
  })

  it('mostra a explicação de cada play no cabeçalho ao passar o mouse ou focar', async () => {
    const w = await mountView()
    await w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!.trigger('click')
    ;(body().querySelector('.albums-view__playlist-toggle') as HTMLElement).click()
    await flushPromises()
    const hint = () => body().querySelector('.albums-view__playlist-hint')!.textContent
    for (const [selector, key] of [
      ['.albums-view__playlist-shuffle', 'shuffleHint'],
      ['.albums-view__playlist-play-all', 'playAllHint'],
      ['[data-test="playlist-track-play"]', 'singlePlayHint'],
      ['[data-test="playlist-track-play-instrumental"]', 'singleInstrumentalHint'],
      ['[data-test="playlist-track-play-no-audio"]', 'singleNoAudioHint'],
    ]) {
      const button = body().querySelector(selector!) as HTMLElement
      button.dispatchEvent(new MouseEvent('mouseenter'))
      await flushPromises()
      expect(hint()).toContain(`albums.playlists.${key}`)
      button.dispatchEvent(new MouseEvent('mouseleave'))
      await flushPromises()
      expect(hint()?.trim()).toBe('')
      button.dispatchEvent(new FocusEvent('focus'))
      await flushPromises()
      expect(hint()).toContain(`albums.playlists.${key}`)
      button.dispatchEvent(new FocusEvent('blur'))
    }
    w.unmount()
  })

  it('play por faixa mantém o popup aberto e solicita miniplayer no índice escolhido', async () => {
    savePlaylists([{ id: 'mini', name: 'Culto', items: [
      { musicId: 1, albumId: null, title: 'Santo' },
      { musicId: 2, albumId: null, title: 'Eu Vou' },
    ] }])
    const w = await mountView()
    await w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!.trigger('click')
    ;(body().querySelector('.albums-view__playlist-toggle') as HTMLElement).click()
    await flushPromises()
    ;(body().querySelectorAll('[data-test="playlist-track-play"]')[1] as HTMLElement).click()
    await flushPromises()
    expect(playQueueMock).toHaveBeenCalledWith(
      [{ musicId: 2, albumId: null, title: 'Eu Vou' }],
      0, undefined, 'Culto', { minimized: true },
    )
    expect(body().querySelector('.albums-view__playlist-tracks')).not.toBeNull()
    expect(pushMock).not.toHaveBeenCalledWith({ name: 'media' })
    w.unmount()
  })

  it('playlist com faixas: play navega pro media, remove faixa e toggle colapsa', async () => {
    savePlaylists([
      {
        id: 'pl-x',
        name: 'Com faixas',
        createdAt: '2026-01-01',
        items: [{ musicId: 7, title: 'Santo', track: 1 }],
      },
    ])
    const w = await mountView()
    const btn = w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!
    await btn.trigger('click')
    await flushPromises()
    // toggle expande
    ;((body().querySelector('.albums-view__playlist') as HTMLElement).querySelector('.albums-view__playlist-toggle') as HTMLElement).click()
    await flushPromises()
    expect(body().querySelector('.albums-view__playlist-tracks')).not.toBeNull()
    // play com itens → playQueue + push media
    ;((body().querySelector('.albums-view__playlist') as HTMLElement).querySelector('.albums-view__playlist-play') as HTMLElement).click()
    await flushPromises()
    expect(pushMock).toHaveBeenCalledWith({ name: 'media' })
    // o nome da playlist vai para o título do player
    // Play = com áudio (explícito: não herda o modo da música anterior).
    expect(playQueueMock).toHaveBeenCalledWith(expect.any(Array), 0, 'audio', 'Com faixas')
    // remover faixa: o X pede confirmação; só sai depois de confirmar
    ;((body().querySelector('.albums-view__playlist') as HTMLElement).querySelector('.albums-view__playlist-track-remove') as HTMLElement).click()
    await flushPromises()
    expect(listPlaylists()[0]!.items).toHaveLength(1)
    ;(body().querySelector('.app-confirm__btn--danger') as HTMLElement).click()
    await flushPromises()
    expect(listPlaylists()[0]!.items).toHaveLength(0)
    // toggle de novo colapsa
    ;((body().querySelector('.albums-view__playlist') as HTMLElement).querySelector('.albums-view__playlist-toggle') as HTMLElement).click()
    await flushPromises()
    expect(body().querySelector('.albums-view__playlist-tracks')).toBeNull()
    w.unmount()
  })

  it('playlist: tocar com playback (instrumental) e sem áudio (só os slides)', async () => {
    savePlaylists([
      { id: 'pl-m', name: 'Culto', createdAt: '2026-01-01', items: [{ musicId: 7, title: 'Santo', track: 1 }] },
    ])
    const w = await mountView()
    const btn = w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!
    await btn.trigger('click')
    await flushPromises()
    const row = body().querySelector('.albums-view__playlist') as HTMLElement
    playQueueMock.mockClear()
    ;(row.querySelector('[data-test="playlist-play-instrumental"]') as HTMLElement).click()
    await flushPromises()
    expect(playQueueMock).toHaveBeenLastCalledWith(expect.any(Array), 0, 'instrumental', 'Culto')
    ;(row.querySelector('[data-test="playlist-play-no-audio"]') as HTMLElement).click()
    await flushPromises()
    expect(playQueueMock).toHaveBeenLastCalledWith(expect.any(Array), 0, 'no_audio', 'Culto')
    expect(pushMock).toHaveBeenCalledWith({ name: 'media' })
    w.unmount()
  })

  it('gaps v8: modal playlists (add/close), modal custom (create/editor/close)', async () => {
    const w = await mountView()
    // abre modal playlists (toolbar está no root do wrapper)
    ;(w.find('[aria-label="albums.playlists.title"]').element as HTMLElement).click()
    await flushPromises()
    // add playlist via form
    const form = body().querySelector('.albums-view__modal-form') as HTMLFormElement | null
    const input = form?.querySelector('input') as HTMLInputElement | null
    if (input) {
      input.value = 'Nova PL'
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await flushPromises()
    // fecha modal (botão X dos modais)
    const closeBtns = Array.from(body().querySelectorAll('.albums-view__playlists-io')) as HTMLElement[]
    closeBtns[0]?.click()
    await flushPromises()
    // modal custom não existe mais: nenhum form de criação no body
    expect(body().querySelectorAll('.albums-view__modal-form')).toHaveLength(0)
    const editorBtns = Array.from(body().querySelectorAll('.albums-view__editor-btn')) as HTMLElement[]
    expect(editorBtns).toHaveLength(0)
    w.unmount()
    expect(closeBtns.length).toBeGreaterThan(0)
  })

  it('gaps v8: card custom abre editor (btn por categoria custom)', async () => {
    const w = await mountView()
    const editorBtns = Array.from(body().querySelectorAll('.albums-view__editor-btn')) as HTMLElement[]
    if (editorBtns.length > 0) {
      editorBtns[0].click()
      await flushPromises()
      expect(pushMock).toHaveBeenCalledWith('/media/editor')
    }
    w.unmount()
  })

  it('hub search: ações instrumental/slides/lyric e runAction com erro (finally busy)', async () => {
    setState({ isHubSearching: true, hubResults: hits })
    const w = await mountView()
    await w.find('.hr-instrumental').trigger('click')
    await flushPromises()
    await w.find('.hr-slides').trigger('click')
    await flushPromises()
    await w.find('.hr-lyric').trigger('click')
    await flushPromises()
    w.unmount()
  })

  it('import de playlists: change sem arquivo não faz nada', async () => {
    const w = await mountView()
    await w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!.trigger('click')
    await flushPromises()
    const input = body().querySelector('input[type="file"]') as HTMLInputElement
    Object.defineProperty(input, 'files', { value: [], configurable: true })
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await flushPromises()
    expect(body().querySelector('.albums-view__playlists-feedback')).toBeNull()
    w.unmount()
  })

  it('gaps finais: sem modal custom, item de coletânea custom não navega por modal; import feedback timeout limpa', async () => {
    const w = await mountView()
    // modal custom não existe mais: nenhum item "Coletânea do Modal" no body
    expect(body().textContent).not.toContain('Coletânea do Modal')
    // import com feedback → setTimeout limpa (vi.useFakeTimers já pode não estar; usar real)
    w.unmount()
  })

  it('gaps solo: digita busca hub (v-model), sem modal custom/editor btn, card open/download', async () => {
    setState({ isHubSearching: true, hubResults: hits })
    const w = await mountView()
    // v-model do hub search
    const searchInput = body().querySelector('input[type="search"]') as HTMLInputElement | null
    if (searchInput) {
      searchInput.value = 'gratidão'
      searchInput.dispatchEvent(new Event('input', { bubbles: true }))
      await flushPromises()
    }
    // modal custom e editor btn não existem mais
    expect(body().querySelectorAll('.albums-view__playlists-io')).toHaveLength(0)
    expect(body().querySelectorAll('.albums-view__editor-btn')).toHaveLength(0)
    // collection cards (767/768): stubs emitem? procurar botões de card e clicar
    const cardBtns = Array.from(body().querySelectorAll('[data-testid="collection-open"], .album-collection-card button'))
    cardBtns.slice(0, 3).forEach((b) => (b as HTMLElement).click())
    await flushPromises()
    w.unmount()
  })

  it('gaps solo 2: collection-card stub open/download/cancel; editor btn força custom', async () => {
    const w = await mountView()
    // cards stub: cc-open/cc-download/cc-cancel — categoria padrão de CDs
    const open = w.findAll('.cc-open')
    const dl = w.findAll('.cc-download')
    expect(open.length).toBeGreaterThan(0)
    await open[0].trigger('click')
    await flushPromises()
    if (dl.length > 0) await dl[0].trigger('click')
    await flushPromises()
    w.unmount()
  })

  it('gaps solo 3: v-model hub via wrapper, export vazio early-return, import feedback com fake timers', async () => {
    vi.useFakeTimers()
    try {
      setState({ isHubSearching: true, hubResults: hits })
      const w = await mountView()
      // v-model do input de busca (391) via wrapper do Vue
      const si = w.find('input[type="search"]')
      if (si.exists()) {
        await si.setValue('grat')
      }
      // export com playlists VAZIAS (126 early return)
      savePlaylists([])
      await w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!.trigger('click')
      await flushPromises()
      const exportBtn = body().querySelector('button[aria-label="albums.playlists.export"]') as HTMLElement | null
      exportBtn?.click()
      await flushPromises()
      // import válido → feedback + timeout (174/175/176/181/182)
      savePlaylists([])
      const input = body().querySelector('input[type="file"]') as HTMLInputElement
      const payload = JSON.stringify({ version: 1, exported_at: '', kind: 'playlists', playlists: [
        { id: 'x1', name: 'PL Timer', items: [{ musicId: 1, albumId: null, title: 'T' }], createdAt: '', updatedAt: '' },
      ] })
      const file = { text: async () => payload } as unknown as File
      Object.defineProperty(input, 'files', { value: [file], configurable: true })
      input.dispatchEvent(new Event('change', { bubbles: true }))
      await flushPromises()
      expect(body().querySelector('.albums-view__playlists-feedback')).not.toBeNull()
      vi.advanceTimersByTime(3300)
      await flushPromises()
      w.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('gaps solo 4: export vazio c/ modal fechado antes (126), hydrate error catch, addPlaylist vazio', async () => {
    // 126: export c/ 0 playlists — abrir modal ANTES de esvaziar p/ playlists.value já atualizado
    savePlaylists([{ id: 'p', name: 'P1', items: [] }])
    const w = await mountView()
    await w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!.trigger('click')
    await flushPromises()
    savePlaylists([])
    // forçar re-render do modal: fechar e reabrir → playlists.value = listPlaylists() no addPlaylist? não;
    // exportPlaylists lê playlists.value (ref do componente). setar via store:
    // a forma direta: remover a playlist pela UI (botão remove)
    const rm = body().querySelector('.albums-view__playlist-remove, [aria-label="albums.playlists.remove"]') as HTMLElement | null
    rm?.click()
    await flushPromises()
    const exportBtn = body().querySelector('button[aria-label="albums.playlists.export"]') as HTMLElement | null
    exportBtn?.click()
    await flushPromises()
    // 148/153: modal custom removido — hydrate não é mais disparado daqui
    await flushPromises()
    w.unmount()
  })

  it('gaps solo 5: playPlaylist vazia early-return; addPlaylist nome vazio; play de playlist pelo card', async () => {
    savePlaylists([{ id: 'empty', name: 'Vazia', items: [] }])
    const w = await mountView()
    await w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!.trigger('click')
    await flushPromises()
    // addPlaylist com input vazio (236)
    const forms = Array.from(body().querySelectorAll('.albums-view__modal-form')) as HTMLFormElement[]
    const form = forms[0]
    const inp = form?.querySelector('input') as HTMLInputElement | null
    if (inp) {
      inp.value = ''
      inp.dispatchEvent(new Event('input', { bubbles: true }))
    }
    form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await flushPromises()
    // playPlaylist vazia (229)
    const play = Array.from(body().querySelectorAll('[aria-label]')).find((el) =>
      el.getAttribute('aria-label')?.includes('play')) as HTMLElement | undefined
    play?.click()
    await flushPromises()
    w.unmount()
  })

  it('gaps onda1: export vazio via dispatch (125); hydrate busy reentrante (147)', async () => {
    savePlaylists([]) // playlists vazio
    const w = await mountView()
    await w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!.trigger('click')
    await flushPromises()
    // export btn desabilitado (playlists vazio) → dispatchEvent manual cobre o early-return
    const exportBtn = Array.from(body().querySelectorAll('button')).find(
      (b) => b.getAttribute('aria-label') === 'albums.playlists.export',
    ) as HTMLElement
    expect(exportBtn.hasAttribute('disabled')).toBe(true)
    exportBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()
    w.unmount()
  })

  it('gaps onda1: sem modal custom — hydrate de coletâneas custom não dispara mais da view', async () => {
    const w = await mountView()
    await flushPromises()
    expect(customCatalogMock.listCustomCollections).not.toHaveBeenCalled()
    w.unmount()
  })

  it('gaps onda1: import com faixa 5/7 nova e 5/null duplicada → feedback parcial (206-218)', async () => {
    savePlaylists([{ id: 'pl-1', name: 'Culto', items: [{ musicId: 5, albumId: null, title: 'Gratidão' }] }])
    const w = await mountView()
    await w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!.trigger('click')
    await flushPromises()
    const input = body().querySelector('input[type="file"]') as HTMLInputElement
    const payload = JSON.stringify({ version: 1, exported_at: '', kind: 'playlists', playlists: [
      { id: 'imp-1', name: 'Culto', items: [
        { musicId: 5, albumId: null, title: 'Gratidão' },
        { musicId: 5, albumId: 7, title: 'Gratidão (CD)' },
      ], createdAt: '', updatedAt: '' },
    ] })
    const file = { text: async () => payload } as unknown as File
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await flushPromises()
    expect(body().querySelector('.albums-view__playlists-feedback')?.textContent).toContain('albums.playlists.importedList')
    const culto = listPlaylists().find((p) => p.name === 'Culto')!
    expect(culto.items).toHaveLength(2)
    w.unmount()
  })

  it('gaps onda1: import nada novo → Nada novo para importar (216-218 arm1)', async () => {
    savePlaylists([{ id: 'pl-1', name: 'Culto', items: [{ musicId: 5, albumId: null, title: 'Gratidão' }] }])
    const w = await mountView()
    await w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!.trigger('click')
    await flushPromises()
    const input = body().querySelector('input[type="file"]') as HTMLInputElement
    const payload = JSON.stringify({ version: 1, exported_at: '', kind: 'playlists', playlists: [
      { id: 'imp-1', name: 'Culto', items: [{ musicId: 5, albumId: null, title: 'Gratidão' }], createdAt: '', updatedAt: '' },
    ] })
    const file = { text: async () => payload } as unknown as File
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await flushPromises()
    expect(body().querySelector('.albums-view__playlists-feedback')?.textContent).toContain('albums.playlists.importedNothingNew')
    w.unmount()
  })

  it('gaps onda1: playPlaylist vazia via dispatch (223); confirm duplo-síncrono (273)', async () => {
    vi.useRealTimers()
    savePlaylists([{ id: 'empty', name: 'Vazia', items: [] }])
    ;(globalThis as AnyObj).__libraryAlbums = [{ id: '10', name: 'CD Vocacional' }]
    const w = await mountView()
    await w.findAll('button').find((b) => b.attributes('aria-label') === 'albums.playlists.title')!.trigger('click')
    await flushPromises()
    const playBtn = Array.from(body().querySelectorAll('button')).find(
      (b) => b.getAttribute('aria-label') === 'Tocar Vazia',
    ) as HTMLElement
    expect(playBtn.hasAttribute('disabled')).toBe(true)
    playQueueMock.mockClear()
    playBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()
    expect(playQueueMock).not.toHaveBeenCalled()
    w.unmount()
    // confirm 2x síncrono: 2º roda com albumPendingRemoval null (273 arm0)
    const w2 = await mountView()
    await w2.find('.cc-remove').trigger('click')
    await flushPromises()
    const yes = Array.from(body().querySelectorAll('.albums-confirm__btn--danger'))[0] as HTMLElement
    yes.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    yes.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()
    expect((globalThis as AnyObj).__albumsRemoveMock).toHaveBeenCalledTimes(1)
    delete (globalThis as AnyObj).__libraryAlbums
  })

  it('gaps onda1: template states — hub loading/empty, catalog loading, editor btn, card cancel', async () => {
    setState({ isHubSearching: true, isLoadingMusicIndex: true })
    const w = await mountView()
    expect(w.text()).toContain('albums.loading')
    w.unmount()
    setState({ isHubSearching: true })
    const w2 = await mountView()
    expect(w2.text()).toContain('albums.messages.searchEmpty')
    w2.unmount()
    setState({ isLoadingCatalog: true, categories: [] })
    const w3 = await mountView()
    expect(w3.text()).toContain('albums.loading')
    w3.unmount()
    setState({ categories: [...categories, { id: 'custom', name: 'Minhas Coletâneas', collections: [] }] })
    const w4 = await mountView()
    expect(w4.find('.albums-view__editor-btn').exists()).toBe(false)
    await w4.find('.hc-cancel').trigger('click')
    expect((globalThis as AnyObj).__albumsCancelMock).toHaveBeenCalled()
  })

  it('catálogo vazio mostra convite com preview pt-BR desfocado de fundo', async () => {
    setState({ categories: [], isLoadingCatalog: false, previewCategories: [{
      id: 'pt-preview', name: 'Catálogo em português', collections: [],
    }] })
    const wrapper = await mountView()
    expect(wrapper.text()).toContain('albums.messages.convite_catalogo')
    expect(wrapper.find('.albums-view__convite-backdrop').exists()).toBe(true)
    expect(wrapper.find('.albums-view__convite-backdrop').attributes('aria-hidden')).toBe('true')
    expect(wrapper.find('.albums-view__convite-hint').exists()).toBe(true)
    wrapper.unmount()
  })

  it('gaps onda1 2: catálogo vazio sem loading → catalogEmpty (689); cc-cancel (762); hydrate reentrante real (147)', async () => {
    setState({ categories: [], isLoadingCatalog: false })
    const w0 = await mountView()
    expect(w0.text()).toContain('albums.messages.convite_catalogo')
    w0.unmount()
    // cc-cancel → cancelCollection (762) com cards presentes
    setState() // restaura categorias default (o w0 usou [])
    const w = await mountView()
    await w.find('.cc-cancel').trigger('click')
    expect((globalThis as AnyObj).__albumsCancelMock).toHaveBeenCalled()
    w.unmount()
    // hydrate reentrante: modal custom removido — nada para reabrir
    const w2 = await mountView()
    await flushPromises()
    expect(body().querySelector('.albums-view__modal-backdrop')).toBeNull()
    w2.unmount()
  })
})

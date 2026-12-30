// @vitest-environment jsdom
// F2 rework (SPEC-editor-colecoes-ux v1.2.0): a VIEW REAL monta a lateral nova.
// Uma busca; coleção expande com músicas reais; sem selectbar legado; gestão só em modal.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(() => null as null | { token: string }),
  listCustomCollections: vi.fn(async () => [] as unknown[]),
  listCustomMusics: vi.fn(async () => [] as unknown[]),
  listAllCustomMusics: vi.fn(async () => [] as unknown[]),
}))

vi.mock('@modules/media/services/auth-client', () => ({
  getAuthSession: mocks.getSession,
  authHeaders: (token?: string | null) => (token ? { Authorization: `Bearer ${token}` } : {}),
}))
vi.mock('../../services/custom-catalog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/custom-catalog')>()
  return {
    ...actual,
    createCustomCollection: vi.fn(async () => ({ id: 9 })),
    createCustomMusic: vi.fn(async () => ({ id: 77 })),
    copyCustomMusic: vi.fn(async () => ({ id: 500 })),
    listCustomCollections: mocks.listCustomCollections,
    listAllCustomMusics: mocks.listAllCustomMusics,
    listCustomMusics: mocks.listCustomMusics,
    listCustomLyrics: vi.fn(async () => []),
    updateCustomCollection: vi.fn(async () => null),
    deleteCustomCollection: vi.fn(),
    deleteCustomMusic: vi.fn(),
    deleteCustomLyric: vi.fn(),
    updateCustomMusic: vi.fn(),
    updateCustomLyric: vi.fn(),
    uploadCustomFile: vi.fn(),
    customFileUrl: vi.fn((p: string) => `/files/${p}`),
  }
})
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {}, params: {} }),
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  onBeforeRouteLeave: vi.fn(),
}))
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k),
    locale: { value: 'pt-BR' },
  }),
  createI18n: () => ({ global: { locale: 'pt-BR', t: (k: string) => k } }),
}))
vi.mock('../../components/MediaStageRenderer.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@shared/components/AppConfirm.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@modules/albums/services/album-music-search', () => ({
  filterAlbumMusicIndex: vi.fn(async () => []),
  loadAlbumMusicIndex: vi.fn(async () => []),
}))

import MediaEditorView from '../MediaEditorView.vue'

let wrapper: VueWrapper | undefined
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)

const COLS = [
  { id: 1, name: 'Singles', musicsCount: 1, isOwner: true },
  { id: 2, name: 'Louvores', musicsCount: 2, isOwner: true },
]
const COL_MUSICS = [
  { id: 21, name: 'Missão', duration: null, hasAudio: false, hasImage: false },
  { id: 22, name: 'Grande é o Senhor', duration: null, hasAudio: false, hasImage: false },
]

async function mountEditor() {
  wrapper = mount(MediaEditorView, {
    attachTo: document.body,
    global: { stubs: { 'v-snackbar': { name: 'VSnackbar', template: '<div><slot /></div>' } } },
  })
  await flushPromises()
  await flushPromises()
  return wrapper
}
async function type(id: string, value: string) {
  const el = q(id) as HTMLInputElement
  el.value = value
  el.dispatchEvent(new Event('input'))
  await flushPromises()
}

beforeEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.replaceChildren()
  vi.clearAllMocks()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const m = /\/musics\/(\d+)/.exec(String(url))
      const name = m ? ({ 21: 'Missão', 22: 'Grande é o Senhor', 11: 'Solta' } as Record<string, string>)[m[1]!] : undefined
      return new Response(JSON.stringify({ name: name ?? 'x', lyrics: [] }), { status: 200 })
    }),
  )
  mocks.listCustomCollections.mockResolvedValue(COLS)
  mocks.listCustomMusics.mockImplementation((async (id: unknown) => (id === 2 ? COL_MUSICS : [])) as never)
  mocks.listAllCustomMusics.mockResolvedValue([
    { id: 11, name: 'Solta', duration: null, hasAudio: false, hasImage: false, collectionName: 'Singles', collectionId: 1 },
    ...COL_MUSICS.map((m) => ({ ...m, collectionName: 'Louvores', collectionId: 2 })),
  ])
})

describe('F2 rework — lateral na view real', () => {
  it('monta ContentAside e remove o selectbar legado', async () => {
    await mountEditor()
    expect(q('content-aside')).not.toBeNull()
    expect(document.querySelector('.editor__selectbar')).toBeNull()
    for (const id of ['collection-select', 'music-select', 'add-menu-btn', 'new-collection-input', 'new-single-input']) {
      expect(q(id), id).toBeNull()
    }
  })

  it('exatamente uma caixa de busca na lateral (sem filtros de combobox)', async () => {
    await mountEditor()
    const aside = q('content-aside')!
    expect(aside.querySelectorAll('input[type="search"], input[type="text"]')).toHaveLength(1)
    expect(aside.querySelectorAll('textarea')).toHaveLength(0)
  })

  it('clicar na coleção lista as músicas reais dela no aside', async () => {
    await mountEditor()
    expect(q('aside-music-21')).toBeNull()
    q('aside-collection-2')!.click()
    await flushPromises()
    expect(q('aside-music-21')).not.toBeNull()
    expect(q('aside-music-22')).not.toBeNull()
  })

  it('clicar na música abre a edição (título da música no cabeçalho)', async () => {
    await mountEditor()
    q('aside-collection-2')!.click()
    await flushPromises()
    q('aside-music-21')!.click()
    await flushPromises()
    expect(q('editor-onboarding')).toBeNull()
    expect(document.querySelector('.editor__section-title')?.textContent).toContain('Missão')
  })

  it('segundo clique na coleção recolhe', async () => {
    await mountEditor()
    q('aside-collection-2')!.click()
    await flushPromises()
    q('aside-collection-2')!.click()
    await flushPromises()
    expect(q('aside-music-21')).toBeNull()
  })

  it('busca sem acento acha música dentro de coleção e preserva o contexto', async () => {
    await mountEditor()
    await type('aside-search', 'missao')
    expect(q('aside-collection-2')).not.toBeNull()
    expect(q('aside-music-21')).not.toBeNull()
    expect(q('aside-music-22')).toBeNull()
  })

  it('busca sem resultado mostra estado próprio (≠ lista vazia)', async () => {
    await mountEditor()
    await type('aside-search', 'zzzz')
    expect(q('aside-no-results')).not.toBeNull()
  })

  it('gerenciar: só aparece com seleção, só edita/exclui e NÃO cria (criar = tela inicial)', async () => {
    await mountEditor()
    expect(q('content-aside')!.querySelector('[data-testid="aside-new"]')).toBeNull()
    // sem coleção/single selecionado não há o que editar → sem gatilho
    expect(q('editor-manage')).toBeNull()

    q('aside-collection-2')!.click()
    await flushPromises()
    const trigger = q('editor-manage')!
    expect(trigger).not.toBeNull()
    expect(q('content-aside')!.contains(trigger)).toBe(false)
    expect(q('manage-dialog')).toBeNull()
    trigger.click()
    await flushPromises()
    const dlg = q('manage-dialog')!
    expect(dlg).not.toBeNull()
    for (const id of ['manage-new-collection', 'manage-new-single']) {
      expect(dlg.querySelector(`[data-testid="${id}"]`), id).toBeNull()
    }
    for (const id of ['manage-cover', 'manage-rename', 'manage-delete']) {
      expect(dlg.querySelector(`[data-testid="${id}"]`), id).not.toBeNull()
    }
  })

  it('onboarding preserva os 3 botões', async () => {
    await mountEditor()
    for (const id of ['onboarding-collection', 'onboarding-single', 'onboarding-import']) {
      expect(q(id), id).not.toBeNull()
    }
  })
})

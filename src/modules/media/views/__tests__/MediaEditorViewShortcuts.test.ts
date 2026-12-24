// @vitest-environment jsdom
// Atalhos de teclado do editor de letras da Comunidade (paridade v2.0.0):
// Ctrl+N = Nova Estrofe, Ctrl+L = Ver/Mostrar Letra — mesma registry global
// de module-shortcuts (actions registradas pela view, listener no App.vue).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { tPtBR } from '../../../../test/i18n-stub'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(() => ({ token: 'tok' }) as null | { token: string }),
  createCustomCollection: vi.fn(async () => ({ id: 9 })),
  updateCustomCollection: vi.fn(async () => null),
  listCustomCollections: vi.fn(async () => []),
}))

vi.mock('../../services/auth-client', () => ({
  getAuthSession: mocks.getSession,
  authHeaders: (token?: string | null) => (token ? { Authorization: `Bearer ${token}` } : {}),
  authHeadersAsync: async () => ({ Authorization: 'Bearer tok' }),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {}, params: {} }),
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  onBeforeRouteLeave: vi.fn(),
}))
vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: tPtBR, locale: { value: 'pt-BR' } }),
  createI18n: () => ({ global: { locale: 'pt-BR', t: tPtBR } }),
}))

vi.mock('../../components/MediaStageRenderer.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../../components/MediaAccountBar.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../../components/PublicationRulesCard.vue', () => ({
  default: { template: '<div class="pub-rules" />' },
}))
vi.mock('@shared/components/AppConfirm.vue', () => ({
  default: {
    template: '<div class="confirm-stub" />',
    props: ['open', 'title', 'message'],
    emits: ['confirm', 'cancel'],
  },
}))
vi.mock('@modules/albums/services/album-music-search', () => ({
  filterAlbumMusicIndex: vi.fn(() => []),
  loadAlbumMusicIndex: vi.fn(async () => []),
}))

const catalogFns = vi.hoisted(() => ({
  listAllCustomMusics: vi.fn(async () => [
    { id: 21, name: 'Santo do intimacy', collectionId: 8, collectionName: 'Intimidade' },
    { id: 22, name: 'Outra', collectionId: 9 },
  ]),
  copyCustomMusic: vi.fn(async () => ({ id: 55 })),
  addOfficialMusicToCollection: vi.fn(async () => ({ id: 66 })),
  createCustomMusic: vi.fn(async () => ({ id: 71 })),
  createCustomLyric: vi.fn(async () => ({ id: 81 })),
  updateCustomLyric: vi.fn(async () => true),
  deleteCustomLyric: vi.fn(async () => true),
  deleteCustomMusic: vi.fn(async () => true),
  deleteCustomCollection: vi.fn(async () => true),
  updateCustomMusic: vi.fn(async () => true),
  uploadCustomFile: vi.fn(async () => ({ url: 'https://f/x.png', idFile: 3 })),
  listCustomMusics: vi.fn(async () => []),
  listCustomLyrics: vi.fn(async () => []),
  customFileUrl: vi.fn((p: string) => `https://f/${p}`),
}))
const { createCustomLyric, listCustomMusics } = catalogFns

vi.mock('../../services/custom-catalog', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../services/custom-catalog')>()
  return {
    ...actual,
    createCustomCollection: mocks.createCustomCollection,
    updateCustomCollection: mocks.updateCustomCollection,
    listCustomCollections: mocks.listCustomCollections,
    ...catalogFns,
  }
})

import MediaEditorView from '../MediaEditorView.vue'
import { runRegisteredShortcut } from '@shared/composables/useModuleShortcuts'

function seedCollection() {
  mocks.listCustomCollections.mockResolvedValue([
    { id: 9, name: 'Coleção', description: null, ownerId: 4, visibility: 'public', musicsCount: 1 },
  ])
  listCustomMusics.mockResolvedValue([
    { id: 71, name: 'Minha música', collectionId: 9 },
  ])
}

/** Monta o editor e seleciona coleção + música pela lateral (F2 v1.2.0). */
async function mountEditorWithMusic() {
  const wrapper = mount(MediaEditorView)
  await flushPromises()
  await flushPromises()
  await wrapper.find('[data-testid="aside-collection-9"]').trigger('click')
  await flushPromises()
  await wrapper.find('[data-testid="aside-music-71"]').trigger('click')
  await flushPromises()
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
  createCustomLyric.mockResolvedValue({ id: 81 })
  listCustomMusics.mockResolvedValue([])
  window.localStorage?.clear?.()
  mocks.getSession.mockReturnValue({ token: 'tok' } as never)
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      name: 'Minha música',
      audio_url: null,
      lyrics: [
        { id_lyric: 90, lyric: 'Primeira', time: '00:01' },
        { id_lyric: 91, lyric: 'Segunda', time: '00:05' },
      ],
    }),
  })))
  Element.prototype.scrollTo = (() => {}) as unknown as typeof Element.prototype.scrollTo
})

describe('MediaEditorView — atalhos da Comunidade', () => {
  it('registra ação Nova Estrofe: runRegisteredShortcut cria estrofe', async () => {
    seedCollection()
    const wrapper = await mountEditorWithMusic()
    const before = wrapper.findAll('.editor__lyric-item').length
    const ran = await runRegisteredShortcut('community.newStanza')
    expect(ran).toBe(true)
    await flushPromises()
    expect(createCustomLyric).toHaveBeenCalled()
    expect(wrapper.findAll('.editor__lyric-item').length).toBe(before + 1)
    wrapper.unmount()
  })

  it('registra ação Ver Letra: alterna o painel de letra', async () => {
    seedCollection()
    const wrapper = await mountEditorWithMusic()
    expect(wrapper.find('.editor__lyric-pane').exists()).toBe(true)
    await runRegisteredShortcut('community.showLyric')
    await flushPromises()
    expect(wrapper.find('.editor__lyric-pane').exists()).toBe(false)
    expect(wrapper.find('.editor__lyric-pane-toggle--floating').exists()).toBe(true)
    await runRegisteredShortcut('community.showLyric')
    await flushPromises()
    expect(wrapper.find('.editor__lyric-pane').exists()).toBe(true)
    wrapper.unmount()
  })

  it('sem badge solto: atalho vira tooltip/title + aria-keyshortcuts no próprio botão (Ctrl+N / Ctrl+L)', async () => {
    seedCollection()
    const wrapper = await mountEditorWithMusic()
    // AC2: nenhum badge posicionado fora do botão (remap fica no mapa de atalhos).
    expect(wrapper.find('[data-testid="shortcut-badge-community.newStanza"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="shortcut-badge-community.showLyric"]').exists()).toBe(false)
    const addBtn = wrapper.find('[data-testid="add-stanza-btn"]')
    expect(addBtn.attributes('title')).toContain('Ctrl+N')
    expect(addBtn.attributes('aria-keyshortcuts')).toBe('Control+N')
    expect(addBtn.attributes('data-shortcut')).toBe('Ctrl+N')
    // "Editar letra" não carrega o atalho de Nova frase.
    const paste = wrapper.find('[data-testid="paste-lyric-btn"]')
    expect(paste.attributes('aria-keyshortcuts')).toBeUndefined()
    await runRegisteredShortcut('community.showLyric') // fecha o painel
    await flushPromises()
    const showBtn = wrapper.find('.editor__lyric-pane-toggle--floating')
    expect(showBtn.attributes('title')).toContain('Ctrl+L')
    expect(showBtn.attributes('aria-keyshortcuts')).toBe('Control+L')
    wrapper.unmount()
  })

  it('remapear o atalho (mapa de atalhos) atualiza title/aria/tooltip do botão Nova frase', async () => {
    seedCollection()
    const wrapper = await mountEditorWithMusic()
    const { useModuleShortcutsState } = await import('@shared/composables/useModuleShortcuts')
    const r = useModuleShortcutsState().assignShortcut('community.newStanza', 'J')
    expect(r.ok).toBe(true)
    await flushPromises()
    const addBtn = wrapper.find('[data-testid="add-stanza-btn"]')
    expect(addBtn.attributes('title')).toContain('Ctrl+J')
    expect(addBtn.attributes('aria-keyshortcuts')).toBe('Control+J')
    expect(addBtn.attributes('data-shortcut')).toBe('Ctrl+J')
    wrapper.unmount()
  })

  it('desmonta: ações saem do registry global', async () => {
    seedCollection()
    const wrapper = await mountEditorWithMusic()
    wrapper.unmount()
    expect(await runRegisteredShortcut('community.newStanza')).toBe(false)
    expect(await runRegisteredShortcut('community.showLyric')).toBe(false)
  })
})

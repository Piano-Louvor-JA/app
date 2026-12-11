// @vitest-environment jsdom
// UX fix: prévia do Editor de Letras vira MINIATURA por padrão (não pode
// ocupar a tela e esconder as frases durante a sincronia). Botão expande
// para o palco 16:9 quando o usuário quer ver o slide grande.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn((): null => null),
  isLocalId: vi.fn((id: number | string | null | undefined) => Number(id) < 0),
}))

vi.mock('../../services/auth-client', () => ({ getAuthSession: mocks.getSession }))

vi.mock('vue-router', () => ({
  useRoute: () => ({ name: 'media-editor', path: '/media/editor', query: {} }),
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
}))

import { tPtBR } from '../../../../test/i18n-stub'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: tPtBR, locale: { value: 'pt-BR' } }),
}))

vi.mock('../../components/MediaSlideStage.vue', () => ({ default: { template: '<div class="slide-stub" />' } }))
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
vi.mock('../../../../shared/services/slja', () => ({
  buildSlja: vi.fn(async () => new ArrayBuffer(8)),
  parseSljaFile: vi.fn(),
}))
vi.mock('@modules/auth/services/firebase-client', () => ({
  getAuthReadiness: vi.fn(async () => null),
}))
vi.mock('../../services/outbox-loop', () => ({ startOutboxLoop: vi.fn() }))
vi.mock('../../services/local-media-store', () => ({
  putMedia: vi.fn(async () => {}),
  getMedia: vi.fn(async () => null),
  deleteMedia: vi.fn(async () => {}),
}))
vi.mock('../../services/local-custom-store', () => ({
  getLocalMusic: vi.fn(),
  getLocalCollection: vi.fn(() => null),
  isLocalId: mocks.isLocalId,
  updateLocalLyric: vi.fn(() => true),
  updateLocalMusic: vi.fn(() => true),
  updateLocalCollection: vi.fn(() => true),
  publishLocalMusic: vi.fn(() => true),
  listLocalCollections: vi.fn(() => []),
  createLocalCollection: vi.fn(() => ({ id: -1, name: 'Singles' })),
  createLocalMusic: vi.fn(() => ({ id: -5, name: 'x' })),
  listLocalMusics: vi.fn(() => []),
  loadLocalDb: vi.fn(() => ({ collections: [], musics: [] })),
}))
vi.mock('../../services/custom-catalog', () => ({
  listCustomCollections: vi.fn(async () => []),
  listCustomMusics: vi.fn(async () => []),
  createCustomCollection: vi.fn(async () => ({ id: 9 })),
  createCustomMusic: vi.fn(async () => ({ id: -5 })),
  createCustomLyric: vi.fn(async () => null),
  updateCustomLyric: vi.fn(async () => true),
  updateCustomMusic: vi.fn(async () => null),
  updateCustomCollection: vi.fn(async () => null),
  deleteCustomCollection: vi.fn(async () => true),
  deleteCustomMusic: vi.fn(async () => true),
  deleteCustomLyric: vi.fn(async () => true),
  uploadCustomFile: vi.fn(async () => ({ idFile: 1, url: '/f.png' })),
  audioDataUrlFromBase64: (b64: string) => `data:audio/mpeg;base64,${b64}`,
  customApiUrl: (p: string) => `https://api.test/v1/custom${p}`,
  customFileUrl: (p: string) => `/files/${p}`,
  addOfficialMusicToCollection: vi.fn(async () => null),
  copyCustomMusic: vi.fn(async () => null),
  listAllCustomMusics: vi.fn(async () => []),
  resolveMediaTrack: vi.fn(async () => null),
}))

import MediaEditorView from '../MediaEditorView.vue'

type Stanza = { id: number | null; lyric: string; time: string; timeEnd: string; imageUrl: string }

async function mountEditor() {
  const w = mount(MediaEditorView, {
    global: {
      stubs: {
        'v-snackbar': {
          name: 'VSnackbar',
          props: ['modelValue'],
          template: '<div class="snackbar-stub"><slot /></div>',
        },
      },
    },
  })
  await flushPromises()
  return w
}

function raw(w: Awaited<ReturnType<typeof mountEditor>>) {
  return w.vm.$.devtoolsRawSetupState as unknown as {
    lyrics: { value: Stanza[] }
    selectedMusicId: { value: number | null }
    activeStanzaIndexOverride: { value: number | null }
    previewExpanded: { value: boolean }
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.isLocalId.mockImplementation((id: number | string | null | undefined) => Number(id) < 0)
})

describe('Prévia do editor — miniatura por padrão (UX sync)', () => {
  it('default: prévia COMPACTA (miniatura) com botão de expandir', async () => {
    const w = await mountEditor()
    const s = raw(w)
    s.lyrics.value = [
      { id: 1, lyric: 'V1', time: '00:01', timeEnd: '', imageUrl: '' },
    ]
    s.selectedMusicId.value = -5
    s.activeStanzaIndexOverride.value = 0
    await flushPromises()
    const preview = w.find('[data-testid="editor-preview"]')
    expect(preview.exists()).toBe(true)
    expect(preview.classes()).toContain('editor__preview--compact')
    expect(w.find('[data-testid="editor-preview-expand"]').exists()).toBe(true)
    w.unmount()
  })

  it('expandir: vira palco 16:9 (compact removida); minimizar volta', async () => {
    const w = await mountEditor()
    const s = raw(w)
    s.lyrics.value = [
      { id: 1, lyric: 'V1', time: '00:01', timeEnd: '', imageUrl: '' },
    ]
    s.selectedMusicId.value = -5
    s.activeStanzaIndexOverride.value = 0
    await flushPromises()
    const btn = w.find('[data-testid="editor-preview-expand"]')
    await btn.trigger('click')
    expect(s.previewExpanded.value).toBe(true)
    expect(w.find('[data-testid="editor-preview"]').classes()).not.toContain('editor__preview--compact')
    await btn.trigger('click')
    expect(s.previewExpanded.value).toBe(false)
    expect(w.find('[data-testid="editor-preview"]').classes()).toContain('editor__preview--compact')
    w.unmount()
  })
})

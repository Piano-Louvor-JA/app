// @vitest-environment jsdom
// SPEC piano-editor-letras-bg-upload (frozen 2026-12-07):
// RF-1 upload local de background por estrofe (file picker → uploadCustomFile
//   'imagens' → updateCustomLyric { id_file_image } / local: putMedia +
//   updateLocalLyric { imageMediaId }); campo URL permanece.
// RF-2 aplicar a TODAS as estrofes + upload de N imagens sequencial com aviso
//   de excedentes.
// RF-3 cards de estrofe compactos e estáveis na rolagem (textarea altura fixa,
//   resize none; ≥20 estrofes).
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn((): null => null),
  isLocalId: vi.fn((id: number | string | null | undefined) => Number(id) < 0),
  updateCustomLyric: vi.fn(async () => true) as unknown as ReturnType<typeof vi.fn>,
  uploadCustomFile: vi.fn(
    async (_bytes: Uint8Array, _name: string): Promise<{ idFile: number; url: string } | null> => ({
      idFile: 88,
      url: '/custom/bg.png',
    }),
  ),
  putMedia: vi.fn(async () => {}),
  updateLocalLyric: vi.fn(() => true),
  listCustomCollections: vi.fn(async () => [] as Array<Record<string, unknown>>),
  listCustomMusics: vi.fn(async () => [] as Array<Record<string, unknown>>),
  listAllCustomMusics: vi.fn(async () => [] as Array<Record<string, unknown>>),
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

vi.mock('../../components/MediaSlideStage.vue', () => ({ default: { template: '<div />' } }))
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
  putMedia: mocks.putMedia,
  getMedia: vi.fn(async () => null),
  deleteMedia: vi.fn(async () => {}),
}))
vi.mock('../../services/local-custom-store', () => ({
  getLocalMusic: vi.fn(),
  getLocalCollection: vi.fn(() => null),
  isLocalId: mocks.isLocalId,
  updateLocalLyric: mocks.updateLocalLyric,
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
  listCustomCollections: mocks.listCustomCollections,
  listCustomMusics: mocks.listCustomMusics,
  listAllCustomMusics: mocks.listAllCustomMusics,
  createCustomCollection: vi.fn(async () => ({ id: 9 })),
  createCustomMusic: vi.fn(async () => ({ id: -5 })),
  createCustomLyric: vi.fn(async () => null),
  updateCustomLyric: mocks.updateCustomLyric,
  updateCustomMusic: vi.fn(async () => null),
  updateCustomCollection: vi.fn(async () => null),
  deleteCustomCollection: vi.fn(async () => true),
  deleteCustomMusic: vi.fn(async () => true),
  deleteCustomLyric: vi.fn(async () => true),
  uploadCustomFile: mocks.uploadCustomFile,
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
    statusMessage: { value: string }
    onStanzaBgFile: (event: { target: { files: File[]; value: string } }) => Promise<void>
    onStanzaBgAllFile: (event: { target: { files: File[]; value: string } }) => Promise<void>
    onStanzaBgMultiFile: (event: { target: { files: File[]; value: string } }) => Promise<void>
  }
}

function fakeEvent(files: File[]) {
  return { target: { files, value: 'x' } }
}

function png(name: string) {
  return new File([new Uint8Array([1, 2, 3])], name, { type: 'image/png' })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.isLocalId.mockImplementation((id: number | string | null | undefined) => Number(id) < 0)
  mocks.uploadCustomFile.mockResolvedValue({ idFile: 88, url: '/custom/bg.png' })
  mocks.updateCustomLyric.mockResolvedValue(true)
  if (typeof URL.createObjectURL !== 'function') {
    Object.defineProperty(URL, 'createObjectURL', { value: () => 'blob:mock' })
  }
})

describe('RF-1 — upload local de background por estrofe', () => {
  it('remoto: sobe pelo pipeline de assets (kind imagens) e persiste id_file_image', async () => {
    const w = await mountEditor()
    const s = raw(w)
    s.lyrics.value = [
      { id: 5, lyric: 'V1', time: '00:01', timeEnd: '', imageUrl: '' },
    ]
    await s.onStanzaBgFile(fakeEvent([png('fundo.png')]))
    await flushPromises()
    expect(mocks.uploadCustomFile).toHaveBeenCalledWith(expect.any(Uint8Array), 'fundo.png', 'imagens')
    expect(mocks.updateCustomLyric).toHaveBeenCalledWith(5, expect.objectContaining({ id_file_image: 88 }))
    expect(s.lyrics.value[0].imageUrl).toBe('/custom/bg.png')
    w.unmount()
  })

  it('local: grava blob no IndexedDB (imageMediaId) e preenche preview', async () => {
    const w = await mountEditor()
    const s = raw(w)
    s.lyrics.value = [
      { id: -3, lyric: 'V1', time: '00:01', timeEnd: '', imageUrl: '' },
    ]
    await s.onStanzaBgFile(fakeEvent([png('fundo.png')]))
    await flushPromises()
    expect(mocks.uploadCustomFile).not.toHaveBeenCalled()
    expect(mocks.putMedia).toHaveBeenCalledWith('local-lyric--3-bg', expect.any(Uint8Array))
    expect(mocks.updateLocalLyric).toHaveBeenCalledWith(-3, { imageMediaId: 'local-lyric--3-bg' })
    expect(s.lyrics.value[0].imageUrl).toMatch(/^blob:/)
    w.unmount()
  })

  it('falha no upload notifica erro e não altera a estrofe', async () => {
    mocks.uploadCustomFile.mockResolvedValue(null)
    const w = await mountEditor()
    const s = raw(w)
    s.lyrics.value = [{ id: 5, lyric: 'V1', time: '00:01', timeEnd: '', imageUrl: 'https://antiga/img.png' }]
    await s.onStanzaBgFile(fakeEvent([png('x.png')]))
    await flushPromises()
    expect(mocks.updateCustomLyric).not.toHaveBeenCalled()
    expect(s.lyrics.value[0].imageUrl).toBe('https://antiga/img.png')
    expect(s.statusMessage.value).toBeTruthy()
    w.unmount()
  })

  it('campo URL permanece no template (backward compat)', async () => {
    const w = await mountEditor()
    const s = raw(w)
    s.selectedMusicId.value = 10
    s.lyrics.value = [{ id: 5, lyric: 'V1', time: '00:01', timeEnd: '', imageUrl: '' }]
    await flushPromises()
    expect(w.find('input[type="url"]').exists()).toBe(true)
    w.unmount()
  })

  it('botão de upload por estrofe com aria-label acessível', async () => {
    const w = await mountEditor()
    const s = raw(w)
    s.selectedMusicId.value = 10
    s.lyrics.value = [{ id: 5, lyric: 'V1', time: '00:01', timeEnd: '', imageUrl: '' }]
    await flushPromises()
    const btn = w.find('button[data-testid="stanza-bg-upload"]')
    expect(btn.exists()).toBe(true)
    expect(btn.attributes('aria-label')).toBeTruthy()
    w.unmount()
  })
})

describe('RF-2 — todas as estrofes / múltiplos backgrounds', () => {
  it('aplicar a todas: 1 imagem sobe 1x e persiste em todas as estrofes', async () => {
    const w = await mountEditor()
    const s = raw(w)
    s.lyrics.value = [
      { id: 5, lyric: 'V1', time: '00:01', timeEnd: '', imageUrl: '' },
      { id: 6, lyric: 'V2', time: '00:05', timeEnd: '', imageUrl: 'https://velha/x.png' },
    ]
    await s.onStanzaBgAllFile(fakeEvent([png('todas.png')]))
    await flushPromises()
    expect(mocks.uploadCustomFile).toHaveBeenCalledTimes(1)
    expect(mocks.updateCustomLyric).toHaveBeenCalledWith(5, expect.objectContaining({ id_file_image: 88 }))
    expect(mocks.updateCustomLyric).toHaveBeenCalledWith(6, expect.objectContaining({ id_file_image: 88 }))
    expect(s.lyrics.value.every((st) => st.imageUrl === '/custom/bg.png')).toBe(true)
    w.unmount()
  })

  it('múltiplos: N imagens → atribuição sequencial, excedente ignora com aviso', async () => {
    mocks.uploadCustomFile.mockImplementation(
      async (_b, name) => ({
        idFile: name === 'a.png' ? 11 : 22,
        url: `/custom/${name}`,
      }),
    )
    const w = await mountEditor()
    const s = raw(w)
    s.lyrics.value = [
      { id: 5, lyric: 'V1', time: '00:01', timeEnd: '', imageUrl: '' },
      { id: 6, lyric: 'V2', time: '00:05', timeEnd: '', imageUrl: '' },
    ]
    await s.onStanzaBgMultiFile(fakeEvent([png('a.png'), png('b.png'), png('c.png')]))
    await flushPromises()
    expect(s.lyrics.value[0].imageUrl).toBe('/custom/a.png')
    expect(s.lyrics.value[1].imageUrl).toBe('/custom/b.png')
    expect(mocks.updateCustomLyric).toHaveBeenCalledTimes(2)
    expect(s.statusMessage.value).toContain('1')
    w.unmount()
  })

  it('múltiplos: estrofes restantes mantêm o background que tinham', async () => {
    mocks.uploadCustomFile.mockResolvedValue({ idFile: 11, url: '/custom/a.png' })
    const w = await mountEditor()
    const s = raw(w)
    s.lyrics.value = [
      { id: 5, lyric: 'V1', time: '00:01', timeEnd: '', imageUrl: '' },
      { id: 6, lyric: 'V2', time: '00:05', timeEnd: '', imageUrl: 'https://mantida/x.png' },
    ]
    await s.onStanzaBgMultiFile(fakeEvent([png('a.png')]))
    await flushPromises()
    expect(s.lyrics.value[1].imageUrl).toBe('https://mantida/x.png')
    w.unmount()
  })

  it('UI: botões de aplicar a todas e vários backgrounds existem', async () => {
    const w = await mountEditor()
    const s = raw(w)
    s.selectedMusicId.value = 10
    s.lyrics.value = [{ id: 5, lyric: 'V1', time: '00:01', timeEnd: '', imageUrl: '' }]
    await flushPromises()
    expect(w.find('button[data-testid="stanza-bg-all-btn"]').exists()).toBe(true)
    expect(w.find('button[data-testid="stanza-bg-multi-btn"]').exists()).toBe(true)
    w.unmount()
  })
})

describe('RF-3 — cards compactos estáveis na rolagem', () => {
  it('textarea com altura limitada e resize desabilitado (card não cresce)', async () => {
    const w = await mountEditor()
    const s = raw(w)
    s.selectedMusicId.value = 10
    s.lyrics.value = Array.from({ length: 25 }, (_, i) => ({
      id: i + 1,
      lyric: `Verso ${i + 1}`,
      time: '00:01',
      timeEnd: '',
      imageUrl: '',
    }))
    await flushPromises()
    const textareas = w.findAll('textarea.editor__textarea')
    expect(textareas.length).toBeGreaterThanOrEqual(20)
    for (const ta of textareas) {
      expect(ta.attributes('rows')).toBe('4')
    }
    const source = readFileSync('src/modules/media/views/MediaEditorView.vue', 'utf8')
    expect(source).toMatch(/\.editor__textarea[\s\S]*?resize:\s*none/)
    expect(source).toMatch(/\.editor__textarea[\s\S]*?max-height:/)
    w.unmount()
  })
})

describe('UX: link blob: NÃO aparece pro usuário (badge + remover)', () => {
  it('bg local (blob:) esconde o campo URL e mostra badge "Imagem local"', async () => {
    const w = await mountEditor()
    const s = raw(w)
    s.selectedMusicId.value = -7
    s.lyrics.value = [{ id: -3, lyric: 'V1', time: '00:01', timeEnd: '', imageUrl: 'blob:https://app/x' }]
    await flushPromises()
    expect(w.find('input[type="url"]').exists()).toBe(false)
    const badge = w.find('[data-testid="stanza-bg-local-badge"]')
    expect(badge.exists()).toBe(true)
    expect(badge.text()).toContain('Imagem local')
    w.unmount()
  })

  it('remover bg local: limpa imageMediaId (IndexedDB) e a estrofe', async () => {
    const w = await mountEditor()
    const s = raw(w) as unknown as {
      lyrics: { value: Stanza[] }
      selectedMusicId: { value: number | null }
      onStanzaBgRemove: (index: number) => Promise<void>
    }
    s.selectedMusicId.value = -7
    s.lyrics.value = [{ id: -3, lyric: 'V1', time: '00:01', timeEnd: '', imageUrl: 'blob:https://app/x' }]
    await flushPromises()
    await s.onStanzaBgRemove(0)
    await flushPromises()
    expect(mocks.updateLocalLyric).toHaveBeenCalledWith(-3, { imageMediaId: null, image_url: null })
    expect(s.lyrics.value[0].imageUrl).toBe('')
    w.unmount()
  })

  it('remover bg remoto: zera id_file_image e a estrofe', async () => {
    const w = await mountEditor()
    const s = raw(w) as unknown as {
      lyrics: { value: Stanza[] }
      selectedMusicId: { value: number | null }
      onStanzaBgRemove: (index: number) => Promise<void>
    }
    s.selectedMusicId.value = 10
    s.lyrics.value = [{ id: 5, lyric: 'V1', time: '00:01', timeEnd: '', imageUrl: '/files/bg.png' }]
    await flushPromises()
    await s.onStanzaBgRemove(0)
    await flushPromises()
    expect(mocks.updateCustomLyric).toHaveBeenCalledWith(5, { id_file_image: null })
    expect(s.lyrics.value[0].imageUrl).toBe('')
    w.unmount()
  })
})

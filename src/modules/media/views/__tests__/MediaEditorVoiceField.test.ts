// @vitest-environment jsdom
// SPEC-vozes-editor-preview-wysiwyg-v1.0.0 (T2): campo "Voz/label (opcional)" por
// slide — carrega lyric_aux, edita auxLyric e envia aux_lyric no save da estrofe.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(() => null as null | { token: string }),
  fetchMock: vi.fn(),
}))

vi.mock('../../services/auth-client', () => ({
  getAuthSession: mocks.getSession,
}))

import { tPtBR } from '../../../../test/i18n-stub'

vi.mock('vue-router', () => ({
  useRoute: () => ({ name: 'media-editor', path: '/media/editor', query: {} }),
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: tPtBR, locale: { value: 'pt-BR' } }),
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
  isLocalId: vi.fn((id: number | string | null | undefined) => Number(id) < 0),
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
  listCustomCollections: vi.fn(async () => [
    { id: 3, name: 'Adoração', coverUrl: null, musicsCount: 1, isOwner: true },
  ]),
  listCustomMusics: vi.fn(async () => [
    { id: 7, name: 'Louvai a Deus', officialMusicId: null },
  ]),
  createCustomCollection: vi.fn(async () => ({ id: 9 })),
  createCustomMusic: vi.fn(async () => ({ id: -5 })),
  createCustomLyric: vi.fn(async () => null),
  updateCustomLyric: vi.fn(async () => true),
  updateCustomMusic: vi.fn(async () => null),
  updateCustomCollection: vi.fn(async () => null),
  deleteCustomCollection: vi.fn(async () => true),
  deleteCustomMusic: vi.fn(async () => true),
  deleteCustomLyric: vi.fn(async () => true),
  uploadCustomFile: vi.fn(async () => null),
  audioDataUrlFromBase64: (b64: string) => `data:audio/mpeg;base64,${b64}`,
  customApiUrl: (p: string) => `https://api.test/v1/custom${p}`,
  customFileUrl: (p: string) => `/files/${p}`,
  addOfficialMusicToCollection: vi.fn(async () => null),
  copyCustomMusic: vi.fn(async () => null),
  listAllCustomMusics: vi.fn(async () => []),
  resolveMediaTrack: vi.fn(async () => null),
}))

import MediaEditorView from '../MediaEditorView.vue'
import { createCustomLyric, updateCustomLyric } from '../../services/custom-catalog'

vi.mocked(updateCustomLyric).mockResolvedValue(true)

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
  // v3.2: painéis viraram comboboxes — abre os popovers p/ manter os
  // asserts de DOM legados funcionando (guardas semânticas seguem valendo).
  const csel = w.find('[data-testid="collection-select"]')
  if (csel.exists()) { await csel.trigger('click'); await flushPromises() }
  return w
}

function btn(w: ReturnType<typeof mount>, text: string) {
  return w.findAll('button').find((b) => b.text().trim().includes(text))
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getSession.mockReturnValue({ token: 'tok' })
  global.fetch = mocks.fetchMock as unknown as typeof fetch
  mocks.fetchMock.mockImplementation(async (url: string) => {
    if (String(url).includes('/musics/7')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          name: 'Louvai a Deus',
          audio_url: null,
          official_music_id: null,
          lyrics: [
            { id_lyric: 11, lyric: 'Louvai a Deus', time: '00:01', time_end: null, image_url: null, lyric_aux: 'Homens' },
            { id_lyric: 12, lyric: 'Louvai a Deus', time: '00:05', time_end: null, image_url: null, lyric_aux: null },
          ],
        }),
      }
    }
    return { ok: true, status: 200, json: async () => ({}) }
  })
})

describe('SPEC vozes T2 — campo Voz/label por slide', () => {
  it('carrega lyric_aux da API no campo de voz (slide 1) e vazio no slide 2', async () => {
    const w = await mountEditor()
    const _st = w.vm.$.devtoolsRawSetupState as unknown as Record<string, never> & { collectionMenuOpen: { value: boolean } }
    if (!_st.collectionMenuOpen?.value) {
      const _csel0 = w.find('[data-testid="collection-select"]')
      if (_csel0.exists()) { await _csel0.trigger('click'); await flushPromises() }
    }

    await btn(w, 'Adoração')!.trigger('click')
    await flushPromises()
    const _msel = w.find('[data-testid="music-select"]')
    if (_msel.exists()) { await _msel.trigger('click'); await flushPromises() }
    await flushPromises()
    await btn(w, 'Louvai a Deus')!.trigger('click')
    await flushPromises()

    const inputs = w.findAll('input[data-testid="stanza-voice-input"]')
    expect(inputs).toHaveLength(2)
    expect((inputs[0]!.element as HTMLInputElement).value).toBe('Homens')
    expect((inputs[1]!.element as HTMLInputElement).value).toBe('')
  })

  it('edita o campo e o save da estrofe envia aux_lyric', async () => {
    const w = await mountEditor()
    const _st = w.vm.$.devtoolsRawSetupState as unknown as Record<string, never> & { collectionMenuOpen: { value: boolean } }
    if (!_st.collectionMenuOpen?.value) {
      const _csel0 = w.find('[data-testid="collection-select"]')
      if (_csel0.exists()) { await _csel0.trigger('click'); await flushPromises() }
    }

    await btn(w, 'Adoração')!.trigger('click')
    await flushPromises()
    const _msel = w.find('[data-testid="music-select"]')
    if (_msel.exists()) { await _msel.trigger('click'); await flushPromises() }
    await flushPromises()
    await btn(w, 'Louvai a Deus')!.trigger('click')
    await flushPromises()

    const inputs = w.findAll('input[data-testid="stanza-voice-input"]')
    await inputs[0]!.setValue('Mulheres')

    const saveButtons = w.findAll('button').filter((b) => b.text().includes('Salvar'))
    await saveButtons[0]!.trigger('click')
    await flushPromises()

    expect(updateCustomLyric).toHaveBeenCalledWith(11, expect.objectContaining({ aux_lyric: 'Mulheres' }))
  })

  it('limpar o campo e salvar envia aux_lyric vazio (ADR-5)', async () => {
    const w = await mountEditor()
    const _st = w.vm.$.devtoolsRawSetupState as unknown as Record<string, never> & { collectionMenuOpen: { value: boolean } }
    if (!_st.collectionMenuOpen?.value) {
      const _csel0 = w.find('[data-testid="collection-select"]')
      if (_csel0.exists()) { await _csel0.trigger('click'); await flushPromises() }
    }

    await btn(w, 'Adoração')!.trigger('click')
    await flushPromises()
    const _msel = w.find('[data-testid="music-select"]')
    if (_msel.exists()) { await _msel.trigger('click'); await flushPromises() }
    await flushPromises()
    await btn(w, 'Louvai a Deus')!.trigger('click')
    await flushPromises()

    const inputs = w.findAll('input[data-testid="stanza-voice-input"]')
    await inputs[0]!.setValue('')

    const saveButtons = w.findAll('button').filter((b) => b.text().includes('Salvar'))
    await saveButtons[0]!.trigger('click')
    await flushPromises()

    expect(updateCustomLyric).toHaveBeenCalledWith(11, expect.objectContaining({ aux_lyric: '' }))
  })
})

describe('SPEC vozes T3 — massa textual reconhece marcadores de voz', () => {
  beforeEach(async () => {
    vi.mocked(createCustomLyric).mockClear()
    vi.mocked(createCustomLyric).mockResolvedValue({ id: 20 } as never)
  })

  it('"Homens: A\\nMulheres: B" cria 2 frases com aux_lyric separado e lyric SEM prefixo', async () => {
    const w = await mountEditor()
    const _st = w.vm.$.devtoolsRawSetupState as unknown as Record<string, never> & { collectionMenuOpen: { value: boolean } }
    if (!_st.collectionMenuOpen?.value) {
      const _csel0 = w.find('[data-testid="collection-select"]')
      if (_csel0.exists()) { await _csel0.trigger('click'); await flushPromises() }
    }

    await btn(w, 'Adoração')!.trigger('click')
    await flushPromises()
    const _msel = w.find('[data-testid="music-select"]')
    if (_msel.exists()) { await _msel.trigger('click'); await flushPromises() }
    await flushPromises()
    await btn(w, 'Louvai a Deus')!.trigger('click')
    await flushPromises()

    await w.find('[data-testid="paste-lyric-btn"]').trigger('click')
    const textarea = document.querySelector<HTMLTextAreaElement>('[data-testid="paste-lyric-textarea"]')!
    // EDITOR-LETRA-BLOCO: o modal abre pré-preenchido; as 2 frases existentes
    // (11/12) ficam intocadas e as 2 novas no fim viram create.
    textarea.value = `${textarea.value}\nHomens: A\nMulheres: B`
    textarea.dispatchEvent(new Event('input'))
    await flushPromises()
    ;(document.querySelector('[data-testid="paste-lyric-confirm"]') as HTMLElement).click()
    await flushPromises()

    expect(createCustomLyric).toHaveBeenCalledTimes(2)
    expect(createCustomLyric).toHaveBeenNthCalledWith(1, 7, expect.objectContaining({
      lyric: 'A',
      aux_lyric: 'Homens:',
    }))
    expect(createCustomLyric).toHaveBeenNthCalledWith(2, 7, expect.objectContaining({
      lyric: 'B',
      aux_lyric: 'Mulheres:',
    }))

    // push local também carrega a voz para o campo exibir
    const inputs = w.findAll('input[data-testid="stanza-voice-input"]')
    const last2 = inputs.slice(-2)
    expect((last2[0]!.element as HTMLInputElement).value).toBe('Homens:')
    expect((last2[1]!.element as HTMLInputElement).value).toBe('Mulheres:')
  })

  it('linha sem marcador cria frase sem aux_lyric (vox vazia)', async () => {
    const w = await mountEditor()
    const _st = w.vm.$.devtoolsRawSetupState as unknown as Record<string, never> & { collectionMenuOpen: { value: boolean } }
    if (!_st.collectionMenuOpen?.value) {
      const _csel0 = w.find('[data-testid="collection-select"]')
      if (_csel0.exists()) { await _csel0.trigger('click'); await flushPromises() }
    }

    await btn(w, 'Adoração')!.trigger('click')
    await flushPromises()
    const _msel = w.find('[data-testid="music-select"]')
    if (_msel.exists()) { await _msel.trigger('click'); await flushPromises() }
    await flushPromises()
    await btn(w, 'Louvai a Deus')!.trigger('click')
    await flushPromises()

    await w.find('[data-testid="paste-lyric-btn"]').trigger('click')
    const textarea = document.querySelector<HTMLTextAreaElement>('[data-testid="paste-lyric-textarea"]')!
    textarea.value = `${textarea.value}\nfrase normal`
    textarea.dispatchEvent(new Event('input'))
    await flushPromises()
    ;(document.querySelector('[data-testid="paste-lyric-confirm"]') as HTMLElement).click()
    await flushPromises()

    expect(createCustomLyric).toHaveBeenCalledTimes(1)
    const payload = vi.mocked(createCustomLyric).mock.calls[0]![1] as Record<string, unknown>
    expect(payload['lyric']).toBe('frase normal')
    expect('aux_lyric' in payload ? payload['aux_lyric'] : undefined).toBeFalsy()
  })
})

describe('SPEC vozes T4 — round-trip .slja preserva a voz', () => {
  function raw(w: Awaited<ReturnType<typeof mountEditor>>) {
    return w.vm.$.devtoolsRawSetupState as unknown as {
      selectedCollectionId: { value: number | null }
      selectedMusicId: { value: number | null }
      musicName: { value: string }
      lyrics: { value: Array<Record<string, unknown>> }
      onExportSlja: () => Promise<void>
      onImportFile: (ev: Event) => Promise<void>
    }
  }

  function fakeFileEvent(name: string, buffer: ArrayBuffer): Event {
    const file = new File([buffer], name)
    Object.defineProperty(file, 'arrayBuffer', { value: async () => buffer })
    const input = document.createElement('input')
    Object.defineProperty(input, 'files', { value: [file] })
    const ev = new Event('change')
    Object.defineProperty(ev, 'target', { value: input })
    return ev
  }

  it('export grava auxiliaryLyric da estrofe (vazio → undefined)', async () => {
    const { buildSlja } = await import('../../../../shared/services/slja')
    vi.mocked(buildSlja).mockClear()
    vi.mocked(buildSlja).mockResolvedValue(new ArrayBuffer(8) as never)
    const createObjectURL = vi.fn(() => 'blob:fake')
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL: vi.fn() })

    const w = await mountEditor()
    const s = raw(w)
    s.selectedCollectionId.value = 3
    s.selectedMusicId.value = 7
    s.musicName.value = 'Round Trip'
    s.lyrics.value = [
      { id: 11, lyric: 'Verso com voz', auxLyric: 'Homens:', time: '00:01', timeEnd: '', imageUrl: '' },
      { id: 12, lyric: 'Verso sem voz', auxLyric: '', time: '00:05', timeEnd: '', imageUrl: '' },
    ]
    await s.onExportSlja()

    expect(buildSlja).toHaveBeenCalled()
    const archive = vi.mocked(buildSlja).mock.calls[0]![0] as {
      slides: Array<{ lyric: string; auxiliaryLyric?: string; type: string }>
    }
    const withVoice = archive.slides.find((sl) => sl.lyric === 'Verso com voz')!
    expect(withVoice).toBeDefined()
    expect(withVoice.auxiliaryLyric).toBe('Homens:')
    const withoutVoice = archive.slides.find((sl) => sl.lyric === 'Verso sem voz')!
    expect(withoutVoice.auxiliaryLyric).toBeFalsy()

    w.unmount()
    vi.unstubAllGlobals()
  })

  it('import de .slja com letra_aux cria estrofe com voz (aux_lyric no create)', async () => {
    const { parseSljaFile, buildSlja } = await import('../../../../shared/services/slja')
    vi.mocked(buildSlja).mockClear()
    vi.mocked(parseSljaFile).mockResolvedValue({
      title: 'Hino Vozes',
      version: 'piano-web-editor',
      audio: null,
      images: [],
      slides: [
        { order: 1, type: 'CAPA', lyric: 'Hino Vozes', timeMs: 0 },
        { order: 2, type: 'LETRA', lyric: 'Verso importado', timeMs: 5000, auxiliaryLyric: 'Homens:' },
      ],
    } as never)
    vi.mocked(createCustomLyric).mockClear()
    vi.mocked(createCustomLyric).mockResolvedValue({ id: 21 } as never)

    const w = await mountEditor()
    await raw(w).onImportFile(fakeFileEvent('hino-vozes.slja', new ArrayBuffer(8)))
    await flushPromises()

    expect(createCustomLyric).toHaveBeenCalledWith(
      expect.any(Number),
      expect.objectContaining({ lyric: 'Verso importado', aux_lyric: 'Homens:' }),
    )
    const inputs = w.findAll('input[data-testid="stanza-voice-input"]')
    const imported = inputs.find((i) => (i.element as HTMLInputElement).value === 'Homens:')
    expect(imported).toBeDefined()
    w.unmount()
  })
})

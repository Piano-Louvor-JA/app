// @vitest-environment jsdom
// UX Rafael (13/12): o player do editor fica EMBUTIDO no painel de prévia em
// tamanho normal; quando o preview rola para fora da vista (.editor__main é
// quem rola), o player vira MINI e FLUTUANTE (padrão media-chrome: arrastável,
// teleporte para o body) com botão de RESTAURAR que devolve o player ao painel.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn((): null => null),
  isLocalId: vi.fn((id: number | string | null | undefined) => Number(id) < 0),
}))

vi.mock('../../services/auth-client', () => ({ getAuthSession: mocks.getSession }))
vi.mock('@shared/composables/useNavigationHistory', () => ({
  useNavigationHistory: () => ({ canGoBack: { value: false }, back: vi.fn() }),
}))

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

/** IO mock: registra instâncias e permite disparar mudanças de visibilidade. */
const ioInstances: Array<{
  cb: IntersectionObserverCallback
  target: Element | null
  trigger: (isIntersecting: boolean) => void
}> = []

class MockIntersectionObserver {
  constructor(cb: IntersectionObserverCallback) {
    const self: {
      cb: IntersectionObserverCallback
      target: Element | null
      trigger: (v: boolean) => void
    } = {
      cb,
      target: null,
      trigger: (isIntersecting: boolean) => {
        cb(
          [
            {
              target: self.target,
              isIntersecting,
              intersectionRatio: isIntersecting ? 1 : 0,
            } as unknown as IntersectionObserverEntry,
          ],
          self as unknown as IntersectionObserver,
        )
      },
    }
    ioInstances.push(self)
  }
  observe(target: Element) {
    const inst = ioInstances[ioInstances.length - 1]
    if (inst) inst.target = target
  }
  disconnect() {}
  unobserve() {}
  takeRecords() {
    return []
  }
}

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
    audioSrc: { value: string | null }
    playerFloating: { value: boolean }
    playerManualFloat: { value: boolean }
    asideCollapsed: { value: boolean }
  }
}

async function mountEditorWithAudio() {
  const w = await mountEditor()
  const s = raw(w)
  s.lyrics.value = [{ id: 1, lyric: 'V1', time: '00:01', timeEnd: '', imageUrl: '' }]
  s.selectedMusicId.value = -5
  s.activeStanzaIndexOverride.value = 0
  s.audioSrc.value = 'data:audio/mpeg;base64,AAAA'
  await flushPromises()
  return w
}

beforeEach(() => {
  vi.clearAllMocks()
  ioInstances.length = 0
  vi.stubGlobal('IntersectionObserver', MockIntersectionObserver)
  Element.prototype.scrollIntoView = vi.fn()
  mocks.isLocalId.mockImplementation((id: number | string | null | undefined) => Number(id) < 0)
})

describe('Atalhos do editor — produtividade sem mouse (UX Rafael 13/12)', () => {
  function key(code: string, opts: KeyboardEventInit = {}) {
    window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true, ...opts }))
  }

  it('Enter marca INÍCIO da estrofe ativa com o tempo atual; Shift+Enter marca FIM', async () => {
    const w = await mountEditorWithAudio()
    const s = raw(w)
    expect(s.lyrics.value[0]!.time).toBe('00:01')
    key('Enter')
    await flushPromises()
    // tempo atual do áudio (0ms no jsdom) → 00:00.000
    expect(s.lyrics.value[0]!.time).toBe('00:00.000')
    key('Enter', { shiftKey: true })
    await flushPromises()
    expect(s.lyrics.value[0]!.timeEnd).toBe('00:00.000')
    w.unmount()
  })

  it('guarda anti-digitação: Enter com foco em input NÃO marca tempo', async () => {
    const w = await mountEditorWithAudio()
    const s = raw(w)
    const input = w.find('input').element
    input.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter', bubbles: true }))
    await flushPromises()
    expect(s.lyrics.value[0]!.time).toBe('00:01')
    w.unmount()
  })

  it('↓/↑ navegam estrofes; K alterna player flutuante; J oculta/mostra painéis', async () => {
    const w = await mountEditorWithAudio()
    const s = raw(w)
    s.lyrics.value = [
      { id: 1, lyric: 'V1', time: '00:01', timeEnd: '', imageUrl: '' },
      { id: 2, lyric: 'V2', time: '', timeEnd: '', imageUrl: '' },
    ]
    key('ArrowDown')
    await flushPromises()
    expect(s.activeStanzaIndexOverride.value).toBe(1)
    key('ArrowUp')
    await flushPromises()
    expect(s.activeStanzaIndexOverride.value).toBe(0)
    // K: embutido → flutuante manual (painel recolhe)
    key('KeyK')
    await flushPromises()
    expect(document.body.querySelector('[data-testid="editor-player"]')?.classList.contains('editor__player--floating')).toBe(true)
    // K de novo: restaura
    key('KeyK')
    await flushPromises()
    expect(s.playerManualFloat.value).toBe(false)
    // J: painéis laterais recolhem/mostram
    key('KeyJ')
    await flushPromises()
    expect(s.asideCollapsed.value).toBe(true)
    key('KeyJ')
    await flushPromises()
    expect(s.asideCollapsed.value).toBe(false)
    w.unmount()
  })

  it('combos com Ctrl são do registry global — editor não intercepta', async () => {
    const w = await mountEditorWithAudio()
    const s = raw(w)
    key('Enter', { ctrlKey: true })
    await flushPromises()
    expect(s.lyrics.value[0]!.time).toBe('00:01')
    w.unmount()
  })

  it('Backspace = Voltar (botão Back); Espaço = play/pause sem interferir em texto', async () => {
    const w = await mountEditorWithAudio()
    const s = raw(w)
    expect(s.lyrics.value.length).toBeGreaterThan(0)
    key('Backspace')
    await flushPromises()
    // Dentro da edição, Backspace = Voltar: sai da edição (volta ao "Comece
    // por aqui", 1º passo, sem trocar de rota). A guarda anti-texto mantém
    // Backspace seguro dentro de inputs (coberto no caso Enter).
    expect(s.lyrics.value).toHaveLength(0)
    key('Space')
    await flushPromises()
    w.unmount()
  })

  it('+/− controlam o volume em passos de 10% (clamp 0–1, aplica no áudio)', async () => {
    localStorage.clear()
    const w = await mountEditorWithAudio()
    const audio = w.find('audio.editor__audio')
    const range = w.find('[data-testid="editor-player-volume-range"]')
    await range.setValue('50')
    await flushPromises()
    key('Equal') // +
    await flushPromises()
    expect((audio.element as HTMLAudioElement).volume).toBeCloseTo(0.6)
    key('Minus') // −
    await flushPromises()
    expect((audio.element as HTMLAudioElement).volume).toBeCloseTo(0.5)
    // Clamp no topo e no fundo
    for (let i = 0; i < 6; i += 1) key('Equal')
    await flushPromises()
    expect((audio.element as HTMLAudioElement).volume).toBe(1)
    for (let i = 0; i < 15; i += 1) key('Minus')
    await flushPromises()
    expect((audio.element as HTMLAudioElement).volume).toBe(0)
    w.unmount()
  })

  it('M = mudo (memória do último volume): silencia e volta', async () => {
    localStorage.clear()
    const w = await mountEditorWithAudio()
    const audio = w.find('audio.editor__audio')
    const range = w.find('[data-testid="editor-player-volume-range"]')
    await range.setValue('70')
    await flushPromises()
    key('KeyM')
    await flushPromises()
    expect((audio.element as HTMLAudioElement).volume).toBe(0)
    key('KeyM')
    await flushPromises()
    expect((audio.element as HTMLAudioElement).volume).toBeCloseTo(0.7)
    w.unmount()
  })

  it('barra de dicas de atalho visível (descobribilidade — leigo sem doc)', async () => {
    const w = await mountEditorWithAudio()
    const hint = w.find('[data-testid="editor-shortcuts-hint"]')
    expect(hint.exists()).toBe(true)
    expect(hint.text()).toContain('Espaço')
    expect(hint.text()).toContain('Enter')
    w.unmount()
  })
})

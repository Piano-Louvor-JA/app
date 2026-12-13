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

describe('Player do editor — flutuante ao rolar, restaurável (UX Rafael)', () => {
  it('default: player EMBUTIDO no preview (não flutuante) enquanto visível', async () => {
    const w = await mountEditorWithAudio()
    const player = w.find('[data-testid="editor-player"]')
    expect(player.exists()).toBe(true)
    expect(player.classes()).not.toContain('editor__player--floating')
    expect(w.find('[data-testid="editor-player-restore"]').exists()).toBe(false)
    w.unmount()
  })

  it('preview sai da vista → player vira flutuante (teleport body) com botão restaurar', async () => {
    const w = await mountEditorWithAudio()
    const s = raw(w)
    const io = ioInstances.at(-1)
    expect(io).toBeTruthy()
    io!.trigger(false)
    await flushPromises()
    expect(s.playerFloating.value).toBe(true)
    const floating = document.body.querySelector('[data-testid="editor-player"]')
    expect(floating).toBeTruthy()
    expect(floating!.classList.contains('editor__player--floating')).toBe(true)
    expect(document.body.querySelector('[data-testid="editor-player-restore"]')).toBeTruthy()
    w.unmount()
  })

  it('restaurar → scrollIntoView do preview e player volta ao painel', async () => {
    const w = await mountEditorWithAudio()
    const s = raw(w)
    const io = ioInstances.at(-1)
    io!.trigger(false)
    await flushPromises()
    const restore = document.body.querySelector<HTMLButtonElement>('[data-testid="editor-player-restore"]')
    restore!.click()
    await flushPromises()
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
    // Observador devolve o player ao painel quando o preview volta à vista.
    io!.trigger(true)
    await flushPromises()
    expect(s.playerFloating.value).toBe(false)
    expect(w.find('[data-testid="editor-player"]').exists()).toBe(true)
    expect(document.body.querySelector('[data-testid="editor-player"]')).toBeNull()
    w.unmount()
  })

  it('sem áudio não há player (nem flutuante)', async () => {
    const w = await mountEditor()
    const io = ioInstances.at(-1)
    io?.trigger(false)
    await flushPromises()
    expect(document.body.querySelector('[data-testid="editor-player"]')).toBeNull()
    w.unmount()
  })

  it('UX 13/12: botão minimizar (COM ícone) oculta o player do painel → só o flutuante; restaurável', async () => {
    const w = await mountEditorWithAudio()
    // Player embutido com botão de minimizar para o modo flutuante
    const minimize = w.find('[data-testid="editor-player-minimize"]')
    expect(minimize.exists()).toBe(true)
    expect(minimize.find('i').classes()).toContain('ti-picture-in-picture')
    minimize.trigger('click')
    await flushPromises()
    // Painel não tem mais o player; o flutuante (teleport body) apareceu
    const floating = document.body.querySelector('[data-testid="editor-player"]')
    expect(floating).toBeTruthy()
    expect(floating!.classList.contains('editor__player--floating')).toBe(true)
    // UX 13/12 final: o PAINEL DE PRÉVIA inteiro se recolhe (libera o espaço
    // da view) — só o flutuante permanece; áudio segue no DOM tocando.
    expect(w.find('[data-testid="editor-preview"]').classes()).toContain('editor__preview--hidden')
    expect(w.find('audio.editor__audio').exists()).toBe(true)
    // Restaurar devolve ao painel
    const restore = document.body.querySelector<HTMLButtonElement>('[data-testid="editor-player-restore"]')
    restore!.click()
    await flushPromises()
    expect(document.body.querySelector('[data-testid="editor-player"]')).toBeNull()
    expect(w.find('[data-testid="editor-player"]').exists()).toBe(true)
    w.unmount()
  })

  it('UX 13/12: controle de volume — aplica no áudio e persiste', async () => {
    localStorage.clear()
    const w = await mountEditorWithAudio()
    const audio = w.find('audio.editor__audio')
    expect(audio.exists()).toBe(true)
    const range = w.find('[data-testid="editor-player-volume-range"]')
    expect(range.exists()).toBe(true)
    await range.setValue('50')
    await flushPromises()
    expect((audio.element as HTMLAudioElement).volume).toBeCloseTo(0.5)
    expect(localStorage.getItem('media.editorPlayerVolume')).toBe('0.5')
    w.unmount()
  })

  it('UX 13/12 v3: mute com memória — silencia e volta ao último volume', async () => {
    localStorage.clear()
    const w = await mountEditorWithAudio()
    const audio = w.find('audio.editor__audio')
    const range = w.find('[data-testid="editor-player-volume-range"]')
    await range.setValue('60')
    await flushPromises()
    expect((audio.element as HTMLAudioElement).volume).toBeCloseTo(0.6)
    // Mute: guarda 0.6 e zera
    await w.find('[data-testid="editor-player-mute"]').trigger('click')
    await flushPromises()
    expect((audio.element as HTMLAudioElement).volume).toBe(0)
    // Des-mute: volta a 0.6 (nunca fica preso no zero)
    await w.find('[data-testid="editor-player-mute"]').trigger('click')
    await flushPromises()
    expect((audio.element as HTMLAudioElement).volume).toBeCloseTo(0.6)
    w.unmount()
  })
})

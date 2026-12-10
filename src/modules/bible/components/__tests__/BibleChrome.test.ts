// @vitest-environment jsdom
/**
 * BibleChrome — prévia + play/stop flutuantes da Bíblia: visível na rota da
 * Bíblia e, fora dela, só enquanto projeta; arrastável com posição salva.
 */
import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'
import { createI18n } from 'vue-i18n'

import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'
import {
  loadFloatingPosition,
  saveFloatingPosition,
} from '@shared/services/floating-position'

import bibleLocale from '../../locales/pt-BR'
import type { BibleSelection } from '../../types/bible'
import BibleChrome from '../BibleChrome.vue'
import { useInAppProjectionMinimized } from '@shared/composables/useInAppProjectionMinimized'

it('restaura a projeção pelo controle flutuante existente, sem navegar nem encerrar', async () => {
  const minimized = useInAppProjectionMinimized('bible')
  minimized.value = true
  const w = mountChrome()
  const button = w.find('.bible-chrome__icon-btn')
  expect(button.exists()).toBe(true)
  await button.trigger('click')
  expect(minimized.value).toBe(false)
  expect(push).not.toHaveBeenCalled()
  expect(store.clearProjectionWindow).not.toHaveBeenCalled()
})

const route = reactive<{ meta: Record<string, unknown> }>({ meta: { navKey: 'bible' } })
const push = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
const bridge = vi.hoisted(() => ({
  onModuleNavigate: null as ((d: string) => void) | null,
}))

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ push }),
}))

vi.mock('@shared/services/desktop-bridge', () => ({
  isDesktopApp: () => false,
  isElectronShell: () => false,
  isWindowsDesktop: () => false,
  getDesktopBridge: () => ({
    projection: {
      onModuleNavigate: (cb: (d: string) => void) => {
        bridge.onModuleNavigate = cb
        return () => {
          bridge.onModuleNavigate = null
        }
      },
    },
  }),
}))

const readSettings = vi.hoisted(() =>
  vi.fn(() => ({ backgroundColor: '#101010' as string | null, backgroundImage: 'stage:x' })),
)
const resolveBg = vi.hoisted(() => vi.fn((): string | null => 'http://localhost/img/bg.png'))

vi.mock('../../../settings/services/stage-settings-runtime', () => ({
  readEffectiveStageSettings: readSettings,
}))
vi.mock('../../../settings/types/stage-settings', () => ({
  resolveBackgroundImage: resolveBg,
}))

function emptySelection(): BibleSelection {
  return {
    versionId: null,
    bookId: null,
    versionAbbreviation: '',
    bookName: '',
    chapter: null,
    verses: [],
    scripturalReference: '',
    text: '',
  }
}

const store = reactive({
  isProjecting: false,
  selectedVerses: [] as number[],
  projection: emptySelection(),
  toggleProjection: vi.fn().mockResolvedValue(undefined),
  clearProjectionWindow: vi.fn(),
  goToAdjacentVerse: vi.fn().mockResolvedValue(undefined),
})

vi.mock('../../stores/useBibleStore', () => ({
  useBibleStore: () => store,
}))

const i18n = createI18n({
  legacy: false,
  locale: 'pt-BR',
  messages: { 'pt-BR': bibleLocale },
})

const KEY = USER_PREFERENCE_KEYS.bibleChromePosition
const RECT = { left: 600, top: 500, width: 400, height: 150 }

let wrapper: VueWrapper | null = null

function mountChrome() {
  wrapper = mount(BibleChrome, { global: { plugins: [i18n] } })
  return wrapper
}

function selectVerse() {
  store.selectedVerses = [2]
  store.projection = {
    ...emptySelection(),
    versionId: 1,
    bookId: 1,
    verses: [2],
    scripturalReference: 'Gênesis 6:2 (ARA)',
    text: 'vendo os filhos de Deus que as filhas dos homens eram formosas',
  }
}

function pointer(type: string, x: number, y: number) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  return event
}

beforeEach(() => {
  localStorage.clear()
  route.meta = { navKey: 'bible' }
  store.isProjecting = false
  store.selectedVerses = []
  store.projection = emptySelection()
  store.toggleProjection.mockClear()
  store.clearProjectionWindow.mockClear()
  store.goToAdjacentVerse.mockClear()
  push.mockClear()
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    ...RECT,
    x: RECT.left,
    y: RECT.top,
    right: RECT.left + RECT.width,
    bottom: RECT.top + RECT.height,
    toJSON: () => ({}),
  } as DOMRect)
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.restoreAllMocks()
})

describe('BibleChrome — visibilidade', () => {
  it('na Bíblia sem versículo: cartão com aviso e play desabilitado', () => {
    const w = mountChrome()
    expect(w.find('.bible-chrome__preview-empty').text()).toBe(bibleLocale.bible.noSelection)
    expect(w.find('.bible-project-fab__btn').attributes('disabled')).toBeDefined()
  })

  it('na Bíblia com versículo: prévia com trecho e referência', () => {
    selectVerse()
    const w = mountChrome()
    expect(w.find('.bible-chrome__preview-text').text()).toContain('vendo os filhos de Deus')
    expect(w.find('.bible-chrome__preview-ref').text()).toBe('Gênesis 6:2 (ARA)')
    expect(w.find('.bible-project-fab__btn').attributes('disabled')).toBeUndefined()
  })

  it('fora da Bíblia: some quando não projeta e fica flutuando enquanto projeta', async () => {
    selectVerse()
    route.meta = { navKey: 'liturgy' }
    const w = mountChrome()
    expect(w.find('.bible-chrome').exists()).toBe(false)

    store.isProjecting = true
    await nextTick()
    expect(w.find('.bible-chrome__preview-text').exists()).toBe(true)
    expect(w.find('.bible-project-fab__btn--active').exists()).toBe(true)

    store.isProjecting = false
    await nextTick()
    expect(w.find('.bible-chrome').exists()).toBe(false)
  })
})

describe('BibleChrome — ações', () => {
  it('play projeta e stop retira da projeção', async () => {
    selectVerse()
    const w = mountChrome()
    await w.find('.bible-project-fab__btn').trigger('click')
    expect(store.toggleProjection).toHaveBeenCalledTimes(1)

    store.isProjecting = true
    await nextTick()
    await w.find('.bible-project-fab__btn').trigger('click')
    expect(store.clearProjectionWindow).toHaveBeenCalledTimes(1)
  })

  it('setas da prévia passam para o versículo anterior/próximo', async () => {
    selectVerse()
    const w = mountChrome()
    const prev = w.find('.bible-chrome__verse-btn--prev')
    expect(prev.attributes('aria-label')).toBe(bibleLocale.bible.previousVerse)
    await prev.trigger('click')
    await w.find('.bible-chrome__verse-btn--next').trigger('click')
    expect(store.goToAdjacentVerse).toHaveBeenNthCalledWith(1, -1)
    expect(store.goToAdjacentVerse).toHaveBeenNthCalledWith(2, 1)
  })

  it('passador via IPC e teclado fora da rota navega versículos', async () => {
    selectVerse()
    store.isProjecting = true
    route.meta = { navKey: 'liturgy' }
    const w = mountChrome()
    expect(bridge.onModuleNavigate).toBeTruthy()
    bridge.onModuleNavigate!('next')
    bridge.onModuleNavigate!('previous')
    expect(store.goToAdjacentVerse).toHaveBeenCalledWith(1)
    expect(store.goToAdjacentVerse).toHaveBeenCalledWith(-1)

    store.goToAdjacentVerse.mockClear()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true }))
    expect(store.goToAdjacentVerse).toHaveBeenCalledWith(1)
    expect(store.goToAdjacentVerse).toHaveBeenCalledWith(-1)
    w.unmount()
  })

  it('setas desabilitadas sem versículo selecionado (projeção ainda no ar)', () => {
    selectVerse()
    store.selectedVerses = []
    const w = mountChrome()
    expect(w.find('.bible-chrome__verse-btn--prev').attributes('disabled')).toBeDefined()
    expect(w.find('.bible-chrome__verse-btn--next').attributes('disabled')).toBeDefined()
  })

  it('cliques rápidos nas setas não devolvem o painel ao canto nem iniciam arraste', async () => {
    selectVerse()
    saveFloatingPosition(KEY, { x: 100, y: 100 })
    const w = mountChrome()
    const next = w.find('.bible-chrome__verse-btn--next')
    next.element.dispatchEvent(pointer('pointerdown', 650, 520))
    window.dispatchEvent(pointer('pointermove', 300, 300))
    window.dispatchEvent(pointer('pointerup', 300, 300))
    await next.trigger('dblclick')
    await w.find('.bible-chrome__verse-btn--prev').trigger('dblclick')
    expect((w.find('.bible-chrome').element as HTMLElement).style.left).toBe('100px')
    expect(loadFloatingPosition(KEY)).toEqual({ x: 100, y: 100 })
  })

  it('botão de abrir a Bíblia: só fora da Bíblia e leva de volta ao leitor', async () => {
    selectVerse()
    const onBible = mountChrome()
    expect(onBible.find('.bible-chrome__icon-btn').exists()).toBe(false)
    onBible.unmount()

    route.meta = { navKey: 'liturgy' }
    store.isProjecting = true
    const w = mountChrome()
    const open = w.find('.bible-chrome__icon-btn')
    expect(open.attributes('aria-label')).toBe(bibleLocale.bible.openReader)
    await open.trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'bible' })
  })
})

describe('BibleChrome — miniatura', () => {
  it('usa cor e imagem do palco da Bíblia', () => {
    selectVerse()
    const style = mountChrome().find('.bible-chrome__preview').attributes('style') ?? ''
    expect(style).toContain('background-color: rgb(16, 16, 16)')
    expect(style).toContain('bg.png')
  })

  it('sem cor nem imagem no palco: fundo preto e sem url()', () => {
    readSettings.mockReturnValueOnce({ backgroundColor: null, backgroundImage: 'stage:x' })
    resolveBg.mockReturnValueOnce(null)
    const style = mountChrome().find('.bible-chrome__preview').attributes('style') ?? ''
    expect(style).toContain('background-color: rgb(0, 0, 0)')
    expect(style).not.toContain('url(')
  })
})

describe('BibleChrome — arrastar', () => {
  it('arrasta pela prévia e salva a posição só da Bíblia', async () => {
    selectVerse()
    const w = mountChrome()
    const preview = w.find('.bible-chrome__preview')
    expect(preview.attributes('title')).toBe(bibleLocale.bible.chromeDragHint)

    preview.element.dispatchEvent(pointer('pointerdown', 650, 520))
    window.dispatchEvent(pointer('pointermove', 450, 320))
    await nextTick()
    expect(w.find('.bible-chrome').classes()).toContain('bible-chrome--dragging')

    window.dispatchEvent(pointer('pointerup', 450, 320))
    await nextTick()
    const root = w.find('.bible-chrome').element as HTMLElement
    expect(root.style.left).toBe('400px')
    expect(root.style.top).toBe('300px')
    expect(loadFloatingPosition(KEY)).toEqual({ x: 400, y: 300 })
    expect(loadFloatingPosition(USER_PREFERENCE_KEYS.mediaChromePosition)).toBeNull()
  })

  it('reabre na posição salva e o duplo clique volta ao canto', async () => {
    saveFloatingPosition(KEY, { x: 100, y: 100 })
    const w = mountChrome()
    const root = () => w.find('.bible-chrome').element as HTMLElement
    expect(root().style.left).toBe('100px')

    await w.find('.bible-chrome__preview').trigger('dblclick')
    expect(root().style.left).toBe('')
    expect(loadFloatingPosition(KEY)).toBeNull()
  })
})

describe('BibleChrome — título da prévia', () => {
  it('mostra "Bíblia" acima da prévia flutuante', () => {
    const w = mountChrome()
    const title = w.find('.floating-preview-title')
    expect(title.exists()).toBe(true)
    expect(title.text()).toBe('Bíblia')
  })
})

it('fechar a prévia encerra a projeção e oculta o miniplayer', async () => {
  route.meta = { navKey: 'albums' }
  store.isProjecting = true
  const w = mountChrome()
  const closeButton = w.findComponent({ name: 'MiniPlayerCloseButton' })
  expect(closeButton.exists()).toBe(true)
  closeButton.vm.$emit('close')
  await nextTick()
  expect(store.clearProjectionWindow).toHaveBeenCalledOnce()
  expect(w.find('.bible-chrome').exists()).toBe(false)
})

it('oculta o fechar na página da Bíblia e mostra nas outras páginas', async () => {
  store.isProjecting = true
  const w = mountChrome()
  expect(w.findComponent({ name: 'MiniPlayerCloseButton' }).exists()).toBe(false)
  expect(w.find('.bible-chrome').exists()).toBe(true)
  route.meta = { navKey: 'albums' }
  await nextTick()
  expect(w.findComponent({ name: 'MiniPlayerCloseButton' }).exists()).toBe(true)
  route.meta = { navKey: 'bible' }
  await nextTick()
  expect(w.findComponent({ name: 'MiniPlayerCloseButton' }).exists()).toBe(false)
})

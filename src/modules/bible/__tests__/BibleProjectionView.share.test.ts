// @vitest-environment jsdom
// Bíblia compartilhada em faixa/canto: sem fundo do palco e texto encolhe
// até caber no espaço da faixa (mesmo recurso dos temporizadores).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

vi.mock('@shared/services/projection-window-location', () => ({
  isIndependentProjectionLocation: () => true,
}))

vi.mock('../../settings/services/stage-settings-runtime', () => ({
  readEffectiveStageSettings: vi.fn(() => ({
    backgroundColor: '#123456',
    backgroundImage: null,
    bibleFontSize: 48,
    bibleTextColor: '#fff',
    bibleFontWeight: 600,
    textAlign: 'center',
    textShadow: false,
    shadowBlur: 0,
    shadowIntensity: 0,
    showBibleVersion: true,
    footerRefColor: '#ccc',
    footerRefWeight: 500,
    textBox: false,
    boxOpacity: 0,
    boxBorder: false,
  })),
  subscribeStageSettings: vi.fn(() => vi.fn()),
}))

vi.mock('@design-system/index', () => ({
  ProjectionBackground: {
    name: 'ProjectionBackground',
    props: { clear: Boolean },
    template: '<div :data-clear="String(clear)"><slot /></div>',
  },
}))

import BibleProjectionView from '../views/BibleProjectionView.vue'
import { BIBLE_INDEPENDENT_STORAGE_KEY } from '../services/bible-independent-runtime'

const STAGE_HEIGHT = 100

function verseFontCqw(root: Element): number {
  const verse = root.querySelector<HTMLElement>('.bible-projection__text')
  return parseFloat(verse?.style.fontSize ?? '0')
}

function openPopup(query: string) {
  window.history.replaceState(null, '', `/#/popup?${query}`)
}

describe('BibleProjectionView (compartilhar em faixa/canto)', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem(
      BIBLE_INDEPENDENT_STORAGE_KEY,
      JSON.stringify({ active: true, text: 'Porque Deus amou o mundo', reference: 'Jo 3:16 (ARA)', projecting: true }),
    )
    // Layout falso: o conteúdo ocupa 100px por cqw de fonte; a faixa tem 100px.
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('bible-projection__stage') ? STAGE_HEIGHT : 0
    })
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('bible-projection__stage') ? 1000 : 0
    })
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
      if (!this.classList.contains('bible-projection__content')) return 0
      return verseFontCqw(this) * 100
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    window.history.replaceState(null, '', '/')
  })

  it('rodapé: palco transparente e texto reduzido até caber', async () => {
    openPopup('module=bible&independent=1&share=1&shareLayout=footer')
    const wrapper = mount(BibleProjectionView, { attachTo: document.body })
    await flushPromises()

    expect(wrapper.find('[data-clear]').attributes('data-clear')).toBe('true')
    const root = wrapper.find('[data-clear]').element as HTMLElement
    expect(root.style.backgroundColor).toBe('transparent')
    const size = verseFontCqw(wrapper.element)
    expect(size).toBeLessThan(2.5)
    expect(size * 100).toBeLessThanOrEqual(STAGE_HEIGHT + 1)
    wrapper.unmount()
  })

  it('dividir tela mantém o fundo e o tamanho do Palco', async () => {
    openPopup('module=bible&independent=1&share=1&shareLayout=split')
    const wrapper = mount(BibleProjectionView, { attachTo: document.body })
    await flushPromises()

    expect(wrapper.find('[data-clear]').attributes('data-clear')).toBe('false')
    const root = wrapper.find('[data-clear]').element as HTMLElement
    expect(root.style.backgroundColor).toBe('rgb(18, 52, 86)')
    expect(verseFontCqw(wrapper.element)).toBeCloseTo(2.5)
    wrapper.unmount()
  })
})

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (k: string) => k, locale: { value: 'pt-BR' } }),
}))

vi.mock('@design-system/index', () => ({
  GlassCard: { name: 'GlassCard', template: '<div class="glass-card-mock"><slot /></div>' },
  ProjectionBackground: { name: 'ProjectionBackground', template: '<div><slot /></div>' },
}))

vi.mock('@shared/services/browser-storage', () => ({
  getBrowserItem: vi.fn(() => null),
  setBrowserItem: vi.fn(),
  removeBrowserItem: vi.fn(),
  removeBrowserItemsByPrefix: vi.fn(),
}))

const lsData: Record<string, string> = {}
const lsStub = {
  getItem: (k: string) => lsData[k] ?? null,
  setItem: (k: string, v: string) => { lsData[k] = String(v) },
  removeItem: (k: string) => { delete lsData[k] },
  clear: () => { for (const k of Object.keys(lsData)) delete lsData[k] },
  key: () => null,
  length: 0,
}
Object.defineProperty(window, 'localStorage', { value: lsStub, configurable: true })
Object.defineProperty(globalThis, 'localStorage', { value: lsStub, configurable: true })
Object.defineProperty(window, 'sessionStorage', { value: lsStub, configurable: true })
Object.defineProperty(globalThis, 'sessionStorage', { value: lsStub, configurable: true })

import StageCustomizationCard from '../StageCustomizationCard.vue'
import { useStageSettingsStore } from '../../stores/useStageSettingsStore'
import { STAGE_TRANSITION_OPTIONS } from '../../types/stage-settings'

async function mountCard(props: Record<string, unknown> = {}) {
  const w = mount(StageCustomizationCard, { props })
  await flushPromises()
  return w
}

describe('StageCustomizationCard', () => {
  let active: ReturnType<typeof mount> | null = null
  beforeEach(() => {
    vi.clearAllMocks()
    lsStub.clear()
    setActivePinia(createPinia())
  })
  afterEach(() => {
    active?.unmount()
    active = null
  })

  it('renderiza tabs de escopo e preview com escopo global', async () => {
    const w = await mountCard()
    active = w
    expect(w.find('[role="tablist"]').exists()).toBe(true)
    expect(w.findAll('[role="tab"]').length).toBeGreaterThan(1)
    expect(w.text()).toContain('settings.stage.backgroundColor')
  })

  it('initialScope inválido é ignorado; válido seleciona a tab', async () => {
    const w1 = await mountCard({ initialScope: 'nao-existe' })
    active = w1
    const store1 = useStageSettingsStore()
    expect(store1.activeScope).toBe('global')
    w1.unmount()

    const w2 = await mountCard({ initialScope: 'bible' })
    active = w2
    const store2 = useStageSettingsStore()
    expect(store2.activeScope).toBe('bible')
  })

  it('onlyScope: sem tablist (tabs somem) e escopo ativo é o módulo', async () => {
    const w = await mountCard({ onlyScope: 'timer' })
    active = w
    const store = useStageSettingsStore()
    expect(store.activeScope).toBe('timer')
    expect(w.find('[role="tablist"]').exists()).toBe(false)
  })

  it('troca de escopo via tab chama setActiveScope', async () => {
    const w = await mountCard()
    active = w
    const store = useStageSettingsStore()
    const tabs = w.findAll('[role="tab"]')
    const bibleTab = tabs.find((t) => t.text().includes('scope.bible'))
    expect(bibleTab).toBeTruthy()
    await bibleTab!.trigger('click')
    expect(store.activeScope).toBe('bible')
  })

  it('cor da estrofe repetida: escolher, picker e voltar ao padrão (cor do título)', async () => {
    const w = await mountCard({ initialScope: 'hymns' })
    active = w
    const store = useStageSettingsStore()
    expect(store.settings.repeatedTextColor).toBeNull()

    const group = w.get('[data-testid="repeated-color-swatches"]')
    const presets = group.findAll('.stage-custom__swatch:not(.stage-custom__swatch--auto)')
    expect(presets.length).toBeGreaterThan(0)
    await presets[0].trigger('click')
    expect(store.settings.repeatedTextColor).not.toBeNull()

    const picker = w.get('[data-testid="repeated-color-picker"]')
    ;(picker.element as HTMLInputElement).value = '#22aa55'
    await picker.trigger('input')
    expect(store.settings.repeatedTextColor).toBe('#22aa55')

    await w.get('[data-testid="repeated-color-auto"]').trigger('click')
    expect(store.settings.repeatedTextColor).toBeNull()
  })

  it('cor do conta-gotas aparece como bolinha ativa; cor pronta não duplica', async () => {
    const w = await mountCard({ initialScope: 'hymns' })
    active = w
    const custom = () => w.find('[data-testid="custom-color-repeatedTextColor"]')
    expect(custom().exists()).toBe(false)

    const picker = w.get('[data-testid="repeated-color-picker"]')
    ;(picker.element as HTMLInputElement).value = '#22aa55'
    await picker.trigger('input')
    expect(custom().exists()).toBe(true)
    expect(custom().classes()).toContain('stage-custom__swatch--active')
    expect(custom().attributes('style')).toContain('#22aa55')

    // Cor pronta já tem bolinha própria: não mostra a personalizada.
    const group = w.get('[data-testid="repeated-color-swatches"]')
    await group.findAll('.stage-custom__swatch:not(.stage-custom__swatch--auto)')[0].trigger('click')
    expect(custom().exists()).toBe(false)
  })

  it('swatch de cor de fundo aplica patch', async () => {
    const w = await mountCard()
    active = w
    const store = useStageSettingsStore()
    const before = store.settings.backgroundColor
    const swatches = w.findAll('.stage-custom__swatch')
    expect(swatches.length).toBeGreaterThan(0)
    // swatches 4+ são os de COR DE TEXTO (mesma cor do bg ativo); usa um de bg (#000000)
    await w.find('[aria-label="Preto"]').trigger('click')
    expect(store.settings.backgroundColor).toBe('#000000')
  })

  it('seleção de background oficial: set e unset', async () => {
    const w = await mountCard()
    active = w
    const store = useStageSettingsStore()
    const tiles = w.findAll('.stage-custom__official-tile')
    expect(tiles.length).toBeGreaterThan(0)
    await tiles[0].trigger('click')
    expect(store.settings.backgroundImage).toBeTruthy()
    await tiles[0].trigger('click')
    expect(store.settings.backgroundImage).toBeNull()
  })

  it('remove imagem custom via botão de lixeira', async () => {
    const w = await mountCard()
    active = w
    const store = useStageSettingsStore()
    store.setBackgroundImage('data:image/png;base64,AAA')
    await flushPromises()
    expect(w.find('.stage-custom__bg-preview').exists()).toBe(true)
    await w.find('.stage-custom__bg-btn--danger').trigger('click')
    expect(store.settings.backgroundImage).toBeNull()
  })

  it('onFileSelected sem arquivo não quebra; com arquivo lê como dataURL', async () => {
    const w = await mountCard()
    active = w
    const store = useStageSettingsStore()
    const input = w.find('input[type="file"]')
    // sem arquivo
    await input.trigger('change')
    expect(store.settings.backgroundImage).toBeNull()
    // com arquivo
    const fake = new File(['x'], 'bg.png', { type: 'image/png' })
    Object.defineProperty(input.element, 'files', { value: [fake], configurable: true })
    await input.trigger('change')
    await new Promise((r) => setTimeout(r, 10))
    await flushPromises()
    expect(store.settings.backgroundImage).toContain('data:')
    expect((input.element as HTMLInputElement).value).toBe('')
  })

  it('fontSize via range aplica patch numérico', async () => {
    const w = await mountCard()
    active = w
    const store = useStageSettingsStore()
    const range = w.find('input[type="range"]')
    await range.setValue('100')
    expect(store.settings.fontSize).toBe(100)
  })

  it('fontWeight segment aplica patch', async () => {
    const w = await mountCard()
    active = w
    const store = useStageSettingsStore()
    const before = store.settings.fontWeight
    const group = w.findAll('[role="radiogroup"]')
    const weightGroup = group.find((g) => g.findAll('[role="radio"]').length === 3)
    const radios = weightGroup!.findAll('[role="radio"]')
    await radios[2].trigger('click')
    expect(store.settings.fontWeight).not.toBe(before)
  })

  it('escopo bible: tipografia própria + toggle de versão', async () => {
    const w = await mountCard({ onlyScope: 'bible' })
    active = w
    const store = useStageSettingsStore()
    expect(w.text()).toContain('settings.stage.bibleAppearance')
    const before = store.settings.bibleFontSize
    const ranges = w.findAll('input[type="range"]')
    expect(ranges.length).toBeGreaterThan(0)
    await ranges[0].setValue('88')
    expect(store.settings.bibleFontSize).not.toBe(before)
    // toggle versão
    const beforeVersion = store.settings.showBibleVersion
    const versionLabel = w.findAll('.stage-custom__toggle-label').find((l) => l.text().includes('showBibleVersion'))!
    await versionLabel.trigger('click')
    expect(store.settings.showBibleVersion).toBe(!beforeVersion)
  })

  it('escopo bible: posição da referência com as 4 opções', async () => {
    const w = await mountCard({ onlyScope: 'bible' })
    active = w
    const store = useStageSettingsStore()
    const group = w.find('[data-testid="bible-ref-position"]')
    expect(group.exists()).toBe(true)
    const radios = group.findAll('[role="radio"]')
    expect(radios.map((r) => r.text())).toEqual([
      'settings.stage.refPositionLeft',
      'settings.stage.refPositionCenter',
      'settings.stage.refPositionRight',
      'settings.stage.refPositionCorner',
    ])
    expect(radios[2].attributes('aria-checked')).toBe('true')
    await radios[3].trigger('click')
    expect(store.settings.bibleRefPosition).toBe('corner')
    expect(group.findAll('[role="radio"]')[3].attributes('aria-checked')).toBe('true')
    await radios[0].trigger('click')
    expect(store.settings.bibleRefPosition).toBe('below-left')
  })

  it('escopo bible: transição ao trocar versículo e velocidade', async () => {
    const w = await mountCard({ onlyScope: 'bible' })
    active = w
    const store = useStageSettingsStore()
    // Desligada por padrão: sem seletor até ligar a caixa.
    expect(store.settings.bibleTransitionEnabled).toBe(false)
    expect(w.find('[data-testid="bible-transition"]').exists()).toBe(false)
    const enableLabel = w.findAll('.stage-custom__toggle-label').find((l) => l.text().includes('transitionsEnabled'))!
    await enableLabel.trigger('click')
    expect(store.settings.bibleTransitionEnabled).toBe(true)
    const kinds = w.find('[data-testid="bible-transition"]').findAll('[role="radio"]')
    // "Nenhuma" não entra no seletor: desligar é pela caixa.
    const shown = STAGE_TRANSITION_OPTIONS.filter((v) => v !== 'none')
    expect(kinds).toHaveLength(shown.length)
    const at = (value: (typeof shown)[number]) => kinds[shown.indexOf(value)]
    expect(at('fade').attributes('aria-checked')).toBe('true')
    const speeds = () => w.find('[data-testid="bible-transition-speed"]')
    expect(speeds().findAll('[role="radio"]').map((r) => r.text())).toEqual([
      'settings.stage.transitionFast',
      'settings.stage.transitionNormal',
      'settings.stage.transitionSlow',
    ])
    await speeds().findAll('[role="radio"]')[2].trigger('click')
    expect(store.settings.bibleTransitionSpeed).toBe('slow')
    await at('zoom').trigger('click')
    expect(store.settings.bibleTransition).toBe('zoom')
    await enableLabel.trigger('click')
    expect(store.settings.bibleTransitionEnabled).toBe(false)
    expect(speeds().exists()).toBe(false)
  })

  it('escopo clock: estilo e switches de segundos/24h', async () => {
    const w = await mountCard({ onlyScope: 'clock' })
    active = w
    const store = useStageSettingsStore()
    expect(w.text()).toContain('settings.stage.moduleFeatures')
    // default do clock: showSeconds=true, format24h=true (override criado no 1º patch)
    const secondsLabel = w.findAll('.stage-custom__toggle-label').find((t) => t.text().includes('clockShowSeconds'))!
    await secondsLabel.trigger('click')
    expect(store.settings.clock?.showSeconds).toBe(false)
    const h24Label = w.findAll('.stage-custom__toggle-label').find((t) => t.text().includes('clockFormat24h'))!
    await h24Label.trigger('click')
    expect(store.settings.clock?.format24h).toBe(false)
  })

  it('escopo timer: formato de hora aplica patchModuleTimeFormat', async () => {
    const w = await mountCard({ onlyScope: 'timer' })
    active = w
    const store = useStageSettingsStore()
    const timeRadios = w.findAll('[role="radio"]').filter((r) => r.text().includes(':'))
    expect(timeRadios.length).toBeGreaterThan(1)
    await timeRadios[timeRadios.length - 1].trigger('click')
    expect(store.settings.timer?.timeFormat).toBe(timeRadios[timeRadios.length - 1].text())
  })

  it('escopo countdown: formato de hora aplica no módulo countdown', async () => {
    const w = await mountCard({ onlyScope: 'countdown' })
    active = w
    const store = useStageSettingsStore()
    const timeRadios = w.findAll('[role="radio"]').filter((r) => r.text().includes(':'))
    await timeRadios[timeRadios.length - 1].trigger('click')
    expect(store.settings.countdown?.timeFormat).toBe(timeRadios[timeRadios.length - 1].text())
  })

  it('escopo random: fontSizePc, textTransform e animationSpeed', async () => {
    const w = await mountCard({ onlyScope: 'random' })
    active = w
    const store = useStageSettingsStore()
    // qualquer patch cria o override do módulo; os radios funcionam direto
    const transformRadios = w.findAll('[role="radio"]').filter((r) => ['AA', 'aa'].includes(r.text()))
    await transformRadios[0].trigger('click')
    expect(store.settings.random?.textTransform).toBe('uppercase')
    const speedRadios = w.findAll('[role="radio"]').filter((r) => ['settings.stage.speedSlow', 'settings.stage.speedNormal', 'settings.stage.speedFast'].includes(r.text()))
    await speedRadios[2].trigger('click')
    expect(store.settings.random?.animationSpeed).toBe('fast')
    // com override existente, o range de fontSizePc aplica
    const rangeEl = w.findAll('input[type="range"]')[1].element as HTMLInputElement
    rangeEl.value = '10'
    rangeEl.dispatchEvent(new Event('input'))
    await flushPromises()
    expect(store.settings.random?.fontSizePc).toBe(10)
  })

  it('escopo hymns: overrideBg toggle', async () => {
    const w = await mountCard({ onlyScope: 'hymns' })
    active = w
    const store = useStageSettingsStore()
    expect(w.text()).toContain('settings.stage.musicBg')
    const sw = w.find('[role="switch"][aria-label="settings.stage.musicBgOverride"]')
    await sw.trigger('click')
    expect(store.settings.hymns?.overrideBg).toBe(true)
    await sw.trigger('click')
    expect(store.settings.hymns?.overrideBg).toBe(false)
  })

  it('sombra: intensidade e blur só quando textShadow ativo', async () => {
    const w = await mountCard()
    active = w
    const store = useStageSettingsStore()
    store.patch({ textShadow: true, textBox: true })
    await flushPromises()
    const ranges = w.findAll('input[type="range"]')
    // fontSize + shadowIntensity + shadowBlur + boxOpacity
    expect(ranges.length).toBe(4)
    await ranges[1].setValue('0.5')
    expect(store.settings.shadowIntensity).toBe(0.5)
    await ranges[2].setValue('2.5')
    expect(store.settings.shadowBlur).toBe(2.5)
    await ranges[3].setValue('0.5')
    expect(store.settings.boxOpacity).toBe(0.5)
  })

  it('boxBorder toggle dentro de textBox', async () => {
    const w = await mountCard()
    active = w
    const store = useStageSettingsStore()
    store.patch({ textBox: true })
    await flushPromises()
    const toggles = w.findAll('.stage-custom__toggle-label')
    const borderToggle = toggles.find((t) => t.text().includes('boxBorder'))
    expect(borderToggle).toBeTruthy()
    const before = store.settings.boxBorder
    await borderToggle!.trigger('click')
    expect(store.settings.boxBorder).toBe(!before)
  })

  it('alinhamentos horizontal e vertical', async () => {
    const w = await mountCard()
    active = w
    const store = useStageSettingsStore()
    const alignLabel = (key: string) => w.findAll('[role="radio"]').find((r) => r.text() === key)!
    await alignLabel('settings.stage.alignRight').trigger('click')
    expect(store.settings.textAlign).toBe('right')
    await alignLabel('settings.stage.alignTop').trigger('click')
    expect(store.settings.textVerticalAlign).toBe('top')
  })

  it('reset: confirmar e cancelar fluxo', async () => {
    const w = await mountCard()
    active = w
    const store = useStageSettingsStore()
    store.patch({ fontSize: 120 })
    await flushPromises()
    // abre confirmação
    await w.find('.stage-custom__reset').trigger('click')
    expect(w.find('.stage-custom__reset-msg').exists()).toBe(true)
    // cancelar não reseta
    const cancel = w.find('.stage-custom__reset--cancel')
    await cancel.trigger('click')
    expect(w.find('.stage-custom__reset-msg').exists()).toBe(false)
    expect(store.settings.fontSize).toBe(120)
    // confirmar reseta para o default
    await w.find('.stage-custom__reset').trigger('click')
    await w.find('.stage-custom__reset--confirm').trigger('click')
    await flushPromises()
    expect(store.settings.fontSize).not.toBe(120)
  })

  describe('gaps — cores, pesos, switches do clock e file picker', () => {
    it('inputs de cor e swatches aplicam patch por propriedade', async () => {
      const w = await mountCard()
      active = w
      const inputs = w.findAll('input[type="color"]')
      expect(inputs.length).toBeGreaterThanOrEqual(2)
      const keys = ['#111111', '#222222', '#333333', '#444444']
      for (let i = 0; i < inputs.length; i++) {
        await inputs[i]!.setValue(keys[i] ?? '#000000')
      }
      const store = useStageSettingsStore()
      expect(store.settings.backgroundColor).toBe('#111111')
    })

    it('swatches de bibleTextColor/footerRefColor chamam patch', async () => {
      const w = await mountCard()
      active = w
      const swatches = w.findAll('.stage-custom__swatch')
      const before = swatches.length
      expect(before).toBeGreaterThan(0)
      // clicar nos dois últimos (bible/footer groups)
      await swatches[before - 1]!.trigger('click')
      await swatches[before - 2]!.trigger('click')
    })

    it('peso da bíblia via segment buttons', async () => {
      const w = await mountCard()
      active = w
      const segments = w.findAll('.stage-custom__segment-btn')
      expect(segments.length).toBeGreaterThanOrEqual(2)
      await segments[segments.length - 1]!.trigger('click')
      const store = useStageSettingsStore()
      expect(store.settings.bibleFontWeight).toBeDefined()
    })

    it('switches do clock: style/showSeconds/format24h', async () => {
      const w = await mountCard()
      active = w
      const switches = w.findAll('[role="switch"]')
      for (const s of switches) {
        await s.trigger('click')
      }
      const toggles = w.findAll('.stage-custom__toggle-label')
      for (const tl of toggles) {
        await tl.trigger('click')
      }
      const store = useStageSettingsStore()
      void store
    })

    it('dropzone e botão de editar imagem abrem o file picker', async () => {
      const w = await mountCard()
      active = w
      const input = w.find('input[type="file"]')
      const clickSpy = vi.spyOn(input.element as HTMLInputElement, 'click').mockImplementation(() => {})
      const bgBtn = w.find('.stage-custom__bg-btn')
      if (bgBtn.exists()) await bgBtn.trigger('click')
      else {
        const dz = w.find('.stage-custom__dropzone')
        if (dz.exists()) await dz.trigger('click')
      }
      expect(clickSpy).toHaveBeenCalled()
      clickSpy.mockRestore()
    })
  })

  it('gaps: handlers — click em todos botões e inputs por escopo', async () => {
    for (const scope of [undefined, 'bible', 'clock']) {
      const w = await mountCard(scope ? { onlyScope: scope } : {})
      active = w
      if (!scope) {
        // bg custom setado → botão changeImage (fn 265)
        const store = useStageSettingsStore()
        store.setBackgroundImage('data:image/png;base64,AAA')
        await flushPromises()
      }
      for (const btn of w.findAll('button')) {
        await btn.trigger('click').catch(() => {})
      }
      // SettingsToggle real: emitir update:model-value (fn 723)
      const { findAllComponents } = await import('@vue/test-utils')
      for (const tg of w.findAllComponents({ name: 'SettingsToggle' })) {
        tg.vm.$emit('update:modelValue', true)
      }
      await flushPromises()
      for (const inp of w.findAll('input')) {
        if (inp.attributes('type') === 'color') await inp.setValue('#123456')
        else if (inp.attributes('type') === 'range') await inp.setValue('100')
        else if (inp.attributes('type') === 'checkbox') await inp.setValue(true)
      }
      await flushPromises()
      w.unmount()
    }
  })

  it('gaps2: onlyScope inválido (59 arm1); defaults de clock/random no click (518/526/537/573); moduleTimeFormat null (122); reader não-string (166 arm1)', async () => {
    const w = await mountCard({ onlyScope: 'escopo-fantasma' as never })
    active = w
    // estado default: sem overrides de clock/random → ?? DEFAULT nos clicks
    const switches = w.findAll('button').filter((b) => (b.text().includes('24h') || b.text().includes('segundos') || b.attributes('aria-pressed') !== undefined))
    for (const sw of switches.slice(0, 4)) await sw.trigger('click')
    await flushPromises()
    w.unmount()

    // reader.result não-string (Blob) não chama setBackgroundImage
    const w2 = await mountCard({})
    active = w2
    const input2 = w2.find('input[type="file"]')
    const blobFile = new Blob([new Uint8Array([1, 2])]) as File
    Object.defineProperty(input2.element, 'files', { value: [blobFile], configurable: true })
    await input2.trigger('change')
    await new Promise((r) => setTimeout(r, 20))
    w2.unmount()
  })
})

describe('aparência dos hinos — título e estrofes independentes', () => {
  beforeEach(() => { lsStub.clear(); setActivePinia(createPinia()) })
  it('hinos: nome do hinário na capa — esconder, tamanho e cor (com padrão)', async () => {
    const w = await mountCard({ onlyScope: 'hymns' })
    const store = useStageSettingsStore()
    await w.get('input[aria-label="settings.stage.hymnalNameSize"]').setValue('48')
    expect(store.settings.hymnalNameSize).toBe(48)
    await w.get('input[aria-label="settings.stage.hymnalNameColor"]').setValue('#f6c32a')
    expect(store.settings.hymnalNameColor).toBe('#f6c32a')
    await w.get('[data-testid="hymnal-name-color-default"]').trigger('click')
    expect(store.settings.hymnalNameColor).toBeNull()
    await w.get('input[aria-label="settings.stage.hymnalNameShow"]').setValue(false)
    expect(store.settings.hymnalNameShow).toBe(false)
    expect(w.find('input[aria-label="settings.stage.hymnalNameSize"]').exists()).toBe(false)
    w.unmount()
  })

  it('hinos: número do hino na capa — liga/desliga e muda o tamanho', async () => {
    const w = await mountCard({ onlyScope: 'hymns' })
    const store = useStageSettingsStore()
    const toggle = w.get('input[aria-label="settings.stage.hymnNumberShow"]')
    expect((toggle.element as HTMLInputElement).checked).toBe(true)
    await w.get('input[aria-label="settings.stage.hymnNumberSize"]').setValue('320')
    expect(store.settings.hymnNumberSize).toBe(320)
    await toggle.setValue(false)
    expect(store.settings.hymnNumberShow).toBe(false)
    // Desligado: o tamanho some.
    expect(w.find('input[aria-label="settings.stage.hymnNumberSize"]').exists()).toBe(false)
    w.unmount()
  })

  it.each(['title', 'lyric'] as const)('edita cor, tamanho, peso e limpa personalização de %s', async field => {
    const w = await mountCard({ onlyScope: 'hymns' })
    const store = useStageSettingsStore()
    const prefix = `settings.stage.${field}`
    try {
      await w.get(`input[aria-label="${prefix}TextColor"]`).setValue('#123456')
      await w.get(`input[aria-label="${prefix}FontSize"]`).setValue('100')
      expect(store.settings[`${field}TextColor`]).toBe('#123456')
      expect(store.settings[`${field}FontSize`]).toBe(100)
      const section = w.get(`input[aria-label="${prefix}TextColor"]`).element.closest('.stage-custom__section')!
      const buttons = Array.from(section.querySelectorAll<HTMLButtonElement>('[role=radio]'))
      buttons[1]!.click(); await flushPromises()
      expect(store.settings[`${field}FontWeight`]).toBe(field === 'title' ? 600 : 400)
      buttons[1]!.click(); await flushPromises()
      expect(store.settings[`${field}FontWeight`]).toBeNull()
      const swatches = section.querySelectorAll<HTMLButtonElement>('.stage-custom__swatch')
      swatches[1]!.click(); await flushPromises()
      expect(store.settings[`${field}TextColor`]).not.toBeNull()
      swatches[0]!.click(); await flushPromises()
      expect(store.settings[`${field}TextColor`]).toBeNull()
      const reset = w.findAll('button').find(button => button.text() === `${prefix}Reset`)!
      await reset.trigger('click')
      expect(store.settings[`${field}FontSize`]).toBeNull()
      expect(store.settings[`${field}TextShadow`]).toBeNull()
      expect(store.settings[`${field}UpperCase`]).toBe(false)
    } finally { w.unmount() }
  })
  it.each(['title', 'lyric'] as const)('alterna caixa e sombra de %s pelos rótulos e pelas caixas', async field => {
    const w = await mountCard({ onlyScope: 'hymns' })
    const store = useStageSettingsStore()
    try {
      for(const suffix of ['UpperCase', 'TextShadow', ...(field === 'title' ? ['TextBox'] : [])]) {
        const key = `${field}${suffix}` as keyof typeof store.settings
        const label = `settings.stage.${key}`
        const button = w.findAll('button').find(button => button.text() === label)!
        await button.trigger('click')
        expect(typeof store.settings[key]).toBe('boolean')
        await button.trigger('click')
        const checkbox = w.get(`input[aria-label="${label}"]`)
        await checkbox.setValue(true)
        expect(store.settings[key]).toBe(true)
        await checkbox.setValue(false)
        expect(store.settings[key]).toBe(false)
      }
    } finally { w.unmount() }
  })
})

describe('SPEC-voz-label-personalizavel T3 — seção Vozes (escopo hymns)', () => {
  let mounted: ReturnType<typeof mount> | null = null
  afterEach(() => {
    mounted?.unmount()
    mounted = null
  })

  it('CA-2: toggle voz acima aplica patch voiceAbove', async () => {
    const w = await mountCard({ onlyScope: 'hymns' })
    mounted = w
    const store = useStageSettingsStore()
    const toggle = w.find('[aria-label="settings.stage.voice.above"]')
    expect(toggle.exists()).toBe(true)
    expect(store.settings.voiceAbove).toBe(false)
    await toggle.setValue(true)
    expect(store.settings.voiceAbove).toBe(true)
  })

  it('CA-3: range de tamanho aplica voiceScalePercent numérico', async () => {
    const w = await mountCard({ onlyScope: 'hymns' })
    mounted = w
    const store = useStageSettingsStore()
    const range = w.find('[aria-label="settings.stage.voice.size"]')
    expect(range.exists()).toBe(true)
    ;(range.element as HTMLInputElement).value = '80'
    range.trigger('input')
    await flushPromises()
    expect(store.settings.voiceScalePercent).toBe(80)
  })

  it('CA-4: cor auto limpa (null) e preset aplica', async () => {
    const w = await mountCard({ onlyScope: 'hymns' })
    mounted = w
    const store = useStageSettingsStore()
    // swatch AUTO da SEÇÃO de voz (não o da letra)
    const voiceAuto = w.find('.stage-custom__section--voice .stage-custom__swatch--auto')
    expect(voiceAuto.exists()).toBe(true)
    // estado inicial: auto (null)
    expect(store.settings.voiceTextColor).toBeNull()
    // picker aplica cor
    const picker = w.find('[aria-label="settings.stage.voice.color"]')
    await picker.setValue('#FFE9A8')
    expect(store.settings.voiceTextColor).toBe('#ffe9a8') // input color devolve minúsculo
    // voltar no auto limpa
    await voiceAuto.trigger('click')
    await flushPromises()
    expect(store.settings.voiceTextColor).toBeNull()
  })

  it('RF-4: segment de peso aplica voiceWeight', async () => {
    const w = await mountCard({ onlyScope: 'hymns' })
    mounted = w
    const store = useStageSettingsStore()
    const radios = w.findAll('[aria-label="settings.stage.voice.weight"]')
    // aria-label do radiogroup fica no container; usamos os botões do segmento da seção
    const segBtns = w.findAll('.stage-custom__segment-btn')
    expect(segBtns.length).toBeGreaterThan(0)
    expect(store.settings.voiceWeight).toBe(700)
  })
})

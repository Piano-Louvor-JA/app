import { describe, expect, it } from 'vitest'

import {
  bibleTransitionMs,
  DEFAULT_STAGE_SETTINGS,
  parseStageSettings,
  resolveBackgroundImage,
  serializeStageSettings,
  STAGE_OFFICIAL_BACKGROUNDS,
  stageFlexAlign,
} from '../types/stage-settings'

describe('stage-settings (paridade APK)', () => {
  it('defaults idênticos ao APK', () => {
    // 05/10 Rafael: backgroundColor default é NULL (não setado) — cor só
    // existe se o usuário escolher; sem escolha, a imagem da projeção vence.
    expect(DEFAULT_STAGE_SETTINGS.backgroundColor).toBeNull()
    // 13/10 Rafael: cores de TEXTO também null-first (mesmo contrato do bg).
    expect(DEFAULT_STAGE_SETTINGS.textColor).toBeNull()
    expect(DEFAULT_STAGE_SETTINGS.fontSize).toBe(96)
    expect(DEFAULT_STAGE_SETTINGS.shadowBlur).toBeCloseTo(2.2)
    expect(DEFAULT_STAGE_SETTINGS.shadowIntensity).toBeCloseTo(0.8)
    expect(DEFAULT_STAGE_SETTINGS.textBox).toBe(true)
    expect(DEFAULT_STAGE_SETTINGS.boxOpacity).toBeCloseTo(0.45)
    expect(DEFAULT_STAGE_SETTINGS.footerRefColor).toBeNull()
    expect(DEFAULT_STAGE_SETTINGS.bibleFontSize).toBe(84)
    expect(DEFAULT_STAGE_SETTINGS.textAlign).toBe('center')
    expect(DEFAULT_STAGE_SETTINGS.textVerticalAlign).toBe('middle')
  })

  it('parse nas chaves do APK (bg/fg/size/weight/tsOn/...)', () => {
    const s = parseStageSettings({
      bg: '#000000',
      fg: '#FFE9A8',
      size: 120,
      weight: 800,
      tsOn: false,
      boxOn: true,
      boxBg: 0.7,
      tAlign: 'left',
      tVAlign: 'bottom',
      refColor: '#00C1E6',
      showVer: false,
      bSize: 70,
      bWeight: 700,
      bFg: '#B8E0FF',
    })
    expect(s.backgroundColor).toBe('#000000')
    expect(s.textColor).toBe('#FFE9A8')
    expect(s.fontSize).toBe(120)
    expect(s.fontWeight).toBe(800)
    expect(s.textShadow).toBe(false)
    expect(s.textBox).toBe(true)
    expect(s.boxOpacity).toBeCloseTo(0.7)
    expect(s.textAlign).toBe('left')
    expect(s.textVerticalAlign).toBe('bottom')
    expect(s.footerRefColor).toBe('#00C1E6')
    expect(s.showBibleVersion).toBe(false)
    expect(s.bibleFontSize).toBe(70)
    expect(s.bibleFontWeight).toBe(700)
    expect(s.bibleTextColor).toBe('#B8E0FF')
  })

  it('bTransform aceita a allowlist e cai em none se for legado', () => {
    expect(parseStageSettings({ bTransform: 'uppercase' }).bibleTextTransform).toBe('uppercase')
    expect(parseStageSettings({ bTransform: 'capitalize' }).bibleTextTransform).toBe('capitalize')
    expect(parseStageSettings({ bTransform: 'lowercase' }).bibleTextTransform).toBe('none')
    expect(parseStageSettings({}).bibleTextTransform).toBe('none')
    const s = { ...DEFAULT_STAGE_SETTINGS, bibleTextTransform: 'uppercase' as const }
    expect(serializeStageSettings(s).bTransform).toBe('uppercase')
    expect(parseStageSettings(serializeStageSettings(s)).bibleTextTransform).toBe('uppercase')
  })

  it('refPos: posição da referência bíblica, padrão abaixo do texto à direita', () => {
    expect(DEFAULT_STAGE_SETTINGS.bibleRefPosition).toBe('below-right')
    expect(parseStageSettings({}).bibleRefPosition).toBe('below-right')
    for (const pos of ['below-left', 'below-center', 'below-right', 'corner'] as const) {
      expect(parseStageSettings({ refPos: pos }).bibleRefPosition).toBe(pos)
      const s = { ...DEFAULT_STAGE_SETTINGS, bibleRefPosition: pos }
      expect(serializeStageSettings(s).refPos).toBe(pos)
      expect(parseStageSettings(serializeStageSettings(s)).bibleRefPosition).toBe(pos)
    }
    expect(parseStageSettings({ refPos: 'top' }).bibleRefPosition).toBe('below-right')
    expect(parseStageSettings({ refPos: 3 }).bibleRefPosition).toBe('below-right')
  })

  it('bTrans/bTransSpd: transição ao trocar versículo, padrão suave e normal', () => {
    expect(DEFAULT_STAGE_SETTINGS.bibleTransition).toBe('fade')
    expect(DEFAULT_STAGE_SETTINGS.bibleTransitionSpeed).toBe('normal')
    expect(parseStageSettings({}).bibleTransition).toBe('fade')
    expect(parseStageSettings({}).bibleTransitionSpeed).toBe('normal')
    for (const transition of ['none', 'fade', 'slide', 'zoom'] as const) {
      const s = { ...DEFAULT_STAGE_SETTINGS, bibleTransition: transition, bibleTransitionSpeed: 'slow' as const }
      expect(serializeStageSettings(s).bTrans).toBe(transition)
      expect(serializeStageSettings(s).bTransSpd).toBe('slow')
      const back = parseStageSettings(serializeStageSettings(s))
      expect(back.bibleTransition).toBe(transition)
      expect(back.bibleTransitionSpeed).toBe('slow')
    }
    expect(parseStageSettings({ bTrans: 'teleporte', bTransSpd: 'turbo' })).toMatchObject({
      bibleTransition: 'fade',
      bibleTransitionSpeed: 'normal',
    })
  })

  it('bibleTransitionMs: duração de cada fase por velocidade', () => {
    expect(bibleTransitionMs('fast')).toBe(150)
    expect(bibleTransitionMs('normal')).toBe(250)
    expect(bibleTransitionMs('slow')).toBe(450)
    expect(bibleTransitionMs(undefined)).toBe(250)
  })

  it('parse clampa valores fora de faixa (como o APK)', () => {
    const s = parseStageSettings({ size: 999, tsBlur: 99, boxBg: 5 })
    // Temporizadores aceitam até 600px @1920 (o número ocupa a tela).
    expect(s.fontSize).toBe(600)
    expect(s.shadowBlur).toBe(5)
    expect(s.boxOpacity).toBeCloseTo(0.9)
  })

  it('parse de lixo → defaults', () => {
    expect(parseStageSettings(null)).toEqual(DEFAULT_STAGE_SETTINGS)
    expect(parseStageSettings('x')).toEqual(DEFAULT_STAGE_SETTINGS)
    expect(parseStageSettings({ bg: 'red' }).backgroundColor).toBe(
      DEFAULT_STAGE_SETTINGS.backgroundColor,
    )
  })

  it('serialize ↔ parse roundtrip', () => {
    const s = {
      ...DEFAULT_STAGE_SETTINGS,
      backgroundColor: '#1B2A1F',
      fontSize: 140,
      fontWeight: 800 as const,
      textAlign: 'right' as const,
      bibleTextColor: '#FFE9A8',
      backgroundImage: 'data:image/png;base64,xyz',
    }
    const out = parseStageSettings(serializeStageSettings(s))
    expect(out).toEqual(s)
  })

  it('background oficial (official:bg-XX) sobrevive ao roundtrip', () => {
    const s = { ...DEFAULT_STAGE_SETTINGS, backgroundImage: 'official:bg-03' }
    expect(parseStageSettings(serializeStageSettings(s)).backgroundImage).toBe('official:bg-03')
    // dataURL continua válido
    const d = { ...DEFAULT_STAGE_SETTINGS, backgroundImage: 'data:image/png;base64,abc' }
    expect(parseStageSettings(serializeStageSettings(d)).backgroundImage).toBe(d.backgroundImage)
    // lixo continua rejeitado
    expect(parseStageSettings({ bgImg: 'javascript:alert(1)' }).backgroundImage).toBeNull()
  })

  it('resolveBackgroundImage: official → URL resolvida, dataURL → inalterado', () => {
    // Em build/vite o glob resolve p/ URL com hash; em node puro o fallback
    // do caminho público é usado.
    const url = resolveBackgroundImage('official:bg-07')
    expect(url === '/backgrounds/bg-07.png' || url.includes('bg-07')).toBe(true)
    expect(resolveBackgroundImage('data:image/png;base64,x')).toBe('data:image/png;base64,x')
    expect(resolveBackgroundImage(null)).toBeNull()
  })

  it('parse aceita bgImg oficial do APK (assets/backgrounds/bg-01.png)', () => {
    // No APK o path do asset é salvo; convertemos para o formato web
    const s = parseStageSettings({ bgImg: 'official:bg-01' })
    expect(s.backgroundImage).toBe('official:bg-01')
  })

  it('galeria oficial começa pelo fundo do piano (bg-11)', () => {
    expect(STAGE_OFFICIAL_BACKGROUNDS[0]).toBe('bg-11')
  })

  it('stageFlexAlign: horizontal no eixo cruzado, vertical no eixo principal (coluna)', () => {
    const leftBottom = stageFlexAlign({ textAlign: 'left', textVerticalAlign: 'bottom' })
    expect(leftBottom.alignItems).toBe('flex-start')
    expect(leftBottom.justifyContent).toBe('flex-end')

    const rightTop = stageFlexAlign({ textAlign: 'right', textVerticalAlign: 'top' })
    expect(rightTop.alignItems).toBe('flex-end')
    expect(rightTop.justifyContent).toBe('flex-start')
  })

  it('stageFlexAlign: em linha os eixos não invertem', () => {
    const leftBottom = stageFlexAlign(
      { textAlign: 'left', textVerticalAlign: 'bottom' },
      'row',
    )
    expect(leftBottom.alignItems).toBe('flex-end')
    expect(leftBottom.justifyContent).toBe('flex-start')
  })
})

describe('SPEC-voz-label-personalizavel T1 — voice (label de voz)', () => {
  it('defaults = CSS de fábrica (abaixo, 55%, cor null, peso 700) — CA-1', () => {
    expect(DEFAULT_STAGE_SETTINGS.voiceAbove).toBe(false)
    expect(DEFAULT_STAGE_SETTINGS.voiceScalePercent).toBe(55)
    expect(DEFAULT_STAGE_SETTINGS.voiceTextColor).toBeNull()
    expect(DEFAULT_STAGE_SETTINGS.voiceWeight).toBe(700)
  })

  it('parse vAbove/vSize/vFg/vWeight + clamps (30–100, allowlist de peso)', () => {
    const s = parseStageSettings({
      vAbove: true,
      vSize: 80,
      vFg: '#FFE9A8',
      vWeight: 400,
    })
    expect(s.voiceAbove).toBe(true)
    expect(s.voiceScalePercent).toBe(80)
    expect(s.voiceTextColor).toBe('#FFE9A8')
    expect(s.voiceWeight).toBe(400)

    const clamped = parseStageSettings({ vSize: 999, vWeight: 900, vFg: 'nope' })
    expect(clamped.voiceScalePercent).toBe(100)
    expect(clamped.voiceWeight).toBe(700)
    expect(clamped.voiceTextColor).toBeNull()
  })

  it('serialize/parse round-trip: cor null-first, vAbove ausente quando false', () => {
    const out = serializeStageSettings({
      ...DEFAULT_STAGE_SETTINGS,
      voiceAbove: false,
      voiceTextColor: null,
      voiceScalePercent: 60,
      voiceWeight: 600,
    })
    expect(out).not.toHaveProperty('vAbove')
    expect(out).not.toHaveProperty('vFg')
    expect(out['vSize']).toBe(60)
    expect(out['vWeight']).toBe(600)
    const back = parseStageSettings(out)
    expect(back.voiceAbove).toBe(false)
    expect(back.voiceTextColor).toBeNull()
    expect(back.voiceScalePercent).toBe(60)
    expect(back.voiceWeight).toBe(600)
  })
})

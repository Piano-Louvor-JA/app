// @vitest-environment jsdom
// SPEC-vozes-editor-preview-wysiwyg-v1.0.0 (T6/T7, RF-2.1/CA-6/CA-7):
// MediaStageRenderer — extraído da projeção (fonte da verdade visual).
// Cobertura: capa, letra+aux ABAIXO, repetido, pausa sem texto, frame,
// paridade estrutural operator × projection.
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

const SETTINGS = {
  backgroundColor: '#101010',
  fontSize: 64,
  fontWeight: 700,
  textAlign: 'center',
  textColor: '#eeeeee',
  lyricFontSize: 72,
  lyricFontWeight: 800,
  lyricTextColor: '#abcdef',
  titleFontSize: 120,
  hymnNumberSize: 200,
  hymnNumberShow: true,
  hymnalNameShow: true,
  lyricTransitionSpeed: 'normal',
  lyricTransition: 'fade',
  backgroundImage: null,
  textBox: false,
  titleTextBox: false,
  textShadow: false,
}

vi.mock('../../../settings/services/stage-settings-runtime', () => ({
  readEffectiveStageSettings: vi.fn(() => SETTINGS),
  subscribeStageSettings: vi.fn(() => () => {}),
}))

vi.mock('@modules/settings/composables/useProjectionFont', () => ({
  useProjectionFont: vi.fn(() => ({})),
}))

import { readEffectiveStageSettings } from '../../../settings/services/stage-settings-runtime'
import MediaStageRenderer from '../MediaStageRenderer.vue'

function mountRenderer(props: Record<string, unknown>, variant = 'operator') {
  return mount(MediaStageRenderer, {
    props: { variant, ...props },
    global: {
      config: { warnHandler: () => {} },
    },
  })
}

const LYRIC_PROPS = {
  title: 'Hino 112',
  subtitle: 'A Minha Esperança',
  lyric: 'A minha esperança',
  auxLyric: 'Homens:',
  hymnNumber: 112,
}

describe('SPEC vozes T6 — MediaStageRenderer (fonte: MediaProjectionView)', () => {
  it('capa: kicker (subtitle), número do hino e título renderizam', () => {
    const w = mountRenderer({ ...LYRIC_PROPS, isCover: true, lyric: '' })
    expect(w.find('.media-projection__kicker').text()).toBe('A Minha Esperança')
    expect(w.find('.media-projection__hymn-number').text()).toBe('112')
    expect(w.find('.media-projection__title--cover').text()).toBe('Hino 112')
  })

  it('letra com aux: aux ABAIXO da letra (não acima — divergência D1 extinta)', () => {
    const w = mountRenderer(LYRIC_PROPS)
    const wrap = w.find('.media-projection__lyric-wrap')
    const children = wrap.findAll('p').map((p) => p.classes())
    expect(children[0]).toContain('media-projection__lyric')
    expect(children[1]).toContain('media-projection__lyric-aux')
    expect(w.find('.media-projection__lyric-aux').text()).toBe('Homens:')
  })

  it('slide repetido recebe a classe de cor repetido (divergência D2 extinta)', () => {
    const w = mountRenderer({ ...LYRIC_PROPS, isRepeated: true })
    expect(w.find('.media-projection__lyric--repeated').exists()).toBe(true)
  })

  it('pausa: SEM texto e SEM título (divergência D6 extinta)', () => {
    const w = mountRenderer({ ...LYRIC_PROPS, lyric: '', isPause: true })
    expect(w.find('.media-projection__lyric').exists()).toBe(false)
    expect(w.find('.media-projection__titlecard').exists()).toBe(false)
    expect(w.find('.media-projection__lyric-aux').exists()).toBe(false)
  })

  it('frame (PDF/PPT) renderiza overlay de data URL', () => {
    const w = mountRenderer({
      ...LYRIC_PROPS,
      frameDataUrl: 'data:image/png;base64,AAAA',
    })
    const frame = w.find('.media-projection__frame')
    expect(frame.exists()).toBe(true)
    expect(frame.attributes('style')).toContain('data:image/png;base64,AAAA')
  })

  it('lyricStyle aplica personalização própria da estrofe (lyricFontSize/cor/peso — D8 extinta)', () => {
    const w = mountRenderer(LYRIC_PROPS)
    const style = w.find('.media-projection__lyric').attributes('style') ?? ''
    // 72/1920*100 = 3.75cqw
    expect(style).toContain('3.75cqw')
    expect(style).toContain('800')
    expect(style).toContain('rgb(171, 205, 239)')
  })

  it('sem lyric e sem cover: nada além do fundo renderiza', () => {
    const w = mountRenderer({ title: 'Hino', lyric: '' })
    expect(w.find('.media-projection__content').exists()).toBe(true)
    expect(w.text()).toBe('')
  })
})

describe('SPEC vozes T8 — migração dos contratos do MediaSlideStage (fork extinto)', () => {
  it('lyric com <br>: quebras viram \\n (stripHtmlBreaks), sem <br> no texto', () => {
    const w = mountRenderer({ lyric: 'linha 1<br>linha 2' })
    const text = w.find('.media-projection__lyric').text()
    expect(text).not.toContain('<br>')
    expect(text).toContain('linha 1\nlinha 2')
  })

  it('bg: stage.backgroundImage tem prioridade sobre imageUrl da capa', () => {
    vi.mocked(readEffectiveStageSettings).mockReturnValueOnce({
      ...SETTINGS,
      backgroundImage: 'data:image/png;base64,STAGE',
    } as ReturnType<typeof readEffectiveStageSettings>)
    const w = mountRenderer({ imageUrl: 'https://capa/x.jpg' })
    expect(w.find('.media-projection__bg').attributes('style')).toContain('data:image/png;base64,STAGE')
  })

  it('bg: sem bg custom usa imageUrl; sem ambos, sem elemento de fundo', () => {
    const w = mountRenderer({ imageUrl: 'local://media/x.jpg' })
    expect(w.find('.media-projection__bg').attributes('style')).toContain('local://media/x.jpg')
    const w2 = mountRenderer({})
    expect(w2.find('.media-projection__bg').exists()).toBe(false)
  })

  it('hymnNumber: só na capa (CA da projeção — número não aparece no meio do hino)', () => {
    const w = mountRenderer({ ...LYRIC_PROPS, isCover: true })
    expect(w.find('.media-projection__hymn-number').exists()).toBe(true)
    expect(mountRenderer({ lyric: 'Santo', hymnNumber: 1 }).find('.media-projection__hymn-number').exists()).toBe(false)
    expect(mountRenderer({ title: 'X', isCover: true }).find('.media-projection__hymn-number').exists()).toBe(false)
  })
})

describe('SPEC vozes T7 (CA-6) — paridade estrutural operator × projection', () => {
  function structureSnapshot(w: ReturnType<typeof mountRenderer>) {
    return (w.element.querySelectorAll('*').length)
      ? [...w.element.querySelectorAll('*')].map((el) => ({
        tag: el.tagName,
        classes: [...el.classList].filter((c) => !c.startsWith('media-projection--')),
        text: (el.children.length === 0 ? el.textContent : '').trim(),
      }))
      : []
  }

  function styleOf(w: ReturnType<typeof mountRenderer>, selector: string) {
    return w.find(selector).attributes('style') ?? ''
  }

  it('mesmas props → mesma árvore, classes e estilos (exceto classe raiz de variante)', () => {
    const props = { ...LYRIC_PROPS, isRepeated: true, frameDataUrl: 'data:image/png;base64,AAAA' }
    const op = mountRenderer(props, 'operator')
    const pr = mountRenderer(props, 'projection')

    expect(op.find('.media-projection').classes()).toContain('media-projection--operator')
    expect(pr.find('.media-projection').classes()).toContain('media-projection--projection')

    expect(structureSnapshot(op)).toEqual(structureSnapshot(pr))
    expect(styleOf(op, '.media-projection__lyric')).toBe(styleOf(pr, '.media-projection__lyric'))
  })

  it('capa: paridade operator × projection (mesma árvore/estilos)', () => {
    const props = { ...LYRIC_PROPS, isCover: true, lyric: '' }
    const op = mountRenderer(props, 'operator')
    const pr = mountRenderer(props, 'projection')
    expect(structureSnapshot(op)).toEqual(structureSnapshot(pr))
    expect(styleOf(op, '.media-projection__title--cover')).toBe(
      styleOf(pr, '.media-projection__title--cover'),
    )
  })
})

describe('SPEC-voz-label-personalizavel T2/T5 — voz no renderer (paridade)', () => {
  it('CA-1: sem settings de voz → inline = defaults de fábrica (55%/700, cor do título)', () => {
    const w = mountRenderer(LYRIC_PROPS)
    const style = w.find('.media-projection__lyric-aux').attributes('style') ?? ''
    expect(style).toContain('font-size: 2.0625cqw') // 55% da letra efetiva (72px no mock) em cqw
    expect(style).toContain('font-weight: 700')
    // Sem cor de voz: herda a do título (que, sem cor própria, herda a do texto).
    expect(style).toContain('color: rgb(238, 238, 238)')
    expect(w.find('.media-projection__lyric-aux--above').exists()).toBe(false)
  })

  it('RF-1/2/3/4: acima, tamanho, cor e peso aplicam no aux', () => {
    vi.mocked(readEffectiveStageSettings).mockReturnValueOnce({
      ...SETTINGS,
      voiceAbove: true,
      voiceScalePercent: 90,
      voiceTextColor: '#FFE9A8',
      voiceWeight: 400,
    } as ReturnType<typeof readEffectiveStageSettings>)
    const w = mountRenderer(LYRIC_PROPS)
    const aux = w.find('.media-projection__lyric-aux')
    expect(aux.classes()).toContain('media-projection__lyric-aux--above')
    expect(aux.attributes('style')).toContain('font-size: 3.375cqw') // 90% da letra efetiva (72px no mock) em cqw
    expect(aux.attributes('style')).toContain('font-weight: 400')
    expect(aux.attributes('style')).toContain('color: rgb(255, 233, 168)')
  })

  it('CA-8: paridade operator × projection no aux (mesma classe/estilo)', () => {
    const props = LYRIC_PROPS
    const op = mountRenderer(props, 'operator')
    const pr = mountRenderer(props, 'projection')
    expect(op.find('.media-projection__lyric-aux').attributes('style')).toBe(
      pr.find('.media-projection__lyric-aux').attributes('style'),
    )
    expect(op.find('.media-projection__lyric-aux').classes()).toEqual(
      pr.find('.media-projection__lyric-aux').classes(),
    )
  })
})

// Caso real de usuário (hinário 234): a primeira estrofe entrava enquanto o
// título ainda saía, e os dois ficavam empilhados na tela. Título e estrofe
// precisam ser ramos da MESMA Transition out-in: o próximo só entra depois
// que o anterior saiu.
describe('MediaStageRenderer — troca capa → estrofe sem sobrepor', () => {
  it('a estrofe não aparece enquanto o título ainda está na tela', async () => {
    const wrapper = mount(MediaStageRenderer, {
      props: { variant: 'operator', title: 'Somos a Igreja', isCover: true },
      global: { stubs: { transition: false } },
    })
    expect(wrapper.find('.media-projection__titlecard').exists()).toBe(true)

    await wrapper.setProps({ isCover: false, lyric: 'Você e eu' })

    const titleOnScreen = wrapper.find('.media-projection__titlecard').exists()
    const lyricOnScreen = wrapper.find('.media-projection__lyric').exists()
    expect(titleOnScreen && lyricOnScreen).toBe(false)
    expect(wrapper.findAllComponents({ name: 'Transition' })).toHaveLength(1)
    wrapper.unmount()
  })
})

describe('MediaStageRenderer — transição com tempo limitado', () => {
  it('passa tempo explícito à Transition e respeita o teto no lento', () => {
    vi.mocked(readEffectiveStageSettings).mockReturnValueOnce({
      ...SETTINGS,
      lyricTransitionEnabled: true,
      lyricTransition: 'zoom',
      lyricTransitionSpeed: 'slow',
    } as never)
    const wrapper = mount(MediaStageRenderer, {
      props: { title: 'Somos a Igreja', isCover: true },
    })
    const transition = wrapper.findComponent({ name: 'Transition' })
    expect(transition.props('duration')).toBe(300)
    expect(transition.props('name')).toBe('scr-zoom')
    expect(wrapper.get('.media-projection').attributes('style')).toContain('--scr-transition-ms: 300ms')
    wrapper.unmount()
  })

  it('transição desligada troca na hora (duração 0)', () => {
    const wrapper = mount(MediaStageRenderer, {
      props: { title: 'Somos a Igreja', isCover: true },
    })
    expect(wrapper.findComponent({ name: 'Transition' }).props('duration')).toBe(0)
    wrapper.unmount()
  })

  it('a animação de entrada do título não segura a saída', async () => {
    const { readFileSync } = await import('node:fs')
    const source = readFileSync('src/modules/media/components/MediaStageRenderer.vue', 'utf8')
    expect(source).toMatch(/&\[class\*='-leave-active'\] \{\s*animation: none;/)
  })
})

describe('MediaStageRenderer — cor da estrofe repetida', () => {
  function lyricColor(settings: Record<string, unknown>) {
    vi.mocked(readEffectiveStageSettings).mockReturnValueOnce({ ...SETTINGS, ...settings } as never)
    const wrapper = mount(MediaStageRenderer, {
      props: { lyric: 'Sim, ajuda hoje a alguém!', isRepeated: true },
    })
    const color = (wrapper.get('.media-projection__lyric').element as HTMLElement).style.color
    wrapper.unmount()
    return color
  }

  it('padrão: mesma cor do título (não o azul antigo)', () => {
    expect(lyricColor({ titleTextColor: '#ff0000' })).toBe('rgb(255, 0, 0)')
    // Sem cor de título: o título herda a cor do texto, e a repetida também.
    expect(lyricColor({ titleTextColor: null })).toBe('rgb(238, 238, 238)')
  })

  it('cor escolhida pelo usuário vence', () => {
    expect(lyricColor({ titleTextColor: '#ff0000', repeatedTextColor: '#00ff00' })).toBe('rgb(0, 255, 0)')
  })

  it('estrofe normal continua com a cor das estrofes', () => {
    vi.mocked(readEffectiveStageSettings).mockReturnValueOnce({ ...SETTINGS, repeatedTextColor: '#00ff00' } as never)
    const wrapper = mount(MediaStageRenderer, { props: { lyric: 'Inda que seja pequeno o favor' } })
    expect((wrapper.get('.media-projection__lyric').element as HTMLElement).style.color).toBe('rgb(171, 205, 239)')
    wrapper.unmount()
  })
})

describe('MediaStageRenderer — cor do rótulo de voz', () => {
  function voiceColor(settings: Record<string, unknown>) {
    vi.mocked(readEffectiveStageSettings).mockReturnValueOnce({ ...SETTINGS, ...settings } as never)
    const wrapper = mount(MediaStageRenderer, { props: { lyric: 'Se alguém que eu amo', auxLyric: 'MULHERES:' } })
    const color = (wrapper.get('.media-projection__lyric-aux').element as HTMLElement).style.color
    wrapper.unmount()
    return color
  }

  it('padrão: mesma cor do título; escolhida pelo usuário vence', () => {
    expect(voiceColor({ titleTextColor: '#ff0000', voiceTextColor: null })).toBe('rgb(255, 0, 0)')
    expect(voiceColor({ titleTextColor: '#ff0000', voiceTextColor: '#00ff00' })).toBe('rgb(0, 255, 0)')
  })
})

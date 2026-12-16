import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createFundoAudio, createFundoOutput, resetFundoAudioGraph } from '../fundos-audio-output'

class FakeParam {
  value = 0
}

class FakeNode {
  connected: unknown[] = []
  connect(target: unknown) {
    this.connected.push(target)
  }
  disconnect = vi.fn()
}

class FakeGain extends FakeNode {
  gain = new FakeParam()
}

class FakeCompressor extends FakeNode {
  threshold = new FakeParam()
  knee = new FakeParam()
  ratio = new FakeParam()
  attack = new FakeParam()
  release = new FakeParam()
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = []
  state = 'suspended'
  destination = new FakeNode()
  resume = vi.fn(async () => {
    this.state = 'running'
  })
  sources: FakeNode[] = []
  gains: FakeGain[] = []
  limiter: FakeCompressor | null = null
  constructor() {
    FakeAudioContext.instances.push(this)
  }
  createDynamicsCompressor() {
    this.limiter = new FakeCompressor()
    return this.limiter
  }
  createMediaElementSource() {
    const node = new FakeNode()
    this.sources.push(node)
    return node
  }
  createGain() {
    const node = new FakeGain()
    this.gains.push(node)
    return node
  }
}

beforeEach(() => {
  resetFundoAudioGraph()
  FakeAudioContext.instances = []
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('saída de áudio dos Fundos', () => {
  it('com Web Audio: CORS antes do src, ganho acima de 1 e limitador em -1 dBFS', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext)
    const audio = createFundoAudio('local://media/modulos/fundos-musicais/a.mp3')
    expect(audio.crossOrigin).toBe('anonymous')
    expect(audio.src).toBe('local://media/modulos/fundos-musicais/a.mp3')

    const output = createFundoOutput(audio)
    const ctx = FakeAudioContext.instances[0]!
    expect(ctx.limiter!.threshold.value).toBe(-1)
    expect(ctx.limiter!.connected).toContain(ctx.destination)
    expect(ctx.gains[0]!.connected).toContain(ctx.limiter)
    expect(ctx.resume).toHaveBeenCalled()

    output.setLevel(1.6)
    expect(ctx.gains[0]!.gain.value).toBeCloseTo(1.6)
    expect(output.level()).toBeCloseTo(1.6)
    expect(audio.volume).toBe(1)

    output.dispose()
    expect(ctx.sources[0]!.disconnect).toHaveBeenCalled()
    // Segunda faixa reaproveita o mesmo contexto e limitador.
    createFundoOutput(createFundoAudio('local://media/modulos/fundos-musicais/b.mp3'))
    expect(FakeAudioContext.instances).toHaveLength(1)
  })

  it('sem Web Audio: usa o volume do elemento, que só abaixa (máximo 1)', () => {
    const audio = createFundoAudio('local://media/modulos/fundos-musicais/a.mp3')
    expect(audio.crossOrigin).toBeNull()
    const output = createFundoOutput(audio)
    output.setLevel(1.6)
    expect(audio.volume).toBe(1)
    expect(output.level()).toBeCloseTo(1.6)
    output.setLevel(0.3)
    expect(audio.volume).toBeCloseTo(0.3)
    output.setLevel(-1)
    expect(audio.volume).toBe(0)
    output.dispose()
  })

  it('URL remota não passa pelo Web Audio (o servidor pode não ter CORS)', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext)
    const audio = createFundoAudio('https://exemplo/fundo.mp3')
    expect(audio.crossOrigin).toBeNull()
    createFundoOutput(audio).setLevel(0.5)
    expect(audio.volume).toBeCloseTo(0.5)
  })

  it('AudioContext que falha cai no volume e não tenta de novo', () => {
    const Broken = vi.fn(() => {
      throw new Error('sem áudio')
    })
    vi.stubGlobal('AudioContext', Broken)
    createFundoAudio('local://media/modulos/fundos-musicais/a.mp3')
    const audio = createFundoAudio('local://media/modulos/fundos-musicais/b.mp3')
    expect(audio.crossOrigin).toBeNull()
    expect(Broken).toHaveBeenCalledTimes(1)
  })

  it('createMediaElementSource que falha cai no volume', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext)
    const audio = createFundoAudio('local://media/modulos/fundos-musicais/a.mp3')
    FakeAudioContext.instances[0]!.createMediaElementSource = () => {
      throw new Error('já ligado')
    }
    const output = createFundoOutput(audio)
    output.setLevel(0.4)
    expect(audio.volume).toBeCloseTo(0.4)
  })
})

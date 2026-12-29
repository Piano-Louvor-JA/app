/**
 * Saída de áudio de uma faixa dos Fundos. Com Web Audio, o nível passa por um
 * GainNode (pode passar de 1, para subir fundos baixos) e por um limitador
 * comum a todas as faixas (segura picos, inclusive na soma do crossfade).
 * Sem Web Audio, cai no `audio.volume` (só abaixa: máximo 1).
 */
export type FundoAudioOutput = {
  setLevel(level: number): void
  level(): number
  dispose(): void
}

type WebAudioGraph = { context: AudioContext; limiter: DynamicsCompressorNode }

let graph: WebAudioGraph | null = null
let graphFailed = false

function webAudioGraph(): WebAudioGraph | null {
  if (graph) return graph
  if (graphFailed) return null
  const Ctor = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext
  if (typeof Ctor !== 'function') return null
  try {
    const context = new Ctor()
    const limiter = context.createDynamicsCompressor()
    // Limitador: só age acima de -1 dBFS; abaixo disso o som passa intacto.
    limiter.threshold.value = -1
    limiter.knee.value = 0
    limiter.ratio.value = 20
    limiter.attack.value = 0.003
    limiter.release.value = 0.25
    limiter.connect(context.destination)
    graph = { context, limiter }
    return graph
  } catch {
    graphFailed = true
    return null
  }
}

/** Cria o `<audio>` já pronto para Web Audio (CORS antes do src). */
export function createFundoAudio(url: string): HTMLAudioElement {
  const audio = new Audio()
  // Arquivo local (local://) passa pelo Web Audio; o protocolo responde com CORS.
  if (url.startsWith('local://') && webAudioGraph()) audio.crossOrigin = 'anonymous'
  audio.src = url
  return audio
}

function volumeOutput(audio: HTMLAudioElement): FundoAudioOutput {
  let current = audio.volume
  return {
    setLevel(level) {
      current = Math.max(0, level)
      audio.volume = Math.min(1, current)
    },
    level: () => current,
    dispose() {},
  }
}

export function createFundoOutput(audio: HTMLAudioElement): FundoAudioOutput {
  const shared = audio.crossOrigin === 'anonymous' ? webAudioGraph() : null
  if (!shared) return volumeOutput(audio)
  try {
    const source = shared.context.createMediaElementSource(audio)
    const gain = shared.context.createGain()
    source.connect(gain)
    gain.connect(shared.limiter)
    audio.volume = 1
    if (shared.context.state === 'suspended') void shared.context.resume().catch(() => {})
    let current = 1
    return {
      setLevel(level) {
        current = Math.max(0, level)
        gain.gain.value = current
      },
      level: () => current,
      dispose() {
        try {
          source.disconnect()
          gain.disconnect()
        } catch {
          // já desconectado
        }
      },
    }
  } catch {
    return volumeOutput(audio)
  }
}

/** Só para testes. */
export function resetFundoAudioGraph(): void {
  graph = null
  graphFailed = false
}

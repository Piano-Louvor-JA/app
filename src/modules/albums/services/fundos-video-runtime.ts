/**
 * Estado do vídeo de fundo projetado, lido pela camada do papel de parede
 * (WallpaperProjectionView). Persistido no workspace para sobreviver a
 * reload/HMR da janela de projeção.
 */
import { getDesktopBridge } from '@shared/services/desktop-bridge'

export const FUNDOS_VIDEO_RUNTIME_RECORD = 'fundos-video-runtime'

export type FundosVideoRuntime = {
  active: boolean
  /** Caminho relativo à pasta Media (ex.: modulos/fundos-musicais/sistemas/01-outono-na-floresta.mp4). */
  relativePath: string | null
  /** A camada base foi aberta pelo vídeo (fecha junto se o papel de parede não estava ligado). */
  ownsLayer: boolean
  /**
   * Reprodução contínua: os vídeos seguem um após o outro (sem loop).
   * `null` = fica em loop no `relativePath`.
   */
  playlist: string[] | null
  order: FundosVideoOrder
  /** Muda a cada início: a projeção recomeça e o aleatório sorteia de novo. */
  seed: number
}

export type FundosVideoOrder = 'sequential' | 'shuffle'

export const INACTIVE_FUNDOS_VIDEO: FundosVideoRuntime = {
  active: false,
  relativePath: null,
  ownsLayer: false,
  playlist: null,
  order: 'sequential',
  seed: 0,
}

export function normalizeFundosVideoRuntime(value: unknown): FundosVideoRuntime {
  if (!value || typeof value !== 'object') return { ...INACTIVE_FUNDOS_VIDEO }
  const data = value as Partial<FundosVideoRuntime>
  const relativePath =
    typeof data.relativePath === 'string' && data.relativePath.trim() ? data.relativePath.trim() : null
  const playlist = Array.isArray(data.playlist)
    ? data.playlist.filter((item): item is string => typeof item === 'string' && item.trim() !== '')
    : []
  return {
    active: data.active === true && relativePath != null,
    relativePath,
    ownsLayer: data.ownsLayer === true,
    playlist: playlist.length > 1 ? playlist : null,
    order: data.order === 'shuffle' ? 'shuffle' : 'sequential',
    seed: typeof data.seed === 'number' && Number.isFinite(data.seed) ? data.seed : 0,
  }
}

/** Chave que muda quando a projeção precisa recomeçar. */
export function fundosVideoRuntimeSignature(runtime: FundosVideoRuntime): string {
  if (!runtime.active) return ''
  return JSON.stringify([runtime.relativePath, runtime.playlist, runtime.order, runtime.seed])
}

function seededRandom(seed: number) {
  let state = Math.floor(seed) % 2147483647
  if (state <= 0) state += 2147483646
  return () => {
    state = (state * 16807) % 2147483647
    return (state - 1) / 2147483646
  }
}

/**
 * Ordem de uma volta da playlist. Sequencial: a partir do vídeo inicial.
 * Aleatório: embaralha por volta com semente (todas as telas sorteiam igual),
 * sem repetir o último vídeo da volta anterior logo em seguida.
 */
export function fundosVideoCycle(runtime: FundosVideoRuntime, cycle: number): string[] {
  const list = runtime.playlist ?? (runtime.relativePath ? [runtime.relativePath] : [])
  if (list.length <= 1) return [...list]
  const startIndex = Math.max(0, list.indexOf(runtime.relativePath ?? ''))
  if (runtime.order === 'sequential') {
    return list.map((_, index) => list[(startIndex + index) % list.length])
  }
  const shuffle = (round: number) => {
    const random = seededRandom(runtime.seed * 31 + round * 7919 + 1)
    const items = [...list]
    for (let i = items.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1))
      ;[items[i], items[j]] = [items[j], items[i]]
    }
    return items
  }
  if (cycle === 0) {
    // A primeira volta começa pelo vídeo escolhido.
    const rest = shuffle(0).filter((item) => item !== list[startIndex])
    return [list[startIndex], ...rest]
  }
  const previous = fundosVideoCycle(runtime, cycle - 1)
  const items = shuffle(cycle)
  if (items[0] === previous[previous.length - 1]) items.push(items.shift() as string)
  return items
}


export async function readFundosVideoRuntime(): Promise<FundosVideoRuntime> {
  try {
    const data = await getDesktopBridge()?.workspace?.getRecord?.(FUNDOS_VIDEO_RUNTIME_RECORD)
    return normalizeFundosVideoRuntime(data)
  } catch {
    return { ...INACTIVE_FUNDOS_VIDEO }
  }
}

export async function writeFundosVideoRuntime(runtime: FundosVideoRuntime): Promise<void> {
  // Cópia simples: a fila vem de um ref do Vue (Proxy) e o IPC não clona Proxy.
  const plain: FundosVideoRuntime = {
    active: runtime.active,
    relativePath: runtime.relativePath,
    ownsLayer: runtime.ownsLayer,
    playlist: runtime.playlist ? [...runtime.playlist] : null,
    order: runtime.order,
    seed: runtime.seed,
  }
  await getDesktopBridge()?.workspace?.saveRecord?.(FUNDOS_VIDEO_RUNTIME_RECORD, plain)
}

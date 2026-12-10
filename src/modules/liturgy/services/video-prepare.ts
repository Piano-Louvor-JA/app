import { getDesktopBridge } from '@shared/services/desktop-bridge'
import type { LiturgyItem } from '../types/liturgy'

/**
 * Pré-conversão de vídeos da liturgia que o player do Piano não decodifica
 * (mp4v, MPEG-2, WMV, Theora…). Roda em segundo plano, um por vez, para a cópia
 * já estar pronta na hora do culto. SPEC: .planning/video-compat/SPEC.md (RF-05)
 */
const AUDIO_EXT = /\.(mp3|m4a|aac|wav|ogg|flac|wma|opus)$/i

const requested = new Set<string>()
let queue: Promise<unknown> = Promise.resolve()

/** Caminhos de vídeo local dos itens (sem repetir, sem áudio). */
export function collectVideoPaths(items: readonly LiturgyItem[]): string[] {
  const paths = new Set<string>()
  for (const item of items) {
    if (item.type !== 'video') continue
    const path = item.filePath?.trim()
    if (path && !AUDIO_EXT.test(path)) paths.add(path)
  }
  return [...paths]
}

/** Agenda a pré-conversão dos vídeos ainda não pedidos nesta sessão. */
export function prepareLiturgyVideos(items: readonly LiturgyItem[]): void {
  const prepare = getDesktopBridge()?.media?.prepareVideo
  if (!prepare) return
  for (const path of collectVideoPaths(items)) {
    if (requested.has(path)) continue
    requested.add(path)
    queue = queue.then(() => prepare(path)).catch(() => {
      // falha fica no log do main; o player abre o original
    })
  }
}

/** Só para testes. */
export function _resetVideoPrepare(): Promise<unknown> {
  requested.clear()
  const pending = queue
  queue = Promise.resolve()
  return pending
}

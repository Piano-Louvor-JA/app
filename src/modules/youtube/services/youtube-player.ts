import {
  openLiturgyVideoControl,
  playLiturgyWebOnConfiguredScreens,
} from '@modules/liturgy/services/liturgy-web-projection'
import { parseLiturgyWebTarget } from '@modules/liturgy/services/liturgy-web-runtime'
import { getDesktopBridge } from '@shared/services/desktop-bridge'
import type {
  YoutubePlaylistResult,
  YoutubeSearchContinuation,
  YoutubeSearchItem,
  YoutubeSearchResult,
} from '@shared/types/desktop-bridge'

export function youtubeWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`
}

/** Id do vídeo quando o texto é um link do YouTube (watch, youtu.be, shorts, embed…). */
export function youtubeIdFromText(text: string): string | null {
  const target = parseLiturgyWebTarget(text.trim())
  return target?.kind === 'youtube' && target.videoId ? target.videoId : null
}

export function isYoutubeSearchAvailable(): boolean {
  return Boolean(getDesktopBridge()?.ytSearch?.query)
}

export async function searchYoutubeVideos(query: string): Promise<YoutubeSearchResult> {
  const api = getDesktopBridge()?.ytSearch
  if (!api) return { items: [], continuation: null, error: 'unavailable' }
  return api.query(query)
}

export async function searchYoutubeVideosMore(continuation: YoutubeSearchContinuation): Promise<YoutubeSearchResult> {
  const api = getDesktopBridge()?.ytSearch
  if (!api) return { items: [], continuation: null, error: 'unavailable' }
  // Cópia simples: o objeto reativo do Vue (Proxy) não atravessa o IPC ("could not be cloned").
  return api.more({
    token: String(continuation.token),
    apiKey: continuation.apiKey ? String(continuation.apiKey) : null,
    clientVersion: String(continuation.clientVersion),
  })
}

/** Vídeos de uma playlist colada (link com `list=`). */
export async function fetchYoutubePlaylist(text: string): Promise<YoutubePlaylistResult> {
  const api = getDesktopBridge()?.ytSearch
  if (!api?.playlist) return { title: '', items: [], error: 'unavailable' }
  try {
    return await api.playlist(text)
  } catch {
    return { title: '', items: [], error: 'network' }
  }
}

/** Formata duração do ytInfo (ms) no mesmo padrão dos cards da busca (m:ss / h:mm:ss). */
export function formatYoutubeDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return ''
  const totalSec = Math.round(ms / 1000)
  const hours = Math.floor(totalSec / 3600)
  const minutes = Math.floor((totalSec % 3600) / 60)
  const seconds = totalSec % 60
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export type YoutubeVideoMeta = {
  title: string
  channel: string
  durationText: string
}

/** Título/canal/duração de um vídeo colado por link (card da busca e histórico). */
export async function fetchYoutubeVideoMeta(videoId: string): Promise<YoutubeVideoMeta | null> {
  try {
    const info = await getDesktopBridge()?.ytInfo?.get(videoId)
    if (!info) return null
    return {
      title: info.title,
      channel: info.channel,
      durationText: formatYoutubeDurationMs(info.durationMs),
    }
  } catch {
    return null
  }
}

/** Card de busca a partir de um link colado (mesmas ações da pesquisa por texto). */
export function youtubeSearchItemFromLink(
  videoId: string,
  meta: Pick<YoutubeVideoMeta, 'title' | 'channel' | 'durationText'> | null,
): YoutubeSearchItem {
  return {
    videoId,
    title: meta?.title || videoId,
    channel: meta?.channel ?? '',
    durationText: meta?.durationText ?? '',
    viewsText: '',
    publishedText: '',
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    live: false,
  }
}

/**
 * Toca com o player de YouTube que o app já tem (o mesmo da liturgia).
 * `screens`: true projeta e toca nas telas configuradas; false abre só o player de controle.
 */
export function playYoutubeVideo(videoId: string, title: string, screens: boolean): Promise<boolean> {
  const url = youtubeWatchUrl(videoId)
  return screens ? playLiturgyWebOnConfiguredScreens(url, title) : openLiturgyVideoControl(url, title)
}

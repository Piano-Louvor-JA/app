/**
 * Fundos musicais pelo Controle Remoto: o celular toca, pausa, para e
 * navega os fundos já baixados no desktop, com o mesmo player do módulo
 * (`useFundosMusicaisPlayerStore`) e baixa os fundos padrões que faltam,
 * um por vez. Importar, renomear e apagar continuam no desktop.
 *
 * Comandos: `fundos.toggle {targetId}`, `fundos.playAll {mode, enabled}`,
 * `fundos.pause`, `fundos.stop`, `fundos.seek {positionMs}`,
 * `fundos.setVolume {value}`, `fundos.toggleMute`, `fundos.toggleLoop {targetId}`
 * `fundos.refresh`, `fundos.download {targetId}`, `fundos.downloadAll` e
 * `fundos.cancelDownloads` (esvazia a fila; o arquivo em andamento termina).
 * `targetId` é `system:<arquivo>` ou `user:<arquivo>`.
 */
import { ref } from 'vue'
import { FUNDOS_MUSICAIS_DEFAULTS } from '../../albums/services/fundos-musicais-manifest'
import { resolveFundoLabel, type FundosMusicaisLabels } from '../../albums/services/fundos-musicais-labels'
import type { FundoEntry, FundoScope } from '../../albums/stores/useFundosMusicaisPlayerStore'

type Player = {
  playingKey: string | null
  playingTitle: string
  playing: boolean
  playlistScope: FundoScope | null
  playlistShuffled: boolean
  loopKey: string | null
  currentTime: number
  duration: number
  volumePercent: number
  muted: boolean
  lastError: string
  stop(): void
  togglePause(): Promise<void>
  toggleTrack(entry: FundoEntry): Promise<void>
  playAll(entries: FundoEntry[], scope: FundoScope, shuffled?: boolean): Promise<boolean>
  toggleLoop(scope: FundoScope, fileName: string): void
  onSeekInput(value: number): void
  onSeekCommit(value: number): void
  setVolumePercent(value: number): void
  toggleMute(): void
}

export type FundosOrder = { systemOrder?: string[]; userOrder?: string[] }

export interface FundosHandlersDeps {
  player: Player
  /** Arquivos baixados (padrões) e do usuário; null sem desktop. */
  listFiles(): Promise<{ systemFiles: string[]; userFiles: string[] } | null>
  loadLabels(): Promise<FundosMusicaisLabels>
  loadOrder(): Promise<FundosOrder | null>
  /** Baixa um fundo padrão; null sem desktop. */
  download?(remotePath: string, fileName: string): Promise<{ ok: boolean; reason?: string } | null>
  /** Grava o nome do fundo recém-baixado (mesmo passo da tela do desktop). */
  ensureLabel?(fileName: string, title: string): Promise<void>
}

export function isFundosAction(action: string): boolean {
  return action.startsWith('fundos.')
}

/** Mesma ordenação do módulo: a ordem salva primeiro, o resto depois. */
function applyOrder(ids: string[], order: string[] | undefined): string[] {
  const set = new Set(ids)
  const ordered = (order ?? []).filter((id) => typeof id === 'string' && set.has(id))
  return [...ordered, ...ids.filter((id) => !ordered.includes(id))]
}

export function createFundosHandlers(deps: FundosHandlersDeps) {
  const system = ref<FundoEntry[]>([])
  const user = ref<FundoEntry[]>([])
  const available = ref(false)
  /** Padrões que ainda não estão no disco do desktop. */
  const missing = ref<string[]>([])
  const downloadQueue = ref<string[]>([])
  const downloading = ref<string | null>(null)
  const downloadError = ref('')

  async function refresh(): Promise<boolean> {
    const files = await deps.listFiles().catch(() => null)
    if (!files) return false
    const [labels, order] = await Promise.all([
      deps.loadLabels().catch(() => ({}) as FundosMusicaisLabels),
      deps.loadOrder().catch(() => null),
    ])
    const downloaded = new Set(files.systemFiles)
    const defaults = FUNDOS_MUSICAIS_DEFAULTS.map((item) => item.fileName)
    missing.value = applyOrder(defaults, order?.systemOrder).filter((fileName) => !downloaded.has(fileName))
    system.value = applyOrder(defaults, order?.systemOrder)
      .filter((fileName) => downloaded.has(fileName))
      .map((fileName) => ({ scope: 'system', fileName, title: resolveFundoLabel(fileName, labels) }))
    user.value = applyOrder(files.userFiles, order?.userOrder).map((fileName) => ({
      scope: 'user',
      fileName,
      title: resolveFundoLabel(fileName, labels),
    }))
    available.value = true
    return true
  }

  async function runQueue() {
    if (downloading.value || !deps.download) return
    while (downloadQueue.value.length > 0) {
      const [fileName, ...rest] = downloadQueue.value
      downloadQueue.value = rest
      const item = FUNDOS_MUSICAIS_DEFAULTS.find((entry) => entry.fileName === fileName)
      if (!item || !missing.value.includes(item.fileName)) continue
      downloading.value = item.fileName
      try {
        const result = await deps.download(item.remotePath, item.fileName).catch(() => null)
        if (result?.ok) {
          await deps.ensureLabel?.(item.fileName, item.title).catch(() => {})
        } else {
          downloadError.value = `Falha ao baixar ${item.title}${result?.reason ? ` (${result.reason})` : ''}`
        }
        await refresh()
      } finally {
        downloading.value = null
      }
    }
  }

  function enqueue(fileNames: string[]): boolean {
    const next = fileNames.filter(
      (fileName) => missing.value.includes(fileName) && fileName !== downloading.value && !downloadQueue.value.includes(fileName),
    )
    if (next.length === 0) return false
    downloadError.value = ''
    downloadQueue.value = [...downloadQueue.value, ...next]
    void runQueue()
    return true
  }

  function find(targetId: unknown): FundoEntry | null {
    if (typeof targetId !== 'string') return null
    return [...system.value, ...user.value].find((entry) => `${entry.scope}:${entry.fileName}` === targetId) ?? null
  }

  /** Estado sem a posição: muda só quando algo além do progresso muda. */
  function stateKey() {
    const p = deps.player
    return JSON.stringify([
      available.value, system.value, user.value, p.playingKey, p.playingTitle, p.playing,
      p.playlistScope, p.playlistShuffled, p.loopKey, p.volumePercent, p.muted, p.lastError,
      missing.value, downloadQueue.value, downloading.value, downloadError.value,
    ])
  }

  function snapshot() {
    if (!available.value) return undefined
    const p = deps.player
    const item = (entry: FundoEntry) => ({ id: `${entry.scope}:${entry.fileName}`, title: entry.title })
    return {
      system: system.value.map(item),
      user: user.value.map(item),
      pendingDefaults: missing.value.length,
      // Baixar pelo celular: o atual baixando e os outros na fila.
      canDownload: Boolean(deps.download),
      pending: missing.value.map((fileName) => ({
        id: `system:${fileName}`,
        title: FUNDOS_MUSICAIS_DEFAULTS.find((item) => item.fileName === fileName)?.title ?? fileName,
        status: downloading.value === fileName ? 'downloading' : downloadQueue.value.includes(fileName) ? 'queued' : 'idle',
      })),
      downloadError: downloadError.value,
      activeId: p.playingKey,
      title: p.playingTitle,
      playing: p.playing,
      playlist: p.playlistScope,
      shuffled: p.playlistShuffled,
      loopId: p.loopKey,
      positionMs: Math.round((p.currentTime || 0) * 1000),
      durationMs: Math.round((p.duration || 0) * 1000),
      volume: p.volumePercent,
      muted: p.muted,
      error: p.lastError,
    }
  }

  async function execute(action: string, msg: Record<string, unknown>): Promise<boolean> {
    const p = deps.player
    switch (action) {
      case 'fundos.refresh':
        return refresh()
      case 'fundos.toggle': {
        const entry = find(msg.targetId)
        if (!entry) return false
        await p.toggleTrack(entry)
        return true
      }
      case 'fundos.playAll': {
        if (msg.mode !== 'system' && msg.mode !== 'user') return false
        const entries = msg.mode === 'system' ? system.value : user.value
        return p.playAll([...entries], msg.mode, msg.enabled === true)
      }
      case 'fundos.pause':
        if (!p.playingKey) return false
        await p.togglePause()
        return true
      case 'fundos.stop':
        p.stop()
        return true
      case 'fundos.seek': {
        const ms = msg.positionMs
        if (!p.playingKey || typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return false
        const seconds = p.duration > 0 ? Math.min(ms / 1000, p.duration) : ms / 1000
        p.onSeekInput(seconds)
        p.onSeekCommit(seconds)
        return true
      }
      case 'fundos.setVolume': {
        const value = msg.value
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) return false
        p.setVolumePercent(value)
        return true
      }
      case 'fundos.download': {
        if (!deps.download || typeof msg.targetId !== 'string' || !msg.targetId.startsWith('system:')) return false
        return enqueue([msg.targetId.slice(7)])
      }
      case 'fundos.downloadAll':
        if (!deps.download) return false
        return enqueue([...missing.value])
      case 'fundos.cancelDownloads':
        downloadQueue.value = []
        return true
      case 'fundos.toggleMute':
        p.toggleMute()
        return true
      case 'fundos.toggleLoop': {
        const entry = find(msg.targetId)
        if (!entry) return false
        p.toggleLoop(entry.scope, entry.fileName)
        return true
      }
      default:
        return false
    }
  }

  return { refresh, snapshot, stateKey, execute, isPlaying: () => deps.player.playing }
}

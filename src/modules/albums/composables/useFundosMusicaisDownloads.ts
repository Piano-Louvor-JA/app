import { computed, ref } from 'vue'
import { getDesktopBridge } from '@shared/services/desktop-bridge'
import type { FundosMusicaisApi } from '@shared/types/desktop-bridge'
import { loadFundosLabels, saveFundoLabel } from '../services/fundos-musicais-labels'

export type FundoDownloadItem = {
  fileName: string
  remotePath: string
  title: string
}

export type FundoDownloadStatus = 'downloading' | 'paused' | 'queued' | 'idle'

type QueueApi = Pick<FundosMusicaisApi, 'downloadSystem' | 'cancelDownload' | 'onDownloadProgress'>

type QueueHooks = {
  /** Chamado após cada arquivo concluído (ex.: salvar o rótulo). */
  onItemDone?: (item: FundoDownloadItem) => Promise<void> | void
}

/**
 * Fila de download dos fundos padrão: um arquivo por vez, com progresso real,
 * pausa (guarda o que veio e continua depois) e parada (descarta).
 * O estado fica fora do componente para sobreviver à troca de tela.
 */
export function createFundosDownloadQueue(getApi: () => QueueApi | null | undefined, hooks: QueueHooks = {}) {
  const queue = ref<FundoDownloadItem[]>([])
  const current = ref<FundoDownloadItem | null>(null)
  const paused = ref(false)
  const progress = ref<Record<string, { received: number; total: number }>>({})
  const lastError = ref('')
  /** Aumenta a cada arquivo concluído, para a tela recarregar a lista. */
  const completedVersion = ref(0)
  let running = false
  let unsubscribe: (() => void) | null = null

  function listen(api: QueueApi) {
    if (unsubscribe || !api.onDownloadProgress) return
    unsubscribe = api.onDownloadProgress((p) => {
      progress.value = { ...progress.value, [p.fileName]: { received: p.received, total: p.total } }
    })
  }

  function statusOf(fileName: string): FundoDownloadStatus {
    if (current.value?.fileName === fileName) return paused.value ? 'paused' : 'downloading'
    if (queue.value.some((item) => item.fileName === fileName)) return 'queued'
    return 'idle'
  }

  /** Percentual 0–100, ou null se o servidor não informou o tamanho. */
  function percentOf(fileName: string): number | null {
    const p = progress.value[fileName]
    if (!p || p.total <= 0) return null
    return Math.min(100, Math.floor((p.received / p.total) * 100))
  }

  async function run() {
    if (running) return
    const api = getApi()
    if (!api) return
    listen(api)
    running = true
    try {
      while (!paused.value) {
        const item = current.value ?? queue.value.shift() ?? null
        if (!item) break
        current.value = item
        const result = await api.downloadSystem(item.remotePath, item.fileName)
        if (result?.reason === 'paused') return
        current.value = null
        if (result?.reason === 'cancelled') continue
        if (result?.ok) {
          const { [item.fileName]: _done, ...rest } = progress.value
          progress.value = rest
          await hooks.onItemDone?.(item)
          completedVersion.value += 1
        } else {
          lastError.value = `Falha ao baixar ${item.title}${result?.reason ? ` (${result.reason})` : ''}`
        }
      }
    } finally {
      running = false
    }
  }

  function enqueue(items: FundoDownloadItem[]) {
    lastError.value = ''
    for (const item of items) {
      if (statusOf(item.fileName) !== 'idle') continue
      queue.value.push(item)
    }
    paused.value = false
    void run()
  }

  async function pause() {
    if (paused.value || !current.value) return
    paused.value = true
    await getApi()?.cancelDownload?.(current.value.fileName, 'pause')
  }

  function resume() {
    if (!paused.value) return
    paused.value = false
    void run()
  }

  async function stop() {
    const target = current.value
    const wasPaused = paused.value
    queue.value = []
    paused.value = false
    if (target) {
      if (wasPaused) current.value = null
      await getApi()?.cancelDownload?.(target.fileName, 'stop')
      const { [target.fileName]: _stopped, ...rest } = progress.value
      progress.value = rest
    }
  }

  const active = computed(() => current.value !== null || queue.value.length > 0)

  return {
    queue,
    current,
    paused,
    progress,
    lastError,
    completedVersion,
    active,
    statusOf,
    percentOf,
    enqueue,
    pause,
    resume,
    stop,
  }
}

let singleton: ReturnType<typeof createFundosDownloadQueue> | null = null

export function useFundosMusicaisDownloads() {
  singleton ??= createFundosDownloadQueue(() => getDesktopBridge()?.fundosMusicais, {
    async onItemDone(item) {
      const labels = await loadFundosLabels()
      if (!labels[item.fileName]?.trim()) await saveFundoLabel(item.fileName, item.title)
    },
  })
  return singleton
}

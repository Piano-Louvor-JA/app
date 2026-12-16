import { computed, ref } from 'vue'
import { getDesktopBridge } from '@shared/services/desktop-bridge'
import type { LiturgiaLogosApi } from '@shared/types/desktop-bridge'
import { LITURGIA_LOGOS, findLiturgiaLogo, type LiturgiaLogo } from '../services/liturgy-logos-manifest'

type QueueApi = Pick<LiturgiaLogosApi, 'list' | 'download' | 'cancelDownload' | 'onDownloadProgress'>

/**
 * Fila de download dos logos do separador (SPEC v1.2.0 D4/D5): um por vez, sem duplicar,
 * pausa/stop e contagem n/total. Estado fora do componente para sobreviver à troca de tela.
 * Molde: `createFundosDownloadQueue`.
 */
export function createLogosDownloadQueue(getApi: () => QueueApi | null | undefined) {
  const queue = ref<LiturgiaLogo[]>([])
  const current = ref<LiturgiaLogo | null>(null)
  const paused = ref(false)
  const local = ref<Set<string>>(new Set())
  const progress = ref<Record<string, { received: number; total: number }>>({})
  const lastError = ref('')
  let running = false
  let unsubscribe: (() => void) | null = null

  const total = computed(() => LITURGIA_LOGOS.length)
  const localCount = computed(() => LITURGIA_LOGOS.filter((l) => local.value.has(l.fileName)).length)
  const active = computed(() => current.value !== null || queue.value.length > 0)

  const isLocal = (id: string | undefined | null) => {
    const logo = findLiturgiaLogo(id)
    return !!logo && local.value.has(logo.fileName)
  }
  const isPending = (logo: LiturgiaLogo) =>
    current.value?.id === logo.id || queue.value.some((q) => q.id === logo.id)
  const percentOf = (id: string): number | null => {
    const logo = findLiturgiaLogo(id)
    const p = logo ? progress.value[logo.fileName] : undefined
    if (!p || p.total <= 0) return null
    return Math.min(100, Math.floor((p.received / p.total) * 100))
  }

  async function refresh() {
    const result = await getApi()?.list()
    if (result?.ok) local.value = new Set(result.files)
  }

  function listen(api: QueueApi) {
    if (unsubscribe || !api.onDownloadProgress) return
    unsubscribe = api.onDownloadProgress((p) => {
      progress.value = { ...progress.value, [p.fileName]: { received: p.received, total: p.total } }
    })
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
        const result = await api.download(item.remotePath, item.fileName)
        if (result?.reason === 'paused') return
        current.value = null
        if (result?.reason === 'cancelled') continue
        if (result?.ok) {
          const { [item.fileName]: _done, ...rest } = progress.value
          progress.value = rest
          local.value = new Set(local.value).add(item.fileName)
        } else {
          lastError.value = `Falha ao baixar ${item.title}${result?.reason ? ` (${result.reason})` : ''}`
        }
      }
    } finally {
      running = false
    }
  }

  function enqueue(logos: LiturgiaLogo[]) {
    if (!getApi()) return
    lastError.value = ''
    for (const logo of logos) {
      if (local.value.has(logo.fileName) || isPending(logo)) continue
      queue.value.push(logo)
    }
    paused.value = false
    void run()
  }

  /** L3: baixa sob demanda o logo usado por um separador (idempotente). */
  function ensure(id: string | undefined | null) {
    const logo = findLiturgiaLogo(id)
    if (logo) enqueue([logo])
  }

  /** L5: baixa só o que falta. */
  function downloadAll() {
    enqueue(LITURGIA_LOGOS)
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

  return {
    queue, current, paused, lastError, active, total, localCount,
    isLocal, percentOf, refresh, ensure, downloadAll, pause, resume, stop,
  }
}

let singleton: ReturnType<typeof createLogosDownloadQueue> | null = null

export function useLiturgyLogos() {
  singleton ??= createLogosDownloadQueue(() => getDesktopBridge()?.liturgiaLogos)
  return singleton
}

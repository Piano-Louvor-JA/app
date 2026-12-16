import { ref } from 'vue'

/**
 * "Usar versão anterior" (downgrade): volta para a release estável logo
 * abaixo da instalada. O main baixa o instalador daquela release; depois é
 * o mesmo "instalar e reiniciar" da atualização.
 */

export type DowngradeStatus =
  | 'idle'
  | 'downloading'
  | 'downloaded'
  | 'manual'
  | 'error'

interface DowngradeUpdaterAPI {
  previous?: () => Promise<{ version: string | null; error?: string; storeManaged?: boolean }>
  downgrade?: () => Promise<{ success: boolean; version?: string; manual?: boolean; error?: string }>
  install?: () => unknown
  onProgress?: (cb: (_: unknown, data: { progress: number }) => void) => void
  onDownloaded?: (cb: () => void) => void
}

function getUpdaterAPI(): DowngradeUpdaterAPI | undefined {
  if (typeof window === 'undefined') return undefined
  return (window as unknown as { louvorja?: { updater?: DowngradeUpdaterAPI } }).louvorja?.updater
}

const previousVersion = ref<string | null>(null)
const status = ref<DowngradeStatus>('idle')
const progress = ref(0)
const errorCode = ref<string | null>(null)
let listening = false

function listen(api: DowngradeUpdaterAPI) {
  if (listening) return
  listening = true
  api.onProgress?.((_, data) => {
    if (status.value === 'downloading') progress.value = data.progress
  })
  api.onDownloaded?.(() => {
    if (status.value !== 'downloading') return
    progress.value = 100
    status.value = 'downloaded'
  })
}

/** Busca a versão anterior à instalada (null se não houver ou sem rede). */
async function loadPreviousVersion(): Promise<string | null> {
  const api = getUpdaterAPI()
  if (!api?.previous) return null
  try {
    const result = await api.previous()
    previousVersion.value = result?.version ?? null
  } catch {
    previousVersion.value = null
  }
  return previousVersion.value
}

/** Baixa a versão anterior. No macOS sem assinatura abre o instalador (manual). */
async function startDowngrade(): Promise<boolean> {
  const api = getUpdaterAPI()
  if (!api?.downgrade || status.value === 'downloading') return false
  listen(api)
  status.value = 'downloading'
  progress.value = 0
  errorCode.value = null
  try {
    const result = await api.downgrade()
    if (!result?.success) {
      status.value = 'error'
      errorCode.value = result?.error ?? 'downgrade-failed'
      return false
    }
    if (result.version) previousVersion.value = result.version
    if (result.manual) {
      status.value = 'manual'
      return true
    }
    // O evento "downloaded" pode chegar antes da resposta.
    status.value = 'downloaded'
    progress.value = 100
    return true
  } catch {
    status.value = 'error'
    errorCode.value = 'downgrade-failed'
    return false
  }
}

function installDowngrade() {
  if (status.value !== 'downloaded') return
  void getUpdaterAPI()?.install?.()
}

export function useAppDowngrade() {
  return {
    previousVersion,
    status,
    progress,
    errorCode,
    loadPreviousVersion,
    startDowngrade,
    installDowngrade,
  }
}

/** Só para testes: zera o estado global. */
export function _resetAppDowngradeForTests() {
  previousVersion.value = null
  status.value = 'idle'
  progress.value = 0
  errorCode.value = null
  listening = false
}

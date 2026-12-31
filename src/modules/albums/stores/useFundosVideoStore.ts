import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'

import {
  closeWallpaperProjection,
  isProjectionModuleOpen,
  openProjectionModule,
} from '@shared/composables/useProjectionWindow'
import { getDesktopBridge } from '@shared/services/desktop-bridge'
import type { FundosMusicaisFileInfo } from '@shared/types/desktop-bridge'

import {
  FUNDOS_VIDEO_DEFAULTS,
  FUNDOS_VIDEO_USER_DIR,
  fundoVideoTitle,
  type FundoVideoDefault,
} from '../services/fundos-video-manifest'
import { loadFundoPlayModes, type FundoPlayMode } from '../services/fundos-play-mode'
import { useFundosMusicaisPlayerStore, type FundoScope } from './useFundosMusicaisPlayerStore'
import {
  INACTIVE_FUNDOS_VIDEO,
  readFundosVideoRuntime,
  writeFundosVideoRuntime,
  type FundosVideoRuntime,
} from '../services/fundos-video-runtime'

const WALLPAPER_MODULE = 'wallpaper'
const WALLPAPER_PREFS_RECORD = 'papel-de-parede-prefs'
const LAYER_WATCH_MS = 1500

export type FundoVideoItem = {
  key: string
  scope: 'system' | 'user'
  title: string
  fileName: string
  relativePath: string
  downloaded: boolean
  bytes: number
  /** Muda quando o arquivo é trocado (força a miniatura a recarregar). */
  modifiedAt: number
  swatch: string | null
  /** Só padrão do sistema. */
  remotePath: string | null
}

export const useFundosVideoStore = defineStore('fundos-video', () => {
  const systemFiles = ref<FundosMusicaisFileInfo[]>([])
  const userFiles = ref<FundosMusicaisFileInfo[]>([])
  const runtime = ref<FundosVideoRuntime>({ ...INACTIVE_FUNDOS_VIDEO })
  const downloading = ref<Record<string, number | null>>({})
  const importing = ref(false)
  const message = ref('')
  /** O vídeo foi iniciado pelo "Vídeo automático": para junto com o fundo musical. */
  const autoStarted = ref(false)
  let progressUnsub: (() => void) | null = null
  let layerWatch: ReturnType<typeof setInterval> | null = null

  const systemItems = computed<FundoVideoItem[]>(() =>
    FUNDOS_VIDEO_DEFAULTS.map((video: FundoVideoDefault) => {
      const local = systemFiles.value.find((file) => file.fileName === video.fileName)
      return {
        key: `system:${video.fileName}`,
        scope: 'system',
        title: video.title,
        fileName: video.fileName,
        relativePath: video.remotePath,
        downloaded: Boolean(local),
        bytes: local?.bytes ?? 0,
        modifiedAt: local?.modifiedAt ?? 0,
        swatch: video.swatch,
        remotePath: video.remotePath,
      }
    }),
  )

  const userItems = computed<FundoVideoItem[]>(() =>
    userFiles.value.map((file) => ({
      key: `user:${file.fileName}`,
      scope: 'user',
      title: fundoVideoTitle(file.fileName),
      fileName: file.fileName,
      relativePath: `${FUNDOS_VIDEO_USER_DIR}/${file.fileName}`,
      downloaded: true,
      bytes: file.bytes,
      modifiedAt: file.modifiedAt ?? 0,
      swatch: null,
      remotePath: null,
    })),
  )

  /** Vídeos tocáveis (baixados), na ordem das listas: padrões e depois os do usuário. */
  const playablePaths = computed(() => [
    ...systemItems.value.filter((item) => item.downloaded).map((item) => item.relativePath),
    ...userItems.value.map((item) => item.relativePath),
  ])

  const isProjecting = computed(() => runtime.value.active)
  const isSequence = computed(() => runtime.value.active && runtime.value.playlist != null)
  const projectingPath = computed(() => (runtime.value.active ? runtime.value.relativePath : null))
  const projectingItem = computed(
    () =>
      [...systemItems.value, ...userItems.value].find(
        (item) => item.relativePath === projectingPath.value,
      ) ?? null,
  )

  function api() {
    return getDesktopBridge()?.fundosVideo
  }

  function listenProgress() {
    const bridge = api()
    if (progressUnsub || !bridge?.onDownloadProgress) return
    progressUnsub = bridge.onDownloadProgress((progress) => {
      if (!(progress.fileName in downloading.value)) return
      const percent =
        progress.total > 0 ? Math.min(100, Math.floor((progress.received / progress.total) * 100)) : null
      downloading.value = { ...downloading.value, [progress.fileName]: percent }
    })
  }

  async function reload() {
    const bridge = api()
    if (!bridge?.list) {
      message.value = 'Reinicie o app desktop para ativar os vídeos de fundo.'
      return
    }
    const result = await bridge.list()
    if (result?.ok) {
      systemFiles.value = result.systemFiles ?? []
      userFiles.value = result.userFiles ?? []
    }
    runtime.value = await readFundosVideoRuntime()
    if (runtime.value.active && !(await layerOpen())) {
      // Sobrou de uma sessão anterior (app fechado projetando): não está no ar.
      runtime.value = { ...INACTIVE_FUNDOS_VIDEO }
      await writeFundosVideoRuntime(runtime.value)
    }
    if (runtime.value.active) startLayerWatch()
  }

  async function downloadSystem(item: FundoVideoItem) {
    const bridge = api()
    if (!bridge?.downloadSystem || !item.remotePath || item.fileName in downloading.value) return false
    listenProgress()
    downloading.value = { ...downloading.value, [item.fileName]: null }
    message.value = ''
    try {
      const result = await bridge.downloadSystem(item.remotePath, item.fileName)
      if (!result?.ok && result?.reason !== 'cancelled') {
        message.value = `Não foi possível baixar "${item.title}". Verifique a conexão e tente de novo.`
      }
      return Boolean(result?.ok)
    } finally {
      const { [item.fileName]: _done, ...rest } = downloading.value
      downloading.value = rest
      await reload()
    }
  }

  async function cancelDownload(item: FundoVideoItem) {
    await api()?.cancelDownload?.(item.fileName)
  }

  async function importFile() {
    const bridge = api()
    if (!bridge?.importUserFile || importing.value) return null
    importing.value = true
    message.value = ''
    try {
      const result = await bridge.importUserFile()
      if (!result?.ok) {
        if (result?.reason !== 'cancelled') message.value = importErrorMessage(result?.reason)
        return null
      }
      await reload()
      return result.fileName ?? null
    } finally {
      importing.value = false
    }
  }

  async function importYoutube(url: string) {
    const bridge = api()
    if (!bridge?.importUserYoutube || importing.value) return null
    importing.value = true
    message.value = 'Baixando vídeo do YouTube…'
    try {
      const result = await bridge.importUserYoutube(url.trim())
      if (!result?.ok) {
        message.value = importErrorMessage(result?.reason)
        return null
      }
      message.value = ''
      await reload()
      return result.fileName ?? null
    } finally {
      importing.value = false
    }
  }

  async function remove(item: FundoVideoItem) {
    const bridge = api()
    if (!bridge) return
    if (projectingPath.value === item.relativePath) await stop()
    const result =
      item.scope === 'user' ? await bridge.deleteUser(item.fileName) : await bridge.deleteSystem(item.fileName)
    if (!result?.ok) message.value = 'Não foi possível excluir o vídeo.'
    await reload()
  }

  async function layerOpen(): Promise<boolean> {
    if (isProjectionModuleOpen(WALLPAPER_MODULE)) return true
    try {
      const modules = await getDesktopBridge()?.projection?.listPopupModules?.()
      return Array.isArray(modules) && modules.includes(WALLPAPER_MODULE)
    } catch {
      return false
    }
  }

  async function wallpaperDesired(): Promise<boolean> {
    try {
      const prefs = await getDesktopBridge()?.workspace?.getRecord?.<{ sessionDesired?: boolean }>(
        WALLPAPER_PREFS_RECORD,
      )
      return prefs?.sessionDesired === true
    } catch {
      return false
    }
  }

  function stopLayerWatch() {
    if (layerWatch) clearInterval(layerWatch)
    layerWatch = null
  }

  /** A camada foi fechada por fora (ex.: papel de parede desligado): o vídeo para junto. */
  function startLayerWatch() {
    stopLayerWatch()
    layerWatch = setInterval(() => {
      void (async () => {
        if (!runtime.value.active) {
          stopLayerWatch()
          return
        }
        if (!(await layerOpen())) {
          runtime.value = { ...INACTIVE_FUNDOS_VIDEO }
          await writeFundosVideoRuntime(runtime.value)
          stopLayerWatch()
        }
      })()
    }, LAYER_WATCH_MS)
  }

  const player = useFundosMusicaisPlayerStore()

  function playingScope(): FundoScope | null {
    if (player.playlistScope) return player.playlistScope
    const key = player.playingKey
    if (!key) return null
    const scope = key.slice(0, key.indexOf(':'))
    return scope === 'system' || scope === 'user' ? scope : null
  }

  /** Modo do painel do fundo que está tocando (null = nada tocando). */
  function currentMode(): FundoPlayMode | null {
    const scope = playingScope()
    return scope ? loadFundoPlayModes()[scope] : null
  }

  /**
   * Reprodução contínua ligada: os vídeos seguem a mesma ordem (sequencial ou
   * aleatória). Desligada: loop no mesmo vídeo.
   */
  function buildRuntime(relativePath: string, ownsLayer: boolean, mode = currentMode()): FundosVideoRuntime {
    const paths = playablePaths.value
    const playlist = mode?.continuous && paths.length > 1 && paths.includes(relativePath) ? [...paths] : null
    return {
      active: true,
      relativePath,
      ownsLayer,
      playlist,
      order: mode?.order === 'shuffle' ? 'shuffle' : 'sequential',
      seed: Date.now(),
    }
  }

  /** Projeta o vídeo, mudo, na camada do papel de parede (fica por baixo do conteúdo). */
  async function project(item: FundoVideoItem, auto = false) {
    if (!item.downloaded) return false
    const open = await layerOpen()
    const ownsLayer = runtime.value.active ? runtime.value.ownsLayer : !open
    runtime.value = buildRuntime(item.relativePath, ownsLayer)
    autoStarted.value = auto
    try {
      await writeFundosVideoRuntime(runtime.value)
    } catch {
      runtime.value = { ...INACTIVE_FUNDOS_VIDEO }
      autoStarted.value = false
      message.value = 'Não foi possível projetar o vídeo.'
      return false
    }
    if (!open) {
      const opened = await openProjectionModule(WALLPAPER_MODULE)
      if (!opened) {
        runtime.value = { ...INACTIVE_FUNDOS_VIDEO }
        await writeFundosVideoRuntime(runtime.value)
        message.value = 'Nenhuma tela de projeção disponível.'
        return false
      }
    }
    startLayerWatch()
    return true
  }

  async function stop() {
    const owned = runtime.value.ownsLayer
    autoStarted.value = false
    runtime.value = { ...INACTIVE_FUNDOS_VIDEO }
    stopLayerWatch()
    await writeFundosVideoRuntime(runtime.value)
    // Abriu a camada só para o vídeo: fecha. Papel de parede ligado: ele volta a aparecer.
    if (owned && !(await wallpaperDesired())) closeWallpaperProjection()
  }

  /** Escolhe o primeiro vídeo do automático: o primeiro da lista ou um sorteado. */
  async function autoStart(mode: Pick<FundoPlayMode, 'order'>): Promise<boolean> {
    await reload()
    if (runtime.value.active) return true
    const items = [...systemItems.value, ...userItems.value].filter((item) => item.downloaded)
    if (items.length === 0) {
      message.value = 'Vídeo automático: baixe ou adicione um vídeo de fundo primeiro.'
      return false
    }
    // Aleatório: começa por um sorteado. Sequencial: pelo primeiro da lista.
    const pick = mode.order === 'shuffle' ? items[Math.floor(Math.random() * items.length)] : items[0]
    return project(pick, true)
  }

  /** Setinha do player flutuante: projeta um vídeo para o fundo que toca (para junto com ele). */
  async function projectForMusic(): Promise<boolean> {
    message.value = ''
    return autoStart(currentMode() ?? { order: 'sequential' })
  }

  /** Modos dos painéis mudaram (ou mudou o painel que toca): o vídeo acompanha. */
  async function applyModes() {
    const mode = currentMode()
    if (!runtime.value.active) {
      if (mode?.autoVideo && player.playingKey && !player.manualVideo) await autoStart(mode)
      return
    }
    const next = buildRuntime(runtime.value.relativePath as string, runtime.value.ownsLayer, mode)
    const same =
      JSON.stringify(next.playlist) === JSON.stringify(runtime.value.playlist) && next.order === runtime.value.order
    if (same) return
    runtime.value = next
    await writeFundosVideoRuntime(runtime.value)
  }

  // Fundo musical começou/trocou de painel/parou: aplica o "Vídeo automático".
  watch(
    () => [player.playingKey == null, playingScope(), player.manualVideo] as const,
    ([stopped, scope, manual], previous) => {
      void (async () => {
        if (stopped) {
          if (autoStarted.value && runtime.value.active) await stop()
          return
        }
        if (previous && !previous[0] && previous[1] === scope && previous[2] === manual) return
        await applyModes()
      })()
    },
    // Fundo já tocando quando o store nasce (ex.: após recarregar a janela).
    { immediate: true },
  )

  async function toggle(item: FundoVideoItem) {
    if (projectingPath.value === item.relativePath) {
      await stop()
      return false
    }
    return project(item)
  }

  return {
    systemFiles,
    userFiles,
    systemItems,
    userItems,
    runtime,
    downloading,
    importing,
    message,
    isProjecting,
    isSequence,
    autoStarted,
    projectingPath,
    projectingItem,
    reload,
    downloadSystem,
    cancelDownload,
    importFile,
    importYoutube,
    remove,
    project,
    projectForMusic,
    stop,
    toggle,
    applyModes,
  }
})

function importErrorMessage(reason?: string) {
  switch (reason) {
    case 'unsupported':
      return 'Formato de vídeo não suportado. Use MP4, WEBM, MOV, MKV ou AVI.'
    case 'ffmpeg_missing':
      return 'Para converter este vídeo é preciso o FFmpeg. Use um arquivo MP4 ou WEBM.'
    case 'convert_failed':
      return 'Não foi possível converter o vídeo.'
    case 'invalid_url':
      return 'Link do YouTube inválido.'
    case 'ytdlp_missing':
      return 'O download do YouTube não está disponível agora.'
    case 'download_failed':
      return 'Não foi possível baixar o vídeo do YouTube.'
    default:
      return 'Não foi possível adicionar o vídeo.'
  }
}


import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import {
  closeWallpaperProjection,
  isProjectionModuleOpen,
  openProjectionModule,
} from '@shared/composables/useProjectionWindow'
import { getDesktopBridge } from '@shared/services/desktop-bridge'
import type { PapelDeParedeFileInfo } from '@shared/types/desktop-bridge'

export const WALLPAPER_MODULE_ID = 'wallpaper'
const PREFS_RECORD = 'papel-de-parede-prefs'

export type WallpaperPrefs = {
  selectedId: string | null
  selectedRelativePath: string | null
  autoStart: boolean
  /** Usuário pediu que o papel fique "ligado" (volta quando outras projeções fecham). */
  sessionDesired: boolean
}

const DEFAULT_PREFS: WallpaperPrefs = {
  selectedId: null,
  selectedRelativePath: null,
  autoStart: false,
  sessionDesired: false,
}

export const useWallpaperProjectionStore = defineStore('wallpaper-projection', () => {
  const systemFiles = ref<PapelDeParedeFileInfo[]>([])
  const userFiles = ref<PapelDeParedeFileInfo[]>([])
  const composedFiles = ref<PapelDeParedeFileInfo[]>([])
  const logoFiles = ref<PapelDeParedeFileInfo[]>([])
  const galleryFiles = ref<PapelDeParedeFileInfo[]>([])
  const prefs = ref<WallpaperPrefs>({ ...DEFAULT_PREFS })
  const loading = ref(false)
  const message = ref('')
  const restoring = ref(false)
  /** Estado reativo do botão toggle (isProjectionModuleOpen não é Vue-reativo). */
  const isProjecting = ref(false)
  let projectionWatchTimer: ReturnType<typeof setInterval> | null = null
  /** Evita o poll “ressuscitar” isProjecting enquanto o main ainda destrói as popups. */
  let ignoreMainPopupsUntil = 0
  /** Impede restoreIfDesired durante stop/fechar-tudo intencional. */
  let suppressRestore = false

  const allWallpapers = computed(() => [
    ...systemFiles.value,
    ...userFiles.value,
    ...composedFiles.value,
  ])

  const selected = computed(
    () => allWallpapers.value.find((item) => item.id === prefs.value.selectedId) ?? null,
  )

  function stopProjectionWatch() {
    if (projectionWatchTimer) {
      clearInterval(projectionWatchTimer)
      projectionWatchTimer = null
    }
  }

  function startProjectionWatch() {
    stopProjectionWatch()
    projectionWatchTimer = setInterval(() => {
      void (async () => {
        let open = isProjectionModuleOpen(WALLPAPER_MODULE_ID)
        if (!open) open = await listWallpaperPopupsAlive()
        if (isProjecting.value !== open) isProjecting.value = open
        if (!open) stopProjectionWatch()
      })()
    }, 400)
  }

  async function listWallpaperPopupsAlive(): Promise<boolean> {
    if (Date.now() < ignoreMainPopupsUntil) return false
    const modules = await getDesktopBridge()?.projection?.listPopupModules?.()
    return Array.isArray(modules) && modules.includes(WALLPAPER_MODULE_ID)
  }

  async function syncProjectingFromWindows() {
    let open = isProjectionModuleOpen(WALLPAPER_MODULE_ID)
    // Após HMR/reload o renderer perde openWindows, mas o main ainda tem as popups.
    if (!open) open = await listWallpaperPopupsAlive()
    isProjecting.value = open
    if (open) startProjectionWatch()
    else stopProjectionWatch()
    return open
  }

  async function loadPrefs() {
    const bridge = getDesktopBridge()
    const data = await bridge?.workspace?.getRecord<Partial<WallpaperPrefs>>(PREFS_RECORD)
    prefs.value = {
      selectedId: typeof data?.selectedId === 'string' ? data.selectedId : null,
      selectedRelativePath:
        typeof data?.selectedRelativePath === 'string' ? data.selectedRelativePath : null,
      autoStart: data?.autoStart === true,
      sessionDesired: data?.sessionDesired === true,
    }
  }

  async function savePrefs(patch: Partial<WallpaperPrefs>) {
    prefs.value = { ...prefs.value, ...patch }
    const bridge = getDesktopBridge()
    await bridge?.workspace?.saveRecord(PREFS_RECORD, { ...prefs.value })
  }

  async function reload() {
    const api = getDesktopBridge()?.papelDeParede
    if (!api?.list) {
      message.value = 'Reinicie o app desktop para ativar Papel de parede (preload desatualizado).'
      return
    }
    loading.value = true
    try {
      await loadPrefs()
      const result = await api.list()
      if (result?.ok) {
        systemFiles.value = result.systemFiles ?? []
        userFiles.value = result.userFiles ?? []
        composedFiles.value = result.composedFiles ?? []
        logoFiles.value = result.logoFiles ?? []
        galleryFiles.value = result.galleryFiles ?? []
      }
      if (
        prefs.value.selectedId &&
        !allWallpapers.value.some((item) => item.id === prefs.value.selectedId)
      ) {
        const first = allWallpapers.value[0]
        await savePrefs({
          selectedId: first?.id ?? null,
          selectedRelativePath: first?.relativePath ?? null,
        })
      } else if (!prefs.value.selectedId && allWallpapers.value[0]) {
        const first = allWallpapers.value[0]
        await savePrefs({
          selectedId: first.id,
          selectedRelativePath: first.relativePath,
        })
      }
      syncProjectingFromWindows()
    } finally {
      loading.value = false
    }
  }

  async function selectWallpaper(item: PapelDeParedeFileInfo) {
    await savePrefs({ selectedId: item.id, selectedRelativePath: item.relativePath })
    if (prefs.value.sessionDesired || isProjectionModuleOpen(WALLPAPER_MODULE_ID)) {
      await projectWallpaper()
    }
  }

  async function setAutoStart(value: boolean) {
    await savePrefs({ autoStart: value })
  }

  async function projectWallpaper() {
    if (!prefs.value.selectedRelativePath) {
      message.value = 'Selecione um papel de parede.'
      return false
    }
    await savePrefs({ sessionDesired: true })
    const opened = await openProjectionModule(WALLPAPER_MODULE_ID)
    isProjecting.value = opened
    if (opened) startProjectionWatch()
    else stopProjectionWatch()
    return opened
  }

  async function stopWallpaper({ clearDesired = true }: { clearDesired?: boolean } = {}) {
    suppressRestore = true
    ignoreMainPopupsUntil = Date.now() + 2000
    try {
      if (clearDesired) await savePrefs({ sessionDesired: false })
      // Só a camada base — não fecha bíblia/mídia nem usa closeUrl genérico.
      closeWallpaperProjection()
      isProjecting.value = false
      stopProjectionWatch()
    } finally {
      window.setTimeout(() => {
        suppressRestore = false
      }, 500)
    }
  }

  async function toggleWallpaper() {
    const open =
      isProjecting.value ||
      isProjectionModuleOpen(WALLPAPER_MODULE_ID) ||
      (await listWallpaperPopupsAlive())
    if (open) {
      await stopWallpaper()
      return false
    }
    return projectWallpaper()
  }

  /**
   * Garante o papel por baixo se a sessão pediu. Com a camada base separada,
   * o conteúdo não derruba o papel — isto só recupera se ele sumiu (HMR/órfão).
   */
  async function restoreIfDesired() {
    if (suppressRestore) return
    if (!prefs.value.sessionDesired && !prefs.value.autoStart) return
    if (!prefs.value.sessionDesired) return
    if (!prefs.value.selectedRelativePath) return
    if (isProjectionModuleOpen(WALLPAPER_MODULE_ID)) {
      isProjecting.value = true
      startProjectionWatch()
      return
    }
    if (await listWallpaperPopupsAlive()) {
      isProjecting.value = true
      startProjectionWatch()
      return
    }
    if (restoring.value) return
    restoring.value = true
    try {
      const opened = await openProjectionModule(WALLPAPER_MODULE_ID)
      isProjecting.value = opened
      if (opened) startProjectionWatch()
    } finally {
      restoring.value = false
    }
  }

  async function maybeAutostart() {
    if (!prefs.value.autoStart) return
    if (!prefs.value.selectedRelativePath) {
      await reload()
    }
    if (!prefs.value.selectedRelativePath) return
    await savePrefs({ sessionDesired: true })
    const opened = await openProjectionModule(WALLPAPER_MODULE_ID)
    isProjecting.value = opened
    if (opened) startProjectionWatch()
  }

  async function importUser(options?: { selectAsActive?: boolean }) {
    const api = getDesktopBridge()?.papelDeParede
    if (!api?.importUser) {
      message.value = 'Reinicie o app desktop para ativar Papel de parede (preload desatualizado).'
      return null
    }
    const result = await api.importUser()
    if (!result?.ok) {
      if (result?.reason === 'cancelled') return null
      message.value = 'Falha ao importar imagem.'
      return null
    }
    message.value = result.fileName ? `Importado: ${result.fileName}` : 'Importado.'
    await reload()
    const imported = userFiles.value.find((f) => f.fileName === result.fileName) ?? null
    if (imported && options?.selectAsActive !== false) await selectWallpaper(imported)
    return imported
  }

  async function importLogo() {
    const api = getDesktopBridge()?.papelDeParede
    if (!api?.importLogo) {
      message.value = 'Reinicie o app desktop para importar logo (preload desatualizado).'
      return null
    }
    const result = await api.importLogo()
    if (!result?.ok) {
      if (result?.reason === 'cancelled') return null
      message.value =
        result?.reason === 'unsupported'
          ? 'Use PNG, JPG, WEBP ou GIF para logo.'
          : 'Falha ao importar logo.'
      return null
    }
    await reload()
    return logoFiles.value.find((f) => f.fileName === result.fileName) ?? null
  }

  async function deleteUser(fileName: string) {
    const api = getDesktopBridge()?.papelDeParede
    if (!api?.deleteUser) return
    const result = await api.deleteUser(fileName)
    if (!result?.ok) {
      message.value = 'Falha ao excluir.'
      return
    }
    await reload()
  }

  async function deleteComposed(fileName: string) {
    const api = getDesktopBridge()?.papelDeParede
    if (!api?.deleteComposed) return
    const result = await api.deleteComposed(fileName)
    if (!result?.ok) {
      message.value = 'Falha ao excluir.'
      return
    }
    await reload()
  }

  return {
    systemFiles,
    userFiles,
    composedFiles,
    logoFiles,
    galleryFiles,
    prefs,
    loading,
    message,
    allWallpapers,
    selected,
    isProjecting,
    reload,
    selectWallpaper,
    setAutoStart,
    projectWallpaper,
    stopWallpaper,
    toggleWallpaper,
    restoreIfDesired,
    maybeAutostart,
    syncProjectingFromWindows,
    importUser,
    importLogo,
    deleteUser,
    deleteComposed,
    savePrefs,
  }
})

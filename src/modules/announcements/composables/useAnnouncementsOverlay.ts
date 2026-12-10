import { computed, ref } from 'vue'

import {
  listExtendedDisplays,
  listSystemDisplays,
} from '@modules/settings/services/display-service'
import {
  loadProjectionSettings,
} from '@modules/settings/services/projection-preferences'
import { openProjectionPopupWindow } from '@shared/composables/useProjectionWindow'
import { getDesktopBridge } from '@shared/services/desktop-bridge'

import type { OverlayAnnouncement } from '../types/announcements'
import {
  clearOverlayRuntime,
  OVERLAY_PROJECTION_MODULE,
  overlayRuntimeFromItem,
  overlayRuntimeHasContent,
  publishOverlayRuntime,
  readOverlayRuntime,
} from '../services/overlay-runtime'

const projectingItemId = ref<string | null>(null)
const windows = new Map<number, Window>()
let pruneTimer: ReturnType<typeof setInterval> | null = null
let syncTimer: ReturnType<typeof setInterval> | null = null
let syncInFlight = false

function pruneClosed() {
  for (const [monitorId, win] of [...windows.entries()]) {
    if (!win || win.closed) windows.delete(monitorId)
  }
  if (windows.size === 0) {
    stopWatching()
    // Não zera o id aqui: HMR/reload esvazia o Map com janelas ainda no main.
    // syncProjectingFromWindows / stop cuidam do estado.
  }
}

function startWatching() {
  if (!pruneTimer) pruneTimer = setInterval(pruneClosed, 500)
  startSyncWatch()
}

function stopWatching() {
  if (pruneTimer) clearInterval(pruneTimer)
  pruneTimer = null
}

function startSyncWatch() {
  if (!syncTimer) syncTimer = setInterval(() => { void syncProjectingFromWindows() }, 800)
}

function stopSyncWatch() {
  if (syncTimer) clearInterval(syncTimer)
  syncTimer = null
}

function closeAllWindows() {
  for (const win of windows.values()) {
    try {
      win.close()
    } catch {
      /* ignore */
    }
  }
  windows.clear()
  stopWatching()
}

async function resolveAudienceMonitorIds(): Promise<number[]> {
  const displays = await listSystemDisplays()
  const settings = loadProjectionSettings()
  const selected = settings.targetDisplayIds.filter((id) =>
    displays.some((display) => display.id === id),
  )
  if (selected.length > 0) return selected
  // Sem seleção: monitores estendidos (audiência típica).
  return listExtendedDisplays(displays).map((display) => display.id)
}

async function mainHasOverlayWindows(): Promise<boolean> {
  try {
    const mods = (await getDesktopBridge()?.projection?.listPopupModules?.()) ?? []
    return mods.includes(OVERLAY_PROJECTION_MODULE)
  } catch {
    return false
  }
}

/**
 * Alinha o toggle da linha com janelas reais no main (HMR/reload).
 * Overlay não entra no X do header — só o play da linha liga/desliga.
 */
export async function syncProjectingFromWindows(): Promise<void> {
  if (syncInFlight) return
  syncInFlight = true
  try {
    pruneClosed()
    const openInMain = await mainHasOverlayWindows()
    const runtime = readOverlayRuntime()

    if (windows.size > 0) {
      if (projectingItemId.value == null && runtime.itemId) {
        projectingItemId.value = runtime.itemId
      }
      startWatching()
      return
    }

    if (openInMain) {
      const id = runtime.active && runtime.itemId ? runtime.itemId : projectingItemId.value
      if (id) projectingItemId.value = id
      else if (runtime.itemId) projectingItemId.value = runtime.itemId
      startSyncWatch()
      return
    }

    if (runtime.active && runtime.itemId) {
      // Runtime sem janela: ainda conta para o toggle (reabrir/parar).
      projectingItemId.value = runtime.itemId
      startSyncWatch()
      return
    }

    projectingItemId.value = null
    stopSyncWatch()
  } finally {
    syncInFlight = false
  }
}

/** Projeta o overlay transparente nas telas de audiência (sempre no topo). */
export async function startOverlayProjection(item: OverlayAnnouncement): Promise<boolean> {
  const runtime = overlayRuntimeFromItem(item)
  if (!overlayRuntimeHasContent(runtime)) return false

  publishOverlayRuntime(runtime)
  closeAllWindows()
  // Garante limpeza de órfãos no main antes de reabrir.
  await getDesktopBridge()?.projection?.closeTransparent?.()

  const monitorIds = await resolveAudienceMonitorIds()
  if (monitorIds.length === 0) return false

  let opened = 0
  for (const monitorId of monitorIds) {
    const win = openProjectionPopupWindow(OVERLAY_PROJECTION_MODULE, monitorId, {
      independent: true,
      transparent: true,
    })
    if (win && !win.closed) {
      windows.set(monitorId, win)
      opened += 1
    }
  }

  if (opened === 0) {
    clearOverlayRuntime()
    projectingItemId.value = null
    return false
  }

  projectingItemId.value = item.id
  startWatching()
  try {
    window.focus()
  } catch {
    /* ignore */
  }
  return true
}

export function stopOverlayProjection(): void {
  closeAllWindows()
  clearOverlayRuntime()
  projectingItemId.value = null
  stopSyncWatch()
  // Main ainda pode ter janelas órfãs (HMR/reload limpa o Map do renderer).
  void getDesktopBridge()?.projection?.closeTransparent?.()
}

export function isOverlayProjecting(itemId?: string): boolean {
  pruneClosed()
  if (projectingItemId.value != null) {
    if (itemId) return projectingItemId.value === itemId
    return true
  }
  if (windows.size > 0) {
    return itemId ? false : true
  }
  // HMR/reload: runtime pode ainda estar ativo sem janelas neste renderer.
  const runtime = readOverlayRuntime()
  if (!runtime.active) return false
  if (itemId) return runtime.itemId === itemId
  return true
}

/** Empurra posição/conteúdo ao vivo se este aviso já está projetado. */
export function liveUpdateOverlayProjection(item: OverlayAnnouncement): void {
  if (!isOverlayProjecting(item.id)) return
  const runtime = overlayRuntimeFromItem(item)
  if (!overlayRuntimeHasContent(runtime)) return
  publishOverlayRuntime(runtime)
}

export function useAnnouncementsOverlay() {
  void syncProjectingFromWindows()
  startSyncWatch()
  return {
    projectingItemId: computed(() => projectingItemId.value),
    isProjecting: computed(() => isOverlayProjecting()),
    start: startOverlayProjection,
    stop: stopOverlayProjection,
    isProjectingItem: isOverlayProjecting,
    liveUpdate: liveUpdateOverlayProjection,
    syncFromWindows: syncProjectingFromWindows,
  }
}

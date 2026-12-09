import { computed, ref } from 'vue'

import {
  listExtendedDisplays,
  listSystemDisplays,
} from '@modules/settings/services/display-service'
import {
  loadProjectionSettings,
} from '@modules/settings/services/projection-preferences'
import { openProjectionPopupWindow } from '@shared/composables/useProjectionWindow'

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

function pruneClosed() {
  for (const [monitorId, win] of [...windows.entries()]) {
    if (!win || win.closed) windows.delete(monitorId)
  }
  if (windows.size === 0) {
    projectingItemId.value = null
    stopWatching()
  }
}

function startWatching() {
  if (!pruneTimer) pruneTimer = setInterval(pruneClosed, 500)
}

function stopWatching() {
  if (pruneTimer) clearInterval(pruneTimer)
  pruneTimer = null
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

/** Projeta o overlay transparente nas telas de audiência (sempre no topo). */
export async function startOverlayProjection(item: OverlayAnnouncement): Promise<boolean> {
  const runtime = overlayRuntimeFromItem(item)
  if (!overlayRuntimeHasContent(runtime)) return false

  publishOverlayRuntime(runtime)
  closeAllWindows()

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
}

export function isOverlayProjecting(itemId?: string): boolean {
  pruneClosed()
  if (windows.size === 0) {
    // HMR/reload: runtime pode ainda estar ativo sem janelas neste renderer.
    const runtime = readOverlayRuntime()
    if (!runtime.active) return false
    if (itemId) return runtime.itemId === itemId
    return true
  }
  if (itemId) return projectingItemId.value === itemId
  return projectingItemId.value != null
}

/** Empurra posição/conteúdo ao vivo se este aviso já está projetado. */
export function liveUpdateOverlayProjection(item: OverlayAnnouncement): void {
  if (!isOverlayProjecting(item.id)) return
  const runtime = overlayRuntimeFromItem(item)
  if (!overlayRuntimeHasContent(runtime)) return
  publishOverlayRuntime(runtime)
}

export function useAnnouncementsOverlay() {
  return {
    projectingItemId: computed(() => projectingItemId.value),
    isProjecting: computed(() => isOverlayProjecting()),
    start: startOverlayProjection,
    stop: stopOverlayProjection,
    isProjectingItem: isOverlayProjecting,
    liveUpdate: liveUpdateOverlayProjection,
  }
}

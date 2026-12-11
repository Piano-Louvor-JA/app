import { DEFAULT_FONT_FAMILY } from '@modules/settings/data/font-catalog'

import type { OverlayAnnouncement } from '../types/announcements'

/** Módulo da janela de projeção (ProjectionHost `?module=`). */
export const OVERLAY_PROJECTION_MODULE = 'announcements-overlay'
export const OVERLAY_RUNTIME_CHANNEL = 'louvorja-announcements-overlay'
export const OVERLAY_RUNTIME_STORAGE_KEY = 'louvorja-announcements-overlay-state'

export type OverlayRuntime = {
  active: boolean
  itemId: string
  text: string
  textColor: string
  fontId: string
  fontFamily: string
  fontSize: number
  textX: number
  textY: number
  imageRelativePath: string
  imageX: number
  imageY: number
  imageScale: number
  videoRelativePath: string
  videoX: number
  videoY: number
  videoScale: number
  loopVideo: boolean
  clockEnabled: boolean
  clockShowSeconds: boolean
  clockFormat24h: boolean
  clockFontId: string
  clockFontFamily: string
  clockFontSize: number
  clockColor: string
  clockBold: boolean
  clockX: number
  clockY: number
}

export const DEFAULT_OVERLAY_RUNTIME: OverlayRuntime = {
  active: false,
  itemId: '',
  text: '',
  textColor: '#ffffff',
  fontId: '',
  fontFamily: DEFAULT_FONT_FAMILY,
  fontSize: 72,
  textX: 0.5,
  textY: 0.18,
  imageRelativePath: '',
  imageX: 0.85,
  imageY: 0.85,
  imageScale: 1,
  videoRelativePath: '',
  videoX: 0.5,
  videoY: 0.5,
  videoScale: 1,
  loopVideo: true,
  clockEnabled: false,
  clockShowSeconds: false,
  clockFormat24h: true,
  clockFontId: '',
  clockFontFamily: DEFAULT_FONT_FAMILY,
  clockFontSize: 64,
  clockColor: '#ffffff',
  clockBold: true,
  clockX: 0.5,
  clockY: 0.08,
}

export function overlayRuntimeFromItem(item: OverlayAnnouncement): OverlayRuntime {
  return {
    active: true,
    itemId: item.id,
    text: item.text.trim(),
    textColor: item.textColor || '#ffffff',
    fontId: item.fontId?.trim() || '',
    fontFamily: item.fontFamily?.trim() || DEFAULT_FONT_FAMILY,
    fontSize: Number.isFinite(item.fontSize) ? item.fontSize : 72,
    textX: clamp01(item.textX, 0.5),
    textY: clamp01(item.textY, 0.18),
    imageRelativePath: item.imageFile?.relativePath ?? '',
    imageX: clamp01(item.imageX, 0.85),
    imageY: clamp01(item.imageY, 0.85),
    imageScale: clampScale(item.imageScale),
    videoRelativePath: item.videoFile?.relativePath ?? '',
    videoX: clamp01(item.videoX, 0.5),
    videoY: clamp01(item.videoY, 0.5),
    videoScale: clampScale(item.videoScale),
    loopVideo: item.loopVideo !== false,
    clockEnabled: item.clockEnabled === true,
    clockShowSeconds: item.clockShowSeconds === true,
    clockFormat24h: item.clockFormat24h !== false,
    clockFontId: item.clockFontId?.trim() || '',
    clockFontFamily: item.clockFontFamily?.trim() || DEFAULT_FONT_FAMILY,
    clockFontSize: Number.isFinite(item.clockFontSize) ? item.clockFontSize : 64,
    clockColor: item.clockColor || '#ffffff',
    clockBold: item.clockBold !== false,
    clockX: clamp01(item.clockX, 0.5),
    clockY: clamp01(item.clockY, 0.08),
  }
}

export function overlayRuntimeHasContent(runtime: OverlayRuntime): boolean {
  return Boolean(
    runtime.text || runtime.imageRelativePath || runtime.videoRelativePath || runtime.clockEnabled,
  )
}

function clamp01(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback
  return Math.min(1, Math.max(0, value))
}

function clampScale(value: number): number {
  if (!Number.isFinite(value)) return 1
  return Math.min(3, Math.max(0.2, value))
}

export function publishOverlayRuntime(runtime: OverlayRuntime): void {
  try {
    localStorage.setItem(OVERLAY_RUNTIME_STORAGE_KEY, JSON.stringify(runtime))
  } catch {
    /* ignore */
  }
  try {
    const channel = new BroadcastChannel(OVERLAY_RUNTIME_CHANNEL)
    channel.postMessage(runtime)
    channel.close()
  } catch {
    /* ignore */
  }
}

export function readOverlayRuntime(): OverlayRuntime {
  try {
    const raw = localStorage.getItem(OVERLAY_RUNTIME_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_OVERLAY_RUNTIME }
    const parsed = JSON.parse(raw) as Partial<OverlayRuntime> & {
      contentKind?: string | null
      relativePath?: string
      x?: number
      y?: number
      scale?: number
    }

    // Runtime legado (uma camada) → composto.
    let imageRelativePath = typeof parsed.imageRelativePath === 'string' ? parsed.imageRelativePath : ''
    let videoRelativePath = typeof parsed.videoRelativePath === 'string' ? parsed.videoRelativePath : ''
    let text = typeof parsed.text === 'string' ? parsed.text : ''
    let textX = clamp01(Number(parsed.textX), DEFAULT_OVERLAY_RUNTIME.textX)
    let textY = clamp01(Number(parsed.textY), DEFAULT_OVERLAY_RUNTIME.textY)
    let imageX = clamp01(Number(parsed.imageX), DEFAULT_OVERLAY_RUNTIME.imageX)
    let imageY = clamp01(Number(parsed.imageY), DEFAULT_OVERLAY_RUNTIME.imageY)
    let imageScale = clampScale(Number(parsed.imageScale))
    let videoX = clamp01(Number(parsed.videoX), DEFAULT_OVERLAY_RUNTIME.videoX)
    let videoY = clamp01(Number(parsed.videoY), DEFAULT_OVERLAY_RUNTIME.videoY)
    let videoScale = clampScale(Number(parsed.videoScale))

    if (
      !imageRelativePath &&
      !videoRelativePath &&
      typeof parsed.relativePath === 'string' &&
      parsed.relativePath
    ) {
      const legacyX = clamp01(Number(parsed.x), 0.85)
      const legacyY = clamp01(Number(parsed.y), 0.85)
      const legacyScale = clampScale(Number(parsed.scale))
      if (parsed.contentKind === 'video') {
        videoRelativePath = parsed.relativePath
        videoX = legacyX
        videoY = legacyY
        videoScale = legacyScale
      } else if (parsed.contentKind === 'image' || parsed.contentKind == null) {
        imageRelativePath = parsed.relativePath
        imageX = legacyX
        imageY = legacyY
        imageScale = legacyScale
      }
    }
    if (parsed.contentKind === 'text' && parsed.textX == null && parsed.textY == null) {
      textX = clamp01(Number(parsed.x), textX)
      textY = clamp01(Number(parsed.y), textY)
    }

    return {
      ...DEFAULT_OVERLAY_RUNTIME,
      active: parsed.active === true,
      itemId: typeof parsed.itemId === 'string' ? parsed.itemId : '',
      text,
      textColor: typeof parsed.textColor === 'string' && parsed.textColor ? parsed.textColor : '#ffffff',
      fontId: typeof parsed.fontId === 'string' ? parsed.fontId : '',
      fontFamily:
        typeof parsed.fontFamily === 'string' && parsed.fontFamily.trim()
          ? parsed.fontFamily
          : DEFAULT_OVERLAY_RUNTIME.fontFamily,
      fontSize: Number.isFinite(Number(parsed.fontSize)) ? Number(parsed.fontSize) : 72,
      textX,
      textY,
      imageRelativePath,
      imageX,
      imageY,
      imageScale,
      videoRelativePath,
      videoX,
      videoY,
      videoScale,
      loopVideo: parsed.loopVideo !== false,
      clockEnabled: parsed.clockEnabled === true,
      clockShowSeconds: parsed.clockShowSeconds === true,
      clockFormat24h: parsed.clockFormat24h !== false,
      clockFontId: typeof parsed.clockFontId === 'string' ? parsed.clockFontId : '',
      clockFontFamily:
        typeof parsed.clockFontFamily === 'string' && parsed.clockFontFamily.trim()
          ? parsed.clockFontFamily
          : DEFAULT_FONT_FAMILY,
      clockFontSize: Number.isFinite(Number(parsed.clockFontSize)) ? Number(parsed.clockFontSize) : 64,
      clockColor:
        typeof parsed.clockColor === 'string' && parsed.clockColor ? parsed.clockColor : '#ffffff',
      clockBold: parsed.clockBold !== false,
      clockX: clamp01(Number(parsed.clockX), DEFAULT_OVERLAY_RUNTIME.clockX),
      clockY: clamp01(Number(parsed.clockY), DEFAULT_OVERLAY_RUNTIME.clockY),
    }
  } catch {
    return { ...DEFAULT_OVERLAY_RUNTIME }
  }
}

export function clearOverlayRuntime(): void {
  publishOverlayRuntime({ ...DEFAULT_OVERLAY_RUNTIME })
}

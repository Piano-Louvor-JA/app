import { DEFAULT_FONT_FAMILY } from '@modules/settings/data/font-catalog'
import { STAGE_TRANSITION_OPTIONS, type StageTransition } from '@modules/settings/types/stage-settings'
import { notesHtmlToPlainText, normalizeTitleColor, sanitizeNotesHtml } from '@modules/liturgy/services/rich-notes'
import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'
import { getUserPreference, setUserPreference } from '@shared/services/user-preferences'

import {
  ANNOUNCEMENTS_MEDIA_DIR,
  CAROUSEL_SLIDE_MS_DEFAULT,
  CAROUSEL_SLIDE_MS_MAX,
  CAROUSEL_SLIDE_MS_MIN,
  type Announcement,
  type AnnouncementFile,
  type AnnouncementList,
  type AnnouncementsState,
  type CarouselConfig,
} from '../types/announcements'

type Raw = Record<string, unknown>

function asRecord(value: unknown): Raw | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : null
}

function asId(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export function newAnnouncementsId(): string {
  const cryptoApi = globalThis.crypto
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/** Só caminhos relativos dentro da pasta de avisos, sem `..` nem barra invertida. */
export function isAnnouncementMediaPath(value: unknown): value is string {
  if (typeof value !== 'string') return false
  if (!value.startsWith(`${ANNOUNCEMENTS_MEDIA_DIR}/`) || value.includes('\\')) return false
  return !value.split('/').some((part) => part === '..' || part === '.' || part === '')
}

function asFile(value: unknown): AnnouncementFile | null {
  const source = asRecord(value)
  if (!source || !isAnnouncementMediaPath(source.relativePath)) return null
  return { relativePath: source.relativePath, name: asText(source.name) }
}

function asAnnouncement(value: unknown): Announcement | null {
  const source = asRecord(value)
  const id = asId(source?.id)
  if (!source || !id) return null
  const title = asText(source.title)

  switch (source.kind) {
    case 'text': {
      const html = sanitizeNotesHtml(asText(source.html))
      return {
        id,
        kind: 'text',
        title,
        titleColor: normalizeTitleColor(source.titleColor),
        html,
        plainText: html ? notesHtmlToPlainText(html) : '',
        ...(source.inCarousel === false ? { inCarousel: false } : {}),
      }
    }
    case 'images': {
      const files = Array.isArray(source.files) ? source.files.map(asFile).filter((f) => f !== null) : []
      return { id, kind: 'images', title, files, ...(source.inCarousel === false ? { inCarousel: false } : {}) }
    }
    case 'video':
      return { id, kind: 'video', title, file: asFile(source.file) }
    case 'presentation':
      return { id, kind: 'presentation', title, file: asFile(source.file) }
    case 'url':
      return { id, kind: 'url', title, url: asText(source.url).trim() }
    case 'overlay': {
      const clamp01 = (value: unknown, fallback: number) => {
        const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback
        return Math.min(1, Math.max(0, n))
      }
      const clampScale = (value: unknown, fallback = 1) => {
        const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback
        return Math.min(3, Math.max(0.2, n))
      }
      const fontSize =
        typeof source.fontSize === 'number' && Number.isFinite(source.fontSize) ? source.fontSize : 72

      // Formato antigo (contentKind + file + x/y/scale) → camadas compostas.
      const legacyKind =
        source.contentKind === 'text' || source.contentKind === 'image' || source.contentKind === 'video'
          ? source.contentKind
          : null
      const legacyFile = asFile(source.file)
      const legacyX = clamp01(source.x, 0.85)
      const legacyY = clamp01(source.y, 0.85)
      const legacyScale = clampScale(source.scale, 1)

      let imageFile = asFile(source.imageFile)
      let videoFile = asFile(source.videoFile)
      let textX = clamp01(source.textX, 0.5)
      let textY = clamp01(source.textY, 0.18)
      let imageX = clamp01(source.imageX, 0.85)
      let imageY = clamp01(source.imageY, 0.85)
      let imageScale = clampScale(source.imageScale, 1)
      let videoX = clamp01(source.videoX, 0.5)
      let videoY = clamp01(source.videoY, 0.5)
      let videoScale = clampScale(source.videoScale, 1)

      if (legacyKind === 'image' && !imageFile && legacyFile) {
        imageFile = legacyFile
        imageX = legacyX
        imageY = legacyY
        imageScale = legacyScale
      } else if (legacyKind === 'video' && !videoFile && legacyFile) {
        videoFile = legacyFile
        videoX = legacyX
        videoY = legacyY
        videoScale = legacyScale
      } else if (legacyKind === 'text' && source.textX == null && source.textY == null) {
        textX = legacyX
        textY = legacyY
      } else if (!legacyKind && legacyFile && !imageFile && !videoFile) {
        // Sem contentKind: assume imagem (padrão antigo).
        imageFile = legacyFile
        imageX = legacyX
        imageY = legacyY
        imageScale = legacyScale
      }

      const fontId =
        typeof source.fontId === 'string' && source.fontId.trim() ? source.fontId.trim() : null
      const fontFamily =
        typeof source.fontFamily === 'string' && source.fontFamily.trim()
          ? source.fontFamily.trim()
          : DEFAULT_FONT_FAMILY
      const clockFontId =
        typeof source.clockFontId === 'string' && source.clockFontId.trim()
          ? source.clockFontId.trim()
          : null
      const clockFontFamily =
        typeof source.clockFontFamily === 'string' && source.clockFontFamily.trim()
          ? source.clockFontFamily.trim()
          : DEFAULT_FONT_FAMILY
      const clockFontSize =
        typeof source.clockFontSize === 'number' && Number.isFinite(source.clockFontSize)
          ? source.clockFontSize
          : 64

      return {
        id,
        kind: 'overlay',
        title,
        text: asText(source.text),
        textColor: normalizeTitleColor(source.textColor) || '#ffffff',
        fontId,
        fontFamily,
        fontSize: Math.min(240, Math.max(18, Math.round(fontSize))),
        textX,
        textY,
        imageFile,
        imageX,
        imageY,
        imageScale,
        videoFile,
        videoX,
        videoY,
        videoScale,
        loopVideo: source.loopVideo === false ? false : true,
        clockEnabled: source.clockEnabled === true,
        clockShowSeconds: source.clockShowSeconds === true,
        clockFormat24h: source.clockFormat24h === false ? false : true,
        clockFontId,
        clockFontFamily,
        clockFontSize: Math.min(240, Math.max(18, Math.round(clockFontSize))),
        clockColor: normalizeTitleColor(source.clockColor) || '#ffffff',
        clockBold: source.clockBold === false ? false : true,
        clockX: clamp01(source.clockX, 0.5),
        clockY: clamp01(source.clockY, 0.08),
      }
    }
    default:
      return null
  }
}

function asList(value: unknown): AnnouncementList | null {
  const source = asRecord(value)
  const id = asId(source?.id)
  if (!source || !id) return null
  const items = Array.isArray(source.items) ? source.items.map(asAnnouncement).filter((i) => i !== null) : []
  return { id, name: asText(source.name), items }
}

function asCarousel(value: unknown): CarouselConfig {
  const source = asRecord(value) ?? {}
  const raw = source.slideMs
  const slideMs = typeof raw === 'number' && Number.isFinite(raw)
    ? Math.min(CAROUSEL_SLIDE_MS_MAX, Math.max(CAROUSEL_SLIDE_MS_MIN, Math.round(raw)))
    : CAROUSEL_SLIDE_MS_DEFAULT
  const transition = STAGE_TRANSITION_OPTIONS.includes(source.transition as StageTransition)
    ? (source.transition as StageTransition)
    : 'fade'
  const speeds = ['fast', 'normal', 'slow'] as const
  const transitionSpeed = speeds.includes(source.transitionSpeed as (typeof speeds)[number])
    ? (source.transitionSpeed as (typeof speeds)[number])
    : 'normal'
  return {
    slideMs,
    loop: source.loop === false ? false : true,
    transitionEnabled: source.transitionEnabled === true,
    transition,
    transitionSpeed,
  }
}

export function emptyAnnouncementList(name: string): AnnouncementList {
  return { id: newAnnouncementsId(), name, items: [] }
}

/** Estado válido a partir de qualquer coisa: descarta o inválido e garante uma lista ativa. */
export function normalizeAnnouncementsState(raw: unknown, defaultListName: string): AnnouncementsState {
  const source = asRecord(raw) ?? {}
  const seen = new Set<string>()
  const lists = (Array.isArray(source.lists) ? source.lists.map(asList) : [])
    .filter((list): list is AnnouncementList => list !== null && !seen.has(list.id) && Boolean(seen.add(list.id)))
  if (lists.length === 0) lists.push(emptyAnnouncementList(defaultListName))

  const activeId = asId(source.activeListId)
  return {
    version: 1,
    lists,
    activeListId: activeId && lists.some((l) => l.id === activeId) ? activeId : lists[0]!.id,
    carousel: asCarousel(source.carousel),
  }
}

export function loadAnnouncementsState(defaultListName: string): AnnouncementsState {
  return normalizeAnnouncementsState(getUserPreference(USER_PREFERENCE_KEYS.announcementsState), defaultListName)
}

export function saveAnnouncementsState(state: AnnouncementsState): void {
  setUserPreference(USER_PREFERENCE_KEYS.announcementsState, state)
}

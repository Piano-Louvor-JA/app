import type { StageTransition } from '@modules/settings/types/stage-settings'

/** Pasta dos arquivos copiados, relativa à pasta Media (posix). Cada aviso tem a sua subpasta. */
export const ANNOUNCEMENTS_MEDIA_DIR = 'modulos/avisos'

export const ANNOUNCEMENT_KINDS = [
  'text',
  'images',
  'video',
  'presentation',
  'url',
  'overlay',
] as const
export type AnnouncementKind = (typeof ANNOUNCEMENT_KINDS)[number]

/** Arquivo copiado para `Media/modulos/avisos/<id-do-aviso>/`. */
export interface AnnouncementFile {
  /** Relativo à pasta Media (posix), sempre dentro de `ANNOUNCEMENTS_MEDIA_DIR`. */
  relativePath: string
  /** Nome original, para mostrar ao operador. */
  name: string
}

interface AnnouncementBase {
  id: string
  title: string
}

export interface TextAnnouncement extends AnnouncementBase {
  kind: 'text'
  /** Cor do título (hex); vazio = cor padrão da projeção. */
  titleColor: string
  /** HTML do editor rico (já limpo). */
  html: string
  /** Mesmo texto sem formatação (busca, prévia da linha). */
  plainText: string
  /** false = fica fora do carrossel. Ausente = participa (padrão). */
  inCarousel?: boolean
}

export interface ImagesAnnouncement extends AnnouncementBase {
  kind: 'images'
  files: AnnouncementFile[]
  /** false = fica fora do carrossel. Ausente = participa (padrão). */
  inCarousel?: boolean
}

export interface VideoAnnouncement extends AnnouncementBase {
  kind: 'video'
  file: AnnouncementFile | null
}

export interface PresentationAnnouncement extends AnnouncementBase {
  kind: 'presentation'
  /** PPTX, PPT, ODP ou PDF. Projeta sempre pelo modo interno do Piano. */
  file: AnnouncementFile | null
}

/** Site, YouTube ou Vimeo: o player é escolhido pelo próprio link (como na Liturgia). */
export interface UrlAnnouncement extends AnnouncementBase {
  kind: 'url'
  url: string
}

/**
 * Overlay transparente sempre por cima: texto, PNG e/ou vídeo na mesma projeção.
 * Cada camada tem posição própria. Não entra no carrossel.
 */
export interface OverlayAnnouncement extends AnnouncementBase {
  kind: 'overlay'
  text: string
  textColor: string
  /** Id do catálogo de fontes (Aparência); null = família padrão. */
  fontId: string | null
  /** CSS font-family resolvida (para prévia/projeção). */
  fontFamily: string
  /** Tamanho em px na base 1920. */
  fontSize: number
  /** Centro do texto, 0–1. */
  textX: number
  textY: number
  imageFile: AnnouncementFile | null
  imageX: number
  imageY: number
  imageScale: number
  videoFile: AnnouncementFile | null
  videoX: number
  videoY: number
  videoScale: number
  /** Vídeo em loop (padrão true). */
  loopVideo: boolean
  /** Relógio ao vivo (igual ao papel de parede). */
  clockEnabled: boolean
  clockShowSeconds: boolean
  clockFormat24h: boolean
  clockFontId: string | null
  clockFontFamily: string
  clockFontSize: number
  clockColor: string
  clockBold: boolean
  clockX: number
  clockY: number
}

/** Overlay tem ao menos uma camada com conteúdo. */
export function overlayHasContent(item: OverlayAnnouncement): boolean {
  return Boolean(item.text.trim() || item.imageFile || item.videoFile || item.clockEnabled)
}

export type Announcement =
  | TextAnnouncement
  | ImagesAnnouncement
  | VideoAnnouncement
  | PresentationAnnouncement
  | UrlAnnouncement
  | OverlayAnnouncement

export interface AnnouncementList {
  id: string
  name: string
  items: Announcement[]
}

export const CAROUSEL_SLIDE_MS_DEFAULT = 5_000
export const CAROUSEL_SLIDE_MS_MIN = 2_000
export const CAROUSEL_SLIDE_MS_MAX = 10 * 60_000

export interface CarouselConfig {
  /** Tempo de cada slide. */
  slideMs: number
  /** Volta ao primeiro depois do último. */
  loop: boolean
  /** Animação ao trocar de slide (padrão: desligada). */
  transitionEnabled: boolean
  transition: StageTransition
  transitionSpeed: 'fast' | 'normal' | 'slow'
}

export interface AnnouncementsState {
  version: 1
  lists: AnnouncementList[]
  activeListId: string
  carousel: CarouselConfig
}

/** Tipos que o carrossel passa sozinho; vídeo, apresentação, URL e overlay ficam de fora. */
export function isCarouselKind(kind: AnnouncementKind): boolean {
  return kind === 'text' || kind === 'images'
}

/** O aviso entra no carrossel: tipo aceito e o operador não o tirou. */
export function isInCarousel(item: Announcement): boolean {
  return (item.kind === 'text' || item.kind === 'images') && item.inCarousel !== false
}

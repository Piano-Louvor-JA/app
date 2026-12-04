import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'
import { getUserPreference, setUserPreference } from '@shared/services/user-preferences'

/**
 * Libras só faz sentido com a interface em pt-BR: línguas de sinais de outros
 * países são diferentes (ASL, LSE, DGS…), então o recurso fica escondido e
 * desativado fora do Brasil. Quando existir uma ferramenta de sinais
 * multilíngue, basta ligar `SIGN_LANGUAGE_MULTILANGUAGE` — Libras volta a
 * ficar disponível em todos os idiomas.
 */
export const SIGN_LANGUAGE_MULTILANGUAGE = false

export function isLibrasAvailable(): boolean {
  if (SIGN_LANGUAGE_MULTILANGUAGE) return true
  const lang = getUserPreference<string>(USER_PREFERENCE_KEYS.language, 'pt-BR')
  return lang === 'pt-BR'
}

export const LIBRAS_PREFERENCE_KEYS = {
  enabled: 'libras.enabled',
  avatar: 'libras.avatar',
  regionalism: 'libras.regionalism',
  subtitle: 'libras.subtitle',
  speed: 'libras.speed',
  /** Personalização do boneco na projeção. */
  size: 'libras.size',
  corner: 'libras.corner',
  backdrop: 'libras.backdrop',
} as const

/** Escala do intérprete na projeção (md = tamanho atual). */
export type LibrasSize = 'sm' | 'md' | 'lg' | 'xl'
const SIZES: readonly LibrasSize[] = ['sm', 'md', 'lg', 'xl']

/** Posição só nos cantos da projeção. */
export type LibrasCorner = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'
const CORNERS: readonly LibrasCorner[] = [
  'bottom-right',
  'bottom-left',
  'top-right',
  'top-left',
]

/** Placa atrás do boneco (o canvas Unity já é transparente). */
export type LibrasBackdrop = 'none' | 'soft' | 'solid'
const BACKDROPS: readonly LibrasBackdrop[] = ['none', 'soft', 'solid']

export type LibrasAppearance = {
  size: LibrasSize
  corner: LibrasCorner
  backdrop: LibrasBackdrop
}

export const DEFAULT_LIBRAS_APPEARANCE: LibrasAppearance = {
  size: 'md',
  corner: 'bottom-right',
  backdrop: 'none',
}

export type LibrasAvatar = 'icaro' | 'hozana' | 'guga'
const AVATARS: readonly LibrasAvatar[] = ['icaro', 'hozana', 'guga']

/**
 * Regionalismo Libras (F-B.4): variações regionais são substituições de gloss
 * ANTES do player. A API pública VLibras não aceita região (validado:
 * `region` no body → 422 Unrecognized key). Cada região mapeia palavras
 * cujo sinal varia p/ glosa equivalente regional aceita pelo dicionário VLibras.
 * Fontes: estudos de variação regional em Libras (UFMS/UFU) + Handtalk.
 * ponytail: mapa pequeno com exemplos canônicos; crescer via dicionário
 * comunitário quando a comunidade alimentar (SPEC v2 — sign-pack editável).
 */
export type LibrasRegionalism = 'default' | 'nordeste' | 'sul' | 'sudeste' | 'norte' | 'centro-oeste'
const REGIONALISMS: readonly LibrasRegionalism[] = [
  'default', 'nordeste', 'sul', 'sudeste', 'norte', 'centro-oeste',
]

/** Substituições de gloss por região (chave = termo padrão, valor = variante regional). */
const REGIONAL_GLOSS_MAP: Record<Exclude<LibrasRegionalism, 'default'>, Record<string, string>> = {
  nordeste: { 'VERDE': 'VERDE-AR', 'TRAIN': 'TREM', 'AMARELO': 'AMARELO-2' },
  sul: { 'TRAIN': 'TREM-SUL', 'VERDE': 'VERDE-2' },
  sudeste: { 'TRAIN': 'TREM-SP' },
  norte: { 'TRAIN': 'TREM-N', 'VERDE': 'VERDE-N' },
  'centro-oeste': { 'TRAIN': 'TREM-CO' },
}

export function getLibrasRegionalism(): LibrasRegionalism {
  const v = getUserPreference<string>(LIBRAS_PREFERENCE_KEYS.regionalism, 'default')
  return REGIONALISMS.includes(v as LibrasRegionalism) ? (v as LibrasRegionalism) : 'default'
}

export function setLibrasRegionalism(region: LibrasRegionalism): void {
  setUserPreference(LIBRAS_PREFERENCE_KEYS.regionalism, region)
}

/** Aplica variantes regionais ao gloss (word-wise; default = no-op). */
export function applyRegionalism(gloss: string): string {
  const region = getLibrasRegionalism()
  if (region === 'default') return gloss
  const map = REGIONAL_GLOSS_MAP[region]
  return gloss
    .split(' ')
    .map((term) => map[term.toUpperCase()] ?? term)
    .join(' ')
}

export function isLibrasEnabled(): boolean {
  if (!isLibrasAvailable()) return false
  return !!getUserPreference<boolean>(LIBRAS_PREFERENCE_KEYS.enabled, false)
}

export function setLibrasEnabled(enabled: boolean): void {
  setUserPreference(LIBRAS_PREFERENCE_KEYS.enabled, enabled)
}

export function getLibrasAvatar(): LibrasAvatar {
  const v = getUserPreference<string>(LIBRAS_PREFERENCE_KEYS.avatar, 'icaro')
  return AVATARS.includes(v as LibrasAvatar) ? (v as LibrasAvatar) : 'icaro'
}

export function setLibrasAvatar(avatar: LibrasAvatar): void {
  setUserPreference(LIBRAS_PREFERENCE_KEYS.avatar, avatar)
}

/** Legenda (gloss textual) no player Unity — default desligada; só liga se o usuário marcar. */
export function isLibrasSubtitleEnabled(): boolean {
  return getUserPreference<boolean>(LIBRAS_PREFERENCE_KEYS.subtitle, false) === true
}

export function setLibrasSubtitleEnabled(enabled: boolean): void {
  setUserPreference(LIBRAS_PREFERENCE_KEYS.subtitle, enabled)
}

/**
 * Velocidade do intérprete (PlayerManager.setSlider — Player.setSpeed oficial).
 * 0.5 = lenta … 3 = máxima; default 3 (máxima). Multiplicador humano [0.5, 3].
 */
const SPEEDS: readonly number[] = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3]
export const DEFAULT_LIBRAS_SPEED = 3

export function getLibrasSpeed(): number {
  const v = getUserPreference<number | null>(LIBRAS_PREFERENCE_KEYS.speed, DEFAULT_LIBRAS_SPEED) ?? DEFAULT_LIBRAS_SPEED
  return SPEEDS.includes(v) ? v : DEFAULT_LIBRAS_SPEED
}

export function setLibrasSpeed(speed: number): void {
  setUserPreference(LIBRAS_PREFERENCE_KEYS.speed, SPEEDS.includes(speed) ? speed : DEFAULT_LIBRAS_SPEED)
}

export function getLibrasSize(): LibrasSize {
  const v = getUserPreference<string>(LIBRAS_PREFERENCE_KEYS.size, DEFAULT_LIBRAS_APPEARANCE.size)
  return SIZES.includes(v as LibrasSize) ? (v as LibrasSize) : DEFAULT_LIBRAS_APPEARANCE.size
}

export function setLibrasSize(size: LibrasSize): void {
  setUserPreference(LIBRAS_PREFERENCE_KEYS.size, SIZES.includes(size) ? size : DEFAULT_LIBRAS_APPEARANCE.size)
}

export function getLibrasCorner(): LibrasCorner {
  const v = getUserPreference<string>(LIBRAS_PREFERENCE_KEYS.corner, DEFAULT_LIBRAS_APPEARANCE.corner)
  return CORNERS.includes(v as LibrasCorner) ? (v as LibrasCorner) : DEFAULT_LIBRAS_APPEARANCE.corner
}

export function setLibrasCorner(corner: LibrasCorner): void {
  setUserPreference(
    LIBRAS_PREFERENCE_KEYS.corner,
    CORNERS.includes(corner) ? corner : DEFAULT_LIBRAS_APPEARANCE.corner,
  )
}

export function getLibrasBackdrop(): LibrasBackdrop {
  const v = getUserPreference<string>(LIBRAS_PREFERENCE_KEYS.backdrop, DEFAULT_LIBRAS_APPEARANCE.backdrop)
  return BACKDROPS.includes(v as LibrasBackdrop) ? (v as LibrasBackdrop) : DEFAULT_LIBRAS_APPEARANCE.backdrop
}

export function setLibrasBackdrop(backdrop: LibrasBackdrop): void {
  setUserPreference(
    LIBRAS_PREFERENCE_KEYS.backdrop,
    BACKDROPS.includes(backdrop) ? backdrop : DEFAULT_LIBRAS_APPEARANCE.backdrop,
  )
}

export function getLibrasAppearance(): LibrasAppearance {
  return {
    size: getLibrasSize(),
    corner: getLibrasCorner(),
    backdrop: getLibrasBackdrop(),
  }
}

export function setLibrasAppearance(next: Partial<LibrasAppearance>): LibrasAppearance {
  if (next.size) setLibrasSize(next.size)
  if (next.corner) setLibrasCorner(next.corner)
  if (next.backdrop) setLibrasBackdrop(next.backdrop)
  return getLibrasAppearance()
}

/**
 * Dimensões CSS do modo compacto.
 * Escala pedida: Pequeno = antigo Grande; demais sobem a partir daí.
 */
export function librasSizeCss(size: LibrasSize): { width: string; height: string; minWidth: string; minHeight: string } {
  switch (size) {
    case 'sm':
      return { width: '18vmin', height: '24vmin', minWidth: '200px', minHeight: '260px' }
    case 'md':
      return { width: '24vmin', height: '32vmin', minWidth: '260px', minHeight: '340px' }
    case 'lg':
      return { width: '30vmin', height: '40vmin', minWidth: '320px', minHeight: '420px' }
    case 'xl':
      return { width: '38vmin', height: '50vmin', minWidth: '400px', minHeight: '520px' }
    default:
      return { width: '24vmin', height: '32vmin', minWidth: '260px', minHeight: '340px' }
  }
}

/** Âncora absoluta nos cantos (inset). */
export function librasCornerCss(corner: LibrasCorner): Record<string, string> {
  const gap = '1.2vmin'
  switch (corner) {
    case 'bottom-left':
      return { left: gap, bottom: gap, right: 'auto', top: 'auto' }
    case 'top-right':
      return { right: gap, top: gap, left: 'auto', bottom: 'auto' }
    case 'top-left':
      return { left: gap, top: gap, right: 'auto', bottom: 'auto' }
    case 'bottom-right':
    default:
      return { right: gap, bottom: gap, left: 'auto', top: 'auto' }
  }
}

export function librasBackdropCss(backdrop: LibrasBackdrop): string {
  switch (backdrop) {
    case 'soft':
      return 'color-mix(in srgb, #000 40%, transparent)'
    case 'solid':
      return 'rgba(0, 0, 0, 0.82)'
    case 'none':
    default:
      return 'transparent'
  }
}
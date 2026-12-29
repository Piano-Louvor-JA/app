/**
 * Modalidades de “Compartilhar” para temporizadores (relógio/cronômetro/timer),
 * anotação e Bíblia.
 * `split` é o comportamento clássico (metade da tela); os demais posicionam
 * a janela em uma faixa/canto sem encolher a projeção principal.
 */

export const SHARE_LAYOUT_IDS = [
  'split',
  'footer',
  'header',
  'bottom-center',
  'top-center',
  'corner-tl',
  'corner-tr',
  'corner-bl',
  'corner-br',
] as const

export type ShareLayoutId = (typeof SHARE_LAYOUT_IDS)[number]

export const DEFAULT_SHARE_LAYOUT: ShareLayoutId = 'split'

/** Módulos que ganham o seletor de palco no modo Compartilhar. */
export const SHARE_LAYOUT_MODULES = new Set(['clock', 'timer', 'countdown', 'annotation', 'bible'])

export type Rect = { x: number; y: number; width: number; height: number }

export function isShareLayoutId(value: unknown): value is ShareLayoutId {
  return typeof value === 'string' && (SHARE_LAYOUT_IDS as readonly string[]).includes(value)
}

export function normalizeShareLayout(value: unknown): ShareLayoutId {
  return isShareLayoutId(value) ? value : DEFAULT_SHARE_LAYOUT
}

/** Só `split` divide/encolhe a projeção que já está no monitor. */
export function shareLayoutShrinksOthers(layout: ShareLayoutId): boolean {
  return layout === 'split'
}

/**
 * Faixa/canto: sem fundo de palco (só o dígito sobre o que já está projetado).
 * `split` mantém o fundo configurado do temporizador.
 */
export function shareLayoutClearsStageBackground(layout: ShareLayoutId): boolean {
  return !shareLayoutShrinksOthers(layout)
}

/** Lê `shareLayout` da query da popup (`share=1`). */
export function readPopupShareLayout(
  search: string = typeof window !== 'undefined'
    ? window.location.hash.includes('?')
      ? window.location.hash.slice(window.location.hash.indexOf('?') + 1)
      : window.location.search.startsWith('?')
        ? window.location.search.slice(1)
        : window.location.search
    : '',
): ShareLayoutId | null {
  const params = new URLSearchParams(search)
  if (params.get('share') !== '1') return null
  return normalizeShareLayout(params.get('shareLayout'))
}

/**
 * Retângulo da janela compartilhada dentro dos bounds do monitor (pixels).
 * Coordenadas absolutas (x/y do monitor inclusos).
 */
export function resolveShareSlot(bounds: Rect, layout: ShareLayoutId): Rect {
  const { x, y, width, height } = bounds
  const bandH = Math.max(80, Math.round(height * 0.24))
  const cornerW = Math.max(160, Math.round(width * 0.3))
  const cornerH = Math.max(100, Math.round(height * 0.24))
  const centerW = Math.max(220, Math.round(width * 0.42))

  switch (layout) {
    case 'split': {
      const leftWidth = Math.floor(width / 2)
      return { x: x + leftWidth, y, width: width - leftWidth, height }
    }
    case 'footer':
      return { x, y: y + height - bandH, width, height: bandH }
    case 'header':
      return { x, y, width, height: bandH }
    case 'bottom-center':
      return {
        x: x + Math.round((width - centerW) / 2),
        y: y + height - bandH,
        width: centerW,
        height: bandH,
      }
    case 'top-center':
      return {
        x: x + Math.round((width - centerW) / 2),
        y,
        width: centerW,
        height: bandH,
      }
    case 'corner-tl':
      return { x, y, width: cornerW, height: cornerH }
    case 'corner-tr':
      return { x: x + width - cornerW, y, width: cornerW, height: cornerH }
    case 'corner-bl':
      return { x, y: y + height - cornerH, width: cornerW, height: cornerH }
    case 'corner-br':
      return {
        x: x + width - cornerW,
        y: y + height - cornerH,
        width: cornerW,
        height: cornerH,
      }
    default:
      return resolveShareSlot(bounds, DEFAULT_SHARE_LAYOUT)
  }
}

/** Frações 0–1 para desenhar o palco do seletor (preview). */
export function shareLayoutPreviewFractions(layout: ShareLayoutId): {
  left: number
  top: number
  width: number
  height: number
} {
  const slot = resolveShareSlot({ x: 0, y: 0, width: 1000, height: 1000 }, layout)
  return {
    left: slot.x / 1000,
    top: slot.y / 1000,
    width: slot.width / 1000,
    height: slot.height / 1000,
  }
}

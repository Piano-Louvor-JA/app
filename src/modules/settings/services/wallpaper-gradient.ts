/** Gradiente editável do papel de parede (fundo sem imagem). */

export type WallpaperGradientKind = 'linear' | 'radial'

export type WallpaperGradientStop = {
  /** Hex `#rrggbb`. */
  color: string
  /** 0–1 ao longo do gradiente. */
  position: number
  /** 0–1. */
  opacity: number
}

export type WallpaperGradient = {
  kind: WallpaperGradientKind
  /** Ângulo CSS em graus (só linear). Default 180 = cima→baixo. */
  angle: number
  stops: WallpaperGradientStop[]
}

export const DEFAULT_WALLPAPER_GRADIENT: WallpaperGradient = {
  kind: 'linear',
  angle: 180,
  stops: [
    { color: '#2a1f1a', position: 0, opacity: 1 },
    { color: '#5c3d2e', position: 1, opacity: 1 },
  ],
}

const HEX_RE = /^#([0-9a-f]{6})$/i

export function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0
  return Math.min(1, Math.max(0, n))
}

export function normalizeHexColor(raw: string | null | undefined, fallback = '#2a1f1a'): string {
  const value = (raw ?? '').trim()
  if (HEX_RE.test(value)) return value.toLowerCase()
  if (/^[0-9a-f]{6}$/i.test(value)) return `#${value.toLowerCase()}`
  return fallback
}

export function hexToRgba(hex: string, opacity: number): string {
  const normalized = normalizeHexColor(hex)
  const r = Number.parseInt(normalized.slice(1, 3), 16)
  const g = Number.parseInt(normalized.slice(3, 5), 16)
  const b = Number.parseInt(normalized.slice(5, 7), 16)
  const a = clamp01(opacity)
  return `rgba(${r}, ${g}, ${b}, ${a})`
}

function normalizeStop(
  raw: Partial<WallpaperGradientStop> | null | undefined,
  fallback: WallpaperGradientStop,
): WallpaperGradientStop {
  return {
    color: normalizeHexColor(raw?.color, fallback.color),
    position: clamp01(raw?.position ?? fallback.position),
    opacity: clamp01(raw?.opacity ?? fallback.opacity),
  }
}

function fallbackStop(index: number): WallpaperGradientStop {
  return (
    DEFAULT_WALLPAPER_GRADIENT.stops[index] ?? {
      color: index === 0 ? '#2a1f1a' : '#5c3d2e',
      position: index === 0 ? 0 : index === 1 ? 0.5 : 1,
      opacity: 1,
    }
  )
}

/** Garante 2–3 stops válidos (ordem de edição preservada). */
export function normalizeWallpaperGradient(
  raw: Partial<WallpaperGradient> | null | undefined,
): WallpaperGradient {
  const defaults = DEFAULT_WALLPAPER_GRADIENT
  const kind: WallpaperGradientKind = raw?.kind === 'radial' ? 'radial' : 'linear'
  const angle = Number.isFinite(raw?.angle) ? Number(raw?.angle) : defaults.angle
  const rawStops = Array.isArray(raw?.stops) ? raw.stops : []
  const count = Math.min(3, Math.max(rawStops.length || defaults.stops.length, 2))
  const stops: WallpaperGradientStop[] = []

  for (let i = 0; i < count; i += 1) {
    const fallback = fallbackStop(i)
    stops.push(normalizeStop(rawStops[i] ?? fallback, fallback))
  }

  return { kind, angle, stops }
}

/** Stops monotônicos para canvas/CSS (cópia; não altera o modelo editável). */
export function orderedGradientStops(stops: WallpaperGradientStop[]): WallpaperGradientStop[] {
  const ordered = [...stops].sort((a, b) => a.position - b.position)
  for (let i = 1; i < ordered.length; i += 1) {
    if (ordered[i].position <= ordered[i - 1].position) {
      ordered[i] = {
        ...ordered[i],
        position: Math.min(1, ordered[i - 1].position + 0.0001),
      }
    }
  }
  return ordered
}

export function wallpaperGradientToCss(raw?: Partial<WallpaperGradient> | null): string {
  const g = normalizeWallpaperGradient(raw)
  const stopsCss = orderedGradientStops(g.stops)
    .map((s) => `${hexToRgba(s.color, s.opacity)} ${Math.round(s.position * 1000) / 10}%`)
    .join(', ')
  if (g.kind === 'radial') {
    return `radial-gradient(circle at center, ${stopsCss})`
  }
  const angle = ((g.angle % 360) + 360) % 360
  return `linear-gradient(${angle}deg, ${stopsCss})`
}

/** Preenche o retângulo do canvas com o gradiente (ou sólido de fallback). */
export function paintWallpaperGradient(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  raw?: Partial<WallpaperGradient> | null,
): void {
  const g = normalizeWallpaperGradient(raw)
  let fill: CanvasGradient

  if (g.kind === 'radial') {
    const cx = width / 2
    const cy = height / 2
    const radius = Math.hypot(cx, cy)
    fill = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius)
  } else {
    const angleRad = ((g.angle - 90) * Math.PI) / 180
    const dx = Math.cos(angleRad)
    const dy = Math.sin(angleRad)
    const half = Math.hypot(width, height) / 2
    const cx = width / 2
    const cy = height / 2
    fill = ctx.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half)
  }

  for (const stop of orderedGradientStops(g.stops)) {
    fill.addColorStop(clamp01(stop.position), hexToRgba(stop.color, stop.opacity))
  }
  ctx.fillStyle = fill
  ctx.fillRect(0, 0, width, height)
}

export function addGradientStop(
  gradient: WallpaperGradient,
): WallpaperGradient {
  const g = normalizeWallpaperGradient(gradient)
  if (g.stops.length >= 3) return g
  const mid = (g.stops[0].position + g.stops[g.stops.length - 1].position) / 2
  const color = g.stops[Math.floor(g.stops.length / 2)]?.color ?? '#3d2a22'
  return normalizeWallpaperGradient({
    ...g,
    stops: [...g.stops, { color, position: mid, opacity: 1 }],
  })
}

export function removeGradientStop(
  gradient: WallpaperGradient,
  index: number,
): WallpaperGradient {
  const g = normalizeWallpaperGradient(gradient)
  if (g.stops.length <= 2) return g
  if (index < 0 || index >= g.stops.length) return g
  const next = g.stops.filter((_, i) => i !== index)
  return normalizeWallpaperGradient({ ...g, stops: next })
}

export function cloneDefaultWallpaperGradient(): WallpaperGradient {
  return normalizeWallpaperGradient(DEFAULT_WALLPAPER_GRADIENT)
}

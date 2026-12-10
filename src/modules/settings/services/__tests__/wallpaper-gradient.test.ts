import { describe, expect, it, vi } from 'vitest'

import {
  addGradientStop,
  cloneDefaultWallpaperGradient,
  DEFAULT_WALLPAPER_GRADIENT,
  hexToRgba,
  normalizeWallpaperGradient,
  orderedGradientStops,
  paintWallpaperGradient,
  removeGradientStop,
  wallpaperGradientToCss,
} from '../wallpaper-gradient'

describe('wallpaper-gradient', () => {
  it('normaliza default clássico (2 stops linear)', () => {
    const g = normalizeWallpaperGradient(null)
    expect(g.kind).toBe('linear')
    expect(g.angle).toBe(180)
    expect(g.stops).toHaveLength(2)
    expect(g.stops[0].color).toBe('#2a1f1a')
    expect(g.stops[1].color).toBe('#5c3d2e')
  })

  it('aceita radial com 3 cores e alpha', () => {
    const g = normalizeWallpaperGradient({
      kind: 'radial',
      angle: 90,
      stops: [
        { color: '#ff0000', position: 0, opacity: 1 },
        { color: '#00ff00', position: 0.4, opacity: 0.5 },
        { color: '#0000ff', position: 1, opacity: 0.2 },
      ],
    })
    expect(g.kind).toBe('radial')
    expect(g.stops).toHaveLength(3)
    expect(g.stops[1].opacity).toBe(0.5)
  })

  it('limita a 3 stops e completa até 2', () => {
    expect(
      normalizeWallpaperGradient({
        stops: [{ color: '#111111', position: 0, opacity: 1 }],
      }).stops,
    ).toHaveLength(2)

    expect(
      normalizeWallpaperGradient({
        stops: [
          { color: '#111111', position: 0, opacity: 1 },
          { color: '#222222', position: 0.3, opacity: 1 },
          { color: '#333333', position: 0.6, opacity: 1 },
          { color: '#444444', position: 1, opacity: 1 },
        ],
      }).stops,
    ).toHaveLength(3)
  })

  it('hexToRgba aplica opacidade', () => {
    expect(hexToRgba('#2a1f1a', 0.5)).toBe('rgba(42, 31, 26, 0.5)')
  })

  it('gera CSS linear e radial', () => {
    const linear = wallpaperGradientToCss(DEFAULT_WALLPAPER_GRADIENT)
    expect(linear).toContain('linear-gradient(180deg')
    expect(linear).toContain('rgba(42, 31, 26, 1)')

    const radial = wallpaperGradientToCss({
      kind: 'radial',
      angle: 0,
      stops: [
        { color: '#ffffff', position: 0, opacity: 1 },
        { color: '#000000', position: 1, opacity: 0 },
      ],
    })
    expect(radial.startsWith('radial-gradient(circle at center')).toBe(true)
    expect(radial).toContain('rgba(0, 0, 0, 0)')
  })

  it('orderedGradientStops ordena e evita empate no canvas', () => {
    const ordered = orderedGradientStops([
      { color: '#000000', position: 0.5, opacity: 1 },
      { color: '#ffffff', position: 0.5, opacity: 1 },
      { color: '#ff0000', position: 0, opacity: 1 },
    ])
    expect(ordered[0].color).toBe('#ff0000')
    expect(ordered[1].position).toBe(0.5)
    expect(ordered[2].position).toBeGreaterThan(ordered[1].position)
  })

  it('add/remove respeitam 2–3 cores', () => {
    let g = cloneDefaultWallpaperGradient()
    expect(g.stops).toHaveLength(2)
    g = addGradientStop(g)
    expect(g.stops).toHaveLength(3)
    g = addGradientStop(g)
    expect(g.stops).toHaveLength(3)
    g = removeGradientStop(g, 1)
    expect(g.stops).toHaveLength(2)
    g = removeGradientStop(g, 0)
    expect(g.stops).toHaveLength(2)
  })

  it('paintWallpaperGradient preenche o canvas sem lançar', () => {
    const gradient = {
      addColorStop: vi.fn(),
    }
    const ctx = {
      createLinearGradient: vi.fn(() => gradient),
      createRadialGradient: vi.fn(() => gradient),
      fillRect: vi.fn(),
      fillStyle: '',
    } as unknown as CanvasRenderingContext2D

    paintWallpaperGradient(ctx, 16, 9, {
      kind: 'radial',
      angle: 0,
      stops: [
        { color: '#aabbcc', position: 0, opacity: 0.8 },
        { color: '#112233', position: 1, opacity: 1 },
      ],
    })

    expect(ctx.createRadialGradient).toHaveBeenCalled()
    expect(gradient.addColorStop).toHaveBeenCalled()
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 16, 9)
  })
})

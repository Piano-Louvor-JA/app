import { describe, expect, it } from 'vitest'

import {
  DEFAULT_SHARE_LAYOUT,
  normalizeShareLayout,
  resolveShareSlot,
  readPopupShareLayout,
  SHARE_LAYOUT_MODULES,
  shareLayoutClearsStageBackground,
  shareLayoutPreviewFractions,
  shareLayoutShrinksOthers,
} from '../share-layout'

describe('share-layout', () => {
  const bounds = { x: 100, y: 50, width: 1000, height: 1000 }

  it('Bíblia ganha o seletor de palco como os temporizadores', () => {
    for (const id of ['clock', 'timer', 'countdown', 'annotation', 'bible']) {
      expect(SHARE_LAYOUT_MODULES.has(id)).toBe(true)
    }
    expect(SHARE_LAYOUT_MODULES.has('random')).toBe(false)
  })

  it('normaliza layout inválido para split', () => {
    expect(normalizeShareLayout('nope')).toBe(DEFAULT_SHARE_LAYOUT)
    expect(normalizeShareLayout('footer')).toBe('footer')
  })

  it('split fica na metade direita e encolhe a principal', () => {
    expect(resolveShareSlot(bounds, 'split')).toEqual({
      x: 600,
      y: 50,
      width: 500,
      height: 1000,
    })
    expect(shareLayoutShrinksOthers('split')).toBe(true)
  })

  it('footer/header/cantos posicionam sem encolher a principal', () => {
    expect(resolveShareSlot(bounds, 'footer')).toMatchObject({
      x: 100,
      y: 50 + 1000 - 240,
      width: 1000,
      height: 240,
    })
    expect(resolveShareSlot(bounds, 'corner-br')).toMatchObject({
      width: 300,
      height: 240,
    })
    expect(shareLayoutShrinksOthers('footer')).toBe(false)
    expect(shareLayoutShrinksOthers('corner-tl')).toBe(false)
  })

  it('frações do preview batem com o slot normalizado', () => {
    const fractions = shareLayoutPreviewFractions('top-center')
    expect(fractions.top).toBe(0)
    expect(fractions.width).toBeCloseTo(0.42)
  })

  it('só split mantém fundo de palco; faixa/canto limpa', () => {
    expect(shareLayoutClearsStageBackground('split')).toBe(false)
    expect(shareLayoutClearsStageBackground('footer')).toBe(true)
    expect(shareLayoutClearsStageBackground('corner-tl')).toBe(true)
  })

  it('lê shareLayout da query da popup', () => {
    expect(readPopupShareLayout('module=clock&independent=1')).toBeNull()
    expect(readPopupShareLayout('module=clock&share=1')).toBe('split')
    expect(readPopupShareLayout('module=clock&share=1&shareLayout=footer')).toBe('footer')
  })
})

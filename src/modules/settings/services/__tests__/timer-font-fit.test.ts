import { describe, expect, it } from 'vitest'

import { fitTimerFontSize } from '../timer-font-fit'

describe('fitTimerFontSize', () => {
  it('mantém o tamanho pedido quando cabe', () => {
    expect(fitTimerFontSize(160, 1920, 1080, 5)).toBe(160)
  })

  it('limita pela largura do texto (HH:MM:SS cabe menos que HH:MM)', () => {
    const hhmm = fitTimerFontSize(1000, 1920, 1080, 5)
    const hhmmss = fitTimerFontSize(1000, 1920, 1080, 8)
    expect(hhmm).toBeCloseTo((1920 * 0.94) / (5 * 0.6))
    expect(hhmmss).toBeCloseTo((1920 * 0.94) / (8 * 0.6))
    expect(hhmmss).toBeLessThan(hhmm)
  })

  it('limita pela altura disponível', () => {
    expect(fitTimerFontSize(600, 4000, 300, 2)).toBe(240)
  })

  it('sem largura medida devolve o pedido; nunca menor que 16px', () => {
    expect(fitTimerFontSize(500, 0, 0, 5)).toBe(500)
    expect(fitTimerFontSize(500, 20, 10, 50)).toBe(16)
  })
})

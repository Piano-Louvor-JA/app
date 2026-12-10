import { describe, expect, it } from 'vitest'

import { OVERLAY_DESIGN_WIDTH, overlayFontPx } from '../overlay-stage-layout'

describe('overlayFontPx', () => {
  it('na largura de design devolve o tamanho pedido', () => {
    expect(overlayFontPx(72, OVERLAY_DESIGN_WIDTH)).toBe(72)
  })

  it('escala proporcional à largura do palco', () => {
    expect(overlayFontPx(96, OVERLAY_DESIGN_WIDTH / 2)).toBe(48)
  })

  it('nunca fica abaixo de 8px', () => {
    expect(overlayFontPx(1, 100)).toBe(8)
  })
})

import { describe, expect, it } from 'vitest'

import { formatOverlayClock } from '../overlay-clock'

describe('formatOverlayClock', () => {
  it('formata 24h sem segundos', () => {
    const at = new Date(2026, 0, 1, 15, 4, 9).getTime()
    expect(formatOverlayClock({ format24h: true, showSeconds: false }, at)).toMatch(/15:04/)
  })

  it('inclui segundos quando pedido', () => {
    const at = new Date(2026, 0, 1, 9, 8, 7).getTime()
    expect(formatOverlayClock({ format24h: true, showSeconds: true }, at)).toMatch(/09:08:07|9:08:07/)
  })
})

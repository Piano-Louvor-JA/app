import { beforeEach, describe, expect, it, vi } from 'vitest'

const focusSource = vi.fn()
const setClickerFocusHold = vi.fn()

vi.mock('@shared/services/desktop-bridge', () => ({
  getDesktopBridge: () => ({
    projection: { focusSource, setClickerFocusHold },
  }),
}))

describe('presentation-controller-focus', () => {
  beforeEach(() => {
    focusSource.mockReset()
    setClickerFocusHold.mockReset()
  })

  it('holdPresentationClickerFocus chama o bridge', async () => {
    const { holdPresentationClickerFocus } = await import('../presentation-controller-focus')
    holdPresentationClickerFocus(true)
    holdPresentationClickerFocus(false)
    expect(setClickerFocusHold).toHaveBeenCalledWith(true)
    expect(setClickerFocusHold).toHaveBeenCalledWith(false)
  })

  it('restorePresentationControllerFocus chama focusSource', async () => {
    const { restorePresentationControllerFocus } = await import('../presentation-controller-focus')
    restorePresentationControllerFocus()
    expect(focusSource).toHaveBeenCalled()
  })
})

// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

const {
  isBaseProjectionUrl,
  raiseAudienceAboveBase,
  registerAudienceRaiser,
  showAudienceAboveBase,
} = await import('../projection-base.mjs')

function fakeWindow({ visible = false, destroyed = false } = {}) {
  const calls = []
  return {
    calls,
    isDestroyed: () => destroyed,
    isVisible: () => visible,
    setAlwaysOnTop: vi.fn((...args) => calls.push(['setAlwaysOnTop', ...args])),
    showInactive: vi.fn(() => calls.push(['showInactive'])),
    moveTop: vi.fn(() => calls.push(['moveTop'])),
  }
}

describe('camada base x telas da plateia do Player', () => {
  it('reconhece o papel de parede como camada base', () => {
    expect(isBaseProjectionUrl('http://localhost:5173/popup.html?module=wallpaper')).toBe(true)
    expect(isBaseProjectionUrl('http://localhost:5173/popup.html?module=media')).toBe(false)
  })

  it('a plateia usa o mesmo nível da base (não floating) e vai para a frente', () => {
    const win = fakeWindow()
    showAudienceAboveBase(win)
    expect(win.calls).toEqual([
      ['setAlwaysOnTop', true, 'screen-saver', 0],
      ['showInactive'],
      ['moveTop'],
    ])
  })

  it('janela já visível só sobe; destruída é ignorada', () => {
    const visible = fakeWindow({ visible: true })
    showAudienceAboveBase(visible)
    expect(visible.showInactive).not.toHaveBeenCalled()
    expect(visible.moveTop).toHaveBeenCalledOnce()

    const gone = fakeWindow({ destroyed: true })
    showAudienceAboveBase(gone)
    expect(gone.setAlwaysOnTop).not.toHaveBeenCalled()
  })

  it('papel reaberto reergue todas as plateias registradas, mesmo se uma falhar', () => {
    const order = []
    const offA = registerAudienceRaiser(() => {
      order.push('a')
      throw new Error('boom')
    })
    const offB = registerAudienceRaiser(() => order.push('b'))
    raiseAudienceAboveBase()
    expect(order).toEqual(['a', 'b'])

    offA()
    offB()
    raiseAudienceAboveBase()
    expect(order).toEqual(['a', 'b'])
  })
})

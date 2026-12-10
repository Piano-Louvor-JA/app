import { describe, expect, it, vi } from 'vitest'

import {
  requestBibleSmartSearch,
  subscribeBibleSmartSearch,
} from '../bible-smart-search-bridge'

describe('bible-smart-search-bridge', () => {
  it('entrega pedido pendente quando o listener chega depois', () => {
    const spy = vi.fn()
    requestBibleSmartSearch()
    const stop = subscribeBibleSmartSearch(spy)
    expect(spy).toHaveBeenCalledTimes(1)
    stop()
  })

  it('notifica listeners ativos na hora', () => {
    const spy = vi.fn()
    const stop = subscribeBibleSmartSearch(spy)
    requestBibleSmartSearch()
    expect(spy).toHaveBeenCalledTimes(1)
    stop()
    requestBibleSmartSearch()
    expect(spy).toHaveBeenCalledTimes(1)
  })
})

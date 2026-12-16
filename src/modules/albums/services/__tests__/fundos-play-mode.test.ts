import { beforeEach, describe, expect, it, vi } from 'vitest'

const prefs = vi.hoisted(() => ({ data: {} as Record<string, unknown> }))
vi.mock('@shared/services/user-preferences', () => ({
  getUserPreference: (key: string, fallback: unknown = null) =>
    key in prefs.data ? prefs.data[key] : fallback,
  setUserPreference: (key: string, value: unknown) => {
    prefs.data[key] = value
    return { ...prefs.data }
  },
}))

import { loadFundoPlayModes, saveFundoPlayModes } from '../fundos-play-mode'

describe('modo de reprodução dos Fundos', () => {
  beforeEach(() => {
    prefs.data = {}
  })

  it('padrão: desligado e sequencial nos dois painéis', () => {
    expect(loadFundoPlayModes()).toEqual({
      system: { continuous: false, order: 'sequential' },
      user: { continuous: false, order: 'sequential' },
    })
  })

  it('salva e lê cada painel separado (sobrevive a reabrir)', () => {
    saveFundoPlayModes({
      system: { continuous: true, order: 'shuffle' },
      user: { continuous: false, order: 'sequential' },
    })
    expect(loadFundoPlayModes()).toEqual({
      system: { continuous: true, order: 'shuffle' },
      user: { continuous: false, order: 'sequential' },
    })
  })

  it('valor corrompido cai no padrão', () => {
    prefs.data['fundosMusicais.playMode'] = { system: { continuous: 'sim', order: 'zzz' }, user: 7 }
    expect(loadFundoPlayModes()).toEqual({
      system: { continuous: false, order: 'sequential' },
      user: { continuous: false, order: 'sequential' },
    })
    prefs.data['fundosMusicais.playMode'] = 'quebrado'
    expect(loadFundoPlayModes().system.order).toBe('sequential')
  })
})

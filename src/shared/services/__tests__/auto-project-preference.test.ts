import { beforeEach, describe, expect, it } from 'vitest'

import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'
import {
  isAutoProjectOnOpenEnabled,
  setAutoProjectOnOpenEnabled,
} from '../auto-project-preference'
import { getUserPreference, setUserPreference } from '../user-preferences'

describe('auto-project-preference', () => {
  beforeEach(() => localStorage.clear())

  it('vem desligada por padrão (operador revisa antes de projetar)', () => {
    expect(isAutoProjectOnOpenEnabled()).toBe(false)
  })

  it('roundtrip save → reload: ligada e depois desligada', () => {
    setAutoProjectOnOpenEnabled(true)
    expect(getUserPreference(USER_PREFERENCE_KEYS.autoProjectOnOpen)).toBe(true)
    expect(isAutoProjectOnOpenEnabled()).toBe(true)

    setAutoProjectOnOpenEnabled(false)
    expect(isAutoProjectOnOpenEnabled()).toBe(false)
  })

  it('valor salvo inválido não liga a projeção automática', () => {
    setUserPreference(USER_PREFERENCE_KEYS.autoProjectOnOpen, 'sim')
    expect(isAutoProjectOnOpenEnabled()).toBe(false)
  })
})

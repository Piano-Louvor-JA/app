import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'
import { getUserPreference, setUserPreference } from '@shared/services/user-preferences'

import type { FundoScope } from '../stores/useFundosMusicaisPlayerStore'

export type FundoPlayOrder = 'sequential' | 'shuffle'

/**
 * Modo de um painel: sempre há uma ordem ativa; `continuous` liga a sequência.
 * `autoVideo`: ao tocar um fundo deste painel, projeta um vídeo de fundo sozinho.
 */
export type FundoPlayMode = { continuous: boolean; order: FundoPlayOrder; autoVideo: boolean }
export type FundoPlayModes = Record<FundoScope, FundoPlayMode>

const DEFAULT_MODE: FundoPlayMode = { continuous: false, order: 'sequential', autoVideo: false }

function parseMode(raw: unknown): FundoPlayMode {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_MODE }
  const value = raw as Record<string, unknown>
  return {
    continuous: value.continuous === true,
    order: value.order === 'shuffle' ? 'shuffle' : 'sequential',
    autoVideo: value.autoVideo === true,
  }
}

export function loadFundoPlayModes(): FundoPlayModes {
  const saved = getUserPreference<unknown>(USER_PREFERENCE_KEYS.fundosMusicaisPlayMode)
  const value = saved && typeof saved === 'object' ? (saved as Record<string, unknown>) : {}
  return { system: parseMode(value.system), user: parseMode(value.user) }
}

export function saveFundoPlayModes(modes: FundoPlayModes): void {
  setUserPreference(USER_PREFERENCE_KEYS.fundosMusicaisPlayMode, {
    system: { ...modes.system },
    user: { ...modes.user },
  })
}

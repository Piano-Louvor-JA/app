import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'
import { getUserPreference, setUserPreference } from './user-preferences'

/**
 * Projetar automaticamente ao abrir o player do Piano.
 * Padrão desligado: o operador revisa telas, áudio e compartilhamento antes
 * de clicar em Projetar.
 */
export function isAutoProjectOnOpenEnabled(): boolean {
  return getUserPreference<boolean>(USER_PREFERENCE_KEYS.autoProjectOnOpen, false) === true
}

export function setAutoProjectOnOpenEnabled(enabled: boolean): void {
  setUserPreference(USER_PREFERENCE_KEYS.autoProjectOnOpen, enabled === true)
}

import { getDesktopBridge } from '@shared/services/desktop-bridge'

/** Pausa o reclaim de foco do Player enquanto um recurso (Bíblia etc.) está ativo. */
export function holdPresentationClickerFocus(hold: boolean): void {
  void getDesktopBridge()?.projection?.setClickerFocusHold?.(hold)
}

/** Devolve o teclado ao Player/controlador para o passador físico. */
export function restorePresentationControllerFocus(): void {
  void getDesktopBridge()?.projection?.focusSource?.()
}

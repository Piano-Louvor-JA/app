/**
 * Perfis de motion da tela de Aparência (Stitch settings/appearance).
 * `pageTransition` = nome da <Transition> Vue nas trocas de rota.
 */
export const interactions = {
  dynamic: {
    id: 'dynamic',
    duration: '280ms',
    easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
    pageTransition: 'page-dynamic',
  },
  soft: {
    id: 'soft',
    duration: '450ms',
    easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
    pageTransition: 'page-fade',
  },
  /** Fade + blur — combina com a estética glass do app. */
  mist: {
    id: 'mist',
    duration: '520ms',
    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    pageTransition: 'page-mist',
  },
  /** Sem transição: troca de tela e interações instantâneas (mais rápido). */
  none: {
    id: 'none',
    duration: '0ms',
    easing: 'linear',
    pageTransition: 'page-none',
  },
} as const

export type InteractionKey = keyof typeof interactions
export type InteractionDefinition = (typeof interactions)[InteractionKey]

export const defaultInteraction: InteractionKey = 'soft'

/** Velocidade do slider: 0 = mais lento, 50 = duração original do perfil, 100 = mais rápido. */
export const defaultInteractionSpeed = 50

/** Nos extremos, a transição dura 2,5x mais ou 2,5x menos que a original. */
const MAX_SPEED_FACTOR = 2.5

export function resolveInteractionSpeed(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return defaultInteractionSpeed
  return Math.min(100, Math.max(0, Math.round(value)))
}

export function interactionDuration(key: InteractionKey, speed: number): string {
  const factor = MAX_SPEED_FACTOR ** ((speed - defaultInteractionSpeed) / 50)
  return `${Math.round(Number.parseInt(interactions[key].duration, 10) / factor)}ms`
}

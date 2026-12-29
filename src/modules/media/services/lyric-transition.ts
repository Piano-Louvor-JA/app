import { bibleTransitionMs } from '../../settings/types/stage-settings'
import type { StageSettings, StageTransition } from '../../settings/types/stage-settings'

/**
 * Teto de cada fase (saída e entrada) da transição da letra dos hinos.
 *
 * A troca de slide é "out-in": o slide atual sai e só depois o próximo entra,
 * então a troca inteira leva o dobro deste valor. Com o teto, o pior caso
 * ("lento") fica em 0,6 s e a letra não atrasa em relação ao áudio nem
 * deixa o título por cima da primeira estrofe.
 */
export const LYRIC_TRANSITION_MAX_MS = 300

/** Duração de cada fase da transição da letra, já limitada ao teto. */
export function lyricTransitionMs(
  speed: StageSettings['lyricTransitionSpeed'] | undefined,
): number {
  return Math.min(bibleTransitionMs(speed), LYRIC_TRANSITION_MAX_MS)
}

/**
 * Duração explícita para o <Transition> do Vue: ele troca pelo relógio e não
 * espera `transitionend`/`animationend` (que às vezes não disparam, ex.: no
 * Windows, ou com a animação própria do título). Sem transição: 0.
 */
export function lyricTransitionDuration(
  transition: StageTransition,
  speed: StageSettings['lyricTransitionSpeed'] | undefined,
): number {
  return transition === 'none' ? 0 : lyricTransitionMs(speed)
}

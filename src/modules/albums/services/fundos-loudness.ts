import { getDesktopBridge } from '@shared/services/desktop-bridge'

/**
 * Equalização de volume dos Fundos Musicais (EBU R128).
 *
 * O main mede o loudness integrado de cada arquivo (FFmpeg, em cache); aqui
 * vira um ganho para levar todos ao mesmo nível. Alvo -17 LUFS: perto da média
 * dos fundos do app, então o volume geral quase não muda — só some a diferença
 * entre um e outro.
 */
export const FUNDOS_TARGET_LUFS = -17
/** Sobe no máximo 8 dB (o limitador segura os picos) e desce até 15 dB. */
export const FUNDOS_MAX_BOOST_DB = 8
export const FUNDOS_MAX_CUT_DB = -15

export function normalizationGain(lufs: number): number {
  if (!Number.isFinite(lufs)) return 1
  const db = Math.min(FUNDOS_MAX_BOOST_DB, Math.max(FUNDOS_MAX_CUT_DB, FUNDOS_TARGET_LUFS - lufs))
  return 10 ** (db / 20)
}

const known = new Map<string, number>()
const inFlight = new Map<string, Promise<number | null>>()

/** Ganho já conhecido (sem esperar a medição). */
export function peekLoudnessGain(relativePath: string): number | undefined {
  return known.get(relativePath)
}

/**
 * Ganho do arquivo; mede no main se preciso. `null` = não deu para medir
 * (sem FFmpeg, arquivo ilegível, fora do desktop): toca sem ajuste. Falha não
 * fica em cache — tenta de novo na próxima vez (ex.: FFmpeg instalado depois).
 */
export function loudnessGainFor(relativePath: string): Promise<number | null> {
  const hit = known.get(relativePath)
  if (hit !== undefined) return Promise.resolve(hit)
  const running = inFlight.get(relativePath)
  if (running) return running
  const api = getDesktopBridge()?.fundosLoudness
  if (!api) return Promise.resolve(null)
  const job = api
    .measure(relativePath)
    .then((result) => {
      if (!result?.ok) return null
      const gain = normalizationGain(result.lufs)
      known.set(relativePath, gain)
      return gain
    })
    .catch(() => null)
    .finally(() => inFlight.delete(relativePath))
  inFlight.set(relativePath, job)
  return job
}

/** Mede em segundo plano (o main processa um por vez). */
export function prefetchLoudness(relativePaths: string[]): void {
  for (const relativePath of relativePaths) void loudnessGainFor(relativePath)
}

/** Só para testes. */
export function resetLoudnessCache(): void {
  known.clear()
  inFlight.clear()
}

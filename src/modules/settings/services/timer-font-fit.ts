/**
 * Maior fonte que cabe no palco dos temporizadores (relógio, timer, contagem,
 * Escola Sabatina). O operador pode pedir até 600px @1920; aqui o tamanho é
 * limitado pela largura do texto (≈0,6em por caractere em fonte tabular) e
 * pela altura disponível, para o número nunca cortar nem vazar.
 */
const EM_PER_CHAR = 0.6
const WIDTH_USAGE = 0.94
const HEIGHT_USAGE = 0.8

export function fitTimerFontSize(
  requested: number,
  width: number,
  height: number,
  chars: number,
): number {
  if (width <= 0) return requested
  const byWidth = (width * WIDTH_USAGE) / (Math.max(chars, 1) * EM_PER_CHAR)
  const byHeight = height > 0 ? height * HEIGHT_USAGE : Number.POSITIVE_INFINITY
  return Math.max(16, Math.min(requested, byWidth, byHeight))
}

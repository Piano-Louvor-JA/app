/**
 * Gravação de tempo por estrofe ao vivo no editor de letras.
 * Paridade fmEditorSlides.pas (louvorja/desktop):
 * - acaoSlide('prox_grava'): grava o instante atual no slide ATUAL e avança.
 * - btGravaR: volta ~100ms e regrava.
 * - Tempos são START TIME (slide i fica em tela de TEMPO[i] até TEMPO[i+1]),
 *   logo precisam ser crescentes — a marca interrompe a monotonicidade e
 *   os seguintes são limpos.
 * - Save é em LOTE (no pause), nunca no meio do play.
 */

export interface MarkableStanza {
  id: number | null
  time: string
  lyric: string
}

/** ms → "MM:SS" */
export function formatMSS(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/** "MM:SS" → ms (inválido/'' → 0) */
export function timeLabelToMs(label: string): number {
  const m = /^(\d{2}):(\d{2})$/.exec(label.trim())
  if (!m) return 0
  return (Number(m[1]) * 60 + Number(m[2])) * 1000
}

/** Marca o instante atual na estrofe index e devolve o índice seguinte. */
export function applyLiveMark(
  stanzas: MarkableStanza[],
  index: number,
  currentMs: number,
): number {
  const stanza = stanzas[index]
  if (!stanza) return index
  stanza.time = formatMSS(currentMs)
  // Monotonicidade: tempos seguintes <= ao recém-marcado perdem a referência
  // (slide i exibe até TEMPO[i+1]; tempo repetido congela a projeção).
  for (let i = index + 1; i < stanzas.length; i += 1) {
    if (timeLabelToMs(stanzas[i]?.time ?? '') <= timeLabelToMs(stanza.time)) {
      stanzas[i]!.time = ''
    }
  }
  return Math.min(index + 1, stanzas.length - 1)
}

/** Regravar: volta ~100ms e marca de novo (btGravaR). */
export function applyRemark(
  stanzas: MarkableStanza[],
  index: number,
  currentMs: number,
): { seekSec: number; next: number } {
  const backMs = Math.max(0, currentMs - 100)
  const next = applyLiveMark(stanzas, index, backMs)
  return { seekSec: backMs / 1000, next }
}

/** Estrofes marcadas no play atual (dirty), na ordem do grid. */
export function batchDirtyStanzas(
  stanzas: MarkableStanza[],
  dirtyIds: ReadonlySet<number>,
): MarkableStanza[] {
  return stanzas.filter((s) => s.id != null && dirtyIds.has(s.id))
}

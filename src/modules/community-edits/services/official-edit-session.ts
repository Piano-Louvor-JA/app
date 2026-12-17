/**
 * Estado puro do modo correção (RF-3). Sem Vue/DOM: a view só delega aqui.
 * Escopo: lyric + time/timeEnd. Reordenar/excluir não existem neste módulo.
 */
import { parseTimeMs } from './edit-diff'

export type SessionStanza = { lyric: string; time: string; timeEnd: string }

export type SubmitCheck =
  | { ok: true }
  | { ok: false; reason: 'empty' | 'blank-lyric' | 'time-invalid' | 'time-order'; index?: number }

/** Enviar só habilita com lista completa válida (≥1, lyric não vazio, time estritamente crescente). */
export function canSubmit(stanzas: ReadonlyArray<SessionStanza>): SubmitCheck {
  if (stanzas.length === 0) return { ok: false, reason: 'empty' }
  let prev = -1
  for (let i = 0; i < stanzas.length; i++) {
    const s = stanzas[i]!
    if (!s.lyric.trim()) return { ok: false, reason: 'blank-lyric', index: i }
    const ms = parseTimeMs(s.time)
    if (ms == null) return { ok: false, reason: 'time-invalid', index: i }
    if (ms <= prev) return { ok: false, reason: 'time-order', index: i }
    prev = ms
  }
  return { ok: true }
}

const fmt = (ms: number): string => {
  const m = Math.floor(ms / 60000)
  const s = Math.floor((ms % 60000) / 1000)
  const r = Math.round(ms % 1000)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`
}

/**
 * Divide a estrofe `index` no offset de caractere. O 2º pedaço recebe um tempo
 * no meio do intervalo até a próxima (ou +2s na última) — o autor ajusta ouvindo.
 */
export function splitStanza(stanzas: SessionStanza[], index: number, offset: number): SessionStanza[] {
  const cur = stanzas[index]
  if (!cur || offset <= 0 || offset >= cur.lyric.length) return stanzas
  const head = cur.lyric.slice(0, offset).trim()
  const tail = cur.lyric.slice(offset).trim()
  if (!head || !tail) return stanzas
  const start = parseTimeMs(cur.time) ?? 0
  const next = stanzas[index + 1] ? parseTimeMs(stanzas[index + 1]!.time) : null
  const mid = next != null && next > start ? start + Math.floor((next - start) / 2) : start + 2000
  const out = stanzas.slice()
  out.splice(index, 1, { ...cur, lyric: head, timeEnd: '' }, { lyric: tail, time: fmt(mid), timeEnd: cur.timeEnd })
  return out
}

/** Mescla `index` com a próxima: mantém o início da 1ª e o fim da 2ª. */
export function mergeWithNext(stanzas: SessionStanza[], index: number): SessionStanza[] {
  const a = stanzas[index]
  const b = stanzas[index + 1]
  if (!a || !b) return stanzas
  const out = stanzas.slice()
  out.splice(index, 2, { lyric: `${a.lyric}\n${b.lyric}`, time: a.time, timeEnd: b.timeEnd })
  return out
}

export function isDirty(base: ReadonlyArray<SessionStanza>, now: ReadonlyArray<SessionStanza>): boolean {
  if (base.length !== now.length) return true
  return base.some((s, i) => s.lyric !== now[i]!.lyric || s.time !== now[i]!.time || s.timeEnd !== now[i]!.timeEnd)
}

/**
 * Payload gravado/enviado: só o que a API (PLAN §3-A) valida. `timeEnd` ≤ `time`
 * é descartado — a API rejeitaria o envio inteiro (422) por um fim inconsistente.
 */
export function toApiSlides(
  stanzas: ReadonlyArray<SessionStanza>,
): Array<{ order: number; lyric: string; time: string; timeEnd?: string }> {
  return stanzas.map((s, i) => {
    const start = parseTimeMs(s.time)
    const end = parseTimeMs(s.timeEnd)
    const keepEnd = s.timeEnd && start != null && end != null && end > start
    return { order: i + 1, lyric: s.lyric, time: s.time, ...(keepEnd ? { timeEnd: s.timeEnd } : {}) }
  })
}

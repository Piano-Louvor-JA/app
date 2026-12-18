/**
 * RF-6 — diff por estrofe (oficial × proposta). Sem lib: alinhamento por LCS
 * sobre o texto normalizado; blocos não-iguais viram changed/split/merged.
 * // ponytail: O(n*m) — ok p/ ≤ 200 estrofes; trocar por Myers se passar disso.
 */
export type DiffSlide = { lyric: string; time?: string | null; timeEnd?: string | null }

export type DiffWord = { text: string; changed: boolean }

export type DiffRow = {
  kind: 'same' | 'changed' | 'split' | 'merged' | 'added' | 'removed'
  /** texto/tempo do lado oficial (vazio em added) */
  beforeText: string
  afterText: string
  before: string
  after: string
  /** Δ em ms (after - before); 0 quando igual/sem tempo */
  deltaMs: number
  textChanged: boolean
  timeChanged: boolean
  /** palavras do lado "depois", marcando as alteradas */
  words: DiffWord[]
}

/** ms → "MM:SS.mmm" */
export function formatMs(ms: number): string {
  const m = Math.floor(ms / 60000)
  const sec = Math.floor((ms % 60000) / 1000)
  const r = Math.round(ms % 1000)
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(r).padStart(3, '0')}`
}

type RawSlide = { lyric: string; time?: string | number | null; timeEnd?: string | number | null }

/** API devolve segundos (number); o app usa "MM:SS.mmm". Normaliza p/ o formato do app. */
export function normalizeSlides(slides: ReadonlyArray<RawSlide>): Array<{ lyric: string; time: string; timeEnd: string }> {
  const fmt = (v: string | number | null | undefined): string =>
    typeof v === 'number' ? formatMs(Math.round(v * 1000)) : (v ?? '')
  return slides.map((s) => ({ lyric: s.lyric, time: fmt(s.time), timeEnd: fmt(s.timeEnd) }))
}

const tm = (v: string | null | undefined): string => v || ''
const plainWords = (text: string, changed = false): DiffWord[] =>
  norm(text).split(' ').filter(Boolean).map((w) => ({ text: w, changed }))

const norm = (s: string): string => s.normalize('NFC').replace(/\s+/g, ' ').trim()

/** "MM:SS.mmm" | "MM:SS" | "HH:MM:SS.mmm" → ms; inválido → null. */
export function parseTimeMs(time: string | null | undefined): number | null {
  if (!time) return null
  const m = /^(?:(\d+):)?(\d+):(\d+)(?:[.,](\d{1,3}))?$/.exec(time.trim())
  if (!m) return null
  const h = m[1] ? Number(m[1]) : 0
  const frac = m[4] ? Number(m[4].padEnd(3, '0')) : 0
  return ((h * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + frac
}

function wordDiff(before: string, after: string): DiffWord[] {
  const a = norm(before).split(' ').filter(Boolean)
  const b = norm(after).split(' ').filter(Boolean)
  const lcs = lcsTable(a, b, (x, y) => x === y)
  const used = new Set<number>()
  let i = a.length
  let j = b.length
  while (i > 0 && j > 0) {
    if (a[i - 1] === b[j - 1]) {
      used.add(j - 1)
      i--
      j--
    } else if (lcs[i - 1]![j]! >= lcs[i]![j - 1]!) i--
    else j--
  }
  return b.map((text, idx) => ({ text, changed: !used.has(idx) }))
}

function lcsTable<T>(a: T[], b: T[], eq: (x: T, y: T) => boolean): number[][] {
  const t: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      t[i]![j] = eq(a[i - 1]!, b[j - 1]!) ? t[i - 1]![j - 1]! + 1 : Math.max(t[i - 1]![j]!, t[i]![j - 1]!)
    }
  }
  return t
}

const delta = (before?: string | null, after?: string | null): number => {
  const x = parseTimeMs(before)
  const y = parseTimeMs(after)
  return x != null && y != null ? y - x : 0
}

function pairRow(o: DiffSlide, p: DiffSlide): DiffRow {
  const textChanged = norm(o.lyric) !== norm(p.lyric)
  const timeChanged = (tm(o.time)) !== (tm(p.time))
  return {
    kind: textChanged || timeChanged ? 'changed' : 'same',
    beforeText: o.lyric,
    afterText: p.lyric,
    before: tm(o.time),
    after: tm(p.time),
    deltaMs: delta(o.time, p.time),
    textChanged,
    timeChanged,
    // LCS por palavra só quando o texto mudou: estrofe igual não paga O(n·m).
    words: textChanged ? wordDiff(o.lyric, p.lyric) : plainWords(p.lyric),
  }
}

/** Texto proposto bate com o concatenado do oficial (dividir/mesclar sem perder palavra). */
const joined = (xs: DiffSlide[]): string => norm(xs.map((x) => x.lyric).join(' '))

export function diffSlides(official: DiffSlide[], proposed: DiffSlide[]): DiffRow[] {
  // 1) âncoras: estrofes de texto idêntico, alinhadas por LCS.
  const t = lcsTable(official, proposed, (x, y) => norm(x.lyric) === norm(y.lyric))
  const anchors: Array<[number, number]> = []
  let i = official.length
  let j = proposed.length
  while (i > 0 && j > 0) {
    if (norm(official[i - 1]!.lyric) === norm(proposed[j - 1]!.lyric)) {
      anchors.push([i - 1, j - 1])
      i--
      j--
    } else if (t[i - 1]![j]! >= t[i]![j - 1]!) i--
    else j--
  }
  anchors.reverse()
  anchors.push([official.length, proposed.length]) // sentinela

  const rows: DiffRow[] = []
  let oi = 0
  let pj = 0
  for (const [ai, aj] of anchors) {
    const oGap = official.slice(oi, ai)
    const pGap = proposed.slice(pj, aj)
    rows.push(...gapRows(oGap, pGap))
    if (ai < official.length) rows.push(pairRow(official[ai]!, proposed[aj]!))
    oi = ai + 1
    pj = aj + 1
  }
  return rows
}

function gapRows(o: DiffSlide[], p: DiffSlide[]): DiffRow[] {
  if (o.length === 0 && p.length === 0) return []
  // dividir: 1 oficial → ≥2 propostas com o mesmo texto concatenado
  if (o.length === 1 && p.length >= 2 && joined(o) === joined(p)) {
    return p.map((s) => ({
      kind: 'split' as const,
      beforeText: o[0]!.lyric,
      afterText: s.lyric,
      before: tm(o[0]!.time),
      after: tm(s.time),
      deltaMs: delta(o[0]!.time, s.time),
      textChanged: false,
      timeChanged: (tm(o[0]!.time)) !== (tm(s.time)),
      words: plainWords(s.lyric),
    }))
  }
  // mesclar: ≥2 oficiais → 1 proposta
  if (o.length >= 2 && p.length === 1 && joined(o) === joined(p)) {
    return [
      {
        kind: 'merged',
        beforeText: o.map((x) => x.lyric).join('\n'),
        afterText: p[0]!.lyric,
        before: tm(o[0]!.time),
        after: tm(p[0]!.time),
        deltaMs: delta(o[0]!.time, p[0]!.time),
        textChanged: false,
        timeChanged: (tm(o[0]!.time)) !== (tm(p[0]!.time)),
        words: plainWords(p[0]!.lyric),
      },
    ]
  }
  // demais: pareia por posição; sobra vira added/removed
  const rows: DiffRow[] = []
  const n = Math.max(o.length, p.length)
  for (let k = 0; k < n; k++) {
    const a = o[k]
    const b = p[k]
    if (a && b) rows.push(pairRow(a, b))
    else if (b)
      rows.push({
        kind: 'added', beforeText: '', afterText: b.lyric, before: '', after: tm(b.time), deltaMs: 0,
        textChanged: true, timeChanged: false, words: plainWords(b.lyric, true),
      })
    else
      rows.push({
        kind: 'removed', beforeText: a!.lyric, afterText: '', before: tm(a!.time), after: '', deltaMs: 0,
        textChanged: true, timeChanged: false, words: [],
      })
  }
  return rows
}

/** Resumo p/ o diálogo de envio: estrofes com texto alterado × com tempo ajustado. */
export function countChanged(rows: DiffRow[]): { stanzas: number; timing: number } {
  let stanzas = 0
  let timing = 0
  for (const r of rows) {
    if (r.kind === 'same') continue
    // split/merged têm textChanged=false mas mexem na estrutura: contam como estrofe alterada.
    if (r.textChanged || r.kind === 'split' || r.kind === 'merged') stanzas++
    else if (r.timeChanged) timing++
  }
  return { stanzas, timing }
}

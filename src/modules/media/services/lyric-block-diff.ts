/**
 * Diff da edição da letra em bloco (EDITOR-LETRA-BLOCO, SPEC editor-layouts
 * v1.1.0 §11 D11).
 *
 * Regra: o texto do bloco vira uma lista de frases (`splitLyricText` +
 * `splitVoicePrefix`); cada frase é pareada POSIÇÃO a POSIÇÃO com a frase atual.
 * Pareada e igual → intocada (preserva time/timeEnd/fundo/áudio); pareada e
 * diferente → update; sobra no texto → create no fim; sobra na lista atual →
 * delete. Reordenar = updates posicionais (o tempo fica na posição, não no
 * texto) — decisão documentada, evita adivinhar identidade por similaridade.
 */
import { flattenLyricStanzas, splitLyricText, splitVoicePrefix } from './lyric-split'

export interface BlockCurrentLyric {
  id: number | null
  lyric: string
  auxLyric: string
}

export interface BlockPhrase {
  text: string
  voice: string
}

export type BlockOp =
  | { kind: 'update'; id: number; text: string; voice: string }
  | { kind: 'create'; text: string; voice: string }
  | { kind: 'delete'; id: number }

/** Texto de edição: 1 frase por linha, voz como prefixo, sem linhas em branco. */
export function lyricsToBlockText(current: BlockCurrentLyric[]): string {
  return current
    .map((l) => (l.auxLyric ? `${l.auxLyric} ${l.lyric}` : l.lyric))
    .join('\n')
}

export function parseBlockText(raw: string): BlockPhrase[] {
  return flattenLyricStanzas(splitLyricText(raw)).map((p) => {
    const { voice, text } = splitVoicePrefix(p.text)
    return { text, voice: voice ?? '' }
  })
}

export function diffLyricBlock(current: BlockCurrentLyric[], raw: string): BlockOp[] {
  const next = parseBlockText(raw)
  const ops: BlockOp[] = []
  const paired = Math.min(current.length, next.length)
  for (let i = 0; i < paired; i++) {
    const cur = current[i]!
    const nxt = next[i]!
    if (cur.id == null) continue
    if (cur.lyric !== nxt.text || cur.auxLyric !== nxt.voice) {
      ops.push({ kind: 'update', id: cur.id, text: nxt.text, voice: nxt.voice })
    }
  }
  for (let i = paired; i < next.length; i++) {
    ops.push({ kind: 'create', text: next[i]!.text, voice: next[i]!.voice })
  }
  for (let i = paired; i < current.length; i++) {
    const cur = current[i]!
    if (cur.id != null) ops.push({ kind: 'delete', id: cur.id })
  }
  return ops
}

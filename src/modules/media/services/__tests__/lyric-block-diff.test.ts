import { describe, expect, it } from 'vitest'
import { diffLyricBlock, lyricsToBlockText, parseBlockText } from '../lyric-block-diff'

const cur = [
  { id: 1, lyric: 'A', auxLyric: 'Homens:' },
  { id: 2, lyric: 'B', auxLyric: '' },
  { id: 3, lyric: 'C', auxLyric: '' },
]

describe('lyric-block-diff', () => {
  it('roundtrip: texto gerado da letra atual não gera operações', () => {
    expect(diffLyricBlock(cur, lyricsToBlockText(cur))).toEqual([])
  })

  it('voz vira prefixo no texto e volta como voice no parse', () => {
    expect(lyricsToBlockText(cur)).toBe('Homens: A\nB\nC')
    expect(parseBlockText('Homens: A')).toEqual([{ text: 'A', voice: 'Homens:' }])
  })

  it('update só da posição que mudou', () => {
    expect(diffLyricBlock(cur, 'Homens: A\nB2\nC')).toEqual([{ kind: 'update', id: 2, text: 'B2', voice: '' }])
  })

  it('sobra no texto = create; sobra na lista = delete', () => {
    expect(diffLyricBlock(cur, 'Homens: A\nB\nC\nD')).toEqual([{ kind: 'create', text: 'D', voice: '' }])
    expect(diffLyricBlock(cur, 'Homens: A')).toEqual([
      { kind: 'delete', id: 2 },
      { kind: 'delete', id: 3 },
    ])
  })

  it('reordenar = updates posicionais (tempo fica na posição)', () => {
    expect(diffLyricBlock(cur, 'C\nB\nHomens: A').map((o) => o.kind)).toEqual(['update', 'update'])
  })

  it('linha existente sem id é ignorada (nunca delete/update com id nulo)', () => {
    expect(diffLyricBlock([{ id: null, lyric: 'X', auxLyric: '' }], 'Y')).toEqual([])
    expect(diffLyricBlock([{ id: null, lyric: 'X', auxLyric: '' }], '')).toEqual([])
  })
})

import { describe, expect, it } from 'vitest'
import {
  applyLiveMark,
  applyRemark,
  batchDirtyStanzas,
  type MarkableStanza,
} from '../live-mark-timings'

function stanza(index: number, time = ''): MarkableStanza {
  return { id: index + 1, time, lyric: `estrofe ${index + 1}` }
}

describe('applyLiveMark (acaoSlide prox_grava)', () => {
  it('grava instante atual na estrofe e retorna próximo índice', () => {
    const stanzas = [stanza(0), stanza(1), stanza(2)]
    const next = applyLiveMark(stanzas, 0, 42_000)
    expect(stanzas[0]?.time).toBe('00:42')
    expect(next).toBe(1)
  })

  it('última estrofe: mantém o índice (não sai do grid)', () => {
    const stanzas = [stanza(0), stanza(1)]
    const next = applyLiveMark(stanzas, 1, 90_000)
    expect(stanzas[1]?.time).toBe('01:30')
    expect(next).toBe(1)
  })

  it('não deixa tempos não-monotônicos: marca anterior puxa o seguinte', () => {
    const stanzas = [stanza(0, '00:30'), stanza(1, '00:10'), stanza(2, '00:50')]
    applyLiveMark(stanzas, 1, 0)
    const secs = stanzas.map((s) => s.time)
    expect(secs).toEqual(['00:30', '00:00', '00:50'])
  })

  it('índice inválido não altera nada', () => {
    const stanzas = [stanza(0, '00:10')]
    applyLiveMark(stanzas, 5, 1000)
    expect(stanzas[0]?.time).toBe('00:10')
  })
})

describe('applyRemark (btGravaR: volta ~100ms e regrava)', () => {
  it('volta 100ms e marca a estrofe atual de novo', () => {
    const stanzas = [stanza(0), stanza(1)]
    const { seekSec, next } = applyRemark(stanzas, 1, 65_000)
    expect(seekSec).toBe(64.9)
    expect(stanzas[1]?.time).toBe('01:04')
    expect(next).toBe(1)
  })

  it('clampa o seek em zero', () => {
    const stanzas = [stanza(0)]
    const { seekSec } = applyRemark(stanzas, 0, 50)
    expect(seekSec).toBe(0)
  })
})

describe('batchDirtyStanzas (lote salvo no pause)', () => {
  it('só estrofes marcadas entram no lote, na ordem do grid', () => {
    const stanzas = [stanza(0, '00:10'), stanza(1, '00:20'), stanza(2, '')]
    const dirtyIds = new Set([2])
    const batch = batchDirtyStanzas(stanzas, dirtyIds)
    expect(batch.map((s) => s.id)).toEqual([2])
  })

  it('remove do dirty set após sucesso', () => {
    const dirtyIds = new Set([1, 2])
    const batch = batchDirtyStanzas([stanza(0, 'a'), stanza(1, 'b')], dirtyIds)
    for (const s of batch) dirtyIds.delete(s.id)
    expect(dirtyIds.size).toBe(0)
  })
})

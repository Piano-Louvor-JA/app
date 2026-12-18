// QA t_3a684738 D2: a API aceita e devolve `time`/`timeEnd` NUMÉRICOS (segundos)
// em `applied`; o app (editor, player, projeção) trabalha com "MM:SS.mmm".
// O resolver é o ponto único de entrada do edit aprovado: tem de normalizar.

import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../services/local-edits-store', () => ({ getLocalEdit: () => null }))

import type { MediaTrackRecord } from '../../media/types/media'
import { resolveEditOverride } from '../services/edit-resolver'

const official = {
  id: 31,
  name: 'Oficial',
  durationLabel: '03:00',
  audioUrl: null,
  instrumentalUrl: null,
  coverUrl: null,
  coverPosition: null,
  albums: [],
  categories: [],
  lyrics: [
    { order: 1, lyric: 'a', showSlide: true, time: '00:00.000', instrumentalTime: '00:00.000' },
    { order: 2, lyric: 'b', showSlide: true, time: '00:10.000', instrumentalTime: '00:00.000' },
  ],
} as unknown as MediaTrackRecord

describe('resolveEditOverride — time numérico da API (QA D2)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('converte segundos numéricos para "MM:SS.mmm" (nunca number no slide)', async () => {
    const out = await resolveEditOverride(31, official, async () => ({
      lyrics: JSON.stringify([
        { lyric: 'A nova', time: 0 },
        { lyric: 'B nova', time: 20.5, timeEnd: 30 },
      ]),
      timing: null,
      stale: false,
    }))

    expect(out?.lyrics.map((s) => s.lyric)).toEqual(['A nova', 'B nova'])
    for (const s of out!.lyrics) expect(typeof s.time).toBe('string')
    expect(out!.lyrics[1]!.time).toBe('00:20.500')
    expect(out!.lyrics[1]!.timeEnd).toBe('00:30.000')
  })

  it('time já em string (app) passa intacto', async () => {
    const out = await resolveEditOverride(31, official, async () => ({
      lyrics: JSON.stringify([
        { lyric: 'A', time: '00:00.000' },
        { lyric: 'B', time: '00:21.500' },
      ]),
      timing: null,
      stale: false,
    }))
    expect(out!.lyrics[1]!.time).toBe('00:21.500')
  })

  it('campos explícitos do edit passam intactos; só time numérico é convertido', async () => {
    const out = await resolveEditOverride(31, official, async () => ({
      lyrics: JSON.stringify([
        { lyric: 'A', time: '00:00.000', order: 7, showSlide: false, instrumentalTime: '00:05.000' },
        { lyric: 'B', time: 12 },
      ]),
      timing: null,
      stale: false,
    }))
    expect(out!.lyrics[0]).toEqual({
      lyric: 'A', time: '00:00.000', order: 7, showSlide: false, instrumentalTime: '00:05.000',
    })
    expect(out!.lyrics[1]).toMatchObject({ lyric: 'B', time: '00:12.000' })
  })

  it('QA D1 (Electron real): slide do edit SEM showSlide/order/instrumentalTime vira slide EXIBÍVEL no player', async () => {
    // A API devolve só {lyric,time}. buildMediaSlides filtra por showSlide, então
    // o resolver precisa completar os campos de exibição (senão a correção some).
    const out = await resolveEditOverride(31, official, async () => ({
      lyrics: JSON.stringify([
        { lyric: 'A nova', time: '00:00.000' },
        { lyric: 'B nova', time: '00:10.000' },
      ]),
      timing: null,
      stale: false,
    }))
    const { buildMediaSlides } = await import('../../media/services/media-slides')
    const shown = buildMediaSlides(out!).filter((s) => !s.isCover).map((s) => s.lyric)
    expect(shown).toEqual(['A nova', 'B nova'])
    expect(out!.lyrics.map((s) => s.order)).toEqual([1, 2])
    expect(out!.lyrics.every((s) => typeof s.instrumentalTime === 'string')).toBe(true)
  })

  it('showSlide/order explícitos do edit são respeitados (não sobrescreve)', async () => {
    const out = await resolveEditOverride(31, official, async () => ({
      lyrics: JSON.stringify([
        { lyric: 'A', time: '00:00.000', showSlide: false, order: 9 },
        { lyric: 'B', time: '00:10.000' },
      ]),
      timing: null,
      stale: false,
    }))
    expect(out!.lyrics[0]).toMatchObject({ showSlide: false, order: 9 })
    expect(out!.lyrics[1]).toMatchObject({ showSlide: true, order: 2 })
  })
})

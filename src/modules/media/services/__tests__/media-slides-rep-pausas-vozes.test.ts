import { describe, expect, it } from 'vitest'

/**
 * SPEC v1.0.0 — RF-1 (destaque de repetição alternante), RF-2 (pausas),
 * RF-3 (aux_lyric / vozes). Fonte: feedback Filipe Fujihira, paridade
 * comportamental com Delphi fmMusica.pas:770-787.
 */
import type { MediaTrackRecord } from '../../types/media'

import { buildMediaSlides, buildSlideTimesSec, hasDistinctSlideTimes } from '../media-slides'

const track = (over: Partial<MediaTrackRecord> = {}): MediaTrackRecord =>
  ({
    id: 1,
    name: 'Faixa',
    durationLabel: '3:00',
    audioUrl: null,
    instrumentalUrl: null,
    coverUrl: null,
    coverPosition: null,
    albums: [],
    categories: [],
    lyrics: [],
    ...over,
  }) as never as MediaTrackRecord

const line = (
  order: number,
  lyric: string,
  over: {
    time?: string
    showSlide?: boolean
    auxLyric?: string | null
    imageUrl?: string | null
  } = {},
) => ({
  order,
  lyric,
  showSlide: over.showSlide ?? true,
  time: over.time ?? '00:10',
  instrumentalTime: over.time ?? '00:10',
  imageUrl: over.imageUrl ?? null,
  imagePosition: null,
  isCover: false,
  auxLyric: over.auxLyric ?? null,
})

describe('RF-1 — destaque de repetição (regra alternante Delphi)', () => {
  it('A,A,B,B,B -> [false,true,false,true,false] (toggle a cada match consecutivo)', () => {
    const slides = buildMediaSlides(
      track({
        lyrics: [
          line(1, 'Sou de Jesus'),
          line(2, 'Sou de Jesus'),
          line(3, 'Outra'),
          line(4, 'Outra'),
          line(5, 'Outra'),
        ],
      }),
    )
    // slides[0] é a capa
    expect(slides.slice(1).map((s) => s.isRepeated)).toEqual([false, true, false, true, false])
  })

  it('comparação ignora espaços nas pontas (trim) e capa não participa', () => {
    const slides = buildMediaSlides(
      track({ lyrics: [line(1, 'Refrão'), line(2, '  Refrão  ')] }),
    )
    expect(slides[1]!.isRepeated).toBe(false)
    expect(slides[2]!.isRepeated).toBe(true)
  })

  it('A,B,A -> nada repetido (comparação é só com o anterior imediato)', () => {
    const slides = buildMediaSlides(
      track({ lyrics: [line(1, 'A'), line(2, 'B'), line(3, 'A')] }),
    )
    expect(slides.slice(1).every((s) => s.isRepeated === false)).toBe(true)
  })
})

describe('RF-2 — pausas', () => {
  it('slide vazio + showSlide=true + time > 0 vira pausa (isPause, sem texto)', () => {
    const slides = buildMediaSlides(
      track({
        lyrics: [
          line(1, 'primeira', { time: '00:10' }),
          line(2, '', { time: '00:20' }),
          line(3, 'segunda', { time: '00:30' }),
        ],
      }),
    )
    expect(slides).toHaveLength(4) // capa + 3 (pausa MANTIDA)
    const pause = slides[2]!
    expect(pause.isPause).toBe(true)
    expect(pause.lyric).toBe('')
  })

  it('slide vazio + showSlide=false OU time 00:00:00 continua descartado (ghosts/intro)', () => {
    const slides = buildMediaSlides(
      track({
        lyrics: [
          line(1, 'uma', { time: '00:10' }),
          line(2, '', { time: '00:00:00' }),
          line(3, '', { showSlide: false, time: '00:15' }),
          line(4, 'duas', { time: '00:20' }),
        ],
      }),
    )
    expect(slides).toHaveLength(3) // capa + 2 letras
    expect(slides.every((s) => s.isPause !== true)).toBe(true)
  })

  it('pausa não quebra hasDistinctSlideTimes (times crescentes)', () => {
    const slides = buildMediaSlides(
      track({
        lyrics: [
          line(1, 'uma', { time: '00:10' }),
          line(2, '', { time: '00:20' }),
          line(3, 'duas', { time: '00:30' }),
        ],
      }),
    )
    const times = buildSlideTimesSec(slides, 'audio')
    expect(hasDistinctSlideTimes(times, true)).toBe(true)
  })

  it('pausa não entra na comparação de repetição (texto vazio nunca é "repetido")', () => {
    const slides = buildMediaSlides(
      track({
        lyrics: [
          line(1, 'A', { time: '00:10' }),
          line(2, '', { time: '00:20' }),
          line(3, 'B', { time: '00:30' }),
        ],
      }),
    )
    expect(slides[3]!.isRepeated).toBe(false)
    expect(slides[2]!.isRepeated).toBe(false)
  })
})

describe('RF-3 — auxLyric (vozes HOMENS/MULHERES/TODOS)', () => {
  it('auxLyric atravessa o build de slides (não-nulo preservado, null mantido)', () => {
    const slides = buildMediaSlides(
      track({
        lyrics: [
          line(1, 'Sou de Jesus', { auxLyric: 'HOMENS:' }),
          line(2, 'Sou de Jesus', { auxLyric: null }),
        ],
      }),
    )
    expect(slides[1]!.auxLyric).toBe('HOMENS:')
    expect(slides[2]!.auxLyric).toBeNull()
  })
})

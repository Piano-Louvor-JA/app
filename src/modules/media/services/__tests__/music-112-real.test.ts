import { describe, expect, it } from 'vitest'

/**
 * Repro do reporte do Rafael (05/12/2026): slides de vozes (Homens/Mulheres)
 * da music 112 não renderizaram na projeção contra a API de staging.
 * Fixture = registro REAL de https://api-stg.pianolouvorja.com.br/json_db/music_112
 * (capturado 05/12/2026, 34 lyric rows, 16 com aux_lyric).
 */
import { buildMediaSlides } from '../media-slides'
import record from './fixtures/music_112_stg.json'
import type { MediaTrackRecord } from '../../types/media'

const toSlideRow = (l: Record<string, unknown>) => ({
  order: l.order as number,
  lyric: (l.lyric as string) ?? '',
  showSlide: (l.show_slide as number) === 1,
  time: (l.time as string) ?? '00:00',
  auxLyric: (l.aux_lyric as string | null) ?? null,
  imageUrl: null,
})

const track112 = () =>
  ({
    id: 112,
    name: 'A Minha Esperança',
    durationLabel: '2:44',
    lyrics: (record.lyric as Record<string, unknown>[]).map(toSlideRow),
  }) as unknown as MediaTrackRecord

describe('music 112 real (staging): vozes Homens/Mulheres', () => {
  it('34 rows → slides com auxLyric preservado', () => {
    const slides = buildMediaSlides(track112())
    const withAux = slides.filter((s) => s.auxLyric)
    expect(withAux.length).toBe(16)
    expect(withAux.map((s) => s.auxLyric)).toContain('Homens:')
    expect(withAux.map((s) => s.auxLyric)).toContain('Mulheres:')
  })

  it('slide 3 (Mulheres) mantém o lyric + aux juntos', () => {
    const slides = buildMediaSlides(track112())
    const s3 = slides.find((s) => s.order === 3)
    expect(s3?.auxLyric).toBe('Mulheres:')
    expect(s3?.lyric).toContain('Se a vida apresenta')
  })
})

import { describe, expect, it } from 'vitest'

import {
  LYRIC_TRANSITION_MAX_MS,
  lyricTransitionDuration,
  lyricTransitionMs,
} from '../lyric-transition'

describe('tempo da transição da letra', () => {
  it('limita cada fase ao teto (o lento não passa de 300 ms)', () => {
    expect(lyricTransitionMs('fast')).toBe(150)
    expect(lyricTransitionMs('normal')).toBe(250)
    expect(lyricTransitionMs('slow')).toBe(LYRIC_TRANSITION_MAX_MS)
    expect(lyricTransitionMs(undefined)).toBe(250)
  })

  it('troca inteira (saída + entrada) cabe em 0,6 s em qualquer velocidade', () => {
    for (const speed of ['fast', 'normal', 'slow'] as const) {
      expect(lyricTransitionMs(speed) * 2).toBeLessThanOrEqual(600)
    }
  })

  it('sem transição a duração é 0; com transição, a da velocidade', () => {
    expect(lyricTransitionDuration('none', 'slow')).toBe(0)
    expect(lyricTransitionDuration('fade', 'slow')).toBe(300)
    expect(lyricTransitionDuration('zoom', 'fast')).toBe(150)
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  FUNDOS_TARGET_LUFS,
  loudnessGainFor,
  normalizationGain,
  peekLoudnessGain,
  prefetchLoudness,
  resetLoudnessCache,
} from '../fundos-loudness'

const measure = vi.fn()

beforeEach(() => {
  resetLoudnessCache()
  measure.mockReset()
  ;(window as unknown as { louvorja?: unknown }).louvorja = { fundosLoudness: { measure } }
})
afterEach(() => {
  delete (window as unknown as { louvorja?: unknown }).louvorja
})

describe('normalizationGain', () => {
  it('leva ao alvo: mais alto desce, mais baixo sobe, no alvo fica igual', () => {
    expect(normalizationGain(FUNDOS_TARGET_LUFS)).toBeCloseTo(1)
    expect(normalizationGain(FUNDOS_TARGET_LUFS + 6)).toBeCloseTo(0.501, 3)
    expect(normalizationGain(FUNDOS_TARGET_LUFS - 6)).toBeCloseTo(1.995, 3)
  })

  it('limita a subida em 8 dB e a descida em 15 dB; valor inválido = sem ajuste', () => {
    expect(normalizationGain(-60)).toBeCloseTo(10 ** (8 / 20))
    expect(normalizationGain(0)).toBeCloseTo(10 ** (-15 / 20))
    expect(normalizationGain(Number.NaN)).toBe(1)
  })
})

describe('loudnessGainFor', () => {
  it('mede uma vez, guarda o ganho e deduplica pedidos simultâneos', async () => {
    measure.mockResolvedValue({ ok: true, lufs: -11, peak: -0.3 })
    const path = 'modulos/fundos-musicais/a.mp3'
    expect(peekLoudnessGain(path)).toBeUndefined()
    const [a, b] = await Promise.all([loudnessGainFor(path), loudnessGainFor(path)])
    expect(a).toBeCloseTo(0.501, 3)
    expect(b).toBe(a)
    expect(peekLoudnessGain(path)).toBe(a)
    await loudnessGainFor(path)
    expect(measure).toHaveBeenCalledTimes(1)
  })

  it('falha devolve null e tenta de novo depois (ex.: FFmpeg instalado mais tarde)', async () => {
    measure.mockResolvedValueOnce({ ok: false, reason: 'no-ffmpeg' })
    measure.mockRejectedValueOnce(new Error('ipc'))
    measure.mockResolvedValueOnce({ ok: true, lufs: -17, peak: null })
    const path = 'modulos/fundos-musicais/b.mp3'
    expect(await loudnessGainFor(path)).toBeNull()
    expect(await loudnessGainFor(path)).toBeNull()
    expect(await loudnessGainFor(path)).toBeCloseTo(1)
    expect(measure).toHaveBeenCalledTimes(3)
  })

  it('fora do desktop não mede', async () => {
    delete (window as unknown as { louvorja?: unknown }).louvorja
    expect(await loudnessGainFor('modulos/fundos-musicais/c.mp3')).toBeNull()
  })

  it('prefetch pede a medição de todos', async () => {
    measure.mockResolvedValue({ ok: true, lufs: -20, peak: null })
    prefetchLoudness(['modulos/fundos-musicais/x.mp3', 'modulos/fundos-musicais/y.mp3'])
    await vi.waitFor(() => expect(peekLoudnessGain('modulos/fundos-musicais/y.mp3')).toBeDefined())
    expect(measure).toHaveBeenCalledTimes(2)
  })
})

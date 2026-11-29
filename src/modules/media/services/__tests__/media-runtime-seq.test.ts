// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  MEDIA_RUNTIME_CHANNEL,
  normalizeMediaRuntime,
  publishMediaRuntime,
  shouldApplyMediaRuntime,
} from '../media-runtime'
import { DEFAULT_MEDIA_PROJECTION } from '../../types/media'

describe('media-runtime monotonic seq (fix bounce)', () => {
  it('publishMediaRuntime atribui seq monotônico crescente via BroadcastChannel real', async () => {
    const received: number[] = []
    const receiver = new BroadcastChannel(MEDIA_RUNTIME_CHANNEL)
    receiver.onmessage = (e) => {
      const n = normalizeMediaRuntime(e.data)
      if (typeof n.seq === 'number') received.push(n.seq)
    }

    publishMediaRuntime({ ...DEFAULT_MEDIA_PROJECTION, active: true, slideIndex: 1, lyric: 'A' })
    publishMediaRuntime({ ...DEFAULT_MEDIA_PROJECTION, active: true, slideIndex: 2, lyric: 'B' })

    await new Promise((r) => setTimeout(r, 20))
    receiver.close()

    expect(received.length).toBe(2)
    expect(received[1]).toBeGreaterThan(received[0])
  })

  it('shouldApplyMediaRuntime descarta snapshots antigos ou duplicados (seq <= current.seq)', () => {
    const s2 = normalizeMediaRuntime({ ...DEFAULT_MEDIA_PROJECTION, active: true, slideIndex: 2, seq: 10 })
    const s1Late = normalizeMediaRuntime({ ...DEFAULT_MEDIA_PROJECTION, active: true, slideIndex: 1, seq: 9 })
    const s2Dup = normalizeMediaRuntime({ ...DEFAULT_MEDIA_PROJECTION, active: true, slideIndex: 2, seq: 10 })
    const s3 = normalizeMediaRuntime({ ...DEFAULT_MEDIA_PROJECTION, active: true, slideIndex: 3, seq: 11 })

    expect(shouldApplyMediaRuntime(s2, s1Late)).toBe(false)
    expect(shouldApplyMediaRuntime(s2, s2Dup)).toBe(false)
    expect(shouldApplyMediaRuntime(s2, s3)).toBe(true)
  })

  it('shouldApplyMediaRuntime aceita payloads legados sem seq para compatibilidade', () => {
    const current = normalizeMediaRuntime({ ...DEFAULT_MEDIA_PROJECTION, active: true, slideIndex: 2, seq: 10 })
    const legacy = normalizeMediaRuntime({ ...DEFAULT_MEDIA_PROJECTION, active: true, slideIndex: 3 })
    expect(shouldApplyMediaRuntime(current, legacy)).toBe(true)
  })
})

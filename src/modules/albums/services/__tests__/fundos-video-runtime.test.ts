import { describe, expect, it } from 'vitest'

import {
  fundosVideoCycle,
  fundosVideoRuntimeSignature,
  normalizeFundosVideoRuntime,
} from '../fundos-video-runtime'
import { fundoVideoTitle, FUNDOS_VIDEO_DEFAULTS } from '../fundos-video-manifest'

describe('fundos-video runtime e manifesto', () => {
  it('normaliza o estado salvo', () => {
    expect(normalizeFundosVideoRuntime(null)).toEqual({
      active: false,
      relativePath: null,
      ownsLayer: false,
      playlist: null,
      order: 'sequential',
      seed: 0,
    })
    expect(normalizeFundosVideoRuntime({ active: true, relativePath: '  ' })).toMatchObject({ active: false })
    expect(normalizeFundosVideoRuntime({ active: true, relativePath: ' a.mp4 ', ownsLayer: true })).toEqual({
      active: true,
      relativePath: 'a.mp4',
      ownsLayer: true,
      playlist: null,
      order: 'sequential',
      seed: 0,
    })
    // Fila com um só vídeo vira loop.
    expect(normalizeFundosVideoRuntime({ active: true, relativePath: 'a', playlist: ['a', 3] }).playlist).toBeNull()
  })

  it('sequencial: segue a lista a partir do vídeo escolhido, volta ao início', () => {
    const runtime = normalizeFundosVideoRuntime({
      active: true, relativePath: 'c', playlist: ['a', 'b', 'c', 'd'], order: 'sequential', seed: 1,
    })
    expect(fundosVideoCycle(runtime, 0)).toEqual(['c', 'd', 'a', 'b'])
    expect(fundosVideoCycle(runtime, 1)).toEqual(['c', 'd', 'a', 'b'])
  })

  it('aleatório: começa pelo escolhido, sorteio igual em todas as telas e sem repetir na virada', () => {
    const base = { active: true, relativePath: 'b', playlist: ['a', 'b', 'c', 'd', 'e'], order: 'shuffle' }
    const runtime = normalizeFundosVideoRuntime({ ...base, seed: 42 })
    const first = fundosVideoCycle(runtime, 0)
    expect(first[0]).toBe('b')
    expect([...first].sort()).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(fundosVideoCycle(normalizeFundosVideoRuntime({ ...base, seed: 42 }), 0)).toEqual(first)
    for (let cycle = 1; cycle < 20; cycle += 1) {
      const previous = fundosVideoCycle(runtime, cycle - 1)
      const next = fundosVideoCycle(runtime, cycle)
      expect([...next].sort()).toEqual(['a', 'b', 'c', 'd', 'e'])
      expect(next[0]).not.toBe(previous[previous.length - 1])
    }
  })

  it('assinatura muda só quando a projeção precisa recomeçar', () => {
    const a = normalizeFundosVideoRuntime({ active: true, relativePath: 'x', seed: 1 })
    expect(fundosVideoRuntimeSignature(a)).toBe(fundosVideoRuntimeSignature({ ...a, ownsLayer: true }))
    expect(fundosVideoRuntimeSignature(a)).not.toBe(fundosVideoRuntimeSignature({ ...a, seed: 2 }))
    expect(fundosVideoRuntimeSignature({ ...a, active: false })).toBe('')
  })

  it('7 padrões em modulos/fundos-musicais/sistemas e títulos legíveis', () => {
    expect(FUNDOS_VIDEO_DEFAULTS).toHaveLength(7)
    for (const video of FUNDOS_VIDEO_DEFAULTS) {
      expect(video.remotePath).toBe(`modulos/fundos-musicais/sistemas/${video.fileName}`)
      expect(video.fileName).toMatch(/^\d{2}-[a-z-]+\.mp4$/)
    }
    expect(fundoVideoTitle('meu_fundo-azul.mp4')).toBe('Meu fundo azul')
    expect(fundoVideoTitle('.mp4')).toBe('.mp4')
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ bridge: null as unknown }))
vi.mock('@shared/services/desktop-bridge', () => ({ getDesktopBridge: () => mocks.bridge }))

import type { LiturgyItem } from '../../types/liturgy'
import { _resetVideoPrepare, collectVideoPaths, prepareLiturgyVideos } from '../video-prepare'

const item = (over: Partial<LiturgyItem>) => ({ id: 'x', type: 'video', name: 'n', ...over }) as LiturgyItem

describe('video-prepare', () => {
  afterEach(async () => {
    await _resetVideoPrepare()
    mocks.bridge = null
  })

  it('coleta só vídeos locais, sem repetir e sem áudio', () => {
    expect(
      collectVideoPaths([
        item({ filePath: ' /v/a.mp4 ' }),
        item({ filePath: '/v/a.mp4' }),
        item({ filePath: '/v/musica.mp3' }),
        item({ type: 'audio', filePath: '/v/b.mp4' }),
        item({ filePath: '' }),
        item({ type: 'images', filePaths: ['/v/c.jpg'] }),
      ]),
    ).toEqual(['/v/a.mp4'])
  })

  it('pede a conversão um por vez e não repete o mesmo arquivo', async () => {
    const order: string[] = []
    let release!: () => void
    const prepareVideo = vi.fn((path: string) => {
      order.push(`start ${path}`)
      return new Promise<{ converted: boolean }>((resolve) => {
        release = () => {
          order.push(`end ${path}`)
          resolve({ converted: true })
        }
      })
    })
    mocks.bridge = { media: { prepareVideo } }

    prepareLiturgyVideos([item({ filePath: '/v/a.mp4' }), item({ filePath: '/v/b.avi' })])
    prepareLiturgyVideos([item({ filePath: '/v/a.mp4' })])
    await vi.waitFor(() => expect(prepareVideo).toHaveBeenCalledTimes(1))
    release()
    await vi.waitFor(() => expect(prepareVideo).toHaveBeenCalledTimes(2))
    release()
    await _resetVideoPrepare()
    expect(order).toEqual(['start /v/a.mp4', 'end /v/a.mp4', 'start /v/b.avi', 'end /v/b.avi'])
  })

  it('falha numa conversão não trava a fila', async () => {
    const prepareVideo = vi.fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ converted: true })
    mocks.bridge = { media: { prepareVideo } }
    prepareLiturgyVideos([item({ filePath: '/v/a.mp4' }), item({ filePath: '/v/b.mp4' })])
    await vi.waitFor(() => expect(prepareVideo).toHaveBeenCalledTimes(2))
  })

  it('fora do desktop (sem bridge) não faz nada', () => {
    expect(() => prepareLiturgyVideos([item({ filePath: '/v/a.mp4' })])).not.toThrow()
  })
})

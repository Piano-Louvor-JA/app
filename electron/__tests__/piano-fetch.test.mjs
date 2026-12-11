// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  net: { fetch: vi.fn() },
}))

import {
  appClientVersion,
  desktopClientPlatform,
  pianoNetFetch,
  withPianoClientHeaders,
} from '../piano-fetch.mjs'
import { PARTNER_KEY_HEADER } from '../partner-key.mjs'

const STG = 'plj_stgkeyxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'
const PIANO_URL = 'https://api-stg.pianolouvorja.com.br/file/covers/a.png'
const CDN_URL = 'https://cdn.example/file/a.png'

describe('electron/piano-fetch', () => {
  it('mapeia process.platform para X-Client-Platform', () => {
    expect(desktopClientPlatform('win32')).toBe('desktop-windows')
    expect(desktopClientPlatform('darwin')).toBe('desktop-mac')
    expect(desktopClientPlatform('linux')).toBe('desktop-linux')
  })

  it('lê a versão do package.json', () => {
    expect(appClientVersion()).toMatch(/^\d+\.\d+\.\d+/)
  })

  it('injeta partner + client headers só em host Piano', () => {
    const piano = withPianoClientHeaders(
      PIANO_URL,
      { headers: { Accept: '*/*' } },
      {
        env: { VITE_PARTNER_KEY_STG: STG },
        platform: 'desktop-linux',
        version: '1.38.1',
        partnerKey: STG,
      },
    )
    expect(piano.headers).toMatchObject({
      Accept: '*/*',
      'X-Client-Platform': 'desktop-linux',
      'X-Client-Version': '1.38.1',
      [PARTNER_KEY_HEADER]: STG,
    })

    const cdn = withPianoClientHeaders(
      CDN_URL,
      { headers: { Accept: '*/*' } },
      { partnerKey: STG, version: '1.38.1', platform: 'desktop-linux' },
    )
    expect(cdn.headers).toEqual({ Accept: '*/*' })
  })

  it('não sobrescreve headers já presentes', () => {
    const init = withPianoClientHeaders(
      PIANO_URL,
      {
        headers: {
          'X-Client-Platform': 'custom',
          'X-Client-Version': '9.9.9',
          [PARTNER_KEY_HEADER]: 'plj_alreadyxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
        },
      },
      { partnerKey: STG, version: '1.38.1', platform: 'desktop-linux' },
    )
    expect(init.headers).toMatchObject({
      'X-Client-Platform': 'custom',
      'X-Client-Version': '9.9.9',
      [PARTNER_KEY_HEADER]: 'plj_alreadyxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    })
  })

  it('pianoNetFetch encaminha init com headers Piano', async () => {
    const fetchImpl = vi.fn(async () => new Response('ok'))
    await pianoNetFetch(
      PIANO_URL,
      { method: 'GET' },
      {
        fetchImpl,
        partnerKey: STG,
        platform: 'desktop-linux',
        version: '1.38.1',
      },
    )
    expect(fetchImpl).toHaveBeenCalledWith(
      PIANO_URL,
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          [PARTNER_KEY_HEADER]: STG,
          'X-Client-Platform': 'desktop-linux',
          'X-Client-Version': '1.38.1',
        }),
      }),
    )
  })
})

// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { cacheGet, cacheSet, purgeLegacySessionCache } from '../workspace-cache'

describe('workspace-cache (IndexedDB)', () => {
  beforeEach(() => {
    sessionStorage.clear()
  })

  it('cacheSet grava e cacheGet lê a mesma key', async () => {
    await cacheSet('db:pt_musics', { musics: [1, 2, 3] })
    const v = await cacheGet<{ musics: number[] }>('db:pt_musics')
    expect(v).toEqual({ musics: [1, 2, 3] })
  })

  it('cacheGet retorna null para key ausente', async () => {
    expect(await cacheGet('db:inexistente')).toBeNull()
  })

  it('purgeLegacySessionCache remove apenas keys com o prefixo', async () => {
    sessionStorage.setItem('db:pt_musics', 'x'.repeat(10))
    sessionStorage.setItem('db:pt_hymnal', 'y')
    sessionStorage.setItem('user_data', 'fica')
    const removed = await purgeLegacySessionCache('db:')
    expect(removed).toBe(2)
    expect(sessionStorage.getItem('user_data')).toBe('fica')
    expect(sessionStorage.getItem('db:pt_musics')).toBeNull()
  })

  it('purge com sessionStorage vazio retorna 0', async () => {
    expect(await purgeLegacySessionCache('db:')).toBe(0)
  })
})

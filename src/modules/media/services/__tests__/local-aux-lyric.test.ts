// @vitest-environment jsdom
// SPEC-vozes-editor-preview-wysiwyg-v1.0.0 (T5 / CA-5): caminho local sem auth —
// criar e salvar estrofe com voz persiste aux_lyric no store local e recarrega.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createLocalCollection,
  createLocalLyric,
  createLocalMusic,
  getLocalMusic,
  updateLocalLyric,
  loadLocalDb,
} from '../local-custom-store'
import { updateCustomLyric } from '../custom-catalog'

vi.mock('../auth-client', () => ({
  getAuthSession: vi.fn(() => null),
}))

beforeEach(() => {
  localStorage.clear()
  loadLocalDb()
})

describe('SPEC vozes T5 — persistência local de aux_lyric (sem auth)', () => {
  it('createLocalLyric grava aux_lyric e updateLocalLyric altera a voz', () => {
    const coll = createLocalCollection('Vozes Locais')
    const music = createLocalMusic(coll.id, { name: 'Hino local' })
    const lyric = createLocalLyric(music.id, { lyric: 'Verso', aux_lyric: 'Homens:' })

    const reloaded = getLocalMusic(music.id)
    expect(reloaded?.lyrics[0]?.aux_lyric).toBe('Homens:')

    expect(updateLocalLyric(lyric.id, { aux_lyric: 'Coro:' })).toBe(true)
    expect(getLocalMusic(music.id)?.lyrics[0]?.aux_lyric).toBe('Coro:')
  })

  it('updateCustomLyric com id local roteia para o store local (aux_lyric preservado)', async () => {
    const coll = createLocalCollection('Roteamento Local')
    const music = createLocalMusic(coll.id, { name: 'Hino roteado' })
    const lyric = createLocalLyric(music.id, { lyric: 'Verso', aux_lyric: '' })

    const ok = await updateCustomLyric(lyric.id, {
      lyric: 'Verso editado',
      aux_lyric: 'Mulheres:',
    })
    expect(ok).toBe(true)
    expect(getLocalMusic(music.id)?.lyrics[0]?.aux_lyric).toBe('Mulheres:')
    expect(getLocalMusic(music.id)?.lyrics[0]?.lyric).toBe('Verso editado')
  })
})

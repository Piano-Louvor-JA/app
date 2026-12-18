// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Cobertura de open-music-player.ts — validação de musicId, repasse do
 * project sem resolver e maximize no sucesso.
 */

const openMock = vi.fn()
const maximizeMock = vi.fn()
const routerPushMock = vi.fn(async () => {})

vi.mock('../../stores/useMediaStore', () => ({
  useMediaStore: () => ({
    open: (...a: unknown[]) => openMock(...(a as [])),
    maximize: () => maximizeMock(),
  }),
}))

vi.mock('@/router', () => ({
  default: {
    push: (...a: unknown[]) => routerPushMock(...(a as [])),
    currentRoute: { value: { name: 'albums' } },
  },
}))

import { openMusicPlayer } from '../open-music-player'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('openMusicPlayer', () => {
  it('musicId inválido (0, NaN) -> trackMissing sem tocar no store', async () => {
    expect(await openMusicPlayer({ musicId: 0, mode: 'audio' })).toMatchObject({
      ok: false,
      messageKey: 'media.messages.trackMissing',
    })
    expect(await openMusicPlayer({ musicId: Number.NaN, mode: 'audio' })).toMatchObject({
      ok: false,
    })
    expect(openMock).not.toHaveBeenCalled()
  })

  it('musicId local negativo abre o player', async () => {
    openMock.mockResolvedValue({ ok: true })
    const result = await openMusicPlayer({ musicId: -3, mode: 'audio' })
    expect(openMock).toHaveBeenCalledWith(expect.objectContaining({ musicId: -3 }))
    expect(result.ok).toBe(true)
  })

  it('ok: repassa project/albumId, maximiza e retorna resultado', async () => {
    openMock.mockResolvedValue({ ok: true, warningKey: 'media.messages.w' })
    const r = await openMusicPlayer({
      musicId: 5,
      mode: 'instrumental',
      albumId: 3,
      project: true,
    })
    expect(openMock).toHaveBeenCalledWith({
      musicId: 5,
      mode: 'instrumental',
      albumId: 3,
      minimized: false,
      project: true,
    })
    expect(maximizeMock).toHaveBeenCalled()
    expect(routerPushMock).toHaveBeenCalledWith({ name: 'media' })
    expect(r).toEqual({ ok: true, warningKey: 'media.messages.w' })
  })

  // UX 13/12 — bug original do "player maximizado quebrado": maximize() esconde
  // o MediaChrome e a UI maximizada vive na rota media; sem navegar, a música
  // tocava sem UI em canto nenhum. O contrato maximizado agora navega (mesmo
  // padrão do onExpand do MediaChrome).
  it('floating: true -> abre minimized, NÃO maximiza e NÃO navega (chrome flutuante fica na tela atual)', async () => {
    openMock.mockResolvedValue({ ok: true })
    const r = await openMusicPlayer({ musicId: 7, mode: 'audio', floating: true })
    expect(openMock).toHaveBeenCalledWith(
      expect.objectContaining({ musicId: 7, minimized: true }),
    )
    expect(maximizeMock).not.toHaveBeenCalled()
    expect(routerPushMock).not.toHaveBeenCalled()
    expect(r.ok).toBe(true)
  })

  it('project undefined repassa undefined (opt-out do store resolve); albumId ausente -> null', async () => {
    openMock.mockResolvedValue({ ok: true })
    await openMusicPlayer({ musicId: 5, mode: 'no_audio' })
    expect(openMock).toHaveBeenCalledWith({
      musicId: 5,
      mode: 'no_audio',
      albumId: null,
      minimized: false,
      project: undefined,
    })
  })

  it('store falha: retorna erro SEM maximizar', async () => {
    openMock.mockResolvedValue({ ok: false, messageKey: 'media.messages.trackMissing' })
    const r = await openMusicPlayer({ musicId: 5, mode: 'audio' })
    expect(r.ok).toBe(false)
    expect(maximizeMock).not.toHaveBeenCalled()
  })

  // app#comunidade: player flutuante — sessão minimizada, SEM maximize,
  // para o MediaChrome (flutuante global) aparecer sobre a Comunidade.
  it('floating: true -> abre minimized e NÃO maximiza (chrome visível)', async () => {
    openMock.mockResolvedValue({ ok: true })
    const r = await openMusicPlayer({ musicId: 7, mode: 'audio', floating: true })
    expect(openMock).toHaveBeenCalledWith(
      expect.objectContaining({ musicId: 7, minimized: true }),
    )
    expect(maximizeMock).not.toHaveBeenCalled()
    expect(r.ok).toBe(true)
  })

  it('floating padrão (undefined) mantém contrato maximizado dos Álbuns', async () => {
    openMock.mockResolvedValue({ ok: true })
    await openMusicPlayer({ musicId: 7, mode: 'audio' })
    expect(openMock).toHaveBeenCalledWith(
      expect.objectContaining({ musicId: 7, minimized: false }),
    )
    expect(maximizeMock).toHaveBeenCalled()
  })
})

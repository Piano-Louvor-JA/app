import { describe, expect, it, vi } from 'vitest'
import { createFundosHandlers, isFundosAction, type FundosHandlersDeps } from '../renderer/fundos-handlers'

function player(overrides: Record<string, unknown> = {}) {
  return {
    playingKey: null as string | null,
    playingTitle: '',
    playing: false,
    playlistScope: null,
    playlistShuffled: false,
    loopKey: null,
    currentTime: 0,
    duration: 0,
    volumePercent: 85,
    muted: false,
    lastError: '',
    stop: vi.fn(),
    togglePause: vi.fn(async () => {}),
    toggleTrack: vi.fn(async () => {}),
    playAll: vi.fn(async () => true),
    toggleLoop: vi.fn(),
    onSeekInput: vi.fn(),
    onSeekCommit: vi.fn(),
    setVolumePercent: vi.fn(),
    toggleMute: vi.fn(),
    ...overrides,
  }
}

function setup(p = player(), extra: Partial<FundosHandlersDeps> = {}) {
  const handlers = createFundosHandlers({
    player: p as FundosHandlersDeps['player'],
    listFiles: vi.fn(async () => ({ systemFiles: ['03-apelo.mp3', '01-eu-me-rendo.mp3'], userFiles: ['b.mp3', 'a.mp3'] })),
    loadLabels: vi.fn(async () => ({ 'a.mp3': 'Meu fundo' })),
    loadOrder: vi.fn(async () => ({ systemOrder: ['03-apelo.mp3'], userOrder: ['a.mp3'] })),
    ...extra,
  })
  return { handlers, p }
}

describe('fundos musicais pelo remoto', () => {
  it('reconhece as ações', () => {
    expect(isFundosAction('fundos.toggle')).toBe(true)
    expect(isFundosAction('timer.start')).toBe(false)
  })

  it('sem desktop não publica estado', async () => {
    const { handlers } = setup(player(), { listFiles: vi.fn(async () => null) })
    expect(await handlers.refresh()).toBe(false)
    expect(handlers.snapshot()).toBeUndefined()
  })

  it('lista só os padrões baixados e os do usuário, na ordem salva e com os nomes do desktop', async () => {
    const { handlers } = setup(player({ playingKey: 'user:a.mp3', playing: true, currentTime: 12.5, duration: 60 }))
    await handlers.refresh()
    const snap = handlers.snapshot()!
    expect(snap.system.map((item) => item.id)).toEqual(['system:03-apelo.mp3', 'system:01-eu-me-rendo.mp3'])
    expect(snap.system[0]!.title).toBe('Apelo')
    expect(snap.user).toEqual([{ id: 'user:a.mp3', title: 'Meu fundo' }, { id: 'user:b.mp3', title: expect.any(String) }])
    expect(snap.pendingDefaults).toBe(13)
    expect(snap).toMatchObject({ activeId: 'user:a.mp3', playing: true, positionMs: 12500, durationMs: 60000, volume: 85 })
    expect(handlers.isPlaying()).toBe(true)
  })

  it('tocar, tocar todos, pausar, parar, repetir e volume chegam ao player', async () => {
    const p = player({ playingKey: 'system:03-apelo.mp3', duration: 30 })
    const { handlers } = setup(p)
    await handlers.refresh()
    expect(await handlers.execute('fundos.toggle', { targetId: 'system:03-apelo.mp3' })).toBe(true)
    expect(p.toggleTrack).toHaveBeenCalledWith({ scope: 'system', fileName: '03-apelo.mp3', title: 'Apelo' })
    expect(await handlers.execute('fundos.toggle', { targetId: 'system:nao.mp3' })).toBe(false)
    expect(await handlers.execute('fundos.playAll', { mode: 'user', enabled: true })).toBe(true)
    expect(p.playAll).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ fileName: 'a.mp3' })]), 'user', true)
    expect(await handlers.execute('fundos.playAll', { mode: 'outro' })).toBe(false)
    expect(await handlers.execute('fundos.pause', {})).toBe(true)
    expect(p.togglePause).toHaveBeenCalled()
    expect(await handlers.execute('fundos.seek', { positionMs: 90000 })).toBe(true)
    expect(p.onSeekCommit).toHaveBeenCalledWith(30)
    expect(await handlers.execute('fundos.seek', { positionMs: -1 })).toBe(false)
    expect(await handlers.execute('fundos.setVolume', { value: 40 })).toBe(true)
    expect(p.setVolumePercent).toHaveBeenCalledWith(40)
    expect(await handlers.execute('fundos.setVolume', { value: 140 })).toBe(false)
    expect(await handlers.execute('fundos.toggleMute', {})).toBe(true)
    expect(await handlers.execute('fundos.toggleLoop', { targetId: 'user:b.mp3' })).toBe(true)
    expect(p.toggleLoop).toHaveBeenCalledWith('user', 'b.mp3')
    expect(await handlers.execute('fundos.stop', {})).toBe(true)
    expect(p.stop).toHaveBeenCalled()
    expect(await handlers.execute('fundos.refresh', {})).toBe(true)
    expect(await handlers.execute('fundos.outra', {})).toBe(false)
  })

  it('sem nada tocando, pausar e buscar posição são recusados', async () => {
    const { handlers } = setup()
    await handlers.refresh()
    expect(await handlers.execute('fundos.pause', {})).toBe(false)
    expect(await handlers.execute('fundos.seek', { positionMs: 1000 })).toBe(false)
  })

  it('a chave de estado ignora o progresso', async () => {
    const p = player({ playingKey: 'system:03-apelo.mp3', playing: true })
    const { handlers } = setup(p)
    await handlers.refresh()
    const before = handlers.stateKey()
    p.currentTime = 20
    expect(handlers.stateKey()).toBe(before)
    p.playing = false
    expect(handlers.stateKey()).not.toBe(before)
  })

  it('baixa os padrões que faltam um por vez: o atual baixando e os outros na fila', async () => {
    const files = { systemFiles: ['03-apelo.mp3'], userFiles: [] as string[] }
    const releases: Array<() => void> = []
    const download = vi.fn((_remote: string, fileName: string) => new Promise<{ ok: boolean }>((resolve) => {
      releases.push(() => { files.systemFiles.push(fileName); resolve({ ok: true }) })
    }))
    const ensureLabel = vi.fn(async () => {})
    const { handlers } = setup(player(), {
      listFiles: vi.fn(async () => ({ systemFiles: [...files.systemFiles], userFiles: [] })),
      loadOrder: vi.fn(async () => null),
      download,
      ensureLabel,
    })
    await handlers.refresh()
    expect(handlers.snapshot()!.pending).toHaveLength(14)
    expect(handlers.snapshot()!.canDownload).toBe(true)

    expect(await handlers.execute('fundos.download', { targetId: 'system:01-eu-me-rendo.mp3' })).toBe(true)
    expect(await handlers.execute('fundos.download', { targetId: 'system:02-apelo-2.mp3' })).toBe(true)
    expect(await handlers.execute('fundos.download', { targetId: 'system:02-apelo-2.mp3' })).toBe(false)
    expect(await handlers.execute('fundos.download', { targetId: 'system:03-apelo.mp3' })).toBe(false)
    expect(await handlers.execute('fundos.download', { targetId: 'user:a.mp3' })).toBe(false)
    const status = () => Object.fromEntries(handlers.snapshot()!.pending.map((item) => [item.id, item.status]))
    expect(status()['system:01-eu-me-rendo.mp3']).toBe('downloading')
    expect(status()['system:02-apelo-2.mp3']).toBe('queued')
    expect(download).toHaveBeenCalledTimes(1)

    releases.shift()!()
    await vi.waitFor(() => expect(download).toHaveBeenCalledTimes(2))
    expect(ensureLabel).toHaveBeenCalledWith('01-eu-me-rendo.mp3', 'Eu Me Rendo')
    expect(handlers.snapshot()!.system.map((item) => item.id)).toContain('system:01-eu-me-rendo.mp3')
    expect(status()['system:02-apelo-2.mp3']).toBe('downloading')

    expect(await handlers.execute('fundos.downloadAll', {})).toBe(true)
    expect(Object.values(status()).filter((value) => value === 'queued')).toHaveLength(12)
    expect(await handlers.execute('fundos.cancelDownloads', {})).toBe(true)
    expect(Object.values(status()).filter((value) => value === 'queued')).toHaveLength(0)
    releases.shift()!()
    await vi.waitFor(() => expect(handlers.snapshot()!.pending).toHaveLength(12))
    expect(download).toHaveBeenCalledTimes(2)
  })

  it('falha no download aparece no estado; sem desktop o baixar é recusado', async () => {
    const { handlers } = setup(player(), { download: vi.fn(async () => ({ ok: false, reason: 'http_404' })) })
    await handlers.refresh()
    expect(await handlers.execute('fundos.download', { targetId: 'system:02-apelo-2.mp3' })).toBe(true)
    await vi.waitFor(() => expect(handlers.snapshot()!.downloadError).toBe('Falha ao baixar Apelo 2 (http_404)'))

    const { handlers: old } = setup()
    await old.refresh()
    expect(old.snapshot()!.canDownload).toBe(false)
    expect(await old.execute('fundos.download', { targetId: 'system:02-apelo-2.mp3' })).toBe(false)
    expect(await old.execute('fundos.downloadAll', {})).toBe(false)
  })
})

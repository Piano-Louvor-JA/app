import { describe, expect, it, vi } from 'vitest'
import { createFundosDownloadQueue, type FundoDownloadItem } from '../useFundosMusicaisDownloads'

type Result = { ok: boolean; fileName?: string; reason?: string }

function item(n: number): FundoDownloadItem {
  return { fileName: `0${n}.mp3`, remotePath: `modulos/fundos-musicais/0${n}.mp3`, title: `Fundo ${n}` }
}

/** API falsa: cada download fica pendente até o teste resolver. */
function fakeApi() {
  const pending = new Map<string, (r: Result) => void>()
  let emit: ((p: { fileName: string; received: number; total: number }) => void) | null = null
  const api = {
    downloadSystem: vi.fn((_path: string, fileName: string) =>
      new Promise<Result>((resolve) => pending.set(fileName, resolve)),
    ),
    cancelDownload: vi.fn(async (fileName: string, mode: 'pause' | 'stop') => {
      pending.get(fileName)?.({ ok: false, reason: mode === 'pause' ? 'paused' : 'cancelled' })
      pending.delete(fileName)
      return { ok: true }
    }),
    onDownloadProgress: vi.fn((cb: typeof emit) => {
      emit = cb
      return () => {}
    }),
  }
  const finish = async (fileName: string, result: Result = { ok: true, fileName }) => {
    pending.get(fileName)?.(result)
    pending.delete(fileName)
    await vi.waitFor(() => undefined)
    await new Promise((r) => setTimeout(r, 0))
  }
  return { api, finish, progress: (p: { fileName: string; received: number; total: number }) => emit?.(p) }
}

describe('createFundosDownloadQueue', () => {
  it('baixa um por vez: o atual fica "baixando" e os demais "na fila"', async () => {
    const { api, finish } = fakeApi()
    const onItemDone = vi.fn()
    const q = createFundosDownloadQueue(() => api, { onItemDone })
    q.enqueue([item(1), item(2), item(3)])

    expect(api.downloadSystem).toHaveBeenCalledTimes(1)
    expect(q.statusOf('01.mp3')).toBe('downloading')
    expect(q.statusOf('02.mp3')).toBe('queued')
    expect(q.statusOf('03.mp3')).toBe('queued')

    await finish('01.mp3')
    expect(onItemDone).toHaveBeenCalledWith(item(1))
    expect(q.completedVersion.value).toBe(1)
    expect(q.statusOf('01.mp3')).toBe('idle')
    expect(q.statusOf('02.mp3')).toBe('downloading')

    await finish('02.mp3')
    await finish('03.mp3')
    expect(q.active.value).toBe(false)
    expect(api.downloadSystem).toHaveBeenCalledTimes(3)
  })

  it('mostra o percentual real a partir dos eventos de progresso', () => {
    const { api, progress } = fakeApi()
    const q = createFundosDownloadQueue(() => api)
    q.enqueue([item(1)])
    progress({ fileName: '01.mp3', received: 25, total: 100 })
    expect(q.percentOf('01.mp3')).toBe(25)
    progress({ fileName: '01.mp3', received: 10, total: 0 })
    expect(q.percentOf('01.mp3')).toBeNull()
  })

  it('pausar mantém o atual e a fila; continuar retoma o mesmo arquivo', async () => {
    const { api, finish } = fakeApi()
    const q = createFundosDownloadQueue(() => api)
    q.enqueue([item(1), item(2)])
    await q.pause()
    await new Promise((r) => setTimeout(r, 0))

    expect(api.cancelDownload).toHaveBeenCalledWith('01.mp3', 'pause')
    expect(q.statusOf('01.mp3')).toBe('paused')
    expect(q.statusOf('02.mp3')).toBe('queued')
    expect(api.downloadSystem).toHaveBeenCalledTimes(1)

    q.resume()
    expect(api.downloadSystem).toHaveBeenCalledTimes(2)
    expect(api.downloadSystem.mock.calls[1]![1]).toBe('01.mp3')
    expect(q.statusOf('01.mp3')).toBe('downloading')
    await finish('01.mp3')
    expect(q.statusOf('02.mp3')).toBe('downloading')
  })

  it('parar cancela o atual e esvazia a fila', async () => {
    const { api } = fakeApi()
    const q = createFundosDownloadQueue(() => api)
    q.enqueue([item(1), item(2)])
    await q.stop()
    await new Promise((r) => setTimeout(r, 0))

    expect(api.cancelDownload).toHaveBeenCalledWith('01.mp3', 'stop')
    expect(q.active.value).toBe(false)
    expect(api.downloadSystem).toHaveBeenCalledTimes(1)
  })

  it('parar um download pausado descarta o arquivo parcial', async () => {
    const { api } = fakeApi()
    const q = createFundosDownloadQueue(() => api)
    q.enqueue([item(1)])
    await q.pause()
    await q.stop()
    expect(api.cancelDownload).toHaveBeenLastCalledWith('01.mp3', 'stop')
    expect(q.active.value).toBe(false)
    expect(q.paused.value).toBe(false)
  })

  it('não duplica arquivo que já está na fila', () => {
    const { api } = fakeApi()
    const q = createFundosDownloadQueue(() => api)
    q.enqueue([item(1), item(2)])
    q.enqueue([item(1), item(2), item(3)])
    expect(q.queue.value.map((i) => i.fileName)).toEqual(['02.mp3', '03.mp3'])
  })

  it('falha em um arquivo registra o erro e segue para o próximo', async () => {
    const { api, finish } = fakeApi()
    const q = createFundosDownloadQueue(() => api)
    q.enqueue([item(1), item(2)])
    await finish('01.mp3', { ok: false, reason: 'http_404' })
    expect(q.lastError.value).toBe('Falha ao baixar Fundo 1 (http_404)')
    expect(q.statusOf('02.mp3')).toBe('downloading')
  })
})

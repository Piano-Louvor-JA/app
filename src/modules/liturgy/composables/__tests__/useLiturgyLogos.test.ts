import { describe, expect, it, vi } from 'vitest'
import { createLogosDownloadQueue } from '../useLiturgyLogos'
import { LITURGIA_LOGOS } from '../../services/liturgy-logos-manifest'

type Result = { ok: boolean; fileName?: string; skipped?: boolean; reason?: string }

function fakeApi(localFiles: string[] = []) {
  const local = new Set(localFiles)
  const pending = new Map<string, (r: Result) => void>()
  const api = {
    list: vi.fn(async () => ({ ok: true, files: [...local] })),
    download: vi.fn(
      (_p: string, fileName: string) => new Promise<Result>((resolve) => pending.set(fileName, resolve)),
    ),
    cancelDownload: vi.fn(async (fileName: string, mode: 'pause' | 'stop') => {
      pending.get(fileName)?.({ ok: false, reason: mode === 'pause' ? 'paused' : 'cancelled' })
      pending.delete(fileName)
      return { ok: true }
    }),
    onDownloadProgress: vi.fn(() => () => {}),
  }
  const finish = async (fileName: string, result?: Result) => {
    if (!result || result.ok) local.add(fileName)
    pending.get(fileName)?.(result ?? { ok: true, fileName })
    pending.delete(fileName)
    await new Promise((r) => setTimeout(r, 0))
    await new Promise((r) => setTimeout(r, 0))
  }
  return { api, finish }
}

const [A, B, C] = LITURGIA_LOGOS

describe('createLogosDownloadQueue (SPEC v1.2.0 D4/D5)', () => {
  it('refresh lê o que existe localmente; isLocal reflete', async () => {
    const { api } = fakeApi([A!.fileName])
    const q = createLogosDownloadQueue(() => api)
    await q.refresh()
    expect(q.isLocal(A!.id)).toBe(true)
    expect(q.isLocal(B!.id)).toBe(false)
  })

  it('L3: ensure enfileira 1x só (sem duplicar) e baixa com remotePath do manifesto', async () => {
    const { api, finish } = fakeApi()
    const q = createLogosDownloadQueue(() => api)
    q.ensure(A!.id)
    q.ensure(A!.id)
    q.ensure(A!.id)
    expect(api.download).toHaveBeenCalledTimes(1)
    expect(api.download).toHaveBeenCalledWith(A!.remotePath, A!.fileName)
    await finish(A!.fileName)
    expect(q.isLocal(A!.id)).toBe(true)
    // já local: não enfileira de novo
    q.ensure(A!.id)
    expect(api.download).toHaveBeenCalledTimes(1)
  })

  it('ensure ignora id desconhecido/vazio', () => {
    const { api } = fakeApi()
    const q = createLogosDownloadQueue(() => api)
    q.ensure('nao-existe')
    q.ensure(undefined)
    expect(api.download).not.toHaveBeenCalled()
  })

  it('L5: downloadAll baixa só o que falta, um por vez, n/total, idempotente', async () => {
    const { api, finish } = fakeApi([A!.fileName])
    const q = createLogosDownloadQueue(() => api)
    await q.refresh()
    q.downloadAll()
    expect(q.total.value).toBe(LITURGIA_LOGOS.length)
    expect(q.localCount.value).toBe(1)
    expect(api.download).toHaveBeenCalledTimes(1)
    expect(api.download.mock.calls[0]![1]).toBe(B!.fileName)
    q.downloadAll() // idempotente: nada duplicado
    expect(api.download).toHaveBeenCalledTimes(1)
    for (const l of LITURGIA_LOGOS.slice(1)) await finish(l.fileName)
    expect(q.localCount.value).toBe(LITURGIA_LOGOS.length)
    expect(q.active.value).toBe(false)
    q.downloadAll()
    expect(api.download).toHaveBeenCalledTimes(LITURGIA_LOGOS.length - 1)
  })

  it('L5: falha de rede deixa erro legível e não marca local', async () => {
    const { api, finish } = fakeApi()
    const q = createLogosDownloadQueue(() => api)
    q.ensure(A!.id)
    await finish(A!.fileName, { ok: false, reason: 'error' })
    expect(q.isLocal(A!.id)).toBe(false)
    expect(q.lastError.value).toContain(A!.title)
  })

  it('L5: pausa mantém item atual e resume continua; stop zera a fila', async () => {
    const { api, finish } = fakeApi()
    const q = createLogosDownloadQueue(() => api)
    q.downloadAll()
    await q.pause()
    expect(q.paused.value).toBe(true)
    expect(api.cancelDownload).toHaveBeenCalledWith(A!.fileName, 'pause')
    q.resume()
    expect(api.download).toHaveBeenCalledTimes(2)
    await q.stop()
    expect(q.queue.value).toEqual([])
    await finish(A!.fileName)
  })

  it('sem bridge (web): ensure/downloadAll não quebram nem baixam', () => {
    const q = createLogosDownloadQueue(() => null)
    expect(() => {
      q.ensure(A!.id)
      q.downloadAll()
    }).not.toThrow()
    expect(q.active.value).toBe(false)
  })
})

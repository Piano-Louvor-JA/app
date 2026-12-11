// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  PART_SUFFIX,
  cancelFundoMusicalDownload,
  downloadFundoMusical,
  pausedFundoMusicalBytes,
} from '../fundos-musicais-download.mjs'

const enc = new TextEncoder()
let dir = ''

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'piano-fundos-dl-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

/** Resposta com corpo em partes; se `hold`, para depois da 1ª parte até abortar. */
function streamedResponse(chunks, { status = 200, headers = {}, signal, hold = false } = {}) {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(enc.encode(chunks[0]))
      if (hold) {
        signal?.addEventListener('abort', () => controller.error(new DOMException('aborted', 'AbortError')))
        return
      }
      for (const chunk of chunks.slice(1)) controller.enqueue(enc.encode(chunk))
      controller.close()
    },
  })
  return new Response(body, { status, headers })
}

const dest = () => path.join(dir, 'fundo.mp3')
const part = () => dest() + PART_SUFFIX

describe('downloadFundoMusical', () => {
  it('grava em partes, informa o progresso real e só cria o .mp3 no fim', async () => {
    const progress = []
    const fetchImpl = vi.fn(async () => streamedResponse(['abc', 'defgh'], { headers: { 'content-length': '8' } }))
    let t = 0
    const result = await downloadFundoMusical({
      dir, fileName: 'fundo.mp3', url: 'https://api.test/f.mp3', fetchImpl,
      onProgress: (p) => progress.push(p), now: () => (t += 1000),
    })
    expect(result).toEqual({ ok: true, fileName: 'fundo.mp3' })
    expect(readFileSync(dest(), 'utf8')).toBe('abcdefgh')
    expect(existsSync(part())).toBe(false)
    expect(progress[0]).toEqual({ fileName: 'fundo.mp3', received: 0, total: 8 })
    expect(progress.at(-1)).toEqual({ fileName: 'fundo.mp3', received: 8, total: 8 })
    expect(progress.some((p) => p.received === 3)).toBe(true)
  })

  it('pausar guarda o .part e continuar pede só o restante com Range', async () => {
    const first = downloadFundoMusical({
      dir, fileName: 'fundo.mp3', url: 'u',
      fetchImpl: async (_url, init) => streamedResponse(['abc'], { headers: { 'content-length': '8' }, signal: init.signal, hold: true }),
    })
    await vi.waitFor(async () => expect(await pausedFundoMusicalBytes(dir, 'fundo.mp3')).toBe(3))
    await cancelFundoMusicalDownload(dir, 'fundo.mp3', 'pause')
    await expect(first).resolves.toEqual({ ok: false, reason: 'paused' })
    expect(readFileSync(part(), 'utf8')).toBe('abc')

    const fetchImpl = vi.fn(async () => streamedResponse(['defgh'], {
      status: 206, headers: { 'content-range': 'bytes 3-7/8', 'content-length': '5' },
    }))
    const progress = []
    await expect(downloadFundoMusical({
      dir, fileName: 'fundo.mp3', url: 'u', fetchImpl, onProgress: (p) => progress.push(p),
    })).resolves.toEqual({ ok: true, fileName: 'fundo.mp3' })
    expect(fetchImpl.mock.calls[0][1].headers).toEqual({ Range: 'bytes=3-' })
    expect(progress[0]).toEqual({ fileName: 'fundo.mp3', received: 3, total: 8 })
    expect(readFileSync(dest(), 'utf8')).toBe('abcdefgh')
    expect(existsSync(part())).toBe(false)
  })

  it('servidor que ignora o Range recomeça o arquivo do zero', async () => {
    writeFileSync(part(), 'lixo')
    await downloadFundoMusical({
      dir, fileName: 'fundo.mp3', url: 'u',
      fetchImpl: async () => streamedResponse(['completo'], { status: 200 }),
    })
    expect(readFileSync(dest(), 'utf8')).toBe('completo')
  })

  it('parar descarta o que já veio', async () => {
    const running = downloadFundoMusical({
      dir, fileName: 'fundo.mp3', url: 'u',
      fetchImpl: async (_url, init) => streamedResponse(['abc'], { signal: init.signal, hold: true }),
    })
    await vi.waitFor(async () => expect(await pausedFundoMusicalBytes(dir, 'fundo.mp3')).toBe(3))
    await cancelFundoMusicalDownload(dir, 'fundo.mp3', 'stop')
    await expect(running).resolves.toEqual({ ok: false, reason: 'cancelled' })
    expect(existsSync(part())).toBe(false)
    expect(existsSync(dest())).toBe(false)
  })

  it('parar um download pausado (sem conexão aberta) apaga o .part', async () => {
    writeFileSync(part(), 'abc')
    await cancelFundoMusicalDownload(dir, 'fundo.mp3', 'stop')
    expect(existsSync(part())).toBe(false)
  })

  it('416 com o .part completo conclui sem baixar de novo', async () => {
    writeFileSync(part(), 'abcdefgh')
    await expect(downloadFundoMusical({
      dir, fileName: 'fundo.mp3', url: 'u', fetchImpl: async () => new Response(null, { status: 416 }),
    })).resolves.toEqual({ ok: true, fileName: 'fundo.mp3' })
    expect(readFileSync(dest(), 'utf8')).toBe('abcdefgh')
  })

  it('queda de rede no meio guarda o que veio para continuar depois', async () => {
    let pulls = 0
    const body = new ReadableStream({
      pull(controller) {
        pulls += 1
        if (pulls === 1) controller.enqueue(enc.encode('abc'))
        else controller.error(new Error('socket hang up'))
      },
    }, { highWaterMark: 0 })
    await expect(downloadFundoMusical({
      dir, fileName: 'fundo.mp3', url: 'u', fetchImpl: async () => new Response(body),
    })).rejects.toThrow('socket hang up')
    expect(readFileSync(part(), 'utf8')).toBe('abc')
  })

  it('erro HTTP sem nada baixado não deixa arquivo para trás', async () => {
    await expect(downloadFundoMusical({
      dir, fileName: 'fundo.mp3', url: 'u', fetchImpl: async () => new Response(null, { status: 404 }),
    })).resolves.toEqual({ ok: false, reason: 'http_404' })
    expect(existsSync(part())).toBe(false)
  })
})

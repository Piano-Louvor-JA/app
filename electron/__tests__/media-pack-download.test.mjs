// @vitest-environment node
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { mockFetch } = vi.hoisted(() => ({ mockFetch: vi.fn() }))

vi.mock('../piano-fetch.mjs', () => ({
  pianoNetFetch: (...args) => mockFetch(...args),
}))

const {
  downloadMediaPack,
  parseDriveConfirm,
  resolveMediaPackInfo,
  resolvePackDestPath,
  withDriveConfirm,
} = await import('../media-pack-download.mjs')

const dirs = []
afterEach(() => {
  mockFetch.mockReset()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function makeResponse({ body, contentType = 'application/gzip', status = 200, headers = {} }) {
  const stream =
    typeof body === 'string'
      ? Readable.from([Buffer.from(body)])
      : body instanceof Uint8Array
        ? Readable.from([Buffer.from(body)])
        : body
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name) => {
        const key = name.toLowerCase()
        if (key === 'content-type') return contentType
        if (key === 'content-length') return headers['content-length'] ?? String(Buffer.byteLength(String(body ?? '')))
        return headers[key] ?? null
      },
    },
    body: Readable.toWeb(stream),
    text: async () => (typeof body === 'string' ? body : Buffer.from(body).toString('utf8')),
  }
}

describe('media-pack-download: Drive confirm', () => {
  it('extrai confirm do HTML de virus scan', () => {
    const html = `
      <form id="download-form">
        <input type="hidden" name="confirm" value="tABC123">
        <input type="hidden" name="uuid" value="uuid-1">
      </form>
      <a href="/uc?export=download&confirm=tABC123&id=file">download</a>
    `
    expect(parseDriveConfirm(html)).toEqual({ confirm: 'tABC123', uuid: 'uuid-1' })
  })

  it('extrai form usercontent (arquivos grandes)', () => {
    const html = `
      <html><title>Google Drive - Virus scan warning</title>
      <form id="download-form" action="https://drive.usercontent.google.com/download" method="get">
        <input type="submit" id="uc-download-link" value="Download anyway"/>
        <input type="hidden" name="id" value="file-id-9">
        <input type="hidden" name="export" value="download">
        <input type="hidden" name="confirm" value="t">
        <input type="hidden" name="uuid" value="uuid-live">
      </form></html>
    `
    expect(parseDriveConfirm(html)).toEqual({
      confirm: 't',
      uuid: 'uuid-live',
      id: 'file-id-9',
      export: 'download',
      action: 'https://drive.usercontent.google.com/download',
    })
  })

  it('monta URL com confirm e uuid (fallback uc)', () => {
    const next = withDriveConfirm(
      'https://drive.google.com/uc?export=download&id=abc',
      { confirm: 't1', uuid: 'u1' },
    )
    expect(next).toContain('confirm=t1')
    expect(next).toContain('uuid=u1')
    expect(next).toContain('id=abc')
  })

  it('monta URL usercontent a partir do form', () => {
    const next = withDriveConfirm(
      'https://drive.google.com/uc?export=download&id=abc',
      {
        confirm: 't',
        uuid: 'u-9',
        id: 'abc',
        export: 'download',
        action: 'https://drive.usercontent.google.com/download',
      },
    )
    expect(next).toMatch(/^https:\/\/drive\.usercontent\.google\.com\/download\?/)
    expect(next).toContain('id=abc')
    expect(next).toContain('export=download')
    expect(next).toContain('confirm=t')
    expect(next).toContain('uuid=u-9')
  })

  it('resolve destino com nome seguro', () => {
    expect(resolvePackDestPath('/tmp/x', '../evil.tar.gz')).toBe(join('/tmp/x', 'evil.tar.gz'))
    expect(resolvePackDestPath('/tmp/x', '')).toBe(join('/tmp/x', 'LouvorJA-PIANO.tar.gz'))
  })
})

describe('media-pack-download: downloadMediaPack', () => {
  it('baixa o arquivo com progresso', async () => {
    const work = mkdtempSync(join(tmpdir(), 'piano-dl-'))
    dirs.push(work)
    const dest = join(work, 'pack.tar.gz')
    const payload = Buffer.from('conteudo-do-pacote')
    mockFetch.mockResolvedValueOnce(
      makeResponse({
        body: payload,
        contentType: 'application/gzip',
        headers: { 'content-length': String(payload.length) },
      }),
    )

    const progress = []
    const result = await downloadMediaPack(
      'https://drive.google.com/uc?export=download&id=abc',
      dest,
      (p) => progress.push(p),
      { fetchImpl: mockFetch },
    )

    expect(result).toMatchObject({ ok: true, path: dest })
    expect(readFileSync(dest, 'utf8')).toBe('conteudo-do-pacote')
    expect(progress.at(-1)?.current).toBe(payload.length)
  })

  it('HTML de confirm → segunda requisição com token', async () => {
    const work = mkdtempSync(join(tmpdir(), 'piano-dl2-'))
    dirs.push(work)
    const dest = join(work, 'pack.tar.gz')
    const html = `<html>virus scan warning <input name="confirm" value="tok99"></html>`
    mockFetch
      .mockResolvedValueOnce(
        makeResponse({ body: html, contentType: 'text/html; charset=utf-8' }),
      )
      .mockResolvedValueOnce(
        makeResponse({
          body: Buffer.from('ok-bin'),
          contentType: 'application/octet-stream',
        }),
      )

    const result = await downloadMediaPack(
      'https://drive.google.com/uc?export=download&id=abc',
      dest,
      undefined,
      { fetchImpl: mockFetch },
    )

    expect(result.ok).toBe(true)
    expect(mockFetch).toHaveBeenCalledTimes(2)
    expect(String(mockFetch.mock.calls[1][0])).toContain('confirm=tok99')
    expect(readFileSync(dest, 'utf8')).toBe('ok-bin')
  })

  it('HTML usercontent → segunda URL em drive.usercontent', async () => {
    const work = mkdtempSync(join(tmpdir(), 'piano-dl2b-'))
    dirs.push(work)
    const dest = join(work, 'pack.tar.gz')
    const html = `<html>Google Drive - Virus scan warning
      <form id="download-form" action="https://drive.usercontent.google.com/download" method="get">
        <input type="hidden" name="id" value="file-xyz">
        <input type="hidden" name="export" value="download">
        <input type="hidden" name="confirm" value="t">
        <input type="hidden" name="uuid" value="uuid-xyz">
      </form></html>`
    mockFetch
      .mockResolvedValueOnce(
        makeResponse({ body: html, contentType: 'text/html; charset=utf-8' }),
      )
      .mockResolvedValueOnce(
        makeResponse({
          body: Buffer.from('gzip-bin'),
          contentType: 'application/octet-stream',
        }),
      )

    const result = await downloadMediaPack(
      'https://drive.google.com/uc?export=download&id=file-xyz',
      dest,
      undefined,
      { fetchImpl: mockFetch },
    )

    expect(result.ok).toBe(true)
    const secondUrl = String(mockFetch.mock.calls[1][0])
    expect(secondUrl).toContain('drive.usercontent.google.com/download')
    expect(secondUrl).toContain('confirm=t')
    expect(secondUrl).toContain('uuid=uuid-xyz')
    expect(readFileSync(dest, 'utf8')).toBe('gzip-bin')
  })

  it('HTML genérico sem form → error (não drive-confirm)', async () => {
    const work = mkdtempSync(join(tmpdir(), 'piano-dl3-'))
    dirs.push(work)
    const dest = join(work, 'pack.tar.gz')
    mockFetch.mockResolvedValueOnce(
      makeResponse({ body: '<html>login required</html>', contentType: 'text/html' }),
    )
    const result = await downloadMediaPack(
      'https://drive.google.com/uc?export=download&id=abc',
      dest,
      undefined,
      { fetchImpl: mockFetch },
    )
    expect(result).toMatchObject({ ok: false, reason: 'error' })
    expect(existsSync(dest)).toBe(false)
  })

  it('HTML virus scan sem token → drive-confirm-required', async () => {
    const work = mkdtempSync(join(tmpdir(), 'piano-dl3b-'))
    dirs.push(work)
    const dest = join(work, 'pack.tar.gz')
    mockFetch.mockResolvedValueOnce(
      makeResponse({
        body: '<html><title>Google Drive - Virus scan warning</title></html>',
        contentType: 'text/html',
      }),
    )
    const result = await downloadMediaPack(
      'https://drive.google.com/uc?export=download&id=abc',
      dest,
      undefined,
      { fetchImpl: mockFetch },
    )
    expect(result).toMatchObject({ ok: false, reason: 'drive-confirm-required' })
  })
})

describe('media-pack-download: resolveMediaPackInfo', () => {
  it('parseia JSON disponível do site', async () => {
    const payload = {
      available: true,
      url: 'https://drive.google.com/file/d/abc/view',
      downloadUrl: 'https://drive.google.com/uc?export=download&id=abc',
      fileName: 'LouvorJA-PIANO.tar.gz',
    }
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => payload,
    })
    const info = await resolveMediaPackInfo({ fetchImpl: mockFetch })
    expect(info).toMatchObject({
      available: true,
      downloadUrl: payload.downloadUrl,
      fileName: payload.fileName,
      reason: 'ok',
    })
  })

  it('available false sem downloadUrl', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ available: true, downloadUrl: '' }),
    })
    const info = await resolveMediaPackInfo({ fetchImpl: mockFetch })
    expect(info.available).toBe(false)
  })
})

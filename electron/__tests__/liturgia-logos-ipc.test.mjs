// @vitest-environment node
// SPEC piano-liturgia-logo-separador v1.2.0 (L3/L5/L7): download sob demanda com validação.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const handlers = new Map()
const pianoNetFetch = vi.fn()
let root = ''
vi.mock('electron', () => ({
  app: { getPath: vi.fn(() => '/tmp') },
  BrowserWindow: vi.fn(),
  dialog: {},
  net: {},
  ipcMain: { on: vi.fn(), handle: vi.fn((channel, handler) => handlers.set(channel, handler)) },
}))
vi.mock('../workspace.mjs', async () => ({
  checkMediaFile: vi.fn(), checkMediaFiles: vi.fn(), clearWorkspaceData: vi.fn(), deleteMediaFile: vi.fn(),
  downloadCatalogDatabase: vi.fn(), downloadMediaFile: vi.fn(), extractCatalogDatabase: vi.fn(), readWorkspaceRecord: vi.fn(), writeWorkspaceRecord: vi.fn(),
}))
vi.mock('../ipc/web-projection.mjs', async (importOriginal) => ({
  ...await importOriginal(),
  registerProjectionCapturePermissions: vi.fn(),
}))
vi.mock('../ipc/displays.mjs', () => ({ registerDisplayIpc: vi.fn() }))
vi.mock('../ipc/dialog.mjs', () => ({ registerDialogIpc: vi.fn(), registerReadBinaryFileIpc: vi.fn() }))
vi.mock('../piano-fetch.mjs', async (importOriginal) => ({ ...await importOriginal(), pianoNetFetch }))
vi.mock('../paths.mjs', async (importOriginal) => {
  const original = await importOriginal()
  return {
    ...original,
    getWorkspacePaths: () => ({ ...original.getWorkspacePaths(), liturgiaLogos: path.join(root, 'logos') }),
  }
})

const { registerWorkspaceIpc } = await import('../ipc/register.mjs')

const REL = 'modulos/liturgia/logos'
const download = (relative, file) => handlers.get('liturgia-logos:download')({}, relative, file)

describe('liturgia-logos IPC', () => {
  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'piano-logos-'))
    handlers.clear()
    vi.clearAllMocks()
    pianoNetFetch.mockResolvedValue({ ok: true, status: 200, arrayBuffer: async () => Buffer.from('PNGDATA') })
    registerWorkspaceIpc()
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('baixa png para Media/modulos/liturgia/logos via /file/<prefixo>', async () => {
    await expect(download(`${REL}/es.png`, 'es.png')).resolves.toMatchObject({ ok: true, fileName: 'es.png' })
    expect(readFileSync(path.join(root, 'logos', 'es.png'), 'utf8')).toBe('PNGDATA')
    expect(pianoNetFetch.mock.calls[0][0]).toMatch(/\/file\/modulos\/liturgia\/logos\/es\.png$/)
  })

  it.each(['a.jpg', 'a.jpeg', 'a.webp', 'A.PNG'])('aceita extensão %s', async (f) => {
    await expect(download(`${REL}/${f}`, f)).resolves.toMatchObject({ ok: true })
  })

  it.each([
    ['svg bloqueado', `${REL}/a.svg`, 'a.svg', 'invalid_file'],
    ['mp3 bloqueado', `${REL}/a.mp3`, 'a.mp3', 'invalid_file'],
    ['sem extensão', `${REL}/a`, 'a', 'invalid_file'],
    ['prefixo errado (fundos)', 'modulos/fundos-musicais/a.png', 'a.png', 'invalid_path'],
    ['traversal no path', `${REL}/../../x.png`, 'x.png', 'invalid_path'],
    ['subpasta', `${REL}/sub/a.png`, 'a.png', 'invalid_path'],
    ['nome divergente do path', `${REL}/a.png`, 'b.png', 'invalid_path'],
  ])('rejeita %s sem tocar a rede', async (_n, rel, file, reason) => {
    await expect(download(rel, file)).resolves.toEqual({ ok: false, reason })
    expect(pianoNetFetch).not.toHaveBeenCalled()
  })

  it('arquivo já local: skipped, sem rede (L5 idempotente)', async () => {
    mkdirSync(path.join(root, 'logos'), { recursive: true })
    writeFileSync(path.join(root, 'logos', 'es.png'), 'x')
    await expect(download(`${REL}/es.png`, 'es.png')).resolves.toMatchObject({ ok: true, skipped: true })
    expect(pianoNetFetch).not.toHaveBeenCalled()
  })

  it('rede off: erro legível e nada corrompido (sem arquivo final nem .part)', async () => {
    pianoNetFetch.mockRejectedValue(new Error('ENOTFOUND'))
    await expect(download(`${REL}/es.png`, 'es.png')).resolves.toEqual({ ok: false, reason: 'error' })
    expect(existsSync(path.join(root, 'logos', 'es.png'))).toBe(false)
    expect(existsSync(path.join(root, 'logos', 'es.png.part'))).toBe(false)
  })

  it('HTTP 404: http_404 e nada gravado', async () => {
    pianoNetFetch.mockResolvedValue({ ok: false, status: 404 })
    await expect(download(`${REL}/es.png`, 'es.png')).resolves.toMatchObject({ ok: false, reason: 'http_404' })
    expect(existsSync(path.join(root, 'logos', 'es.png'))).toBe(false)
  })

  it('list devolve só imagens válidas locais (ignora .part)', async () => {
    mkdirSync(path.join(root, 'logos'), { recursive: true })
    writeFileSync(path.join(root, 'logos', 'es.png'), 'x')
    writeFileSync(path.join(root, 'logos', 'jv.webp.part'), 'x')
    writeFileSync(path.join(root, 'logos', 'nota.txt'), 'x')
    await expect(handlers.get('liturgia-logos:list')({})).resolves.toEqual({ ok: true, files: ['es.png'] })
  })

  it('cancel-download rejeita nome inválido', async () => {
    await expect(handlers.get('liturgia-logos:cancel-download')({}, 'a.mp3', 'stop')).resolves.toMatchObject({ ok: false })
  })
})

// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { WORKSPACE_DIRS } from '../constants.mjs'

const handlers = new Map()
const downloadMediaFile = vi.fn()
const pianoNetFetch = vi.fn()
let downloadRoot = ''
vi.mock('electron', () => ({
  app: { getPath: vi.fn(() => '/tmp') },
  BrowserWindow: vi.fn(),
  dialog: {},
  net: {},
  ipcMain: { on: vi.fn(), handle: vi.fn((channel, handler) => handlers.set(channel, handler)) },
}))
vi.mock('../workspace.mjs', async () => ({
  checkMediaFile: vi.fn(), checkMediaFiles: vi.fn(), clearWorkspaceData: vi.fn(), deleteMediaFile: vi.fn(),
  downloadCatalogDatabase: vi.fn(), downloadMediaFile, extractCatalogDatabase: vi.fn(), readWorkspaceRecord: vi.fn(), writeWorkspaceRecord: vi.fn(),
}))
vi.mock('../ipc/web-projection.mjs', async (importOriginal) => ({
  ...await importOriginal(),
  registerProjectionCapturePermissions: vi.fn(),
}))
vi.mock('../ipc/displays.mjs', () => ({ registerDisplayIpc: vi.fn() }))
vi.mock('../ipc/dialog.mjs', () => ({ registerDialogIpc: vi.fn(), registerReadBinaryFileIpc: vi.fn() }))
vi.mock('../piano-fetch.mjs', async (importOriginal) => ({
  ...await importOriginal(),
  pianoNetFetch,
}))
vi.mock('../paths.mjs', async (importOriginal) => {
  const original = await importOriginal()
  return {
    ...original,
    getWorkspacePaths: () => ({
      ...original.getWorkspacePaths(),
      fundosMusicais: path.join(downloadRoot, 'system'),
      fundosMusicaisUsuario: path.join(downloadRoot, 'user'),
    }),
  }
})

const { registerWorkspaceIpc } = await import('../ipc/register.mjs')

describe('media:download IPC', () => {
  beforeEach(() => {
    downloadRoot = mkdtempSync(path.join(tmpdir(), 'piano-fundos-download-'))
    handlers.clear()
    vi.clearAllMocks()
    pianoNetFetch.mockResolvedValue({ ok: true, arrayBuffer: async () => Buffer.from('novo áudio') })
    registerWorkspaceIpc()
  })

  afterEach(() => rmSync(downloadRoot, { recursive: true, force: true }))

  it('propaga URL final, status e bytes de falha HTTP', async () => {
    downloadMediaFile.mockResolvedValue({ ok: false, url: 'https://cdn.test/final.mp3', status: 404, bytes: 12, error: 'HTTP 404' })
    await expect(handlers.get('media:download')({}, 'https://cdn.test/original.mp3', 'music', 'final.mp3')).resolves.toEqual({
      ok: false, url: 'https://cdn.test/final.mp3', status: 404, bytes: 12, error: 'HTTP 404',
    })
  })

  async function downloadBackgroundAudio() {
    const relative = `${WORKSPACE_DIRS.modulos}/${WORKSPACE_DIRS.fundosMusicais}/hino.mp3`
    return handlers.get('fundos-musicais:download-system')({}, relative, 'hino.mp3')
  }

  it('baixa áudio em arquivo privado criado exclusivamente', async () => {
    await expect(downloadBackgroundAudio()).resolves.toMatchObject({ ok: true, fileName: 'hino.mp3' })
    const dest = path.join(downloadRoot, 'system', 'hino.mp3')
    expect(readFileSync(dest, 'utf8')).toBe('novo áudio')
    if (process.platform !== 'win32') expect(statSync(dest).mode & 0o077).toBe(0)
  })

  it('reutiliza áudio já baixado sem acessar a rede', async () => {
    const dir = path.join(downloadRoot, 'system')
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    writeFileSync(path.join(dir, 'hino.mp3'), 'offline', { flag: 'wx', mode: 0o600 })
    await expect(downloadBackgroundAudio()).resolves.toMatchObject({ ok: true, skipped: true })
    expect(pianoNetFetch).not.toHaveBeenCalled()
  })

  it('download concorrente reutiliza o arquivo reservado sem baixar de novo', async () => {
    const dest = path.join(downloadRoot, 'system', 'hino.mp3')
    const results = await Promise.all([downloadBackgroundAudio(), downloadBackgroundAudio()])
    expect(results.filter((r) => r.skipped)).toHaveLength(1)
    expect(pianoNetFetch).toHaveBeenCalledTimes(1)
    expect(readFileSync(dest, 'utf8')).toBe('novo áudio')
  })

  it('remove o arquivo reservado quando o download falha', async () => {
    const dest = path.join(downloadRoot, 'system', 'hino.mp3')
    pianoNetFetch.mockResolvedValue({ ok: false, status: 404 })
    await expect(downloadBackgroundAudio()).resolves.toMatchObject({ ok: false, reason: 'http_404' })
    expect(existsSync(dest)).toBe(false)
  })
})

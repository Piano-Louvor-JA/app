// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  session: { defaultSession: {} },
}))

const {
  PENDING_CLEANUP_FILE,
  TEMP_MIN_AGE_MS,
  applyPendingCleanup,
  collectCacheUsage,
  readPendingCleanup,
  removeDirContents,
  runCacheCleanup,
  schedulePendingCleanup,
} = await import('../cache-cleanup.mjs')

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function scratch() {
  const dir = mkdtempSync(join(tmpdir(), 'cache-cleanup-'))
  dirs.push(dir)
  return dir
}

function file(root, rel, bytes, mtimeMs) {
  const full = join(root, rel)
  mkdirSync(join(full, '..'), { recursive: true })
  writeFileSync(full, Buffer.alloc(bytes))
  if (mtimeMs !== undefined) utimesSync(full, mtimeMs / 1000, mtimeMs / 1000)
  return full
}

function fakeSession() {
  return {
    clearCache: vi.fn(async () => undefined),
    clearCodeCaches: vi.fn(async () => undefined),
    clearStorageData: vi.fn(async () => undefined),
  }
}

const NOW = 1_800_000_000_000
const OLD = NOW - TEMP_MIN_AGE_MS - 1000
const FRESH = NOW - 1000

/** Monta uma userData com caches e com dados do usuário que não podem sumir. */
function seed(root) {
  file(root, 'Cache/Cache_Data/a', 100)
  file(root, 'Code Cache/js/b', 50)
  file(root, 'GPUCache/data_0', 30)
  file(root, 'DawnWebGPUCache/x', 20)
  file(root, 'cache_media/pptx-cache/deck.pdf', 40)
  file(root, 'cache_media/pptx-png-cache/1.png', 10)
  file(root, 'cache_media/video-compat/v.mp4', 200)
  file(root, 'cache_media/tmp/old.part', 7, OLD)
  file(root, 'cache_media/tmp/fresh.part', 9, FRESH)
  file(root, 'Crashpad/completed/r.dmp', 5)
  // Dados do usuário
  file(root, 'Media/music/hino.mp3', 1000)
  file(root, 'cache_media/video-cache/yt.mp4', 500)
  file(root, 'IndexedDB/db', 60)
  file(root, 'Local Storage/leveldb/x', 70)
  file(root, 'Cookies', 8)
}

describe('collectCacheUsage', () => {
  it('soma cada grupo e ignora dados do usuário e temporários recentes', () => {
    const root = scratch()
    seed(root)
    const usage = collectCacheUsage(root, { now: NOW })
    const byId = Object.fromEntries(usage.groups.map((g) => [g.id, g]))
    expect(byId['app-cache'].bytes).toBe(150)
    expect(byId['gpu-cache']).toEqual({ id: 'gpu-cache', bytes: 50, nextStart: true })
    expect(byId.presentations.bytes).toBe(50)
    expect(byId['video-compat'].bytes).toBe(200)
    expect(byId.temp.bytes).toBe(12)
    expect(usage.totalBytes).toBe(150 + 50 + 50 + 200 + 12)
    expect(usage.pendingNextStart).toBe(false)
  })

  it('pasta de dados vazia dá tudo zero', () => {
    const usage = collectCacheUsage(scratch(), { now: NOW })
    expect(usage.totalBytes).toBe(0)
    expect(usage.groups.every((g) => g.bytes === 0)).toBe(true)
  })
})

describe('runCacheCleanup', () => {
  it('limpa os caches, agenda a GPU e preserva os dados do usuário', async () => {
    const root = scratch()
    seed(root)
    const ses = fakeSession()
    const result = await runCacheCleanup(root, { session: ses, now: NOW })

    expect(result.ok).toBe(true)
    expect(result.freedBytes).toBe(150 + 50 + 200 + 12)
    expect(result.scheduledBytes).toBe(50)
    expect(ses.clearCache).toHaveBeenCalled()
    expect(ses.clearCodeCaches).toHaveBeenCalledWith({})
    expect(ses.clearStorageData).toHaveBeenCalledWith({ storages: ['cachestorage'] })

    expect(existsSync(join(root, 'Cache/Cache_Data/a'))).toBe(false)
    expect(existsSync(join(root, 'cache_media/video-compat/v.mp4'))).toBe(false)
    expect(existsSync(join(root, 'cache_media/tmp/old.part'))).toBe(false)
    expect(existsSync(join(root, 'cache_media/tmp/fresh.part'))).toBe(true)
    // GPU fica para a próxima abertura
    expect(existsSync(join(root, 'GPUCache/data_0'))).toBe(true)
    expect(readPendingCleanup(root)).toEqual([
      join(root, 'GPUCache'),
      join(root, 'GPUPersistentCache'),
      join(root, 'DawnWebGPUCache'),
      join(root, 'DawnGraphiteCache'),
      join(root, 'ShaderCache'),
      join(root, 'GrShaderCache'),
    ])
    // Dados do usuário intactos
    for (const rel of [
      'Media/music/hino.mp3',
      'cache_media/video-cache/yt.mp4',
      'IndexedDB/db',
      'Local Storage/leveldb/x',
      'Cookies',
    ]) {
      expect(existsSync(join(root, rel))).toBe(true)
    }
  })

  it('limpa só os grupos pedidos', async () => {
    const root = scratch()
    seed(root)
    const ses = fakeSession()
    const result = await runCacheCleanup(root, { ids: ['presentations', 'nada'], session: ses, now: NOW })
    expect(result).toEqual({ ok: true, freedBytes: 50, scheduledBytes: 0, cleared: ['presentations'] })
    expect(ses.clearCache).not.toHaveBeenCalled()
    expect(existsSync(join(root, 'cache_media/video-compat/v.mp4'))).toBe(true)
    expect(existsSync(join(root, PENDING_CLEANUP_FILE))).toBe(false)
  })

  it('falha da sessão do Chromium não impede apagar os arquivos', async () => {
    const root = scratch()
    seed(root)
    const ses = fakeSession()
    ses.clearCache.mockRejectedValueOnce(new Error('boom'))
    const result = await runCacheCleanup(root, { ids: ['app-cache'], session: ses, now: NOW })
    expect(result.ok).toBe(true)
    expect(result.freedBytes).toBe(150)
    expect(existsSync(join(root, 'Code Cache/js/b'))).toBe(false)
  })
})

describe('limpeza pendente', () => {
  it('apaga no boot as pastas agendadas e remove a marca', async () => {
    const root = scratch()
    seed(root)
    await runCacheCleanup(root, { ids: ['gpu-cache'], session: fakeSession(), now: NOW })
    expect(collectCacheUsage(root, { now: NOW }).pendingNextStart).toBe(true)

    const result = applyPendingCleanup(root)
    expect(result.freed).toBe(50)
    expect(existsSync(join(root, 'GPUCache/data_0'))).toBe(false)
    expect(existsSync(join(root, PENDING_CLEANUP_FILE))).toBe(false)
  })

  it('ignora caminhos fora das pastas de cache conhecidas', () => {
    const root = scratch()
    seed(root)
    writeFileSync(
      join(root, PENDING_CLEANUP_FILE),
      JSON.stringify({ dirs: [join(root, 'Media'), join(root, '..'), join(root, 'GPUCache')] }),
    )
    applyPendingCleanup(root)
    expect(existsSync(join(root, 'Media/music/hino.mp3'))).toBe(true)
    expect(existsSync(join(root, 'GPUCache/data_0'))).toBe(false)
  })

  it('não grava marca só com pastas desconhecidas', () => {
    const root = scratch()
    schedulePendingCleanup(root, [join(root, 'Media')])
    expect(existsSync(join(root, PENDING_CLEANUP_FILE))).toBe(false)
  })

  it('marca corrompida é tratada como vazia', () => {
    const root = scratch()
    writeFileSync(join(root, PENDING_CLEANUP_FILE), '{nope')
    expect(readPendingCleanup(root)).toEqual([])
    expect(applyPendingCleanup(root).dirs).toBe(0)
    expect(existsSync(join(root, PENDING_CLEANUP_FILE))).toBe(false)
  })
})

describe('removeDirContents', () => {
  it('pasta inexistente não falha', () => {
    expect(removeDirContents(join(scratch(), 'nao-existe'))).toEqual({ freed: 0, failed: 0 })
  })
})

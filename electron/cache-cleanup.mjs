/**
 * Manutenção: limpeza de caches que o app recria sozinho.
 *
 * Só entra aqui o que pode ser apagado sem perda de dado do usuário: cache
 * HTTP/código do Chromium, caches de GPU/shader, conversões de apresentação e
 * de vídeo, temporários e relatórios de falha. Mídia baixada, vídeos do
 * YouTube, Bíblias, catálogo, preferências, login (cookies) e IndexedDB nunca
 * entram.
 *
 * Caches de GPU ficam abertos pelo processo de GPU enquanto o app roda. Eles
 * (e qualquer arquivo que o sistema não deixou apagar agora) vão para uma
 * marca no disco e são removidos na próxima abertura, antes do Chromium subir.
 */
import {
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { session } from 'electron'

import { CACHE_MEDIA_SUBDIRS, resolveCacheMediaDir } from './cache-media-paths.mjs'
import { folderSize } from './diagnostics-core.mjs'

/** Marca de limpeza pendente (lida no boot, antes do app ficar pronto). */
export const PENDING_CLEANUP_FILE = '.cache-cleanup-pending.json'

/** Temporários mais novos que isso podem ser de um download/conversão em andamento. */
export const TEMP_MIN_AGE_MS = 60 * 60 * 1000

/**
 * @typedef {'app-cache' | 'gpu-cache' | 'presentations' | 'video-compat' | 'temp'} CacheGroupId
 */

/**
 * @typedef {{
 *   id: CacheGroupId,
 *   bytes: number,
 *   nextStart: boolean,
 * }} CacheGroupUsage
 */

/** Pastas do Chromium, relativas à userData. */
const CHROMIUM_APP_CACHE_DIRS = Object.freeze([
  'Cache',
  'Code Cache',
  path.join('Service Worker', 'CacheStorage'),
  path.join('Service Worker', 'ScriptCache'),
])

const CHROMIUM_GPU_CACHE_DIRS = Object.freeze([
  'GPUCache',
  'GPUPersistentCache',
  'DawnWebGPUCache',
  'DawnGraphiteCache',
  'ShaderCache',
  'GrShaderCache',
])

const CRASHPAD_REPORT_DIRS = Object.freeze([
  path.join('Crashpad', 'completed'),
  path.join('Crashpad', 'pending'),
])

/** Ordem de exibição. */
export const CACHE_GROUP_IDS = Object.freeze([
  'app-cache',
  'gpu-cache',
  'presentations',
  'video-compat',
  'temp',
])

/**
 * Pastas absolutas de cada grupo.
 * @param {string} root userData
 * @returns {Record<CacheGroupId, string[]>}
 */
export function resolveCacheGroupDirs(root) {
  const base = String(root || '')
  return {
    'app-cache': CHROMIUM_APP_CACHE_DIRS.map((dir) => path.join(base, dir)),
    'gpu-cache': CHROMIUM_GPU_CACHE_DIRS.map((dir) => path.join(base, dir)),
    presentations: [
      resolveCacheMediaDir(base, CACHE_MEDIA_SUBDIRS.pptx),
      resolveCacheMediaDir(base, CACHE_MEDIA_SUBDIRS.pptxPng),
    ],
    'video-compat': [resolveCacheMediaDir(base, CACHE_MEDIA_SUBDIRS.videoCompat)],
    temp: [
      resolveCacheMediaDir(base, CACHE_MEDIA_SUBDIRS.tmp),
      ...CRASHPAD_REPORT_DIRS.map((dir) => path.join(base, dir)),
    ],
  }
}

/**
 * @param {string[]} dirs
 */
function sizeOf(dirs) {
  return dirs.reduce((sum, dir) => sum + (existsSync(dir) ? folderSize(dir) : 0), 0)
}

/**
 * Bytes de arquivos com mais de `minAgeMs` (temporários abandonados).
 * @param {string} dir
 * @param {number} minAgeMs
 * @param {number} now
 */
export function staleBytesInDir(dir, minAgeMs, now = Date.now()) {
  if (!dir || !existsSync(dir)) return 0
  let total = 0
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return 0
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      total += staleBytesInDir(full, minAgeMs, now)
      continue
    }
    try {
      const stat = statSync(full)
      if (now - stat.mtimeMs >= minAgeMs) total += stat.size
    } catch {
      /* ignore */
    }
  }
  return total
}

/**
 * Apaga o conteúdo de `dir` arquivo por arquivo. Arquivo travado pelo sistema
 * (comum no Windows) é pulado, sem abortar o resto.
 * @param {string} dir
 * @param {{ minAgeMs?: number, now?: number }} [options]
 * @returns {{ freed: number, failed: number }}
 */
export function removeDirContents(dir, options = {}) {
  const minAgeMs = options.minAgeMs ?? 0
  const now = options.now ?? Date.now()
  let freed = 0
  let failed = 0
  if (!dir || !existsSync(dir)) return { freed, failed }

  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return { freed, failed: failed + 1 }
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      const child = removeDirContents(full, options)
      freed += child.freed
      failed += child.failed
      try {
        if (readdirSync(full).length === 0) rmSync(full, { recursive: true, force: true })
      } catch {
        /* ignore */
      }
      continue
    }
    let size = 0
    try {
      const stat = statSync(full)
      if (minAgeMs > 0 && now - stat.mtimeMs < minAgeMs) continue
      size = stat.size
      unlinkSync(full)
      freed += size
    } catch {
      failed += 1
    }
  }
  return { freed, failed }
}

/**
 * @param {string} root
 * @returns {string[]}
 */
export function readPendingCleanup(root) {
  try {
    const raw = JSON.parse(readFileSync(path.join(root, PENDING_CLEANUP_FILE), 'utf8'))
    const dirs = Array.isArray(raw?.dirs) ? raw.dirs : []
    return dirs.filter((dir) => typeof dir === 'string' && dir.length > 0)
  } catch {
    return []
  }
}

/**
 * Só aceita pastas de cache conhecidas dentro da userData (a marca é um
 * arquivo em disco: nunca confiar no caminho que estiver nela).
 * @param {string} root
 * @param {string} dir
 */
function isKnownCacheDir(root, dir) {
  const groups = resolveCacheGroupDirs(root)
  const known = new Set(Object.values(groups).flat().map((item) => path.resolve(item)))
  return known.has(path.resolve(dir))
}

/**
 * @param {string} root
 * @param {string[]} dirs
 */
export function schedulePendingCleanup(root, dirs) {
  const merged = new Set([...readPendingCleanup(root), ...dirs])
  const list = [...merged].filter((dir) => isKnownCacheDir(root, dir))
  if (list.length === 0) return
  writeFileSync(
    path.join(root, PENDING_CLEANUP_FILE),
    JSON.stringify({ dirs: list, scheduledAt: new Date().toISOString() }),
    'utf8',
  )
}

/**
 * Roda no boot, depois de definir a userData e antes do `app.whenReady()`:
 * nesse ponto o processo de GPU ainda não abriu os caches.
 * @param {string} root
 * @returns {{ freed: number, failed: number, dirs: number }}
 */
export function applyPendingCleanup(root) {
  const marker = path.join(root, PENDING_CLEANUP_FILE)
  if (!existsSync(marker)) return { freed: 0, failed: 0, dirs: 0 }
  const dirs = readPendingCleanup(root).filter((dir) => isKnownCacheDir(root, dir))
  let freed = 0
  let failed = 0
  for (const dir of dirs) {
    const result = removeDirContents(dir)
    freed += result.freed
    failed += result.failed
  }
  try {
    rmSync(marker, { force: true })
  } catch {
    /* ignore */
  }
  if (dirs.length > 0) {
    console.info(`[cache-cleanup] limpeza pendente: ${freed} bytes em ${dirs.length} pasta(s), ${failed} falha(s)`)
  }
  return { freed, failed, dirs: dirs.length }
}

/**
 * @param {string} root
 * @param {{ now?: number }} [options]
 * @returns {{ groups: CacheGroupUsage[], totalBytes: number, pendingNextStart: boolean }}
 */
export function collectCacheUsage(root, options = {}) {
  const now = options.now ?? Date.now()
  const dirs = resolveCacheGroupDirs(root)
  /** @type {CacheGroupUsage[]} */
  const groups = CACHE_GROUP_IDS.map((id) => {
    if (id === 'temp') {
      const [tmpDir, ...crashpad] = dirs.temp
      return {
        id,
        bytes: staleBytesInDir(tmpDir, TEMP_MIN_AGE_MS, now) + sizeOf(crashpad),
        nextStart: false,
      }
    }
    return { id, bytes: sizeOf(dirs[id]), nextStart: id === 'gpu-cache' }
  })
  return {
    groups,
    totalBytes: groups.reduce((sum, group) => sum + group.bytes, 0),
    pendingNextStart: readPendingCleanup(root).length > 0,
  }
}

/**
 * @typedef {{
 *   clearCache: () => Promise<void>,
 *   clearCodeCaches: (options: object) => Promise<void>,
 *   clearStorageData: (options: { storages: string[] }) => Promise<void>,
 * }} ChromiumSessionLike
 */

/**
 * @param {string} root
 * @param {{
 *   ids?: string[],
 *   session?: ChromiumSessionLike,
 *   now?: number,
 * }} [options]
 * @returns {Promise<{ ok: boolean, freedBytes: number, scheduledBytes: number, cleared: CacheGroupId[] }>}
 */
export async function runCacheCleanup(root, options = {}) {
  const now = options.now ?? Date.now()
  const requested = Array.isArray(options.ids) && options.ids.length > 0
    ? options.ids
    : [...CACHE_GROUP_IDS]
  /** @type {CacheGroupId[]} */
  const ids = CACHE_GROUP_IDS.filter((id) => requested.includes(id))
  const dirs = resolveCacheGroupDirs(root)
  const ses = options.session ?? session.defaultSession

  let freedBytes = 0
  let scheduledBytes = 0
  /** @type {string[]} */
  const toSchedule = []

  for (const id of ids) {
    if (id === 'gpu-cache') {
      scheduledBytes += sizeOf(dirs[id])
      toSchedule.push(...dirs[id])
      continue
    }

    if (id === 'app-cache') {
      const before = sizeOf(dirs[id])
      try {
        await ses.clearCache()
        await ses.clearCodeCaches({})
        await ses.clearStorageData({ storages: ['cachestorage'] })
      } catch (error) {
        console.warn('[cache-cleanup] sessão do Chromium', error)
      }
      for (const dir of dirs[id]) removeDirContents(dir)
      const after = sizeOf(dirs[id])
      freedBytes += Math.max(0, before - after)
      if (after > 0) {
        scheduledBytes += after
        toSchedule.push(...dirs[id])
      }
      continue
    }

    if (id === 'temp') {
      const [tmpDir, ...crashpad] = dirs.temp
      freedBytes += removeDirContents(tmpDir, { minAgeMs: TEMP_MIN_AGE_MS, now }).freed
      for (const dir of crashpad) freedBytes += removeDirContents(dir).freed
      continue
    }

    let failed = 0
    for (const dir of dirs[id]) {
      const result = removeDirContents(dir)
      freedBytes += result.freed
      failed += result.failed
    }
    if (failed > 0) {
      scheduledBytes += sizeOf(dirs[id])
      toSchedule.push(...dirs[id])
    }
  }

  if (toSchedule.length > 0) {
    try {
      schedulePendingCleanup(root, toSchedule)
    } catch (error) {
      console.warn('[cache-cleanup] não foi possível agendar a limpeza pendente', error)
      return { ok: false, freedBytes, scheduledBytes: 0, cleared: ids }
    }
  }

  return { ok: true, freedBytes, scheduledBytes, cleared: ids }
}

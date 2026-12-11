/**
 * Inventário e limpeza de mídia / caches do desktop.
 */
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, unlinkSync } from 'node:fs'
import path from 'node:path'
import { session } from 'electron'

import { folderSize } from './diagnostics-core.mjs'
import {
  CACHE_MEDIA_SUBDIRS,
  resolveCacheMediaDir,
} from './cache-media-paths.mjs'
import {
  ESCOLA_SABATINA_AUDIO_FILES,
  ESCOLA_SABATINA_LANGS,
  ensureEscolaSabatinaAudio,
} from './escola-sabatina-audio.mjs'
import { customVideosDir } from './online-video/multi-cache.mjs'
import { getWorkspacePaths } from './paths.mjs'
import {
  PROVAI_E_VEDE_DIRNAME,
  resolveItensAgendadosRoot,
} from './scheduled-media-paths.mjs'
import {
  SORTEIO_BUNDLED_AUDIO_FILES,
  ensureSorteioDefaultAudio,
} from './sorteio-audio.mjs'
import { readWorkspaceRecord } from './workspace.mjs'

/** @typedef {'media' | 'agendados' | 'fundos' | 'youtube' | 'cache'} StorageKind */

/**
 * @typedef {{
 *   id: string,
 *   kind: StorageKind,
 *   bytes: number,
 *   clearableBytes?: number,
 *   preservesDefaults?: boolean,
 *   path?: string,
 * }} StorageUsageEntry
 */

const SORTEIO_PROTECTED = new Set(SORTEIO_BUNDLED_AUDIO_FILES)
const ES_PROTECTED_LANGS = new Set(ESCOLA_SABATINA_LANGS)
const ES_PROTECTED_FILES = new Set(ESCOLA_SABATINA_AUDIO_FILES)

/** Capas, músicas, imagens, anúncios, ES, sorteios, fontes. */
export const MEDIA_STORAGE_IDS = [
  'covers',
  'music',
  'images',
  'anuncios',
  'escola-sabatina',
  'sorteios',
  'fontes',
]

/** Defaults baixados vs fundos do usuário (pastas irmãs sob fundos-musicais/). */
export const FUNDOS_STORAGE_IDS = ['fundos-system', 'fundos-user']

export const YOUTUBE_STORAGE_IDS = ['youtube-system', 'youtube-custom']

export const CACHE_STORAGE_IDS = [
  'pptx-cache',
  'pptx-png-cache',
  'video-compat',
  'chromium-cache',
]

/** Coleções conhecidas de agendados (sempre listadas, mesmo com 0 B). */
export const AGENDADOS_KNOWN_COLLECTIONS = Object.freeze([PROVAI_E_VEDE_DIRNAME])

/**
 * @param {string} mediaRoot
 */
export function resolveAnunciosDir(mediaRoot) {
  return path.join(String(mediaRoot || ''), 'modulos', 'avisos')
}

/**
 * @param {string} mediaRoot
 */
export function resolveEscolaSabatinaDir(mediaRoot) {
  return path.join(String(mediaRoot || ''), 'modulos', 'escola-sabatina')
}

/**
 * @param {string} mediaRoot
 */
export function resolveSorteiosDir(mediaRoot) {
  return path.join(String(mediaRoot || ''), 'modulos', 'sorteios')
}

/**
 * @param {string} mediaRoot
 */
export function resolveFundosMusicaisDir(mediaRoot) {
  return path.join(String(mediaRoot || ''), 'modulos', 'fundos-musicais')
}

/**
 * @param {string} mediaRoot
 */
export function resolveFundosMusicaisUsuarioDir(mediaRoot) {
  return path.join(resolveFundosMusicaisDir(mediaRoot), 'usuario')
}

/**
 * Bytes só dos arquivos na raiz (defaults); ignora a pasta usuario/.
 * @param {string} rootDir
 */
export function fundosSystemBytes(rootDir) {
  if (!rootDir || !existsSync(rootDir)) return 0
  let total = 0
  let entries
  try {
    entries = readdirSync(rootDir, { withFileTypes: true })
  } catch {
    return 0
  }
  for (const entry of entries) {
    if (entry.isDirectory()) continue
    try {
      total += statSync(path.join(rootDir, entry.name)).size
    } catch {
      /* ignore */
    }
  }
  return total
}

/**
 * Remove só os defaults baixados na raiz; mantém usuario/.
 * @param {string} rootDir
 * @returns {number}
 */
export function clearFundosSystemFiles(rootDir) {
  if (!rootDir || !existsSync(rootDir)) return 0
  let removed = 0
  let entries
  try {
    entries = readdirSync(rootDir, { withFileTypes: true })
  } catch {
    return 0
  }
  for (const entry of entries) {
    if (entry.isDirectory()) continue
    try {
      unlinkSync(path.join(rootDir, entry.name))
      removed += 1
    } catch {
      /* ignore */
    }
  }
  return removed
}

/**
 * @param {string} relativePath posix relativo à raiz do módulo
 * @returns {boolean}
 */
export function isSorteioProtectedRelative(relativePath) {
  const name = path.posix.basename(String(relativePath || '').replace(/\\/g, '/'))
  return SORTEIO_PROTECTED.has(name)
}

/**
 * Arquivos oficiais: `<lang>/<abertura|5minutos|1minuto>.mp3`
 * @param {string} relativePath
 * @returns {boolean}
 */
export function isEscolaSabatinaProtectedRelative(relativePath) {
  const rel = String(relativePath || '').replace(/\\/g, '/').replace(/^\/+/, '')
  const parts = rel.split('/').filter(Boolean)
  if (parts.length !== 2) return false
  return ES_PROTECTED_LANGS.has(parts[0]) && ES_PROTECTED_FILES.has(parts[1])
}

/**
 * Soma bytes de arquivos não protegidos sob `rootDir`.
 * @param {string} rootDir
 * @param {(relativePath: string) => boolean} isProtected
 */
export function clearableBytesInDir(rootDir, isProtected) {
  if (!rootDir || !existsSync(rootDir)) return 0
  let total = 0

  /** @param {string} dir @param {string} rel */
  function walk(dir, rel) {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.name === '.' || entry.name === '..') continue
      const childRel = rel ? `${rel}/${entry.name}` : entry.name
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full, childRel)
        continue
      }
      if (isProtected(childRel)) continue
      try {
        total += statSync(full).size
      } catch {
        /* ignore */
      }
    }
  }

  walk(rootDir, '')
  return total
}

/**
 * Apaga só o conteúdo do usuário; mantém arquivos protegidos (defaults do sistema).
 * @param {string} rootDir
 * @param {(relativePath: string) => boolean} isProtected
 * @returns {number} arquivos removidos
 */
export function clearUnprotectedFiles(rootDir, isProtected) {
  if (!rootDir || !existsSync(rootDir)) return 0
  let removed = 0

  /** @param {string} dir @param {string} rel */
  function walk(dir, rel) {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.name === '.' || entry.name === '..') continue
      const childRel = rel ? `${rel}/${entry.name}` : entry.name
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full, childRel)
        try {
          if (readdirSync(full).length === 0) {
            rmSync(full, { recursive: true, force: true })
          }
        } catch {
          /* ignore */
        }
        continue
      }
      if (isProtected(childRel)) continue
      try {
        unlinkSync(full)
        removed += 1
      } catch (error) {
        console.warn('[storage-usage] falha ao remover', full, error)
      }
    }
  }

  walk(rootDir, '')
  return removed
}

/**
 * @param {string} mediaRoot
 * @param {string} collection
 */
export function resolveAgendadosCollectionDir(mediaRoot, collection) {
  return path.join(resolveItensAgendadosRoot(mediaRoot), String(collection || '').trim())
}

/**
 * Lista coleções sob itens-agendados (conhecidas + pastas existentes).
 * @param {string} mediaRoot
 * @returns {string[]}
 */
export function listAgendadosCollections(mediaRoot) {
  const root = resolveItensAgendadosRoot(mediaRoot)
  /** @type {Set<string>} */
  const names = new Set(AGENDADOS_KNOWN_COLLECTIONS)
  if (existsSync(root)) {
    try {
      for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        if (entry.name === '.' || entry.name === '..') continue
        names.add(entry.name)
      }
    } catch (error) {
      console.warn('[storage-usage] list agendados', error)
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b, 'pt'))
}

/**
 * @param {string} id
 * @returns {string | null}
 */
export function parseAgendadosCollectionId(id) {
  const raw = String(id || '')
  if (!raw.startsWith('agendados:')) return null
  const name = raw.slice('agendados:'.length).trim()
  if (!name || name.includes('..') || name.includes('/') || name.includes('\\')) return null
  return name
}

/**
 * Pastas YouTube: sistema (sempre) + personalizada (se configurada).
 * @param {string} userDataRoot
 * @param {{ readRecord?: (name: string) => unknown }} [deps]
 */
export function resolveYoutubeFolders(userDataRoot, deps = {}) {
  const systemDir = resolveCacheMediaDir(userDataRoot, CACHE_MEDIA_SUBDIRS.video)
  /** @type {{ id: string, path: string, configured: boolean }[]} */
  const folders = [
    { id: 'youtube-system', path: systemDir, configured: true },
  ]

  try {
    const readRecord = deps.readRecord ?? readWorkspaceRecord
    const record = readRecord('online-video')
    const customChosen =
      record && typeof record === 'object' && 'customDir' in record
        ? /** @type {{ customDir?: unknown }} */ (record).customDir
        : null
    if (typeof customChosen === 'string' && customChosen.trim()) {
      folders.push({
        id: 'youtube-custom',
        path: customVideosDir(customChosen.trim()),
        configured: true,
      })
    } else {
      folders.push({
        id: 'youtube-custom',
        path: '',
        configured: false,
      })
    }
  } catch (error) {
    console.warn('[storage-usage] youtube customDir', error)
    folders.push({ id: 'youtube-custom', path: '', configured: false })
  }

  return folders
}

/**
 * @param {string} root userData
 * @param {ReturnType<typeof getWorkspacePaths>} paths
 * @param {string} id
 */
function resolveEntryPath(root, paths, id) {
  switch (id) {
    case 'covers':
      return paths.covers
    case 'music':
      return paths.music
    case 'images':
      return paths.images
    case 'anuncios':
      return resolveAnunciosDir(paths.media)
    case 'escola-sabatina':
      return resolveEscolaSabatinaDir(paths.media)
    case 'sorteios':
      return resolveSorteiosDir(paths.media)
    case 'fundos-system':
      return resolveFundosMusicaisDir(paths.media)
    case 'fundos-user':
      return resolveFundosMusicaisUsuarioDir(paths.media)
    case 'fontes':
      return path.join(paths.media, 'fontes')
    case 'youtube-system':
      return resolveCacheMediaDir(root, CACHE_MEDIA_SUBDIRS.video)
    case 'pptx-cache':
      return resolveCacheMediaDir(root, CACHE_MEDIA_SUBDIRS.pptx)
    case 'pptx-png-cache':
      return resolveCacheMediaDir(root, CACHE_MEDIA_SUBDIRS.pptxPng)
    case 'video-compat':
      return resolveCacheMediaDir(root, CACHE_MEDIA_SUBDIRS.videoCompat)
    case 'chromium-cache':
      return null
    default:
      return null
  }
}

/**
 * Bytes do cache Chromium (pastas Cache + Code Cache).
 * @param {string} root
 */
export function chromiumCacheBytes(root) {
  return (
    folderSize(path.join(root, 'Cache')) +
    folderSize(path.join(root, 'Code Cache'))
  )
}

/**
 * @param {{
 *   getPaths?: () => ReturnType<typeof getWorkspacePaths>,
 *   readRecord?: (name: string) => unknown,
 * }} [deps]
 * @returns {StorageUsageEntry[]}
 */
export function collectStorageUsage(deps = {}) {
  const paths = deps.getPaths?.() ?? getWorkspacePaths()
  const root = paths.root
  /** @type {StorageUsageEntry[]} */
  const entries = []

  for (const id of MEDIA_STORAGE_IDS) {
    const dir = resolveEntryPath(root, paths, id)
    if (!dir) continue
    const bytes = existsSync(dir) ? folderSize(dir) : 0
    /** @type {StorageUsageEntry} */
    const entry = { id, kind: 'media', bytes, path: dir }
    if (id === 'sorteios') {
      entry.clearableBytes = clearableBytesInDir(dir, isSorteioProtectedRelative)
      entry.preservesDefaults = true
    } else if (id === 'escola-sabatina') {
      entry.clearableBytes = clearableBytesInDir(dir, isEscolaSabatinaProtectedRelative)
      entry.preservesDefaults = true
    }
    entries.push(entry)
  }

  for (const collection of listAgendadosCollections(paths.media)) {
    const dir = resolveAgendadosCollectionDir(paths.media, collection)
    entries.push({
      id: `agendados:${collection}`,
      kind: 'agendados',
      bytes: existsSync(dir) ? folderSize(dir) : 0,
      path: dir,
    })
  }

  {
    const systemDir = resolveFundosMusicaisDir(paths.media)
    const userDir = resolveFundosMusicaisUsuarioDir(paths.media)
    entries.push({
      id: 'fundos-system',
      kind: 'fundos',
      bytes: fundosSystemBytes(systemDir),
      path: systemDir,
    })
    entries.push({
      id: 'fundos-user',
      kind: 'fundos',
      bytes: existsSync(userDir) ? folderSize(userDir) : 0,
      path: userDir,
    })
  }

  for (const folder of resolveYoutubeFolders(root, { readRecord: deps.readRecord })) {
    entries.push({
      id: folder.id,
      kind: 'youtube',
      bytes: folder.path && existsSync(folder.path) ? folderSize(folder.path) : 0,
      path: folder.path || undefined,
    })
  }

  for (const id of CACHE_STORAGE_IDS) {
    if (id === 'chromium-cache') {
      entries.push({
        id,
        kind: 'cache',
        bytes: chromiumCacheBytes(root),
        path: path.join(root, 'Cache'),
      })
      continue
    }
    const dir = resolveEntryPath(root, paths, id)
    if (!dir) continue
    entries.push({
      id,
      kind: 'cache',
      bytes: existsSync(dir) ? folderSize(dir) : 0,
      path: dir,
    })
  }

  return entries
}

/**
 * Esvazia uma pasta e recria vazia.
 * @param {string} dir
 */
export function emptyDirectory(dir) {
  if (!dir) return false
  if (existsSync(dir)) {
    rmSync(dir, { recursive: true, force: true })
  }
  mkdirSync(dir, { recursive: true })
  return true
}

/**
 * @param {string} id
 * @param {{
 *   getPaths?: () => ReturnType<typeof getWorkspacePaths>,
 *   readRecord?: (name: string) => unknown,
 *   clearChromiumCache?: () => Promise<void>,
 * }} [deps]
 */
export async function clearStorageEntry(id, deps = {}) {
  const target = String(id || '').trim()
  if (!target) return { ok: false, reason: 'invalid-id' }

  const normalized =
    target === 'video-cache' || target === 'youtube'
      ? 'youtube-system'
      : target === 'avisos'
        ? 'anuncios'
        : target === 'modulos'
          ? 'escola-sabatina'
          : target === 'provai-e-vede' || target === 'agendados'
            ? `agendados:${PROVAI_E_VEDE_DIRNAME}`
            : target

  if (normalized === 'all-caches') {
    const results = []
    for (const cacheId of CACHE_STORAGE_IDS) {
      results.push(await clearStorageEntry(cacheId, deps))
    }
    const ok = results.every((r) => r.ok)
    return { ok, reason: ok ? 'done' : 'partial', cleared: CACHE_STORAGE_IDS }
  }

  const paths = deps.getPaths?.() ?? getWorkspacePaths()
  const root = paths.root
  const agendadosCollection = parseAgendadosCollectionId(normalized)

  if (normalized === 'chromium-cache') {
    try {
      if (deps.clearChromiumCache) {
        await deps.clearChromiumCache()
      } else {
        await session.defaultSession.clearCache()
        emptyDirectory(path.join(root, 'Cache'))
        emptyDirectory(path.join(root, 'Code Cache'))
      }
      return { ok: true, reason: 'done', id: normalized }
    } catch (error) {
      console.error('[storage-usage] chromium-cache', error)
      return {
        ok: false,
        reason: 'error',
        id: normalized,
        message: error instanceof Error ? error.message : String(error),
      }
    }
  }

  if (agendadosCollection) {
    try {
      emptyDirectory(resolveAgendadosCollectionDir(paths.media, agendadosCollection))
      return { ok: true, reason: 'done', id: normalized }
    } catch (error) {
      console.error('[storage-usage] clear agendados', error)
      return {
        ok: false,
        reason: 'error',
        id: normalized,
        message: error instanceof Error ? error.message : String(error),
      }
    }
  }

  if (normalized === 'sorteios') {
    try {
      const dir = resolveSorteiosDir(paths.media)
      clearUnprotectedFiles(dir, isSorteioProtectedRelative)
      ensureSorteioDefaultAudio(paths.media)
      return { ok: true, reason: 'done', id: normalized }
    } catch (error) {
      console.error('[storage-usage] clear sorteios', error)
      return {
        ok: false,
        reason: 'error',
        id: normalized,
        message: error instanceof Error ? error.message : String(error),
      }
    }
  }

  if (normalized === 'fundos-system') {
    try {
      clearFundosSystemFiles(resolveFundosMusicaisDir(paths.media))
      return { ok: true, reason: 'done', id: normalized }
    } catch (error) {
      console.error('[storage-usage] clear fundos-system', error)
      return {
        ok: false,
        reason: 'error',
        id: normalized,
        message: error instanceof Error ? error.message : String(error),
      }
    }
  }

  if (normalized === 'fundos-user') {
    try {
      emptyDirectory(resolveFundosMusicaisUsuarioDir(paths.media))
      return { ok: true, reason: 'done', id: normalized }
    } catch (error) {
      console.error('[storage-usage] clear fundos-user', error)
      return {
        ok: false,
        reason: 'error',
        id: normalized,
        message: error instanceof Error ? error.message : String(error),
      }
    }
  }

  // Compat: limpeza antiga apagava sistema + usuário.
  if (normalized === 'fundos-musicais') {
    const system = await clearStorageEntry('fundos-system', deps)
    const user = await clearStorageEntry('fundos-user', deps)
    const ok = system.ok && user.ok
    return { ok, reason: ok ? 'done' : 'partial', id: normalized }
  }

  if (normalized === 'escola-sabatina') {
    try {
      const dir = resolveEscolaSabatinaDir(paths.media)
      clearUnprotectedFiles(dir, isEscolaSabatinaProtectedRelative)
      ensureEscolaSabatinaAudio(paths.media)
      return { ok: true, reason: 'done', id: normalized }
    } catch (error) {
      console.error('[storage-usage] clear escola-sabatina', error)
      return {
        ok: false,
        reason: 'error',
        id: normalized,
        message: error instanceof Error ? error.message : String(error),
      }
    }
  }

  if (normalized === 'youtube-system' || normalized === 'youtube-custom') {
    try {
      const folder = resolveYoutubeFolders(root, { readRecord: deps.readRecord }).find(
        (item) => item.id === normalized,
      )
      if (!folder?.configured || !folder.path) {
        return { ok: false, reason: 'not-configured', id: normalized }
      }
      emptyDirectory(folder.path)
      return { ok: true, reason: 'done', id: normalized }
    } catch (error) {
      console.error('[storage-usage] clear youtube', error)
      return {
        ok: false,
        reason: 'error',
        id: normalized,
        message: error instanceof Error ? error.message : String(error),
      }
    }
  }

  const allowed = new Set([...MEDIA_STORAGE_IDS, ...CACHE_STORAGE_IDS])
  if (!allowed.has(normalized)) {
    return { ok: false, reason: 'unknown-id' }
  }

  const dir = resolveEntryPath(root, paths, normalized)
  if (!dir) return { ok: false, reason: 'invalid-path', id: normalized }

  try {
    emptyDirectory(dir)
    return { ok: true, reason: 'done', id: normalized }
  } catch (error) {
    console.error('[storage-usage] clear', normalized, error)
    return {
      ok: false,
      reason: 'error',
      id: normalized,
      message: error instanceof Error ? error.message : String(error),
    }
  }
}

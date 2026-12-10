/**
 * Diretório padrão de cache / temporários do PIANO.
 *
 * Tudo que for regenerável ou de uso temporário deve viver sob:
 *   {userData}/cache_media/<subdir>
 *
 * Exemplos: pptx-cache, pptx-png-cache, video-cache, video-compat, tmp.
 * Media/ fica só para conteúdo permanente (covers, music, images, módulos…).
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs'
import path from 'node:path'

import { resolveMediaRoot } from './windows-media-root.mjs'

export const CACHE_MEDIA_DIRNAME = 'cache_media'

/** Subpastas conhecidas dentro de cache_media. */
export const CACHE_MEDIA_SUBDIRS = Object.freeze({
  pptx: 'pptx-cache',
  pptxPng: 'pptx-png-cache',
  video: 'video-cache',
  videoCompat: 'video-compat',
  tmp: 'tmp',
})

/**
 * Raiz canônica: {userData}/cache_media
 * @param {string} userDataRoot
 */
export function resolveCacheMediaRoot(userDataRoot) {
  return path.join(String(userDataRoot || ''), CACHE_MEDIA_DIRNAME)
}

/**
 * Subpasta dentro de cache_media (cria se `ensure`).
 * @param {string} userDataRoot
 * @param {string} subdir
 * @param {{ ensure?: boolean }} [opts]
 */
export function resolveCacheMediaDir(userDataRoot, subdir, opts = {}) {
  const dir = path.join(resolveCacheMediaRoot(userDataRoot), String(subdir || '').trim())
  if (opts.ensure) mkdirSync(dir, { recursive: true })
  return dir
}

/**
 * Move conteúdo de `fromDir` → `toDir` e remove `fromDir`.
 * @param {string} fromDir
 * @param {string} toDir
 * @returns {{ migrated: boolean, moved: number }}
 */
export function migrateDirContents(fromDir, toDir) {
  if (!fromDir || !toDir || path.resolve(fromDir) === path.resolve(toDir)) {
    return { migrated: false, moved: 0 }
  }
  if (!existsSync(fromDir)) {
    return { migrated: false, moved: 0 }
  }

  mkdirSync(toDir, { recursive: true })
  let moved = 0

  for (const name of readdirSync(fromDir)) {
    const src = path.join(fromDir, name)
    const dest = path.join(toDir, name)
    try {
      if (existsSync(dest)) {
        const srcStat = statSync(src)
        if (srcStat.isDirectory()) {
          rmSync(src, { recursive: true, force: true })
        } else {
          rmSync(src, { force: true })
        }
        continue
      }
      renameSync(src, dest)
      moved += 1
    } catch (error) {
      console.warn('[cache-media] falha ao migrar', src, '→', dest, error)
    }
  }

  try {
    rmSync(fromDir, { recursive: true, force: true })
  } catch (error) {
    console.warn('[cache-media] não removeu pasta legada', fromDir, error)
  }

  return { migrated: true, moved }
}

/**
 * Locais legados de um subdir de cache (Media/ e raiz do userData).
 * @param {string} userDataRoot
 * @param {string} subdir
 * @returns {string[]}
 */
export function legacyCacheLocations(userDataRoot, subdir) {
  const root = String(userDataRoot || '').trim()
  if (!root || !subdir) return []
  const mediaRoot = resolveMediaRoot(root)
  return [
    path.join(mediaRoot, subdir),
    path.join(root, subdir),
  ]
}

/**
 * Garante `{userData}/cache_media/<subdir>` e migra de locais legados.
 * @param {string} userDataRoot
 * @param {string} subdir
 */
export function ensureCacheMediaDir(userDataRoot, subdir) {
  const canonical = resolveCacheMediaDir(userDataRoot, subdir, { ensure: false })
  for (const legacy of legacyCacheLocations(userDataRoot, subdir)) {
    if (existsSync(legacy) && path.resolve(legacy) !== path.resolve(canonical)) {
      migrateDirContents(legacy, canonical)
    }
  }
  mkdirSync(canonical, { recursive: true })
  return canonical
}

/**
 * Migra todos os caches conhecidos + remove vazios legados sob Media.
 * @param {string} userDataRoot
 */
export function migrateAllCachesIntoCacheMedia(userDataRoot) {
  const root = String(userDataRoot || '').trim()
  if (!root) return {}

  mkdirSync(resolveCacheMediaRoot(root), { recursive: true })
  /** @type {Record<string, { migrated: boolean, moved: number }>} */
  const report = {}
  for (const subdir of Object.values(CACHE_MEDIA_SUBDIRS)) {
    if (subdir === CACHE_MEDIA_SUBDIRS.tmp) {
      resolveCacheMediaDir(root, subdir, { ensure: true })
      continue
    }
    const canonical = resolveCacheMediaDir(root, subdir)
    let moved = 0
    let migrated = false
    for (const legacy of legacyCacheLocations(root, subdir)) {
      const result = migrateDirContents(legacy, canonical)
      if (result.migrated) {
        migrated = true
        moved += result.moved
      }
    }
    mkdirSync(canonical, { recursive: true })
    report[subdir] = { migrated, moved }
  }
  return report
}

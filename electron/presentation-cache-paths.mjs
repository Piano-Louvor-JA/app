/**
 * Caches de apresentação — delegam para cache_media/.
 * @deprecated Preferir `cache-media-paths.mjs` diretamente para novos caches.
 */
import {
  CACHE_MEDIA_SUBDIRS,
  ensureCacheMediaDir,
  migrateAllCachesIntoCacheMedia,
  migrateDirContents,
  resolveCacheMediaDir,
} from './cache-media-paths.mjs'

export const PPTX_CACHE_DIRNAME = CACHE_MEDIA_SUBDIRS.pptx
export const PPTX_PNG_CACHE_DIRNAME = CACHE_MEDIA_SUBDIRS.pptxPng

export { migrateDirContents }

/**
 * @param {string} userDataRoot
 * @param {string} dirname
 */
export function resolvePresentationCacheDir(userDataRoot, dirname) {
  return resolveCacheMediaDir(userDataRoot, dirname)
}

/**
 * @param {string} userDataRoot
 */
export function migratePresentationCachesOutOfMedia(userDataRoot) {
  const report = migrateAllCachesIntoCacheMedia(userDataRoot)
  return {
    pdf: report[PPTX_CACHE_DIRNAME] ?? { migrated: false, moved: 0 },
    png: report[PPTX_PNG_CACHE_DIRNAME] ?? { migrated: false, moved: 0 },
  }
}

/**
 * @param {string} userDataRoot
 * @param {string} dirname
 */
export function ensurePresentationCacheDir(userDataRoot, dirname) {
  return ensureCacheMediaDir(userDataRoot, dirname)
}

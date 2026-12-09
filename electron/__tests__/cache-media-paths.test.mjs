// @vitest-environment node
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../windows-media-root.mjs', () => ({
  resolveMediaRoot: (userDataRoot) => join(userDataRoot, 'Media'),
}))

const {
  CACHE_MEDIA_DIRNAME,
  CACHE_MEDIA_SUBDIRS,
  ensureCacheMediaDir,
  migrateAllCachesIntoCacheMedia,
  resolveCacheMediaDir,
  resolveCacheMediaRoot,
} = await import('../cache-media-paths.mjs')

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function scratch() {
  const dir = join(tmpdir(), `cache-media-${Date.now()}-${Math.random().toString(16).slice(2)}`)
  mkdirSync(dir, { recursive: true })
  dirs.push(dir)
  return dir
}

describe('cache-media-paths', () => {
  it('raiz canônica é userData/cache_media', () => {
    expect(resolveCacheMediaRoot('/data')).toBe(join('/data', CACHE_MEDIA_DIRNAME))
    expect(resolveCacheMediaDir('/data', 'pptx-cache')).toBe(
      join('/data', 'cache_media', 'pptx-cache'),
    )
  })

  it('migrateAllCachesIntoCacheMedia junta Media/ e userData/ legado', () => {
    const root = scratch()
    mkdirSync(join(root, 'Media', 'pptx-cache'), { recursive: true })
    writeFileSync(join(root, 'Media', 'pptx-cache', 'a.pdf'), 'a')
    mkdirSync(join(root, 'pptx-cache'), { recursive: true })
    writeFileSync(join(root, 'pptx-cache', 'b.pdf'), 'b')
    mkdirSync(join(root, 'video-cache'), { recursive: true })
    writeFileSync(join(root, 'video-cache', 'v.mp4'), 'v')

    migrateAllCachesIntoCacheMedia(root)

    expect(readFileSync(join(root, 'cache_media', 'pptx-cache', 'a.pdf'), 'utf8')).toBe('a')
    expect(readFileSync(join(root, 'cache_media', 'pptx-cache', 'b.pdf'), 'utf8')).toBe('b')
    expect(readFileSync(join(root, 'cache_media', 'video-cache', 'v.mp4'), 'utf8')).toBe('v')
    expect(existsSync(join(root, 'Media', 'pptx-cache'))).toBe(false)
    expect(existsSync(join(root, 'pptx-cache'))).toBe(false)
    expect(existsSync(join(root, 'video-cache'))).toBe(false)
    expect(existsSync(join(root, 'cache_media', CACHE_MEDIA_SUBDIRS.tmp))).toBe(true)
  })

  it('ensureCacheMediaDir migra e cria', () => {
    const root = scratch()
    mkdirSync(join(root, 'video-compat'), { recursive: true })
    writeFileSync(join(root, 'video-compat', 'x.mp4'), 'x')
    const dir = ensureCacheMediaDir(root, CACHE_MEDIA_SUBDIRS.videoCompat)
    expect(dir).toBe(join(root, 'cache_media', 'video-compat'))
    expect(readFileSync(join(dir, 'x.mp4'), 'utf8')).toBe('x')
  })
})

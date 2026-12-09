// @vitest-environment node
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../windows-media-root.mjs', () => ({
  resolveMediaRoot: (userDataRoot) => join(userDataRoot, 'Media'),
}))

const {
  ensurePresentationCacheDir,
  migratePresentationCachesOutOfMedia,
  PPTX_CACHE_DIRNAME,
  PPTX_PNG_CACHE_DIRNAME,
  resolvePresentationCacheDir,
} = await import('../presentation-cache-paths.mjs')

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function scratch(prefix) {
  const dir = join(tmpdir(), `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`)
  mkdirSync(dir, { recursive: true })
  dirs.push(dir)
  return dir
}

describe('presentation-cache-paths (via cache_media)', () => {
  it('resolve fica em userData/cache_media', () => {
    const root = '/var/lib/LouvorJA-PIANO'
    expect(resolvePresentationCacheDir(root, PPTX_CACHE_DIRNAME)).toBe(
      join(root, 'cache_media', 'pptx-cache'),
    )
    expect(resolvePresentationCacheDir(root, PPTX_PNG_CACHE_DIRNAME)).toBe(
      join(root, 'cache_media', 'pptx-png-cache'),
    )
  })

  it('migratePresentationCachesOutOfMedia tira de Media/ e da raiz', () => {
    const root = scratch('pptx-root')
    const media = join(root, 'Media')
    mkdirSync(join(media, 'pptx-cache'), { recursive: true })
    writeFileSync(join(media, 'pptx-cache', 'x.pdf'), 'x')

    const result = migratePresentationCachesOutOfMedia(root)
    expect(result.pdf.migrated).toBe(true)
    expect(existsSync(join(root, 'cache_media', 'pptx-cache', 'x.pdf'))).toBe(true)
    expect(existsSync(join(media, 'pptx-cache'))).toBe(false)
  })

  it('ensurePresentationCacheDir migra e cria canônico', () => {
    const root = scratch('pptx-ensure')
    const legacy = join(root, 'pptx-cache')
    mkdirSync(legacy, { recursive: true })
    writeFileSync(join(legacy, 'z.pdf'), 'z')
    const dir = ensurePresentationCacheDir(root, PPTX_CACHE_DIRNAME)
    expect(dir).toBe(join(root, 'cache_media', 'pptx-cache'))
    expect(readFileSync(join(dir, 'z.pdf'), 'utf8')).toBe('z')
    expect(existsSync(legacy)).toBe(false)
  })
})

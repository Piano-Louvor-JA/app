// @vitest-environment node
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../diagnostics-core.mjs', async (importOriginal) => {
  const mod = await importOriginal()
  return mod
})

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => process.cwd(),
    getPath: () => '/tmp',
  },
  session: {
    defaultSession: {
      clearCache: vi.fn(async () => undefined),
    },
  },
}))

vi.mock('../windows-media-root.mjs', () => ({
  resolveMediaRoot: (userDataRoot) => join(userDataRoot, 'Media'),
}))

const { clearStorageEntry, collectStorageUsage, emptyDirectory } = await import(
  '../storage-usage.mjs'
)

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function scratch() {
  const dir = join(tmpdir(), `storage-${Date.now()}-${Math.random().toString(16).slice(2)}`)
  mkdirSync(dir, { recursive: true })
  dirs.push(dir)
  return dir
}

function fakePaths(root) {
  const media = join(root, 'Media')
  return {
    root,
    sysdata: join(root, '.sysdata'),
    media,
    covers: join(media, 'covers'),
    music: join(media, 'music'),
    images: join(media, 'images'),
    modulos: join(media, 'modulos'),
    sorteios: join(media, 'modulos', 'sorteios'),
    tempDatabase: join(root, 'temp.db'),
    downloadCompleteFlag: join(root, 'done'),
  }
}

describe('storage-usage', () => {
  it('collectStorageUsage soma bytes por tipo', () => {
    const root = scratch()
    const paths = fakePaths(root)
    mkdirSync(paths.music, { recursive: true })
    writeFileSync(join(paths.music, 'a.mp3'), 'x'.repeat(1000))
    mkdirSync(join(root, 'cache_media', 'video-cache'), { recursive: true })
    writeFileSync(join(root, 'cache_media', 'video-cache', 'v.mp4'), 'y'.repeat(500))
    mkdirSync(join(paths.media, 'modulos', 'itens-agendados', 'provai-e-vede'), { recursive: true })
    writeFileSync(
      join(paths.media, 'modulos', 'itens-agendados', 'provai-e-vede', 'ep.mp4'),
      'z'.repeat(300),
    )
    mkdirSync(join(paths.media, 'modulos', 'itens-agendados', 'outra-colecao'), { recursive: true })
    writeFileSync(
      join(paths.media, 'modulos', 'itens-agendados', 'outra-colecao', 'x.mp4'),
      'w'.repeat(150),
    )
    mkdirSync(join(paths.media, 'modulos', 'avisos', 'a1'), { recursive: true })
    writeFileSync(join(paths.media, 'modulos', 'avisos', 'a1', '1.png'), 'p'.repeat(400))
    mkdirSync(join(paths.media, 'modulos', 'escola-sabatina'), { recursive: true })
    writeFileSync(join(paths.media, 'modulos', 'escola-sabatina', 't.mp3'), 'e'.repeat(200))
    mkdirSync(join(paths.media, 'modulos', 'sorteios'), { recursive: true })
    writeFileSync(join(paths.media, 'modulos', 'sorteios', 's.mp3'), 's'.repeat(120))
    mkdirSync(join(paths.media, 'modulos', 'fundos-musicais', 'usuario'), { recursive: true })
    writeFileSync(join(paths.media, 'modulos', 'fundos-musicais', '01.mp3'), 'f'.repeat(180))
    writeFileSync(join(paths.media, 'modulos', 'fundos-musicais', 'usuario', 'u.mp3'), 'u'.repeat(90))
    // pasta auxiliar não deve entrar no total do sistema
    mkdirSync(join(paths.media, 'modulos', 'fundos-musicais', 'outro'), { recursive: true })
    writeFileSync(join(paths.media, 'modulos', 'fundos-musicais', 'outro', 'x.mp3'), 'x'.repeat(50))

    const customRoot = join(root, 'Ext')
    mkdirSync(join(customRoot, 'LouvorJA-PIANO-videos'), { recursive: true })
    writeFileSync(join(customRoot, 'LouvorJA-PIANO-videos', 'c.mp4'), 'c'.repeat(250))

    const entries = collectStorageUsage({
      getPaths: () => paths,
      readRecord: () => ({ customDir: customRoot }),
    })
    const music = entries.find((e) => e.id === 'music')
    const ytSystem = entries.find((e) => e.id === 'youtube-system')
    const ytCustom = entries.find((e) => e.id === 'youtube-custom')
    const pv = entries.find((e) => e.id === 'agendados:provai-e-vede')
    const outra = entries.find((e) => e.id === 'agendados:outra-colecao')
    const anuncios = entries.find((e) => e.id === 'anuncios')
    const es = entries.find((e) => e.id === 'escola-sabatina')
    const sorteios = entries.find((e) => e.id === 'sorteios')
    const fundosSystem = entries.find((e) => e.id === 'fundos-system')
    const fundosUser = entries.find((e) => e.id === 'fundos-user')
    expect(music?.kind).toBe('media')
    expect(music?.bytes).toBeGreaterThanOrEqual(1000)
    expect(ytSystem?.kind).toBe('youtube')
    expect(ytSystem?.bytes).toBeGreaterThanOrEqual(500)
    expect(ytCustom?.kind).toBe('youtube')
    expect(ytCustom?.bytes).toBeGreaterThanOrEqual(250)
    expect(pv?.kind).toBe('agendados')
    expect(pv?.bytes).toBeGreaterThanOrEqual(300)
    expect(outra?.kind).toBe('agendados')
    expect(outra?.bytes).toBeGreaterThanOrEqual(150)
    expect(anuncios?.kind).toBe('media')
    expect(anuncios?.bytes).toBeGreaterThanOrEqual(400)
    expect(es?.kind).toBe('media')
    expect(es?.bytes).toBeGreaterThanOrEqual(200)
    expect(sorteios?.kind).toBe('media')
    expect(sorteios?.bytes).toBeGreaterThanOrEqual(120)
    expect(fundosSystem?.kind).toBe('fundos')
    expect(fundosSystem?.bytes).toBe(180)
    expect(fundosUser?.kind).toBe('fundos')
    expect(fundosUser?.bytes).toBe(90)
  })

  it('clear fundos-system e fundos-user limpam pastas separadas', async () => {
    const root = scratch()
    const paths = fakePaths(root)
    const fundos = join(paths.media, 'modulos', 'fundos-musicais')
    mkdirSync(join(fundos, 'usuario'), { recursive: true })
    writeFileSync(join(fundos, '01-eu-me-rendo.mp3'), 'sys')
    writeFileSync(join(fundos, 'usuario', 'custom.mp3'), 'user')

    expect((await clearStorageEntry('fundos-system', { getPaths: () => paths })).ok).toBe(true)
    expect(existsSync(join(fundos, '01-eu-me-rendo.mp3'))).toBe(false)
    expect(existsSync(join(fundos, 'usuario', 'custom.mp3'))).toBe(true)

    expect((await clearStorageEntry('fundos-user', { getPaths: () => paths })).ok).toBe(true)
    expect(existsSync(join(fundos, 'usuario', 'custom.mp3'))).toBe(false)
    expect(existsSync(join(fundos, 'usuario'))).toBe(true)
  })

  it('youtube soma pasta personalizada quando configurada', () => {
    const root = scratch()
    const paths = fakePaths(root)
    const customRoot = join(root, 'Ext')
    mkdirSync(join(root, 'cache_media', 'video-cache'), { recursive: true })
    writeFileSync(join(root, 'cache_media', 'video-cache', 'a.mp4'), 'a'.repeat(100))
    mkdirSync(join(customRoot, 'LouvorJA-PIANO-videos'), { recursive: true })
    writeFileSync(join(customRoot, 'LouvorJA-PIANO-videos', 'b.mp4'), 'b'.repeat(200))

    const entries = collectStorageUsage({
      getPaths: () => paths,
      readRecord: () => ({ customDir: customRoot }),
    })
    expect(entries.find((e) => e.id === 'youtube-system')?.bytes).toBeGreaterThanOrEqual(100)
    expect(entries.find((e) => e.id === 'youtube-custom')?.bytes).toBeGreaterThanOrEqual(200)
  })

  it('clearStorageEntry esvazia pasta de mídia', async () => {
    const root = scratch()
    const paths = fakePaths(root)
    mkdirSync(paths.covers, { recursive: true })
    writeFileSync(join(paths.covers, 'c.bmp'), 'cover')
    const result = await clearStorageEntry('covers', { getPaths: () => paths })
    expect(result.ok).toBe(true)
    expect(existsSync(paths.covers)).toBe(true)
    expect(existsSync(join(paths.covers, 'c.bmp'))).toBe(false)
  })

  it('clear limpa coleção de agendados e pastas youtube', async () => {
    const root = scratch()
    const paths = fakePaths(root)
    const pv = join(paths.media, 'modulos', 'itens-agendados', 'provai-e-vede')
    mkdirSync(pv, { recursive: true })
    writeFileSync(join(pv, 'a.mp4'), 'x')
    mkdirSync(join(root, 'cache_media', 'video-cache'), { recursive: true })
    writeFileSync(join(root, 'cache_media', 'video-cache', 'v.mp4'), 'y')

    expect((await clearStorageEntry('agendados:provai-e-vede', { getPaths: () => paths })).ok).toBe(true)
    expect(existsSync(join(pv, 'a.mp4'))).toBe(false)

    expect(
      (
        await clearStorageEntry('youtube-system', {
          getPaths: () => paths,
          readRecord: () => null,
        })
      ).ok,
    ).toBe(true)
    expect(existsSync(join(root, 'cache_media', 'video-cache', 'v.mp4'))).toBe(false)
  })

  it('sorteios e escola-sabatina só apagam arquivos do usuário', async () => {
    const root = scratch()
    const paths = fakePaths(root)
    const sorteios = join(paths.media, 'modulos', 'sorteios')
    mkdirSync(sorteios, { recursive: true })
    writeFileSync(join(sorteios, 'sorteio-default-piano.mp3'), 'default')
    writeFileSync(join(sorteios, 'sorteio-efeito.mp3'), 'efeito')
    writeFileSync(join(sorteios, 'meu-audio.mp3'), 'user')

    const es = join(paths.media, 'modulos', 'escola-sabatina', 'pt')
    mkdirSync(es, { recursive: true })
    writeFileSync(join(es, 'abertura.mp3'), 'oficial')
    writeFileSync(join(es, 'custom.mp3'), 'user-es')

    const usage = collectStorageUsage({ getPaths: () => paths, readRecord: () => null })
    expect(usage.find((e) => e.id === 'sorteios')?.clearableBytes).toBeGreaterThanOrEqual(4)
    expect(usage.find((e) => e.id === 'escola-sabatina')?.clearableBytes).toBeGreaterThanOrEqual(7)

    expect((await clearStorageEntry('sorteios', { getPaths: () => paths })).ok).toBe(true)
    expect(existsSync(join(sorteios, 'sorteio-default-piano.mp3'))).toBe(true)
    expect(existsSync(join(sorteios, 'sorteio-efeito.mp3'))).toBe(true)
    expect(existsSync(join(sorteios, 'meu-audio.mp3'))).toBe(false)

    expect((await clearStorageEntry('escola-sabatina', { getPaths: () => paths })).ok).toBe(true)
    expect(existsSync(join(es, 'abertura.mp3'))).toBe(true)
    expect(existsSync(join(es, 'custom.mp3'))).toBe(false)
  })

  it('all-caches limpa entradas de cache', async () => {
    const root = scratch()
    const paths = fakePaths(root)
    mkdirSync(join(root, 'cache_media', 'pptx-cache'), { recursive: true })
    writeFileSync(join(root, 'cache_media', 'pptx-cache', 'a.pdf'), 'pdf')
    const clearChromiumCache = vi.fn(async () => undefined)
    const result = await clearStorageEntry('all-caches', {
      getPaths: () => paths,
      clearChromiumCache,
    })
    expect(result.ok).toBe(true)
    expect(clearChromiumCache).toHaveBeenCalled()
    expect(existsSync(join(root, 'cache_media', 'pptx-cache', 'a.pdf'))).toBe(false)
  })

  it('emptyDirectory recria pasta vazia', () => {
    const root = scratch()
    const dir = join(root, 'x')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'f'), '1')
    emptyDirectory(dir)
    expect(existsSync(dir)).toBe(true)
    expect(existsSync(join(dir, 'f'))).toBe(false)
  })
})

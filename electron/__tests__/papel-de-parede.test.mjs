import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, linkSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => path.resolve('.'),
    getPath: () => '/tmp',
  },
  dialog: {
    showOpenDialog: vi.fn(),
  },
}))

vi.mock('../paths.mjs', () => {
  let root = ''
  return {
    getWorkspacePaths: () => {
      const media = path.join(root, 'Media')
      const papel = path.join(media, 'modulos', 'papel-de-parede-projecao')
      return {
        media,
        papelDeParede: papel,
        papelDeParedeUsuario: path.join(papel, 'usuario'),
        papelDeParedeComposed: path.join(papel, 'composed'),
      }
    },
    __setRoot: (value) => {
      root = value
    },
  }
})

describe('papel-de-parede', () => {
  let root
  let setRoot

  beforeEach(async () => {
    root = mkdtempSync(path.join(tmpdir(), 'papel-'))
    const pathsMod = await import('../paths.mjs')
    setRoot = pathsMod.__setRoot
    setRoot(root)
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  it.each(['png', 'background', 'fallback'])('não sobrescreve arquivo ligado ao temporário previsível (%s)', async (source) => {
    const mod = await import('../papel-de-parede.mjs')
    const dirs = mod.ensurePapelDeParedeDefaults()
    const previousFiles = new Set(readdirSync(dirs.composed))
    const victim = path.join(root, 'preservar.txt')
    writeFileSync(victim, 'não alterar', { flag: 'wx', mode: 0o600 })
    const fileName = 'seguro.png'
    const dest = path.join(dirs.composed, fileName)
    linkSync(victim, `${dest}.tmp`)
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    if (source === 'background') {
      writeFileSync(path.join(root, 'Media', 'background.png'), Buffer.from(png, 'base64'), { flag: 'wx', mode: 0o600 })
    }

    const result = mod.saveComposedWallpaper({
      fileName,
      pngBase64: source === 'png' ? png : undefined,
      design: { bgRelativePath: source === 'background' ? 'background.png' : null, layers: [] },
    })

    expect(result.ok).toBe(true)
    expect(readFileSync(victim, 'utf8')).toBe('não alterar')
    expect(readFileSync(`${dest}.tmp`, 'utf8')).toBe('não alterar')
    expect(readFileSync(dest).length).toBeGreaterThan(32)
    expect(JSON.parse(readFileSync(dest.replace(/\.png$/, '.json'), 'utf8')).design.layers).toEqual([])
    expect(readdirSync(dirs.composed).filter((name) => !previousFiles.has(name)).sort()).toEqual([
      'seguro.json', 'seguro.png', 'seguro.png.tmp',
    ])
  })

  it('lista e salva composto', async () => {
    const mod = await import('../papel-de-parede.mjs')
    const bundled = path.join(
      path.resolve('.'),
      'resources',
      'midia',
      'modulos',
      'papel-de-parede',
      'defaults',
    )
    if (existsSync(bundled)) {
      mod.ensurePapelDeParedeDefaults(path.join(root, 'Media'))
    } else {
      const dest = path.join(root, 'Media', 'modulos', 'papel-de-parede-projecao')
      mkdirSync(dest, { recursive: true })
      writeFileSync(path.join(dest, 'demo.png'), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    }

    const listed = mod.listPapelDeParede()
    expect(listed.ok).toBe(true)

    // 1x1 png
    const png =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    const saved = mod.saveComposedWallpaper({
      title: 'Teste',
      pngBase64: png,
      design: { layers: [] },
    })
    expect(saved.ok).toBe(true)
    expect(saved.fileName).toMatch(/\.png$/)

    const savedDesignOnly = mod.saveComposedWallpaper({
      title: 'So design',
      design: { bgRelativePath: null, layers: [{ id: 'c1', kind: 'clock' }] },
    })
    expect(savedDesignOnly.ok).toBe(true)
    expect(savedDesignOnly.fileName).toMatch(/\.png$/)
  })
})

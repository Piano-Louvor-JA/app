import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const showOpenDialog = vi.fn()
vi.mock('electron', () => ({ dialog: { showOpenDialog: (...args) => showOpenDialog(...args) } }))

let root = ''
vi.mock('../paths.mjs', () => ({ getWorkspacePaths: () => ({ media: path.join(root, 'Media') }) }))

const {
  deleteUserLiturgiaLogo,
  importUserLiturgiaLogo,
  listUserLiturgiaLogos,
  liturgiaLogoUserDir,
  safeLogoFileName,
} = await import('../liturgia-logos.mjs')

describe('liturgia-logos (logos do usuário)', () => {
  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'liturgia-logos-'))
    showOpenDialog.mockReset()
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('pasta Media/modulos/liturgia/logos/usuario', () => {
    expect(liturgiaLogoUserDir()).toBe(path.join(root, 'Media', 'modulos', 'liturgia', 'logos', 'usuario'))
    expect(existsSync(liturgiaLogoUserDir())).toBe(true)
  })

  it('nome seguro: sem acento, espaço ou caminho; só imagens', () => {
    expect(safeLogoFileName('Logo da Igreja Central.PNG')).toBe('Logo-da-Igreja-Central.png')
    expect(safeLogoFileName('Missão.jpeg')).toBe('Missao.jpg')
    expect(safeLogoFileName('../../x.webp')).toBe('x.webp')
    expect(safeLogoFileName('...png')).toBe('logo.png')
    expect(safeLogoFileName('virus.exe')).toBe('')
    expect(safeLogoFileName('')).toBe('')
  })

  it('importa, não sobrescreve, lista e exclui', async () => {
    const src = path.join(root, 'Minha Igreja.png')
    writeFileSync(src, 'png-1')
    showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [src] })
    const first = await importUserLiturgiaLogo(null)
    expect(first).toEqual({ ok: true, fileName: 'Minha-Igreja.png' })
    const second = await importUserLiturgiaLogo(null)
    expect(second.ok).toBe(true)
    expect(second.fileName).toMatch(/^Minha-Igreja-\d+\.png$/)
    expect(readFileSync(path.join(liturgiaLogoUserDir(), 'Minha-Igreja.png'), 'utf8')).toBe('png-1')
    // Caminho a partir do root (mkdtempSync): fixture isolada, sem tmp previsível.
    writeFileSync(path.join(root, 'Media', 'modulos', 'liturgia', 'logos', 'usuario', 'leia-me.txt'), 'x')
    expect(listUserLiturgiaLogos().map((file) => file.fileName).sort()).toEqual([second.fileName, 'Minha-Igreja.png'].sort())

    expect(deleteUserLiturgiaLogo('Minha-Igreja.png')).toEqual({ ok: true })
    expect(deleteUserLiturgiaLogo('Minha-Igreja.png')).toEqual({ ok: false, reason: 'missing' })
    expect(deleteUserLiturgiaLogo('../segredo.png')).toEqual({ ok: false, reason: 'invalid' })
    expect(deleteUserLiturgiaLogo('')).toEqual({ ok: false, reason: 'invalid' })
  })

  it('cancelado ou formato não suportado', async () => {
    showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] })
    expect(await importUserLiturgiaLogo(null)).toEqual({ ok: false, reason: 'cancelled' })
    showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [path.join(root, 'logo.svg')] })
    expect(await importUserLiturgiaLogo(null)).toEqual({ ok: false, reason: 'unsupported' })
  })
})

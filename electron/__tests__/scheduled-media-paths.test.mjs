// @vitest-environment node
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../windows-media-root.mjs', () => ({
  resolveMediaRoot: (userDataRoot) => join(userDataRoot, 'Media'),
}))

const {
  migrateScheduledMediaIntoModulos,
  resolveItensAgendadosRoot,
  resolveProvaiEVedeDir,
} = await import('../scheduled-media-paths.mjs')

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function scratch() {
  const dir = mkdtempSync(join(tmpdir(), 'sched-media-'))
  dirs.push(dir)
  return dir
}

describe('scheduled-media-paths', () => {
  it('resolve fica em Media/modulos/itens-agendados/provai-e-vede', () => {
    const media = '/data/Media'
    expect(resolveItensAgendadosRoot(media)).toBe(join(media, 'modulos', 'itens-agendados'))
    expect(resolveProvaiEVedeDir(media)).toBe(
      join(media, 'modulos', 'itens-agendados', 'provai-e-vede'),
    )
  })

  it('migra Media/provai-e-vede legado para modulos/itens-agendados', () => {
    const root = scratch()
    const media = join(root, 'Media')
    mkdirSync(join(media, 'provai-e-vede'), { recursive: true })
    writeFileSync(join(media, 'provai-e-vede', 'ep.mp4'), 'x')

    const report = migrateScheduledMediaIntoModulos(root)
    expect(report.migrated).toBe(true)
    expect(readFileSync(join(media, 'modulos', 'itens-agendados', 'provai-e-vede', 'ep.mp4'), 'utf8')).toBe(
      'x',
    )
    const legacy = join(media, 'provai-e-vede')
    expect(existsSync(legacy)).toBe(true)
    expect(lstatSync(legacy).isSymbolicLink()).toBe(true)
  })
})

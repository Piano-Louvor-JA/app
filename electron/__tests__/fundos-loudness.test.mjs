// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  FundosLoudness,
  ebur128Args,
  isFundosPath,
  parseEbur128Summary,
} from '../fundos-loudness.mjs'

// Resumo real do FFmpeg (ebur128=peak=true) medido em um fundo do app.
const SUMMARY = `[Parsed_ebur128_0 @ 0x5] Summary:

  Integrated loudness:
    I:         -23.5 LUFS
    Threshold: -33.9 LUFS

  Loudness range:
    LRA:         7.1 LU
    Threshold: -43.9 LUFS
    LRA low:   -28.2 LUFS
    LRA high:  -21.1 LUFS

  True peak:
    Peak:       -4.6 dBFS
`

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'fundos-loudness-'))
  dirs.push(root)
  const media = join(root, 'Media')
  mkdirSync(join(media, 'modulos/fundos-musicais/usuario'), { recursive: true })
  writeFileSync(join(media, 'modulos/fundos-musicais/apelo.mp3'), Buffer.alloc(100))
  const run = vi.fn(async () => ({ code: 0, stderr: `ruído\n${SUMMARY}` }))
  const getFfmpeg = vi.fn(async () => '/usr/bin/ffmpeg')
  const make = () =>
    new FundosLoudness({ cacheFile: join(root, 'cache.json'), mediaRoot: () => media, getFfmpeg, run })
  return { root, media, run, getFfmpeg, make }
}

describe('parseEbur128Summary', () => {
  it('lê loudness integrado e pico real do resumo', () => {
    expect(parseEbur128Summary(SUMMARY)).toEqual({ lufs: -23.5, peak: -4.6 })
  })

  it('sem resumo, silêncio ou sem pico', () => {
    expect(parseEbur128Summary('erro qualquer')).toBeNull()
    expect(parseEbur128Summary(SUMMARY.replace('-23.5 LUFS', '-70.0 LUFS'))).toBeNull()
    expect(parseEbur128Summary(SUMMARY.replace(/Peak:.*\n/, ''))).toEqual({ lufs: -23.5, peak: null })
  })
})

describe('isFundosPath', () => {
  it('só aceita arquivos dentro dos Fundos, sem ..', () => {
    expect(isFundosPath('modulos/fundos-musicais/a.mp3')).toBe(true)
    expect(isFundosPath('modulos/fundos-musicais/usuario/b.mp3')).toBe(true)
    expect(isFundosPath('music/a.mp3')).toBe(false)
    expect(isFundosPath('modulos/fundos-musicais/../../segredo')).toBe(false)
    expect(isFundosPath('modulos/fundos-musicais/')).toBe(false)
    expect(isFundosPath(null)).toBe(false)
  })
})

describe('FundosLoudness', () => {
  it('mede com ebur128 e guarda em cache (não mede de novo, nem após reabrir)', async () => {
    const { run, make, media } = setup()
    const first = make()
    expect(await first.measure('modulos/fundos-musicais/apelo.mp3')).toEqual({ ok: true, lufs: -23.5, peak: -4.6 })
    expect(run).toHaveBeenCalledTimes(1)
    expect(run.mock.calls[0][1]).toEqual(ebur128Args(join(media, 'modulos/fundos-musicais/apelo.mp3')))

    expect(await first.measure('modulos/fundos-musicais/apelo.mp3')).toMatchObject({ ok: true })
    expect(await make().measure('modulos/fundos-musicais/apelo.mp3')).toMatchObject({ ok: true, lufs: -23.5 })
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('arquivo alterado é medido de novo', async () => {
    const { run, make, media } = setup()
    const loudness = make()
    await loudness.measure('modulos/fundos-musicais/apelo.mp3')
    const file = join(media, 'modulos/fundos-musicais/apelo.mp3')
    writeFileSync(file, Buffer.alloc(200))
    utimesSync(file, new Date(2030, 0, 1), new Date(2030, 0, 1))
    await loudness.measure('modulos/fundos-musicais/apelo.mp3')
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('pedidos simultâneos do mesmo arquivo viram uma medição só; fila serial', async () => {
    const { run, make, media } = setup()
    writeFileSync(join(media, 'modulos/fundos-musicais/outro.mp3'), Buffer.alloc(10))
    let active = 0
    let maxActive = 0
    run.mockImplementation(async () => {
      active += 1
      maxActive = Math.max(maxActive, active)
      await new Promise((resolve) => setTimeout(resolve, 5))
      active -= 1
      return { code: 0, stderr: SUMMARY }
    })
    const loudness = make()
    await Promise.all([
      loudness.measure('modulos/fundos-musicais/apelo.mp3'),
      loudness.measure('modulos/fundos-musicais/apelo.mp3'),
      loudness.measure('modulos/fundos-musicais/outro.mp3'),
    ])
    expect(run).toHaveBeenCalledTimes(2)
    expect(maxActive).toBe(1)
  })

  it('caminho inválido, arquivo ausente, sem FFmpeg e saída ilegível', async () => {
    const { run, make, getFfmpeg } = setup()
    const loudness = make()
    expect(await loudness.measure('../etc/passwd')).toEqual({ ok: false, reason: 'invalid-path' })
    expect(await loudness.measure('modulos/fundos-musicais/nao-existe.mp3')).toEqual({ ok: false, reason: 'missing' })

    getFfmpeg.mockResolvedValueOnce(null)
    expect(await loudness.measure('modulos/fundos-musicais/apelo.mp3')).toEqual({ ok: false, reason: 'no-ffmpeg' })
    expect(getFfmpeg).toHaveBeenCalledWith({ install: false })

    getFfmpeg.mockRejectedValueOnce(new Error('falhou'))
    expect(await loudness.measure('modulos/fundos-musicais/apelo.mp3')).toEqual({ ok: false, reason: 'no-ffmpeg' })

    run.mockResolvedValueOnce({ code: 1, stderr: 'Invalid data found' })
    expect(await loudness.measure('modulos/fundos-musicais/apelo.mp3')).toEqual({ ok: false, reason: 'unmeasurable' })
  })

  it('cache corrompido ou de outra versão é ignorado', async () => {
    const { root, run, make } = setup()
    writeFileSync(join(root, 'cache.json'), '{quebrado')
    await make().measure('modulos/fundos-musicais/apelo.mp3')
    writeFileSync(join(root, 'cache.json'), JSON.stringify({ v: 99, items: {} }))
    await make().measure('modulos/fundos-musicais/apelo.mp3')
    expect(run).toHaveBeenCalledTimes(2)
  })
})

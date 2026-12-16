// @vitest-environment node
import { mkdtempSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  deleteFundoVideo,
  importFundoVideo,
  isFundosVideoFile,
  listVideosInDir,
  safeVideoFileName,
  sanitizeVideoBase,
  uniqueFileName,
  validateSystemVideoPath,
  videoConvertArgs,
  videoStripAudioArgs,
  parseVideoStreamInfo,
  isBrowserPlayableVideo,
} from '../fundos-video.mjs'

const MPEG4 =
  '  Stream #0:0[0x1](und): Video: mpeg4 (Simple Profile) (mp4v / 0x7634706D), yuv420p, 1920x1080 [SAR 1:1 DAR 16:9], 2500 kb/s, 29.97 fps'
const H264 =
  '  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709, progressive), 1280x720, 1000 kb/s'
const H264_10BIT = '  Stream #0:0: Video: h264 (High 10), yuv420p10le(tv), 1920x1080'
const HEVC = '  Stream #0:0[0x1](und): Video: hevc (Main) (hvc1 / 0x31637668), yuv420p(tv), 3840x2160'

let dir
let src
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'fundos-video-'))
  src = mkdtempSync(path.join(os.tmpdir(), 'fundos-video-src-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
  rmSync(src, { recursive: true, force: true })
})

describe('fundos-video', () => {
  it('reconhece só vídeos tocáveis', () => {
    expect(isFundosVideoFile('a.mp4')).toBe(true)
    expect(isFundosVideoFile('a.WEBM')).toBe(true)
    expect(isFundosVideoFile('a.mp3')).toBe(false)
    expect(isFundosVideoFile('a.mov')).toBe(false)
  })

  it('nome seguro: sem pasta nem traversal', () => {
    expect(safeVideoFileName('01-aurora.mp4')).toBe('01-aurora.mp4')
    expect(safeVideoFileName('../x.mp4')).toBeNull()
    expect(safeVideoFileName('a/b.mp4')).toBeNull()
    expect(safeVideoFileName('a.mp3')).toBeNull()
    expect(safeVideoFileName('')).toBeNull()
  })

  it('caminho remoto só em modulos/fundos-musicais/sistemas/<arquivo>.mp4', () => {
    expect(validateSystemVideoPath('modulos/fundos-musicais/sistemas/01-a.mp4', '01-a.mp4')).toBe('01-a.mp4')
    expect(validateSystemVideoPath('/modulos/fundos-musicais/sistemas/01-a.mp4', '01-a.mp4')).toBe('01-a.mp4')
    expect(validateSystemVideoPath('modulos/fundos-musicais/01-a.mp4', '01-a.mp4')).toBeNull()
    expect(validateSystemVideoPath('modulos/fundos-musicais/sistemas/01-a.mp4', '02-b.mp4')).toBeNull()
    expect(validateSystemVideoPath('modulos/fundos-musicais/sistemas/01-a.webm', '01-a.webm')).toBeNull()
  })

  it('lista vídeos e ignora áudios e pastas', async () => {
    writeFileSync(path.join(dir, 'b.mp4'), 'xx')
    writeFileSync(path.join(dir, 'a.webm'), 'x')
    writeFileSync(path.join(dir, 'musica.mp3'), 'x')
    const files = await listVideosInDir(dir)
    expect(files.map((f) => f.fileName)).toEqual(['a.webm', 'b.mp4'])
    expect(files[1].bytes).toBe(2)
    await expect(listVideosInDir(path.join(dir, 'nao-existe'))).resolves.toEqual([])
  })

  it('nomes: sanitiza e evita sobrescrever', () => {
    expect(sanitizeVideoBase('Céu Azul (HD)!')).toBe('ceu-azul-hd')
    expect(sanitizeVideoBase('***')).toMatch(/^video-\d+$/)
    writeFileSync(path.join(dir, 'ceu.mp4'), 'x')
    expect(uniqueFileName(dir, 'ceu', '.mp4')).toBe('ceu-2.mp4')
  })

  it('com ffmpeg, mp4/webm importado perde a faixa de áudio (sem recodificar)', async () => {
    const file = path.join(src, 'Com Som.mp4')
    writeFileSync(file, 'video+audio')
    const run = vi.fn(async (_bin, args) => {
      if (args[0] === '-hide_banner') return { code: 1, stderr: H264 }
      writeFileSync(args.at(-1), 'so-video')
      return { code: 0, stderr: '' }
    })
    const result = await importFundoVideo(file, dir, { ffmpeg: 'ff', run })
    expect(result).toMatchObject({ ok: true, fileName: 'com-som.mp4' })
    const args = run.mock.calls[1][1]
    expect(args).toEqual(videoStripAudioArgs(file, path.join(dir, 'com-som.mp4')))
    expect(args).toEqual(expect.arrayContaining(['-an', '-c', 'copy']))
    expect(readFileSync(path.join(dir, 'com-som.mp4'), 'utf8')).toBe('so-video')
    expect(videoStripAudioArgs('a.webm', 'b.webm')).not.toContain('-movflags')
  })

  it('mp4 com codec que o navegador não toca (MPEG-4 Part 2, HEVC, 10-bit) é convertido para H.264', async () => {
    for (const stderr of [MPEG4, HEVC, H264_10BIT]) {
      const file = path.join(src, 'antigo.mp4')
      writeFileSync(file, 'x')
      const run = vi.fn(async (_bin, args) => {
        if (args[0] === '-hide_banner') return { code: 1, stderr }
        writeFileSync(args.at(-1), 'h264')
        return { code: 0, stderr: '' }
      })
      const result = await importFundoVideo(file, dir, { ffmpeg: 'ff', run })
      expect(result).toMatchObject({ ok: true })
      expect(run.mock.calls[1][1]).toEqual(videoConvertArgs(file, path.join(dir, result.fileName)))
      expect(run.mock.calls[1][1]).toContain('libx264')
    }
  })

  it('lê codec e pixel da saída do ffmpeg', () => {
    expect(parseVideoStreamInfo(MPEG4)).toEqual({ codec: 'mpeg4', pixFmt: 'yuv420p' })
    expect(parseVideoStreamInfo(H264)).toEqual({ codec: 'h264', pixFmt: 'yuv420p' })
    expect(parseVideoStreamInfo(H264_10BIT)).toEqual({ codec: 'h264', pixFmt: 'yuv420p10le' })
    expect(parseVideoStreamInfo('sem vídeo')).toBeNull()
    expect(isBrowserPlayableVideo({ codec: 'vp9', pixFmt: 'yuv420p' })).toBe(true)
    expect(isBrowserPlayableVideo({ codec: 'hevc', pixFmt: 'yuv420p' })).toBe(false)
  })

  it('se tirar o áudio falhar, copia o original (a projeção é sempre muda)', async () => {
    const file = path.join(src, 'x.webm')
    writeFileSync(file, 'orig')
    const run = vi.fn(async (_bin, args) => {
      if (args[0] === '-hide_banner') return { code: 1, stderr: '' }
      writeFileSync(args.at(-1), 'parcial')
      return { code: 1, stderr: 'erro' }
    })
    const result = await importFundoVideo(file, dir, { ffmpeg: 'ff', run })
    expect(result).toMatchObject({ ok: true, fileName: 'x.webm' })
    expect(readFileSync(path.join(dir, 'x.webm'), 'utf8')).toBe('orig')
  })

  it('importa mp4 copiando, sem ffmpeg', async () => {
    const file = path.join(src, 'Meu Fundo.mp4')
    writeFileSync(file, 'video')
    const run = vi.fn()
    const result = await importFundoVideo(file, dir, { ffmpeg: null, run })
    expect(result).toEqual({ ok: true, fileName: 'meu-fundo.mp4', title: null })
    expect(readFileSync(path.join(dir, 'meu-fundo.mp4'), 'utf8')).toBe('video')
    expect(run).not.toHaveBeenCalled()
  })

  it('converte mov para mp4 mudo com ffmpeg', async () => {
    const file = path.join(src, 'clip.mov')
    writeFileSync(file, 'mov')
    const run = vi.fn(async (_bin, args) => {
      writeFileSync(args.at(-1), 'mp4')
      return { code: 0, stderr: '' }
    })
    const result = await importFundoVideo(file, dir, { ffmpeg: '/usr/bin/ffmpeg', run })
    expect(result).toMatchObject({ ok: true, fileName: 'clip.mp4' })
    expect(run.mock.calls[0][1]).toEqual(videoConvertArgs(file, path.join(dir, 'clip.mp4')))
    expect(run.mock.calls[0][1]).toContain('-an')
  })

  it('falhas de importação', async () => {
    const txt = path.join(src, 'a.txt')
    writeFileSync(txt, 'x')
    await expect(importFundoVideo(txt, dir, { ffmpeg: null, run: vi.fn() })).resolves.toEqual({ ok: false, reason: 'unsupported' })
    const mov = path.join(src, 'a.mov')
    writeFileSync(mov, 'x')
    await expect(importFundoVideo(mov, dir, { ffmpeg: null, run: vi.fn() })).resolves.toEqual({ ok: false, reason: 'ffmpeg_missing' })
    const run = vi.fn(async (_bin, args) => {
      writeFileSync(args.at(-1), 'parcial')
      return { code: 1, stderr: 'linha 1\nerro final\n' }
    })
    await expect(importFundoVideo(mov, dir, { ffmpeg: 'ff', run })).resolves.toEqual({
      ok: false,
      reason: 'convert_failed',
      details: 'erro final',
    })
    expect(existsSync(path.join(dir, 'a.mp4'))).toBe(false)
  })

  it('exclui só arquivo de vídeo válido dentro da pasta', async () => {
    writeFileSync(path.join(dir, 'a.mp4'), 'x')
    await expect(deleteFundoVideo(dir, 'a.mp4')).resolves.toEqual({ ok: true, fileName: 'a.mp4' })
    expect(existsSync(path.join(dir, 'a.mp4'))).toBe(false)
    await expect(deleteFundoVideo(dir, 'a.mp4')).resolves.toEqual({ ok: true, missing: true })
    await expect(deleteFundoVideo(dir, '../a.mp4')).resolves.toEqual({ ok: false, reason: 'invalid_file' })
    await expect(deleteFundoVideo(dir, 'a.mp3')).resolves.toEqual({ ok: false, reason: 'invalid_file' })
  })
})

// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  VideoCompat,
  buildTranscodeArgs,
  cacheKey,
  createFfmpegResolver,
  replaceWithPlayableCopy,
  setSharedVideoCompat,
  sharedVideoCompat,
  parseFfmpegInfo,
  parseProgressSeconds,
  transcodePlan,
} from '../video-compat.mjs'

/** Saída real de `ffmpeg -i` do caso do usuário (mp4v + AAC). */
const MP4V_AAC = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from '/x/063 - EP 63.mp4':
  Metadata:
    major_brand     : isom
  Duration: 00:03:42.75, start: 0.000000, bitrate: 2669 kb/s
  Stream #0:0[0x1](und): Video: mpeg4 (Simple Profile) (mp4v / 0x7634706D), yuv420p, 1920x1080 [SAR 1:1 DAR 16:9], 2511 kb/s, 29.97 fps, 29.97 tbr, 11988 tbn (default)
    Metadata:
      handler_name    : VideoHandler
  Stream #0:1[0x2](eng): Audio: aac (LC) (mp4a / 0x6134706D), 44100 Hz, stereo, fltp, 151 kb/s (default)
At least one output file must be specified`

const H264_AAC = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'a.mp4':
  Duration: 00:00:10.50, start: 0.000000, bitrate: 900 kb/s
  Stream #0:0(und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709), 1280x720, 800 kb/s, 30 fps
  Stream #0:1(und): Audio: aac (LC) (mp4a / 0x6134706D), 48000 Hz, stereo, fltp, 128 kb/s`

const H264_10BIT = `Input #0, matroska,webm, from 'b.mkv':
  Duration: 00:01:00.00, start: 0.000000, bitrate: 900 kb/s
  Stream #0:0: Video: h264 (High 10), yuv420p10le(tv, bt709, progressive), 1920x1080, SAR 1:1 DAR 16:9, 23.98 fps
  Stream #0:1(por): Audio: ac3, 48000 Hz, 5.1(side), fltp, 384 kb/s`

const AVI_H264_MP3 = `Input #0, avi, from 'c.avi':
  Duration: 00:00:05.00, start: 0.000000, bitrate: 900 kb/s
  Stream #0:0: Video: h264 (High) (H264 / 0x34363248), yuv420p, 640x360, 25 fps
  Stream #0:1: Audio: mp3 (U[0][0][0] / 0x0055), 44100 Hz, stereo, fltp, 128 kb/s`

const OGV_THEORA = `Input #0, ogg, from 'd.ogv':
  Duration: 00:00:20.00, start: 0.000000, bitrate: 500 kb/s
  Stream #0:0: Video: theora, yuv420p, 640x360, 25 fps
  Stream #0:1: Audio: vorbis, 44100 Hz, stereo, fltp, 112 kb/s`

const MP3_WITH_COVER = `Input #0, mp3, from 'e.mp3':
  Duration: 00:04:00.00, start: 0.025057, bitrate: 320 kb/s
  Stream #0:0: Audio: mp3, 44100 Hz, stereo, fltp, 320 kb/s
  Stream #0:1: Video: mjpeg (Baseline), yuvj420p(pc, bt470bg/unknown/unknown), 500x500, 90k tbr, 90k tbn (attached pic)`

describe('parseFfmpegInfo', () => {
  it('lê contêiner, duração e as trilhas do caso real (mp4v + AAC)', () => {
    expect(parseFfmpegInfo(MP4V_AAC)).toEqual({
      container: 'mov,mp4,m4a,3gp,3g2,mj2',
      durationMs: 222750,
      video: { codec: 'mpeg4', profile: 'Simple Profile', pixFmt: 'yuv420p' },
      audio: { codec: 'aac' },
    })
  })

  it('ignora capa embutida (attached pic) — arquivo de áudio puro', () => {
    const info = parseFfmpegInfo(MP3_WITH_COVER)
    expect(info.video).toBeNull()
    expect(info.audio).toEqual({ codec: 'mp3' })
  })

  it('saída sem Input (arquivo inválido) vira null', () => {
    expect(parseFfmpegInfo('/x: Invalid data found when processing input')).toBeNull()
  })

  it('duração N/A vira 0', () => {
    const info = parseFfmpegInfo(`Input #0, mpeg, from 'f.mpg':\n  Duration: N/A, bitrate: N/A\n  Stream #0:0[0x1e0]: Video: mpeg2video (Main), yuv420p(tv, top first), 720x480`)
    expect(info.durationMs).toBe(0)
    expect(info.video.codec).toBe('mpeg2video')
  })
})

describe('transcodePlan', () => {
  it('H.264 8-bit + AAC em MP4 toca direto', () => {
    expect(transcodePlan(parseFfmpegInfo(H264_AAC))).toBeNull()
  })

  it('mp4v + AAC: recodifica o vídeo e copia o áudio', () => {
    expect(transcodePlan(parseFfmpegInfo(MP4V_AAC))).toEqual({ video: 'encode', audio: 'copy' })
  })

  it('H.264 10-bit + AC-3: recodifica os dois', () => {
    expect(transcodePlan(parseFfmpegInfo(H264_10BIT))).toEqual({ video: 'encode', audio: 'encode' })
  })

  it('AVI com codecs compatíveis: só troca o contêiner', () => {
    expect(transcodePlan(parseFfmpegInfo(AVI_H264_MP3))).toEqual({ video: 'copy', audio: 'copy' })
  })

  it('Theora (.ogv): recodifica vídeo e áudio Vorbis vai para AAC no MP4', () => {
    expect(transcodePlan(parseFfmpegInfo(OGV_THEORA))).toEqual({ video: 'encode', audio: 'encode' })
  })

  it('sem trilha de vídeo (áudio puro) nunca converte', () => {
    expect(transcodePlan(parseFfmpegInfo(MP3_WITH_COVER))).toBeNull()
  })

  it('vídeo sem áudio: plano sem áudio', () => {
    const info = parseFfmpegInfo(`Input #0, avi, from 'g.avi':\n  Duration: 00:00:01.00\n  Stream #0:0: Video: msmpeg4v3 (DIV3), yuv420p, 320x240`)
    expect(transcodePlan(info)).toEqual({ video: 'encode', audio: 'none' })
  })
})

describe('buildTranscodeArgs', () => {
  it('encode + copy com faststart e só vídeo/áudio principais', () => {
    const args = buildTranscodeArgs('/in.mp4', '/out.part.mp4', { video: 'encode', audio: 'copy' })
    expect(args.slice(0, 4)).toEqual(['-hide_banner', '-nostdin', '-y', '-i'])
    expect(args).toContain('/in.mp4')
    expect(args.join(' ')).toContain('-map 0:v:0 -map 0:a:0?')
    expect(args.join(' ')).toContain('-c:v libx264')
    expect(args.join(' ')).toContain('-pix_fmt yuv420p')
    expect(args.join(' ')).toContain('-c:a copy')
    expect(args.join(' ')).toContain('-movflags +faststart')
    expect(args.at(-1)).toBe('/out.part.mp4')
  })

  it('copy + encode e sem áudio', () => {
    expect(buildTranscodeArgs('i', 'o', { video: 'copy', audio: 'encode' }).join(' ')).toContain('-c:v copy -c:a aac')
    expect(buildTranscodeArgs('i', 'o', { video: 'encode', audio: 'none' })).toContain('-an')
  })
})

describe('parseProgressSeconds', () => {
  it('lê o time= da linha de progresso do ffmpeg', () => {
    expect(parseProgressSeconds('frame= 120 fps=60 q=28.0 size=1024kB time=00:01:02.50 bitrate=...')).toBe(62.5)
    expect(parseProgressSeconds('sem progresso')).toBeNull()
  })
})

describe('cacheKey', () => {
  it('muda com caminho, tamanho ou data de modificação', () => {
    const base = cacheKey('/a.mp4', 10, 1000)
    expect(base).toMatch(/^[0-9a-f]{40}$/)
    expect(cacheKey('/a.mp4', 10, 1000)).toBe(base)
    expect(cacheKey('/b.mp4', 10, 1000)).not.toBe(base)
    expect(cacheKey('/a.mp4', 11, 1000)).not.toBe(base)
    expect(cacheKey('/a.mp4', 10, 1001)).not.toBe(base)
  })
})

describe('VideoCompat', () => {
  let dir
  let input
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'video-compat-'))
    input = path.join(dir, 'in.mp4')
    writeFileSync(input, 'video')
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  /** ffmpeg falso: `-i` só devolve a saída; conversão escreve o arquivo de saída. */
  function fakeFfmpeg(info, { failConvert = false } = {}) {
    const calls = []
    return {
      calls,
      inspect: vi.fn(async () => ({ code: 1, stderr: info })),
      run: vi.fn(async (args, onStderr) => {
        calls.push(args)
        onStderr?.('frame=1 time=00:01:51.37 bitrate=1')
        if (failConvert) return { code: 1, stderr: 'boom' }
        writeFileSync(args.at(-1), 'converted')
        return { code: 0, stderr: '' }
      }),
    }
  }

  function make(ff, extra = {}) {
    return new VideoCompat({
      cacheDir: path.join(dir, 'cache'),
      getFfmpeg: async () => '/usr/bin/ffmpeg',
      inspectWith: (_bin, file) => ff.inspect(file),
      runWith: (_bin, args, onStderr) => ff.run(args, onStderr),
      ...extra,
    })
  }

  it('vídeo compatível devolve o próprio arquivo, sem converter', async () => {
    const ff = fakeFfmpeg(H264_AAC)
    const compat = make(ff)
    expect(await compat.ensurePlayable(input)).toEqual({ path: input, converted: false })
    expect(ff.run).not.toHaveBeenCalled()
  })

  it('mp4v converte uma vez, reporta progresso e reaproveita o cache', async () => {
    const ff = fakeFfmpeg(MP4V_AAC)
    const progress = []
    const compat = make(ff, { onProgress: (p) => progress.push(p) })
    const first = await compat.ensurePlayable(input)
    expect(first.converted).toBe(true)
    expect(existsSync(first.path)).toBe(true)
    expect(path.dirname(first.path)).toBe(path.join(dir, 'cache'))
    expect(progress.some((p) => p.state === 'converting' && p.percent === 50)).toBe(true)
    expect(progress.at(-1)).toMatchObject({ state: 'done', file: input })
    // nenhum .part sobra
    expect(readdirSync(path.join(dir, 'cache')).filter((f) => f.includes('.part'))).toEqual([])

    const second = await compat.ensurePlayable(input)
    expect(second).toEqual(first)
    expect(ff.run).toHaveBeenCalledTimes(1)
    expect(compat.cachedPlayable(input)).toBe(first.path)
  })

  it('chamadas simultâneas do mesmo arquivo compartilham uma conversão', async () => {
    const ff = fakeFfmpeg(MP4V_AAC)
    const compat = make(ff)
    const [a, b] = await Promise.all([compat.ensurePlayable(input), compat.ensurePlayable(input)])
    expect(a).toEqual(b)
    expect(ff.run).toHaveBeenCalledTimes(1)
  })

  it('arquivo alterado gera nova conversão', async () => {
    const ff = fakeFfmpeg(MP4V_AAC)
    const compat = make(ff)
    const first = await compat.ensurePlayable(input)
    writeFileSync(input, 'video alterado')
    const second = await compat.ensurePlayable(input)
    expect(second.path).not.toBe(first.path)
    expect(ff.run).toHaveBeenCalledTimes(2)
  })

  it('falha na conversão devolve o original e avisa erro (nunca bloqueia)', async () => {
    const ff = fakeFfmpeg(MP4V_AAC, { failConvert: true })
    const progress = []
    const compat = make(ff, { onProgress: (p) => progress.push(p) })
    expect(await compat.ensurePlayable(input)).toEqual({ path: input, converted: false })
    expect(progress.at(-1)).toMatchObject({ state: 'error', file: input })
    expect(compat.cachedPlayable(input)).toBeNull()
  })

  it('sem FFmpeg disponível devolve o original', async () => {
    const ff = fakeFfmpeg(MP4V_AAC)
    const compat = make(ff, { getFfmpeg: async () => null })
    expect(await compat.ensurePlayable(input)).toEqual({ path: input, converted: false })
    expect(ff.inspect).not.toHaveBeenCalled()
  })

  it('install:false é repassado ao resolver do FFmpeg', async () => {
    const getFfmpeg = vi.fn(async () => null)
    const compat = make(fakeFfmpeg(MP4V_AAC), { getFfmpeg })
    await compat.ensurePlayable(input, { install: false })
    expect(getFfmpeg).toHaveBeenCalledWith({ install: false })
  })

  it('arquivo inexistente devolve o caminho sem tocar no FFmpeg', async () => {
    const ff = fakeFfmpeg(MP4V_AAC)
    const compat = make(ff)
    const missing = path.join(dir, 'nao-existe.mp4')
    expect(await compat.ensurePlayable(missing)).toEqual({ path: missing, converted: false })
    expect(ff.inspect).not.toHaveBeenCalled()
  })

  it('durationMs usa a mesma inspeção', async () => {
    const compat = make(fakeFfmpeg(MP4V_AAC))
    expect(await compat.durationMs(input)).toBe(222750)
  })

  it('prune remove cópias sem uso há mais de 60 dias', async () => {
    const compat = make(fakeFfmpeg(MP4V_AAC))
    const { path: out } = await compat.ensurePlayable(input)
    const old = (Date.now() - 61 * 24 * 60 * 60 * 1000) / 1000
    utimesSync(out, old, old)
    const fresh = path.join(dir, 'cache', 'fresh.mp4')
    writeFileSync(fresh, 'x')
    await compat.prune()
    expect(existsSync(out)).toBe(false)
    expect(existsSync(fresh)).toBe(true)
    expect(statSync(fresh).isFile()).toBe(true)
  })
})

describe('createFfmpegResolver', () => {
  const tools = (managed = null) => ({
    paths: () => ({ ffmpeg: managed }),
    ensureFfmpeg: vi.fn(async () => '/bin/managed-ffmpeg'),
  })

  it('prefere o gerenciado já instalado', async () => {
    const resolve = createFfmpegResolver({ tools: tools('/m/ffmpeg'), canInstall: true, exists: () => true })
    expect(await resolve({ install: true })).toBe('/m/ffmpeg')
  })

  it('usa o do sistema quando existe', async () => {
    const t = tools()
    const resolve = createFfmpegResolver({ tools: t, canInstall: true, candidates: ['/a', '/b'], exists: (f) => f === '/b' })
    expect(await resolve({ install: true })).toBe('/b')
    expect(t.ensureFfmpeg).not.toHaveBeenCalled()
  })

  it('install:true espera o download; install:false dispara em segundo plano e devolve null', async () => {
    const t = tools()
    const resolve = createFfmpegResolver({ tools: t, canInstall: true, candidates: [], exists: () => false })
    expect(await resolve({ install: true })).toBe('/bin/managed-ffmpeg')
    t.ensureFfmpeg.mockClear()
    expect(await resolve({ install: false })).toBeNull()
    expect(t.ensureFfmpeg).toHaveBeenCalledTimes(1)
  })

  it('sem permissão de instalar (loja) e sem sistema: null', async () => {
    const t = tools()
    const resolve = createFfmpegResolver({ tools: t, canInstall: false, candidates: [], exists: () => false })
    expect(await resolve({ install: true })).toBeNull()
    expect(t.ensureFfmpeg).not.toHaveBeenCalled()
  })

  it('registro compartilhado', () => {
    const compat = { marker: true }
    setSharedVideoCompat(compat)
    expect(sharedVideoCompat()).toBe(compat)
    setSharedVideoCompat(null)
  })
})

describe('replaceWithPlayableCopy', () => {
  let dir
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'video-compat-replace-'))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  const compatReturning = (result) => ({ ensurePlayable: vi.fn(async () => result) })

  it('compatível: mantém o arquivo', async () => {
    const file = path.join(dir, 'video-1.mp4')
    writeFileSync(file, 'orig')
    expect(await replaceWithPlayableCopy(compatReturning({ path: file, converted: false }), file)).toBe(file)
    expect(readFileSync(file, 'utf8')).toBe('orig')
  })

  it('mesmo nome .mp4: sobrescreve com a cópia convertida', async () => {
    const file = path.join(dir, 'video-1.mp4')
    const converted = path.join(dir, 'cache.mp4')
    writeFileSync(file, 'orig')
    writeFileSync(converted, 'h264')
    expect(await replaceWithPlayableCopy(compatReturning({ path: converted, converted: true }), file)).toBe(file)
    expect(readFileSync(file, 'utf8')).toBe('h264')
    expect(existsSync(converted)).toBe(true)
  })

  it('outra extensão (.ogv): grava .mp4 e apaga o original', async () => {
    const file = path.join(dir, 'video-1.ogv')
    const converted = path.join(dir, 'cache.mp4')
    writeFileSync(file, 'theora')
    writeFileSync(converted, 'h264')
    const out = await replaceWithPlayableCopy(compatReturning({ path: converted, converted: true }), file)
    expect(out).toBe(path.join(dir, 'video-1.mp4'))
    expect(readFileSync(out, 'utf8')).toBe('h264')
    expect(existsSync(file)).toBe(false)
  })

  it('sem compat: devolve o original', async () => {
    expect(await replaceWithPlayableCopy(null, '/x.mp4')).toBe('/x.mp4')
  })
})

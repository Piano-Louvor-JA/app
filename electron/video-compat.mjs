/**
 * Compatibilidade de vídeo local com o player do Piano (Chromium do Electron).
 *
 * O Chromium não decodifica MPEG-4 Part 2 (mp4v/Xvid), MPEG-2, WMV, Theora,
 * H.264 10-bit etc., e não abre AVI/WMV/FLV como contêiner. Nesses casos ele
 * descarta a trilha de vídeo e toca só o áudio, sem erro. Aqui o FFmpeg inspeciona
 * o arquivo e, se preciso, gera uma cópia MP4 (H.264 + AAC) em cache.
 * SPEC: .planning/video-compat/SPEC.md
 */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import { copyFile, mkdir, readdir, rename, rm, stat, utimes } from 'node:fs/promises'
import path from 'node:path'

import { execTool, minimalEnv } from './online-video/tools.mjs'

/** Cópias sem uso por mais tempo que isso saem no boot. */
export const PRUNE_AFTER_MS = 60 * 24 * 60 * 60 * 1000
const INSPECT_TIMEOUT_MS = 30_000

/** Codecs de vídeo que o Chromium do Electron toca (HEVC depende do hardware). */
const PLAYABLE_VIDEO = new Set(['h264', 'hevc', 'av1', 'vp8', 'vp9'])
/** Vídeo que pode ir para o MP4 sem recodificar. */
const MP4_COPY_VIDEO = new Set(['h264', 'hevc', 'av1', 'vp9'])
const PLAYABLE_AUDIO = new Set(['aac', 'mp3', 'opus', 'vorbis', 'flac'])
/** Áudio que pode ir para o MP4 sem recodificar. */
const MP4_COPY_AUDIO = new Set(['aac', 'mp3', 'opus', 'flac'])
const PLAYABLE_CONTAINERS = ['mp4', 'mov', 'matroska', 'webm']

/**
 * @typedef {{ codec: string, profile: string | null, pixFmt: string | null }} VideoStream
 * @typedef {{ container: string, durationMs: number, video: VideoStream | null, audio: { codec: string } | null }} MediaInfo
 * @typedef {{ video: 'copy' | 'encode', audio: 'copy' | 'encode' | 'none' }} TranscodePlan
 */

/** Divide por vírgula fora de parênteses (`yuv420p(tv, bt709)` fica inteiro). */
function splitTopLevel(text) {
  const parts = []
  let depth = 0
  let current = ''
  for (const char of text) {
    if (char === '(') depth += 1
    if (char === ')') depth = Math.max(0, depth - 1)
    if (char === ',' && depth === 0) {
      parts.push(current.trim())
      current = ''
    } else {
      current += char
    }
  }
  if (current.trim()) parts.push(current.trim())
  return parts
}

/** @param {string} desc ex.: `mpeg4 (Simple Profile) (mp4v / 0x7634706D), yuv420p, 1920x1080` */
function parseVideoDesc(desc) {
  const [head = '', second = ''] = splitTopLevel(desc)
  const codec = head.split(/[\s(]/)[0] ?? ''
  // 1º parêntese sem " / " é o perfil; o com " / " é a tag do contêiner.
  const profile = [...head.matchAll(/\(([^()]*)\)/g)].map((m) => m[1]).find((p) => !p.includes(' / ')) ?? null
  const pixFmt = second ? second.replace(/\(.*$/, '').trim() || null : null
  return { codec, profile, pixFmt }
}

/**
 * Lê a saída de `ffmpeg -i` (stderr).
 * @param {string} stderr
 * @returns {MediaInfo | null}
 */
export function parseFfmpegInfo(stderr) {
  const input = /^Input #\d+, (.+?), from /m.exec(stderr)
  if (!input) return null
  const duration = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr)
  const durationMs = duration
    ? Math.round((Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3])) * 1000)
    : 0
  /** @type {VideoStream | null} */
  let video = null
  /** @type {{ codec: string } | null} */
  let audio = null
  for (const match of stderr.matchAll(/^\s*Stream #\d+:\d+[^:]*: (Video|Audio): (.+)$/gm)) {
    const [, kind, desc] = match
    if (kind === 'Video' && !video && !desc.includes('(attached pic)')) video = parseVideoDesc(desc)
    if (kind === 'Audio' && !audio) audio = { codec: desc.split(/[\s(,]/)[0] ?? '' }
  }
  return { container: input[1], durationMs, video, audio }
}

/** H.264 só toca em 8 bits 4:2:0 (High 10, 4:2:2 e 4:4:4 não decodificam). */
function isPlayableVideo(video) {
  if (!PLAYABLE_VIDEO.has(video.codec)) return false
  if (video.codec !== 'h264') return true
  const profile = video.profile ?? ''
  const pixFmt = video.pixFmt ?? ''
  return !/10|4:2:2|4:4:4/.test(profile) && !/(10|12)(le|be)|422|444/.test(pixFmt)
}

/**
 * `null` = toca direto. Caso contrário, o que fazer com cada trilha ao gerar o MP4.
 * @param {MediaInfo | null} info
 * @returns {TranscodePlan | null}
 */
export function transcodePlan(info) {
  if (!info || !info.video) return null
  const videoOk = isPlayableVideo(info.video)
  const audioOk = !info.audio || PLAYABLE_AUDIO.has(info.audio.codec)
  const containerOk = PLAYABLE_CONTAINERS.some((name) => info.container.split(',').includes(name))
  if (videoOk && audioOk && containerOk) return null
  return {
    video: videoOk && MP4_COPY_VIDEO.has(info.video.codec) ? 'copy' : 'encode',
    audio: !info.audio ? 'none' : MP4_COPY_AUDIO.has(info.audio.codec) ? 'copy' : 'encode',
  }
}

/**
 * @param {string} input @param {string} output @param {TranscodePlan} plan
 * @returns {string[]}
 */
export function buildTranscodeArgs(input, output, plan) {
  const args = ['-hide_banner', '-nostdin', '-y', '-i', input, '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn']
  if (plan.video === 'copy') {
    args.push('-c:v', 'copy')
  } else {
    // libx264 + yuv420p exige largura/altura pares.
    args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2')
  }
  if (plan.audio === 'none') args.push('-an')
  else if (plan.audio === 'copy') args.push('-c:a', 'copy')
  else args.push('-c:a', 'aac', '-b:a', '192k')
  args.push('-movflags', '+faststart', output)
  return args
}

/** @param {string} line @returns {number | null} segundos de `time=hh:mm:ss.xx` */
export function parseProgressSeconds(line) {
  const match = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(line)
  if (!match) return null
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
}

/** @param {string} file @param {number} size @param {number} mtimeMs */
export function cacheKey(file, size, mtimeMs) {
  return createHash('sha1').update(`${file}\0${size}\0${mtimeMs}`).digest('hex')
}

function defaultInspect(bin, file) {
  // `-i` sem saída termina com código 1; a informação vem no stderr.
  return execTool(bin, ['-hide_banner', '-i', file], { timeoutMs: INSPECT_TIMEOUT_MS, env: minimalEnv() })
}

/** @returns {Promise<{ code: number, stderr: string }>} */
function defaultRun(bin, args, onStderr) {
  return new Promise((resolve) => {
    let tail = ''
    const proc = spawn(bin, args, { env: minimalEnv(), windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    proc.stderr.setEncoding('utf8')
    proc.stderr.on('data', (chunk) => {
      tail = (tail + chunk).slice(-4000)
      onStderr?.(chunk)
    })
    proc.on('error', (error) => resolve({ code: 1, stderr: error.message }))
    proc.on('close', (code) => resolve({ code: code ?? 1, stderr: tail }))
  })
}

/**
 * @typedef {{ state: 'converting' | 'done' | 'error', file: string, percent?: number }} VideoCompatProgress
 */
export class VideoCompat {
  /**
   * @param {{ cacheDir: string, getFfmpeg: (opts: { install: boolean }) => Promise<string | null>,
   *   inspectWith?: (bin: string, file: string) => Promise<{ code: number, stderr: string }>,
   *   runWith?: (bin: string, args: string[], onStderr?: (chunk: string) => void) => Promise<{ code: number, stderr: string }>,
   *   onProgress?: (progress: VideoCompatProgress) => void, log?: (message: string) => void }} opts
   */
  constructor(opts) {
    this.cacheDir = opts.cacheDir
    this.getFfmpeg = opts.getFfmpeg
    this.inspectWith = opts.inspectWith ?? defaultInspect
    this.runWith = opts.runWith ?? defaultRun
    this.onProgress = opts.onProgress ?? (() => {})
    this.log = opts.log ?? (() => {})
    /** @type {Map<string, MediaInfo | null>} */
    this.infoCache = new Map()
    /** @type {Map<string, Promise<{ path: string, converted: boolean }>>} */
    this.inflight = new Map()
  }

  /** Chave de cache do arquivo atual; `null` se não existe. */
  #keyOf(file) {
    try {
      const info = statSync(file)
      if (!info.isFile()) return null
      return cacheKey(path.resolve(file), info.size, info.mtimeMs)
    } catch {
      return null
    }
  }

  #outputFor(key) {
    return path.join(this.cacheDir, `${key}.mp4`)
  }

  /**
   * @param {string} file
   * @param {{ install?: boolean }} [opts] `install: false` não espera baixar o FFmpeg.
   * @returns {Promise<MediaInfo | null>}
   */
  async inspect(file, { install = true } = {}) {
    const key = this.#keyOf(file)
    if (!key) return null
    if (this.infoCache.has(key)) return this.infoCache.get(key) ?? null
    const bin = await this.getFfmpeg({ install })
    if (!bin) return null
    const result = await this.inspectWith(bin, file)
    const info = parseFfmpegInfo(result.stderr)
    this.infoCache.set(key, info)
    return info
  }

  /** @param {string} file @returns {Promise<number>} */
  async durationMs(file) {
    return (await this.inspect(file))?.durationMs ?? 0
  }

  /** Cópia convertida já pronta (síncrono, para o servidor do palco). */
  cachedPlayable(file) {
    const key = this.#keyOf(file)
    if (!key) return null
    const out = this.#outputFor(key)
    return existsSync(out) ? out : null
  }

  /**
   * Caminho que o player deve abrir: o próprio arquivo ou a cópia convertida.
   * Nunca rejeita: qualquer falha devolve o original (comportamento anterior).
   * @param {string} file
   * @param {{ install?: boolean }} [opts] `install: false` (ao abrir o player): sem
   *   FFmpeg ainda, não espera o download e devolve o original.
   * @returns {Promise<{ path: string, converted: boolean }>}
   */
  ensurePlayable(file, { install = true } = {}) {
    const key = this.#keyOf(file)
    if (!key) return Promise.resolve({ path: file, converted: false })
    const pending = this.inflight.get(key)
    if (pending) return pending
    const task = this.#ensure(file, key, install).finally(() => this.inflight.delete(key))
    this.inflight.set(key, task)
    return task
  }

  async #ensure(file, key, install) {
    const original = { path: file, converted: false }
    const out = this.#outputFor(key)
    if (existsSync(out)) {
      const now = new Date()
      await utimes(out, now, now).catch(() => {})
      return { path: out, converted: true }
    }
    const bin = await this.getFfmpeg({ install }).catch(() => null)
    if (!bin) return original
    const info = await this.inspect(file, { install }).catch(() => null)
    const plan = transcodePlan(info)
    if (!info || !plan) return original

    const part = path.join(this.cacheDir, `${key}.part.mp4`)
    let lastPercent = -1
    const emit = (progress) => {
      try {
        this.onProgress(progress)
      } catch {
        // aviso de progresso nunca interrompe a conversão
      }
    }
    try {
      await mkdir(this.cacheDir, { recursive: true })
      emit({ state: 'converting', file, percent: 0 })
      this.log(`convertendo ${path.basename(file)} (${info.video?.codec}/${info.audio?.codec ?? '-'} em ${info.container}): ${plan.video}/${plan.audio}`)
      const result = await this.runWith(bin, buildTranscodeArgs(file, part, plan), (chunk) => {
        const seconds = parseProgressSeconds(chunk)
        if (seconds == null || info.durationMs <= 0) return
        const percent = Math.min(99, Math.round(((seconds * 1000) / info.durationMs) * 100))
        if (percent === lastPercent) return
        lastPercent = percent
        emit({ state: 'converting', file, percent })
      })
      if (result.code !== 0 || !existsSync(part)) throw new Error(result.stderr.trim().split('\n').at(-1) || `ffmpeg saiu com ${result.code}`)
      await rename(part, out)
      emit({ state: 'done', file, percent: 100 })
      return { path: out, converted: true }
    } catch (error) {
      await rm(part, { force: true }).catch(() => {})
      this.log(`falha ao converter ${path.basename(file)}: ${error?.message || error}`)
      emit({ state: 'error', file })
      return original
    }
  }

  /** Remove cópias sem uso há mais de `maxAgeMs` e sobras `.part`. */
  async prune(maxAgeMs = PRUNE_AFTER_MS) {
    let names = []
    try {
      names = await readdir(this.cacheDir)
    } catch {
      return
    }
    const limit = Date.now() - maxAgeMs
    for (const name of names) {
      const file = path.join(this.cacheDir, name)
      try {
        const info = await stat(file)
        if (name.includes('.part') || info.mtimeMs < limit) await rm(file, { force: true })
      } catch {
        // arquivo sumiu entre o readdir e o stat
      }
    }
  }
}

/** @type {VideoCompat | null} */
let shared = null

/** Instância do app (main.mjs), usada pelo player, palco e duração. */
export function setSharedVideoCompat(compat) {
  shared = compat
}

/** @returns {VideoCompat | null} */
export function sharedVideoCompat() {
  return shared
}

/** FFmpeg já instalado no sistema (Linux/macOS); no Windows o app usa o gerenciado. */
export const SYSTEM_FFMPEG_CANDIDATES = ['/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/opt/homebrew/bin/ffmpeg']

/**
 * Resolve o FFmpeg: gerenciado pronto → do sistema → instala o gerenciado.
 * Com `install: false`, dispara a instalação em segundo plano e devolve `null`.
 * @param {{ tools: { paths(): { ffmpeg: string | null }, ensureFfmpeg(): Promise<string> } | null,
 *   canInstall: boolean, candidates?: string[], exists?: (file: string) => boolean,
 *   log?: (message: string) => void }} opts
 */
export function createFfmpegResolver({ tools, canInstall, candidates = SYSTEM_FFMPEG_CANDIDATES, exists = existsSync, log = () => {} }) {
  return async ({ install }) => {
    const managed = tools?.paths().ffmpeg
    if (managed) return managed
    const system = candidates.find((file) => exists(file))
    if (system) return system
    if (!tools || !canInstall) return null
    if (install) return tools.ensureFfmpeg()
    void tools.ensureFfmpeg().catch((error) => log(`ffmpeg indisponível: ${error?.message || error}`))
    return null
  }
}

/**
 * Arquivo guardado pelo app (Escola Sabatina) que toca direto no renderer:
 * troca pelo MP4 compatível. Mesmo nome `.mp4` → sobrescreve; outra extensão →
 * grava `<nome>.mp4` e apaga o original. Devolve o caminho final.
 * @param {Pick<VideoCompat, 'ensurePlayable'> | null} compat
 * @param {string} file
 */
export async function replaceWithPlayableCopy(compat, file) {
  if (!compat) return file
  const result = await compat.ensurePlayable(file)
  if (!result.converted) return file
  const target = file.replace(/\.[^./\\]+$/, '') + '.mp4'
  const temp = `${target}.tmp`
  await copyFile(result.path, temp)
  await rename(temp, target)
  if (target !== file) await rm(file, { force: true })
  return target
}

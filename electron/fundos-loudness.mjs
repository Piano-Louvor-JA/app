/**
 * Fundos Musicais — medição de loudness (EBU R128) para tocar todos na mesma
 * altura. O FFmpeg mede uma vez por arquivo (loudness integrado + pico real);
 * o resultado fica em cache por caminho + tamanho + data, então só mede de novo
 * se o arquivo mudar. O arquivo original nunca é alterado: o ganho é aplicado
 * no renderer, na hora de tocar.
 *
 * Fila serial (um FFmpeg por vez, 1 thread) para não pesar no culto.
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { minimalEnv } from './online-video/tools.mjs'

export const FUNDOS_PREFIX = 'modulos/fundos-musicais/'
export const LOUDNESS_CACHE_FILE = 'fundos-loudness.json'
const CACHE_VERSION = 1
const MEASURE_TIMEOUT_MS = 10 * 60 * 1000

/** Só arquivos dos Fundos, sem `..`: o renderer não escolhe caminho arbitrário. */
export function isFundosPath(relativePath) {
  if (typeof relativePath !== 'string' || !relativePath.startsWith(FUNDOS_PREFIX)) return false
  const parts = relativePath.split(/[\\/]+/)
  return !parts.some((part) => part === '..' || part === '.') && parts.at(-1) !== ''
}

/**
 * Lê o resumo do filtro `ebur128` (stderr do FFmpeg).
 * @returns {{ lufs: number, peak: number | null } | null}
 */
export function parseEbur128Summary(stderr) {
  const text = String(stderr || '')
  const summary = text.lastIndexOf('Summary:')
  if (summary < 0) return null
  const tail = text.slice(summary)
  const lufs = tail.match(/I:\s+(-?\d+(?:\.\d+)?)\s+LUFS/)
  if (!lufs) return null
  const value = Number(lufs[1])
  // Silêncio (gate absoluto do R128 em -70): não há o que equalizar.
  if (!Number.isFinite(value) || value <= -70) return null
  const peak = tail.match(/Peak:\s+(-?\d+(?:\.\d+)?)\s+dBFS/)
  return { lufs: value, peak: peak ? Number(peak[1]) : null }
}

export function ebur128Args(file) {
  return [
    '-hide_banner', '-nostdin', '-nostats',
    '-threads', '1',
    '-i', file,
    '-map', '0:a:0', '-vn', '-sn', '-dn',
    // framelog=verbose: as linhas por quadro ficam no nível verbose (ocultas);
    // só o resumo sai no nível info.
    '-af', 'ebur128=peak=true:framelog=verbose',
    '-f', 'null', '-',
  ]
}

/** @returns {Promise<{ code: number, stderr: string }>} */
function defaultRun(bin, args) {
  return new Promise((resolve) => {
    let tail = ''
    const proc = spawn(bin, args, { env: minimalEnv(), windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    const timer = setTimeout(() => proc.kill(), MEASURE_TIMEOUT_MS)
    proc.stderr.setEncoding('utf8')
    proc.stderr.on('data', (chunk) => {
      tail = (tail + chunk).slice(-8000)
    })
    proc.on('error', (error) => {
      clearTimeout(timer)
      resolve({ code: 1, stderr: error.message })
    })
    proc.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code: code ?? 1, stderr: tail })
    })
  })
}

/**
 * @typedef {{ lufs: number, peak: number | null }} Loudness
 * @typedef {{ ok: true, lufs: number, peak: number | null } | { ok: false, reason: string }} MeasureResult
 */
export class FundosLoudness {
  /**
   * @param {{ cacheFile: string, mediaRoot: () => string,
   *   getFfmpeg: (opts: { install: boolean }) => Promise<string | null>,
   *   run?: typeof defaultRun, log?: (message: string) => void }} opts
   */
  constructor({ cacheFile, mediaRoot, getFfmpeg, run = defaultRun, log = () => {} }) {
    this.cacheFile = cacheFile
    this.mediaRoot = mediaRoot
    this.getFfmpeg = getFfmpeg
    this.run = run
    this.log = log
    /** @type {Map<string, Promise<MeasureResult>>} */
    this.pending = new Map()
    this.queue = Promise.resolve()
    this.cache = this.readCache()
  }

  readCache() {
    try {
      if (!existsSync(this.cacheFile)) return {}
      const data = JSON.parse(readFileSync(this.cacheFile, 'utf8'))
      return data && data.v === CACHE_VERSION && data.items && typeof data.items === 'object' ? data.items : {}
    } catch {
      return {}
    }
  }

  writeCache() {
    try {
      writeFileSync(this.cacheFile, JSON.stringify({ v: CACHE_VERSION, items: this.cache }))
    } catch (error) {
      this.log(`cache não gravado: ${error?.message || error}`)
    }
  }

  /** Resultado em cache, se o arquivo não mudou desde a medição. */
  cached(relativePath, file) {
    const entry = this.cache[relativePath]
    if (!entry) return null
    try {
      const info = statSync(file)
      if (entry.size !== info.size || entry.mtimeMs !== Math.trunc(info.mtimeMs)) return null
    } catch {
      return null
    }
    return { lufs: entry.lufs, peak: entry.peak ?? null }
  }

  /** @returns {Promise<MeasureResult>} */
  measure(relativePath) {
    if (!isFundosPath(relativePath)) return Promise.resolve({ ok: false, reason: 'invalid-path' })
    const file = path.join(this.mediaRoot(), ...relativePath.split('/'))
    if (!existsSync(file)) return Promise.resolve({ ok: false, reason: 'missing' })
    const hit = this.cached(relativePath, file)
    if (hit) return Promise.resolve({ ok: true, ...hit })
    const running = this.pending.get(relativePath)
    if (running) return running
    const job = this.queue.then(() => this.measureNow(relativePath, file))
    this.queue = job.then(() => undefined, () => undefined)
    this.pending.set(relativePath, job)
    void job.finally(() => this.pending.delete(relativePath))
    return job
  }

  /** @returns {Promise<MeasureResult>} */
  async measureNow(relativePath, file) {
    const hit = this.cached(relativePath, file)
    if (hit) return { ok: true, ...hit }
    let bin = null
    try {
      // Não baixa o FFmpeg só para isso: usa o que já existe e, se faltar,
      // dispara a instalação em segundo plano (vale na próxima vez).
      bin = await this.getFfmpeg({ install: false })
    } catch {
      bin = null
    }
    if (!bin) return { ok: false, reason: 'no-ffmpeg' }
    let info
    try {
      info = statSync(file)
    } catch {
      return { ok: false, reason: 'missing' }
    }
    const startedAt = Date.now()
    const result = await this.run(bin, ebur128Args(file))
    const parsed = parseEbur128Summary(result.stderr)
    if (!parsed) {
      this.log(`sem medição para ${relativePath} (código ${result.code})`)
      return { ok: false, reason: 'unmeasurable' }
    }
    this.cache[relativePath] = {
      size: info.size,
      mtimeMs: Math.trunc(info.mtimeMs),
      lufs: parsed.lufs,
      peak: parsed.peak,
    }
    this.writeCache()
    this.log(`${relativePath}: ${parsed.lufs} LUFS, pico ${parsed.peak} dBFS (${Date.now() - startedAt} ms)`)
    return { ok: true, ...parsed }
  }
}

/** @type {FundosLoudness | null} */
let shared = null

export function setSharedFundosLoudness(instance) {
  shared = instance
}

/** @returns {FundosLoudness | null} */
export function sharedFundosLoudness() {
  return shared
}

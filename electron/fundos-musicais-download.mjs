/**
 * Download dos fundos musicais padrão com progresso real, pausa e parada.
 *
 * O arquivo é gravado em `<nome>.mp3.part` e só vira `<nome>.mp3` no fim, então
 * a listagem (que só lê `.mp3`) nunca mostra um download pela metade. Pausar
 * mantém o `.part`; ao continuar, pede só o restante com `Range`. Parar apaga
 * o `.part`.
 */
import { existsSync } from 'node:fs'
import { open, rename, stat, unlink } from 'node:fs/promises'
import path from 'node:path'

export const PART_SUFFIX = '.part'
const PROGRESS_INTERVAL_MS = 150

/** @type {Map<string, { controller: AbortController, mode: 'pause' | 'stop' | null }>} */
const active = new Map()

function keyOf(dir, fileName) {
  return path.join(dir, fileName)
}

async function partSize(partPath) {
  try {
    return (await stat(partPath)).size
  } catch {
    return 0
  }
}

/** Total do arquivo a partir de Content-Range (206) ou Content-Length (200). */
function totalFromResponse(response, offset) {
  const headers = response.headers
  const get = (name) => (headers && typeof headers.get === 'function' ? headers.get(name) : null)
  const range = get('content-range')
  if (range) {
    const total = Number(String(range).split('/')[1])
    if (Number.isFinite(total) && total > 0) return total
  }
  const length = Number(get('content-length'))
  if (Number.isFinite(length) && length > 0) return response.status === 206 ? offset + length : length
  return 0
}

/**
 * @param {{
 *   dir: string,
 *   fileName: string,
 *   url: string,
 *   fetchImpl: (url: string, init: RequestInit) => Promise<Response>,
 *   onProgress?: (p: { fileName: string, received: number, total: number }) => void,
 *   now?: () => number,
 * }} options
 */
export async function downloadFundoMusical({ dir, fileName, url, fetchImpl, onProgress, now = Date.now }) {
  const dest = path.join(dir, fileName)
  const partPath = dest + PART_SUFFIX
  const key = keyOf(dir, fileName)

  if (existsSync(dest)) return { ok: true, fileName, skipped: true }
  // Outro download do mesmo arquivo já está em andamento.
  if (active.has(key)) return { ok: true, fileName, skipped: true }

  const entry = { controller: new AbortController(), mode: null }
  active.set(key, entry)

  let file = null
  let completed = false
  try {
    let offset = await partSize(partPath)
    const headers = offset > 0 ? { Range: `bytes=${offset}-` } : {}
    const response = await fetchImpl(url, { headers, signal: entry.controller.signal })

    if (offset > 0 && response.status === 416) {
      // O .part já tem o arquivo inteiro.
      await rename(partPath, dest)
      completed = true
      return { ok: true, fileName }
    }
    if (!response.ok) return { ok: false, reason: `http_${response.status}` }

    // Servidor ignorou o Range: recomeça do zero.
    if (offset > 0 && response.status !== 206) offset = 0
    const total = totalFromResponse(response, offset)

    file = await open(partPath, offset > 0 ? 'a' : 'w', 0o600)
    let received = offset
    let lastEmit = 0
    const emit = (force) => {
      if (!onProgress) return
      const t = now()
      if (!force && t - lastEmit < PROGRESS_INTERVAL_MS) return
      lastEmit = t
      onProgress({ fileName, received, total })
    }
    emit(true)

    if (response.body && typeof response.body.getReader === 'function') {
      const reader = response.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (entry.mode) break
        await file.write(value)
        received += value.byteLength
        emit(false)
      }
    } else {
      const buffer = Buffer.from(await response.arrayBuffer())
      await file.write(buffer)
      received += buffer.byteLength
    }
    if (entry.mode) throw new DOMException('aborted', 'AbortError')

    await file.close()
    file = null
    emit(true)
    await rename(partPath, dest)
    completed = true
    return { ok: true, fileName }
  } catch (error) {
    if (entry.mode === 'pause') return { ok: false, reason: 'paused' }
    if (entry.mode === 'stop') return { ok: false, reason: 'cancelled' }
    throw error
  } finally {
    if (file) await file.close().catch(() => {})
    active.delete(key)
    // Parar descarta; pausa ou queda de rede guardam o que veio, para continuar depois.
    if (!completed && (entry.mode === 'stop' || (await partSize(partPath)) === 0)) {
      await unlink(partPath).catch(() => {})
    }
  }
}

/**
 * Interrompe o download de um arquivo.
 * `pause` guarda o que já veio; `stop` descarta.
 */
export async function cancelFundoMusicalDownload(dir, fileName, mode) {
  const entry = active.get(keyOf(dir, fileName))
  if (entry) {
    entry.mode = mode === 'pause' ? 'pause' : 'stop'
    entry.controller.abort()
    return { ok: true }
  }
  if (mode !== 'pause') await unlink(path.join(dir, fileName) + PART_SUFFIX).catch(() => {})
  return { ok: true }
}

/** Bytes já baixados de um download pausado (0 se não houver). */
export async function pausedFundoMusicalBytes(dir, fileName) {
  return partSize(path.join(dir, fileName) + PART_SUFFIX)
}

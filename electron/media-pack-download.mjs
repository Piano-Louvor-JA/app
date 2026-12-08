/**
 * Download do pacote de mídias (site → Drive/CDN) com progresso e cancelamento.
 * Trata a página de confirmação do Google Drive para arquivos grandes.
 *
 * Drive usa o fetch do Node (não o net.fetch do Chromium) para evitar
 * ERR_QUIC_PROTOCOL_ERROR em arquivos grandes.
 */
import { createWriteStream, existsSync, unlinkSync } from 'node:fs'
import { mkdir, rename, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

import { pianoNetFetch } from './piano-fetch.mjs'

/** Endpoint público do site (SSG). Main process evita CORS do renderer. */
export const MEDIA_PACK_API_URL = 'https://pianolouvorja.com.br/api/media-pack'

const DRIVE_CONFIRM_RE =
  /confirm=([0-9A-Za-z_]+)&?/i
const DRIVE_CONFIRM_FORM_RE =
  /name="confirm"\s+value="([0-9A-Za-z_]+)"/i
const DRIVE_UUID_RE = /name="uuid"\s+value="([^"]+)"/i
const DRIVE_ID_RE = /name="id"\s+value="([^"]+)"/i
const DRIVE_EXPORT_RE = /name="export"\s+value="([^"]+)"/i
const DRIVE_FORM_ACTION_RE =
  /<form[^>]*id="download-form"[^>]*action="([^"]+)"|<form[^>]*action="([^"]+)"[^>]*id="download-form"/i
const DRIVE_USERCONTENT_RE =
  /https:\/\/drive\.usercontent\.google\.com\/download[^"'\s]*/i

/** UA de navegador: o Drive costuma barrar UAs “bot” em arquivos grandes. */
const BROWSER_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

/**
 * Extrai token de confirmação da página HTML do Drive (virus scan).
 * Arquivos grandes usam form com action em drive.usercontent.google.com.
 * @param {string} html
 * @returns {{ confirm: string, uuid?: string, id?: string, export?: string, action?: string } | null}
 */
export function parseDriveConfirm(html) {
  const text = String(html || '')
  if (!/drive\.google\.com|drive\.usercontent\.google\.com|download_warning|uc-download-link|virus scan/i.test(text) && !DRIVE_CONFIRM_RE.test(text)) {
    // Ainda assim tenta o form clássico.
    if (!DRIVE_CONFIRM_FORM_RE.test(text)) return null
  }
  const confirm =
    text.match(DRIVE_CONFIRM_FORM_RE)?.[1] ||
    text.match(DRIVE_CONFIRM_RE)?.[1] ||
    null
  if (!confirm) return null
  const uuid = text.match(DRIVE_UUID_RE)?.[1]
  const id = text.match(DRIVE_ID_RE)?.[1]
  const exportValue = text.match(DRIVE_EXPORT_RE)?.[1]
  const formActionMatch = text.match(DRIVE_FORM_ACTION_RE)
  const action =
    formActionMatch?.[1] ||
    formActionMatch?.[2] ||
    text.match(DRIVE_USERCONTENT_RE)?.[0]?.split('?')[0] ||
    undefined
  /** @type {{ confirm: string, uuid?: string, id?: string, export?: string, action?: string }} */
  const token = { confirm }
  if (uuid) token.uuid = uuid
  if (id) token.id = id
  if (exportValue) token.export = exportValue
  if (action) token.action = action
  return token
}

/** Página de virus scan / download warning (mesmo sem token parseável). */
export function isDriveVirusScanHtml(html) {
  return /virus scan warning|download_warning|uc-download-link|id="download-form"/i.test(
    String(html || ''),
  )
}

/**
 * Monta a URL de download após a página de confirmação do Drive.
 * Prefere a action do form (usercontent); senão acrescenta confirm/uuid na URL original.
 * @param {string} downloadUrl
 * @param {{ confirm: string, uuid?: string, id?: string, export?: string, action?: string }} token
 */
export function withDriveConfirm(downloadUrl, token) {
  if (token.action) {
    const url = new URL(token.action, downloadUrl)
    const id =
      token.id ||
      (() => {
        try {
          return new URL(downloadUrl).searchParams.get('id') || undefined
        } catch {
          return undefined
        }
      })()
    if (id) url.searchParams.set('id', id)
    url.searchParams.set('export', token.export || 'download')
    url.searchParams.set('confirm', token.confirm)
    if (token.uuid) url.searchParams.set('uuid', token.uuid)
    return url.toString()
  }

  const url = new URL(downloadUrl)
  url.searchParams.set('confirm', token.confirm)
  if (token.uuid) url.searchParams.set('uuid', token.uuid)
  return url.toString()
}

function isHtmlContentType(contentType) {
  return /text\/html/i.test(String(contentType || ''))
}

export function isGoogleDriveHost(url) {
  try {
    const host = new URL(String(url)).hostname
    return /(^|\.)(google\.com|googleapis\.com|googleusercontent\.com)$/i.test(host)
  } catch {
    return false
  }
}

function isRetryableNetworkError(error) {
  const msg = String(error?.message || error || '')
  return /QUIC|ERR_NETWORK|ERR_CONNECTION|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up|fetch failed/i.test(
    msg,
  )
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Controla um download em andamento (cancel).
 */
export function createDownloadControl() {
  const state = { cancelled: false, controller: new AbortController() }
  return {
    cancel() {
      state.cancelled = true
      state.controller.abort(new Error('download-cancelled'))
      return true
    },
    get cancelled() {
      return state.cancelled
    },
    get signal() {
      return state.controller.signal
    },
  }
}

/**
 * @param {string} downloadUrl
 * @param {string} destPath
 * @param {(p: { current: number, total: number, unit: 'bytes' }) => void} [onProgress]
 * @param {{
 *   control?: ReturnType<typeof createDownloadControl>,
 *   fetchImpl?: typeof fetch,
 * }} [opts]
 */
export async function downloadMediaPack(downloadUrl, destPath, onProgress, opts = {}) {
  const control = opts.control ?? createDownloadControl()
  const fetchImpl = opts.fetchImpl
  const url = String(downloadUrl || '').trim()
  if (!url) return { ok: false, reason: 'invalid-url', path: null }

  await mkdir(dirname(destPath), { recursive: true })
  const partPath = `${destPath}.part`
  if (existsSync(partPath)) {
    try {
      unlinkSync(partPath)
    } catch {
      /* ignore */
    }
  }

  const report = (current, total) => {
    onProgress?.({ current, total: total > 0 ? total : 0, unit: 'bytes' })
  }

  function pickFetch(requestUrl) {
    if (fetchImpl) return fetchImpl
    // Drive/usercontent: Node fetch evita QUIC do Chromium (net.fetch).
    if (isGoogleDriveHost(requestUrl) && typeof globalThis.fetch === 'function') {
      return globalThis.fetch.bind(globalThis)
    }
    return undefined
  }

  /**
   * @param {string} requestUrl
   * @param {{ confirmAttempt?: number, networkAttempt?: number }} [state]
   */
  async function fetchBinary(requestUrl, state = {}) {
    const confirmAttempt = state.confirmAttempt ?? 0
    const networkAttempt = state.networkAttempt ?? 0

    let response
    try {
      response = await pianoNetFetch(
        requestUrl,
        {
          signal: control.signal,
          redirect: 'follow',
          headers: { 'User-Agent': BROWSER_UA },
        },
        (() => {
          const impl = pickFetch(requestUrl)
          return impl ? { fetchImpl: impl } : {}
        })(),
      )
    } catch (error) {
      if (control.cancelled || error?.name === 'AbortError' || /download-cancelled/i.test(String(error?.message))) {
        return { ok: false, reason: 'cancelled', path: null }
      }
      if (networkAttempt < 3 && isRetryableNetworkError(error)) {
        console.warn(
          `[media-pack-download] rede falhou (tentativa ${networkAttempt + 1}/3):`,
          error?.message || error,
        )
        await delay(800 * (networkAttempt + 1))
        return fetchBinary(requestUrl, { confirmAttempt, networkAttempt: networkAttempt + 1 })
      }
      throw error
    }

    if (!response.ok) {
      return { ok: false, reason: `http-${response.status}`, path: null }
    }

    const contentType = response.headers.get('content-type') || ''
    const total = Number(response.headers.get('content-length')) || 0

    // Drive: HTML de confirmação em vez do arquivo.
    if (isHtmlContentType(contentType)) {
      const html = await response.text()
      if (confirmAttempt >= 2) {
        return {
          ok: false,
          reason: isDriveVirusScanHtml(html) ? 'drive-confirm-required' : 'error',
          path: null,
        }
      }
      const token = parseDriveConfirm(html)
      if (!token) {
        return {
          ok: false,
          reason: isDriveVirusScanHtml(html) ? 'drive-confirm-required' : 'error',
          path: null,
        }
      }
      const next = withDriveConfirm(requestUrl, token)
      if (next === requestUrl) {
        return { ok: false, reason: 'drive-confirm-required', path: null }
      }
      return fetchBinary(next, { confirmAttempt: confirmAttempt + 1, networkAttempt: 0 })
    }

    if (!response.body) {
      return { ok: false, reason: 'empty-body', path: null }
    }

    let current = 0
    report(0, total)
    const stream = Readable.fromWeb(response.body)
    const progress = new Transform({
      transform(chunk, _encoding, callback) {
        current += chunk.length
        report(current, total || current)
        callback(null, chunk)
      },
    })

    try {
      await pipeline(stream, progress, createWriteStream(partPath, { mode: 0o600 }), {
        signal: control.signal,
      })
      await rename(partPath, destPath)
      report(current, total || current)
      return { ok: true, reason: 'done', path: destPath, bytes: current }
    } catch (error) {
      await unlink(partPath).catch(() => {})
      if (control.cancelled || error?.name === 'AbortError' || /download-cancelled/i.test(String(error?.message))) {
        return { ok: false, reason: 'cancelled', path: null }
      }
      if (networkAttempt < 3 && isRetryableNetworkError(error)) {
        console.warn(
          `[media-pack-download] stream falhou (tentativa ${networkAttempt + 1}/3):`,
          error?.message || error,
        )
        await delay(800 * (networkAttempt + 1))
        return fetchBinary(requestUrl, { confirmAttempt, networkAttempt: networkAttempt + 1 })
      }
      throw error
    }
  }

  try {
    return await fetchBinary(url)
  } catch (error) {
    console.error('[media-pack-download]', error)
    return {
      ok: false,
      reason: control.cancelled ? 'cancelled' : 'error',
      path: null,
      message: error instanceof Error ? error.message : String(error),
    }
  }
}

/** Junta pasta + nome seguro do arquivo. */
export function resolvePackDestPath(folder, fileName) {
  const safe = String(fileName || 'LouvorJA-PIANO.tar.gz')
    .split(/[\\/]/)
    .pop()
    .replace(/[\\/:*?"<>|]/g, '_')
  const name = safe && safe !== '.' && safe !== '..' ? safe : 'LouvorJA-PIANO.tar.gz'
  return join(String(folder), name)
}

/**
 * Consulta GET /api/media-pack no site (sem CORS — roda no main).
 * @param {{
 *   apiUrl?: string,
 *   fetchImpl?: typeof fetch,
 * }} [opts]
 * @returns {Promise<{
 *   available: boolean,
 *   url?: string,
 *   downloadUrl?: string,
 *   fileName?: string,
 *   reason?: string,
 * }>}
 */
export async function resolveMediaPackInfo(opts = {}) {
  const apiUrl = String(opts.apiUrl || MEDIA_PACK_API_URL).trim() || MEDIA_PACK_API_URL
  try {
    const response = await pianoNetFetch(
      apiUrl,
      {
        headers: { Accept: 'application/json' },
      },
      opts.fetchImpl ? { fetchImpl: opts.fetchImpl } : {},
    )
    if (!response.ok) {
      return { available: false, reason: `http-${response.status}` }
    }
    const data = await response.json()
    const downloadUrl = String(data?.downloadUrl || '').trim()
    const available = Boolean(data?.available) && Boolean(downloadUrl)
    return {
      available,
      url: String(data?.url || ''),
      downloadUrl,
      fileName: String(data?.fileName || 'LouvorJA-PIANO.tar.gz'),
      reason: available ? 'ok' : 'unavailable',
    }
  } catch (error) {
    console.error('[media-pack-resolve]', error)
    return {
      available: false,
      reason: 'error',
      message: error instanceof Error ? error.message : String(error),
    }
  }
}

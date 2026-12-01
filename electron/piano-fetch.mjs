/**
 * net.fetch para a API Piano com identidade do cliente.
 *
 * O renderer já injeta X-Partner-Key / X-Client-* via patch do fetch.
 * O main (protocol local://, download de mídia, bíblia…) precisa do mesmo,
 * senão a API registra presença passiva "SEM TOKEN" ao lado do heartbeat.
 */

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { net } from 'electron'

import {
  PARTNER_KEY_HEADER,
  isPianoApiHost,
  partnerKeyForUrl,
} from './partner-key.mjs'

const PKG_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'package.json')

/** desktop-windows | desktop-mac | desktop-linux — mesmo contrato do renderer. */
export function desktopClientPlatform(platform = process.platform) {
  if (platform === 'win32') return 'desktop-windows'
  if (platform === 'darwin') return 'desktop-mac'
  return 'desktop-linux'
}

/** Versão do package.json (sem o "v"), alinhada ao X-Client-Version do renderer. */
export function appClientVersion(pkgPath = PKG_PATH) {
  try {
    const version = JSON.parse(readFileSync(pkgPath, 'utf8')).version
    return typeof version === 'string' ? version.trim() : ''
  } catch {
    return ''
  }
}

function headersToObject(headers) {
  if (!headers) return {}
  if (headers instanceof Headers) return Object.fromEntries(headers.entries())
  if (Array.isArray(headers)) return Object.fromEntries(headers)
  return { ...headers }
}

function hasHeader(headers, name) {
  const lower = name.toLowerCase()
  return Object.keys(headers).some((key) => key.toLowerCase() === lower)
}

/**
 * Mescla X-Client-* e X-Partner-Key quando a URL é host Piano.
 * Em hosts de terceiros (CDN/PHP/YouTube) devolve init inalterado.
 */
export function withPianoClientHeaders(url, init = {}, deps = {}) {
  let hostname = ''
  try {
    hostname = new URL(String(url)).hostname
  } catch {
    return init
  }
  if (!isPianoApiHost(hostname)) return init

  const headers = headersToObject(init.headers)
  const platform = deps.platform ?? desktopClientPlatform()
  const version = deps.version ?? appClientVersion()
  const partnerKey =
    deps.partnerKey !== undefined
      ? deps.partnerKey
      : partnerKeyForUrl(String(url), deps.env)

  if (!hasHeader(headers, 'X-Client-Platform')) {
    headers['X-Client-Platform'] = platform
  }
  if (version && !hasHeader(headers, 'X-Client-Version')) {
    headers['X-Client-Version'] = version
  }
  if (partnerKey && !hasHeader(headers, PARTNER_KEY_HEADER)) {
    headers[PARTNER_KEY_HEADER] = partnerKey
  }
  return { ...init, headers }
}

/** net.fetch com identidade Piano (no-op de headers fora dos hosts Piano). */
export function pianoNetFetch(url, init, deps = {}) {
  const fetchImpl = deps.fetchImpl ?? ((u, i) => net.fetch(u, i))
  return fetchImpl(url, withPianoClientHeaders(url, init, deps))
}

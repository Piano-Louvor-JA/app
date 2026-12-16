/**
 * "Usar versão anterior" (downgrade): volta para a release estável que vem
 * logo antes da versão instalada. Cada release do GitHub publica os próprios
 * `latest*.yml`, então basta apontar o electron-updater (provider genérico)
 * para a pasta de download daquela tag, com `allowDowngrade`.
 */

export const RELEASES_OWNER = 'Piano-Louvor-JA'
export const RELEASES_REPO = 'app'
const RELEASES_API = `https://api.github.com/repos/${RELEASES_OWNER}/${RELEASES_REPO}/releases?per_page=50`
const FETCH_TIMEOUT_MS = 15000

/** Só versões estáveis `X.Y.Z` (sem `-pr624`, `-beta` etc.). */
const STABLE_VERSION = /^v?(\d+)\.(\d+)\.(\d+)$/

/** @param {unknown} value @returns {[number, number, number] | null} */
export function parseStableVersion(value) {
  if (typeof value !== 'string') return null
  const match = STABLE_VERSION.exec(value.trim())
  if (!match) return null
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

/** @param {[number, number, number]} a @param {[number, number, number]} b */
export function compareVersions(a, b) {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i]
  }
  return 0
}

/**
 * Maior versão estável publicada abaixo da atual (ignora rascunhos e
 * pré-releases). `null` quando não há anterior.
 * @param {Array<{ tag_name?: unknown, draft?: unknown, prerelease?: unknown }>} releases
 * @param {string} currentVersion
 * @returns {string | null}
 */
export function pickPreviousVersion(releases, currentVersion) {
  const current = parseStableVersion(String(currentVersion ?? '').replace(/-.*$/, ''))
  if (!current || !Array.isArray(releases)) return null
  /** @type {[number, number, number] | null} */
  let best = null
  for (const release of releases) {
    if (!release || release.draft === true || release.prerelease === true) continue
    const version = parseStableVersion(release.tag_name)
    if (!version || compareVersions(version, current) >= 0) continue
    if (!best || compareVersions(version, best) > 0) best = version
  }
  return best ? best.join('.') : null
}

/** Pasta de download da release (onde ficam os `latest*.yml` e instaladores). */
export function releaseDownloadBase(version) {
  if (!parseStableVersion(version)) return null
  return `https://github.com/${RELEASES_OWNER}/${RELEASES_REPO}/releases/download/v${version}/`
}

/**
 * Lista as releases no GitHub.
 * @param {{ fetchImpl?: typeof fetch, userAgent?: string }} [options]
 */
export async function fetchReleases({ fetchImpl = fetch, userAgent = 'LouvorJA-PIANO' } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const response = await fetchImpl(RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': userAgent },
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const data = await response.json()
    return Array.isArray(data) ? data : []
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Versão anterior à instalada, consultando o GitHub.
 * @param {string} currentVersion
 * @param {{ fetchImpl?: typeof fetch, userAgent?: string }} [options]
 * @returns {Promise<{ version: string } | { version: null, error?: string }>}
 */
export async function findPreviousVersion(currentVersion, options = {}) {
  try {
    const releases = await fetchReleases(options)
    return { version: pickPreviousVersion(releases, currentVersion) }
  } catch (error) {
    return { version: null, error: error?.message || String(error) }
  }
}

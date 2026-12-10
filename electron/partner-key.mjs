/**
 * Token de parceiro no processo main (X-Partner-Key).
 * Espelha a regra do renderer (src/shared/lib/partner-key.ts):
 * - só hosts da API Piano;
 * - formato plj_…;
 * - override VITE_PARTNER_KEY → STG/PROD conforme perfil.
 *
 * No pacote, a chave vai em dist/build-profile.json (bake do Vite) —
 * o PC do usuário não tem as env do CI.
 */

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { BAKED_PROFILE_FILE, resolveBuildProfile } from './profile.mjs'

export const PARTNER_KEY_HEADER = 'X-Partner-Key'

const PIANO_API_HOSTS = new Set([
  'api-stg.pianolouvorja.com.br',
  'api.pianolouvorja.com.br',
  'localhost',
  '127.0.0.1',
])

const MODULE_PATH = fileURLToPath(import.meta.url)

function readEnv(env, key) {
  return String(env?.[key] ?? '').trim()
}

function acceptKey(key) {
  return key.startsWith('plj_') ? key : ''
}

/** Host da API Piano (STG/prod/local) — único lugar onde o header entra. */
export function isPianoApiHost(hostname) {
  return PIANO_API_HOSTS.has(String(hostname || '').toLowerCase())
}

/**
 * Resolve a chave a partir do env do processo (dev / CI).
 * Ordem: VITE_PARTNER_KEY → STG ou PROD conforme perfil.
 */
export function resolvePartnerKey(env = process.env, profile = resolveBuildProfile(env)) {
  const override = readEnv(env, 'VITE_PARTNER_KEY')
  const fromProfile =
    profile === 'release'
      ? readEnv(env, 'VITE_PARTNER_KEY_PROD')
      : readEnv(env, 'VITE_PARTNER_KEY_STG')
  return acceptKey(override || fromProfile)
}

/**
 * Chave gravada no pacote pelo bake do Vite (dist/build-profile.json).
 * Só vale dentro do app.asar — em dev/testes um dist/ antigo nunca decide.
 */
export function readBakedPartnerKey(modulePath = MODULE_PATH) {
  if (!/[\\/]app\.asar[\\/]/.test(modulePath)) return ''
  try {
    const file = path.join(path.dirname(modulePath), '..', 'dist', BAKED_PROFILE_FILE)
    const { partnerKey } = JSON.parse(readFileSync(file, 'utf8'))
    return typeof partnerKey === 'string' ? acceptKey(partnerKey.trim()) : ''
  } catch {
    return ''
  }
}

/** Env (dev/CI) vence; senão a chave bakeada no pacote. */
export function resolveMainPartnerKey(
  env = process.env,
  profile = resolveBuildProfile(env),
  bakedKey = readBakedPartnerKey(),
) {
  return resolvePartnerKey(env, profile) || acceptKey(String(bakedKey || '').trim())
}

export function partnerKeyForUrl(
  url,
  env = process.env,
  profile = resolveBuildProfile(env),
  bakedKey = readBakedPartnerKey(),
) {
  try {
    if (!isPianoApiHost(new URL(url).hostname)) return ''
  } catch {
    return ''
  }
  return resolveMainPartnerKey(env, profile, bakedKey)
}

import type { PianoBuildProfile } from './profile.mjs'

export const PARTNER_KEY_HEADER: 'X-Partner-Key'

export function isPianoApiHost(hostname: unknown): boolean
export function resolvePartnerKey(env?: NodeJS.ProcessEnv, profile?: PianoBuildProfile): string
export function readBakedPartnerKey(modulePath?: string): string
export function resolveMainPartnerKey(
  env?: NodeJS.ProcessEnv,
  profile?: PianoBuildProfile,
  bakedKey?: string,
): string
export function partnerKeyForUrl(
  url: string,
  env?: NodeJS.ProcessEnv,
  profile?: PianoBuildProfile,
  bakedKey?: string,
): string

// @vitest-environment node
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { BAKED_PROFILE_FILE } from '../profile.mjs'
import {
  PARTNER_KEY_HEADER,
  isPianoApiHost,
  partnerKeyForUrl,
  readBakedPartnerKey,
  resolveMainPartnerKey,
  resolvePartnerKey,
} from '../partner-key.mjs'

const STG = 'plj_stgkeyxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'
const PROD = 'plj_prodkeyxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'

describe('electron/partner-key', () => {
  it('reconhece só hosts da API Piano', () => {
    expect(isPianoApiHost('api-stg.pianolouvorja.com.br')).toBe(true)
    expect(isPianoApiHost('api.pianolouvorja.com.br')).toBe(true)
    expect(isPianoApiHost('localhost')).toBe(true)
    expect(isPianoApiHost('api.louvorja.com.br')).toBe(false)
    expect(isPianoApiHost('files.louvorja.com.br')).toBe(false)
  })

  it('STG usa VITE_PARTNER_KEY_STG; release usa PROD; override vence', () => {
    const env = {
      VITE_PARTNER_KEY_STG: STG,
      VITE_PARTNER_KEY_PROD: PROD,
    }
    expect(resolvePartnerKey(env, 'homologation')).toBe(STG)
    expect(resolvePartnerKey(env, 'development')).toBe(STG)
    expect(resolvePartnerKey(env, 'release')).toBe(PROD)
    expect(
      resolvePartnerKey({ ...env, VITE_PARTNER_KEY: 'plj_overridexxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx' }, 'release'),
    ).toBe('plj_overridexxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx')
  })

  it('ignora valor sem prefixo plj_', () => {
    expect(resolvePartnerKey({ VITE_PARTNER_KEY_STG: 'token-errado' }, 'homologation')).toBe('')
    expect(resolvePartnerKey({ VITE_PARTNER_KEY: '   ' }, 'release')).toBe('')
  })

  it('partnerKeyForUrl só em hosts Piano', () => {
    const env = { VITE_PARTNER_KEY_STG: STG }
    expect(
      partnerKeyForUrl('https://api-stg.pianolouvorja.com.br/file/x.mp3', env, 'homologation', ''),
    ).toBe(STG)
    expect(partnerKeyForUrl('https://api.louvorja.com.br/file/x.mp3', env, 'homologation', '')).toBe('')
    expect(PARTNER_KEY_HEADER).toBe('X-Partner-Key')
  })

  it('env vence bake; bake preenche quando env vazio', () => {
    expect(resolveMainPartnerKey({ VITE_PARTNER_KEY: STG }, 'homologation', PROD)).toBe(STG)
    expect(resolveMainPartnerKey({}, 'release', PROD)).toBe(PROD)
    expect(resolveMainPartnerKey({}, 'release', 'lixo')).toBe('')
  })

  it('app empacotado: lê partnerKey do build-profile.json', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'piano-partner-'))
    const appDir = path.join(root, 'app.asar')
    mkdirSync(path.join(appDir, 'electron'), { recursive: true })
    mkdirSync(path.join(appDir, 'dist'), { recursive: true })
    writeFileSync(
      path.join(appDir, 'dist', BAKED_PROFILE_FILE),
      JSON.stringify({ profile: 'release', partnerKey: PROD }),
    )
    const modulePath = path.join(appDir, 'electron', 'partner-key.mjs')
    expect(readBakedPartnerKey(modulePath)).toBe(PROD)
  })

  it('fora do asar: nunca usa dist antigo', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'piano-partner-dev-'))
    const appDir = path.join(root, 'app')
    mkdirSync(path.join(appDir, 'electron'), { recursive: true })
    mkdirSync(path.join(appDir, 'dist'), { recursive: true })
    writeFileSync(
      path.join(appDir, 'dist', BAKED_PROFILE_FILE),
      JSON.stringify({ profile: 'release', partnerKey: PROD }),
    )
    expect(readBakedPartnerKey(path.join(appDir, 'electron', 'partner-key.mjs'))).toBe('')
  })
})

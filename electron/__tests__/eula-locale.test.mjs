// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { eulaLocale, EULA_SUPPORTED } from '../eula-locale.mjs'

describe('eulaLocale', () => {
  it('cobre os 15 locales do app', () => {
    expect(EULA_SUPPORTED).toHaveLength(15)
  })

  it('mantém locale suportado exato', () => {
    expect(eulaLocale('ko')).toBe('ko')
    expect(eulaLocale('ru')).toBe('ru')
  })

  it('mapeia região pelo prefixo (zh-CN → zh, pt-PT → pt-BR)', () => {
    expect(eulaLocale('zh-CN')).toBe('zh')
    expect(eulaLocale('pt-PT')).toBe('pt-BR')
    expect(eulaLocale('en-GB')).toBe('en')
  })

  it('locale desconhecido cai em en (não em pt-BR)', () => {
    expect(eulaLocale('xx-YY')).toBe('en')
    expect(eulaLocale('')).toBe('en')
  })
})

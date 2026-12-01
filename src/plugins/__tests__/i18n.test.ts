// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock user-preferences BEFORE importing i18n
vi.mock('@shared/services/user-preferences', () => ({
  getUserPreference: vi.fn(),
  setUserPreference: vi.fn(),
}))

import { getUserPreference } from '@shared/services/user-preferences'
import {
  detectInitialLocale,
  localeToApiPrefix,
  loadLocale,
  SUPPORTED_LOCALES,
  DEFAULT_LOCALE,
} from '@plugins/i18n'
import i18n from '@plugins/i18n'

describe('i18n message merge', () => {
  it('preserva sync.downloadQueue.title no locale es após loadLocale (lazy S4)', async () => {
    await loadLocale('es')
    expect(i18n.global.t('sync.downloadQueue.title', {}, { locale: 'es' })).toBe('Descargas')
  })
})

describe('SUPPORTED_LOCALES', () => {
  it('contem os 15 locales suportados', () => {
    expect(SUPPORTED_LOCALES).toEqual(['pt-BR', 'en', 'es', 'ru', 'uk', 'fr', 'ja', 'ko', 'zh', 'tr', 'ar', 'hi', 'it', 'nl', 'pl'])
  })
})

// Um locale sem catálogo mantém o próprio prefixo e exibe o convite.
describe('locale sem catálogo', () => {
  it('aceita uk salvo e mantém o prefixo uk', () => {
    vi.mocked(getUserPreference).mockReturnValue('uk')
    expect(detectInitialLocale()).toBe('uk')
    expect(localeToApiPrefix('uk')).toBe('uk')
  })
})

describe('DEFAULT_LOCALE', () => {
  it('e pt-BR', () => {
    expect(DEFAULT_LOCALE).toBe('pt-BR')
  })
})

describe('detectInitialLocale', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('retorna pt-BR quando nao ha preferencia salva (null)', () => {
    vi.mocked(getUserPreference).mockReturnValue(null)
    expect(detectInitialLocale()).toBe('pt-BR')
  })

  it('retorna en quando preferencia salva e "en"', () => {
    vi.mocked(getUserPreference).mockReturnValue('en')
    expect(detectInitialLocale()).toBe('en')
  })

  it('retorna es quando preferencia salva e "es"', () => {
    vi.mocked(getUserPreference).mockReturnValue('es')
    expect(detectInitialLocale()).toBe('es')
  })

  it('retorna pt-BR quando preferencia salva e "pt-BR"', () => {
    vi.mocked(getUserPreference).mockReturnValue('pt-BR')
    expect(detectInitialLocale()).toBe('pt-BR')
  })

  it('retorna pt-BR (fallback) quando preferencia e idioma nao suportado', () => {
    vi.mocked(getUserPreference).mockReturnValue('fr-FR')
    expect(detectInitialLocale()).toBe('pt-BR')
  })

  it('retorna pt-BR (fallback) quando preferencia e string vazia', () => {
    vi.mocked(getUserPreference).mockReturnValue('')
    expect(detectInitialLocale()).toBe('pt-BR')
  })
})

describe('loadLocale (S4: locales não-default são lazy)', () => {
  it('pt-BR já vem carregado (default+fallback, eager no boot)', () => {
    expect(Object.keys(i18n.global.messages.value['pt-BR'] ?? {}).length).toBeGreaterThan(0)
  })

  it('locale não-default não vem no boot: vazio até loadLocale', () => {
    // fr não é carregado por nenhum teste anterior; es já teria sido (lazy S4)
    expect(Object.keys(i18n.global.messages.value.fr ?? {}).length).toBe(0)
  })

  it('loadLocale("es") mescla as mensagens de todos os módulos (idempotente)', async () => {
    await loadLocale('es')
    expect(i18n.global.t('sync.downloadQueue.title', {}, { locale: 'es' })).toBe('Descargas')
    const before = Object.keys(i18n.global.messages.value.es ?? {}).length
    await loadLocale('es')
    expect(Object.keys(i18n.global.messages.value.es ?? {}).length).toBe(before)
  })

  it('loadLocale preserva settings.tabs.* do módulo (não perde p/ settings parcial de src/locales)', async () => {
    await loadLocale('hi')
    expect(i18n.global.te('settings.tabs.appearance', 'hi')).toBe(true)
    expect(i18n.global.te('settings.tabs.projection', 'hi')).toBe(true)
  })

  it('loadLocale rejeita locale não suportado', async () => {
    await expect(loadLocale('xx' as never)).rejects.toThrow()
  })
})

describe('localeToApiPrefix', () => {
  it('converte pt-BR -> pt', () => {
    expect(localeToApiPrefix('pt-BR')).toBe('pt')
  })

  it('converte en -> en', () => {
    expect(localeToApiPrefix('en')).toBe('en')
  })

  it('converte en-US -> en', () => {
    expect(localeToApiPrefix('en-US')).toBe('en')
  })

  it('converte es -> es', () => {
    expect(localeToApiPrefix('es')).toBe('es')
  })

  it('converte es-ES -> es', () => {
    expect(localeToApiPrefix('es-ES')).toBe('es')
  })

  it('converte pt-PT -> pt', () => {
    expect(localeToApiPrefix('pt-PT')).toBe('pt')
  })

  it('mantém fr para idioma sem catálogo (fr-FR)', () => {
    expect(localeToApiPrefix('fr-FR')).toBe('fr')
  })

  it('retorna pt para string vazia', () => {
    expect(localeToApiPrefix('')).toBe('pt')
  })

  it('e case-insensitive (PT-BR -> pt)', () => {
    expect(localeToApiPrefix('PT-BR')).toBe('pt')
  })

  it('e case-insensitive (EN -> en)', () => {
    expect(localeToApiPrefix('EN')).toBe('en')
  })
})

describe('createI18n config (static mutants)', () => {
  it('legacy mode e false (composition mode)', async () => {
    const i18n = (await import('@plugins/i18n')).default
    // Mutante #145: legacy: false -> true muda mode para 'legacy'
    expect(i18n.mode).toBe('composition')
  })

  it('messages pt-BR contem chaves de modulos', async () => {
    const i18n = (await import('@plugins/i18n')).default
    const messages = i18n.global.messages.value['pt-BR']
    // Mutante #144/#147: messages pt-BR -> {}
    expect(messages).toBeDefined()
    expect(Object.keys(messages).length).toBeGreaterThan(0)
  })

  it('messages en contem chaves de modulos (após loadLocale — lazy S4)', async () => {
    await loadLocale('en')
    const messages = i18n.global.messages.value['en']
    // Mutante #146/#148: messages en -> {}
    expect(messages).toBeDefined()
    expect(Object.keys(messages).length).toBeGreaterThan(0)
  })

  it('messages es contem chaves de modulos', async () => {
    const i18n = (await import('@plugins/i18n')).default
    const messages = i18n.global.messages.value['es']
    // Mutante #149: messages es -> {}
    expect(messages).toBeDefined()
    expect(Object.keys(messages).length).toBeGreaterThan(0)
  })
})

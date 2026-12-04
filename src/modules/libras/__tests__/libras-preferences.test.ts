import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@shared/services/user-preferences', () => ({
  getUserPreference: vi.fn(),
  setUserPreference: vi.fn(),
}))

import { getUserPreference, setUserPreference } from '@shared/services/user-preferences'
import {
  isLibrasEnabled,
  isLibrasAvailable,
  setLibrasEnabled,
  LIBRAS_PREFERENCE_KEYS,
  getLibrasSize,
  setLibrasSize,
  getLibrasCorner,
  setLibrasCorner,
  getLibrasBackdrop,
  setLibrasBackdrop,
  getLibrasAppearance,
  setLibrasAppearance,
  librasSizeCss,
  librasCornerCss,
  librasBackdropCss,
  DEFAULT_LIBRAS_APPEARANCE,
} from '../services/libras-preferences'
import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'

const mockedGet = vi.mocked(getUserPreference)
const mockedSet = vi.mocked(setUserPreference)

/** Simula o storage: idioma da interface + libras.enabled. */
function mockStorage(lang: string, enabled: boolean | null): void {
  mockedGet.mockImplementation(((key: string, def: unknown) => {
    if (key === USER_PREFERENCE_KEYS.language) return lang
    if (key === LIBRAS_PREFERENCE_KEYS.enabled) return enabled ?? def
    return def
  }) as typeof mockedGet)
}

describe('libras-preferences', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => vi.restoreAllMocks())

  describe('isLibrasAvailable — só com interface em pt-BR', () => {
    it('disponível em pt-BR', () => {
      mockStorage('pt-BR', null)
      expect(isLibrasAvailable()).toBe(true)
    })

    it('indisponível em outros idiomas (línguas de sinais variam por país)', () => {
      for (const lang of ['en', 'es', 'ru', 'hi', 'zh', 'ar']) {
        mockStorage(lang, null)
        expect(isLibrasAvailable(), lang).toBe(false)
      }
    })
  })

  describe('isLibrasEnabled', () => {
    it('default false quando chave ausente', () => {
      mockStorage('pt-BR', null)
      expect(isLibrasEnabled()).toBe(false)
      expect(mockedGet).toHaveBeenCalledWith(LIBRAS_PREFERENCE_KEYS.enabled, false)
    })

    it('true quando ligado em pt-BR', () => {
      mockStorage('pt-BR', true)
      expect(isLibrasEnabled()).toBe(true)
    })

    it('fora de pt-BR é SEMPRE false, mesmo com preferência ligada', () => {
      mockStorage('en', true)
      expect(isLibrasEnabled()).toBe(false)
      // nem consulta a chave enabled — a regra de idioma decide antes
      expect(mockedGet).not.toHaveBeenCalledWith(LIBRAS_PREFERENCE_KEYS.enabled, false)
    })
  })

  it('persiste true via setUserPreference', () => {
    setLibrasEnabled(true)
    expect(mockedSet).toHaveBeenCalledWith(LIBRAS_PREFERENCE_KEYS.enabled, true)
  })

  it('persiste false via setUserPreference (rollback restaura comportamento)', () => {
    setLibrasEnabled(false)
    expect(mockedSet).toHaveBeenCalledWith(LIBRAS_PREFERENCE_KEYS.enabled, false)
  })

  describe('aparência do intérprete (tamanho / canto / fundo)', () => {
    it('defaults estáveis quando chaves ausentes', () => {
      mockedGet.mockImplementation(((_key: string, def: unknown) => def) as typeof mockedGet)
      expect(getLibrasAppearance()).toEqual(DEFAULT_LIBRAS_APPEARANCE)
      expect(getLibrasSize()).toBe('md')
      expect(getLibrasCorner()).toBe('bottom-right')
      expect(getLibrasBackdrop()).toBe('none')
    })

    it('rejeita valores inválidos e volta ao padrão', () => {
      mockedGet.mockImplementation(((key: string, def: unknown) => {
        if (key === LIBRAS_PREFERENCE_KEYS.size) return 'gigante'
        if (key === LIBRAS_PREFERENCE_KEYS.corner) return 'center'
        if (key === LIBRAS_PREFERENCE_KEYS.backdrop) return 'neon'
        return def
      }) as typeof mockedGet)
      expect(getLibrasSize()).toBe('md')
      expect(getLibrasCorner()).toBe('bottom-right')
      expect(getLibrasBackdrop()).toBe('none')
    })

    it('persiste aparência válida', () => {
      setLibrasSize('xl')
      setLibrasCorner('top-left')
      setLibrasBackdrop('soft')
      expect(mockedSet).toHaveBeenCalledWith(LIBRAS_PREFERENCE_KEYS.size, 'xl')
      expect(mockedSet).toHaveBeenCalledWith(LIBRAS_PREFERENCE_KEYS.corner, 'top-left')
      expect(mockedSet).toHaveBeenCalledWith(LIBRAS_PREFERENCE_KEYS.backdrop, 'soft')

      setLibrasAppearance({ size: 'sm', corner: 'bottom-left', backdrop: 'solid' })
      expect(mockedSet).toHaveBeenCalledWith(LIBRAS_PREFERENCE_KEYS.size, 'sm')
      expect(mockedSet).toHaveBeenCalledWith(LIBRAS_PREFERENCE_KEYS.corner, 'bottom-left')
      expect(mockedSet).toHaveBeenCalledWith(LIBRAS_PREFERENCE_KEYS.backdrop, 'solid')
    })

    it('css helpers cobrem cantos e tamanhos', () => {
      expect(librasSizeCss('sm').width).toBe('18vmin')
      expect(librasSizeCss('lg').width).toBe('30vmin')
      expect(librasSizeCss('xl').minHeight).toBe('520px')
      expect(librasCornerCss('top-left')).toMatchObject({ left: '1.2vmin', top: '1.2vmin' })
      expect(librasCornerCss('bottom-right')).toMatchObject({ right: '1.2vmin', bottom: '1.2vmin' })
      expect(librasBackdropCss('none')).toBe('transparent')
      expect(librasBackdropCss('solid')).toContain('0.82')
    })
  })
})

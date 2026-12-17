// @vitest-environment jsdom
// EDITOR-LAYOUTS F1 (SPEC v1.1.0 D3/D5/D8): store do layout do Editor de Letras.
// Chave ausente/inválida = piano; persiste local (user-preferences); flag "já escolhido".
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'
import { getUserPreference, setUserPreference } from '@shared/services/user-preferences'
import { EDITOR_LAYOUT_IDS, useEditorLayoutStore } from '../useEditorLayoutStore'

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
})

describe('useEditorLayoutStore', () => {
  it('ids da F1 (SPEC v1.5.0): piano e classic (Slides adiado; Flute/Violin fora)', () => {
    expect([...EDITOR_LAYOUT_IDS]).toEqual(['piano', 'classic'])
  })

  it('sem preferência: piano e "não escolhido"', () => {
    const s = useEditorLayoutStore()
    s.hydrate()
    expect(s.layout).toBe('piano')
    expect(s.chosen).toBe(false)
  })

  it('valor inválido, de layout futuro (flute) ou slides (adiado) cai em piano', () => {
    setUserPreference(USER_PREFERENCE_KEYS.editorLayout, 'slides')
    const s0 = useEditorLayoutStore()
    s0.hydrate()
    expect(s0.layout).toBe('piano')
    setActivePinia(createPinia())
    setUserPreference(USER_PREFERENCE_KEYS.editorLayout, 'flute')
    const s = useEditorLayoutStore()
    s.hydrate()
    expect(s.layout).toBe('piano')
    setUserPreference(USER_PREFERENCE_KEYS.editorLayout, 42)
    const s2 = (setActivePinia(createPinia()), useEditorLayoutStore())
    s2.hydrate()
    expect(s2.layout).toBe('piano')
  })

  it('setLayout persiste, marca escolhido e sobrevive a reload (roundtrip)', () => {
    const s = useEditorLayoutStore()
    s.hydrate()
    s.setLayout('classic')
    expect(s.layout).toBe('classic')
    expect(s.chosen).toBe(true)
    expect(getUserPreference(USER_PREFERENCE_KEYS.editorLayout)).toBe('classic')
    expect(getUserPreference(USER_PREFERENCE_KEYS.editorLayoutChosen)).toBe(true)

    setActivePinia(createPinia()) // "reinício do app"
    const again = useEditorLayoutStore()
    again.hydrate()
    expect(again.layout).toBe('classic')
    expect(again.chosen).toBe(true)
  })

  it('setLayout inválido é ignorado (mantém o atual)', () => {
    const s = useEditorLayoutStore()
    s.hydrate()
    s.setLayout('classic')
    s.setLayout('violin' as never)
    expect(s.layout).toBe('classic')
  })

  it('markChosen (pular o modal) mantém piano e marca visto', () => {
    const s = useEditorLayoutStore()
    s.hydrate()
    s.markChosen()
    expect(s.layout).toBe('piano')
    expect(s.chosen).toBe(true)
    expect(getUserPreference(USER_PREFERENCE_KEYS.editorLayoutChosen)).toBe(true)
    expect(getUserPreference(USER_PREFERENCE_KEYS.editorLayout)).toBeNull()
  })
})

describe('armazenamento bloqueado', () => {
  it('hydrate/setLayout não lançam e o editor abre em piano', async () => {
    const { vi } = await import('vitest')
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage bloqueado')
    })
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage bloqueado')
    })
    try {
      const s = useEditorLayoutStore()
      expect(() => s.hydrate()).not.toThrow()
      expect(s.layout).toBe('piano')
      expect(s.chosen).toBe(false)
      expect(() => s.setLayout('classic')).not.toThrow()
      expect(s.layout).toBe('classic')
    } finally {
      get.mockRestore()
      set.mockRestore()
    }
  })
})

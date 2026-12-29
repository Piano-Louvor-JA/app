import { beforeEach, describe, expect, it } from 'vitest'
import {
  categoryLookForChildren,
  DEFAULT_LITURGY_APPEARANCE,
  defaultCategoryAppearance,
  normalizeCategoryAppearance,
  normalizeItemLook,
  resolveItemColors,
} from '../liturgy-appearance'
import { loadLiturgyState, normalizeLiturgyState, saveLiturgyState } from '../liturgy-preferences'

const category = {
  id: 'c1', type: 'category', name: 'Regência', durationMs: 0, categoryId: null, accentColor: '#000',
  startTime: null, endTime: null, done: false,
}
const look = { ...defaultCategoryAppearance(), background: '#1E3A5F', titleColor: '#ffd600', titleSize: 'xl' }

describe('aparência própria de cada categoria', () => {
  beforeEach(() => localStorage.clear())

  it('padrão é uma cópia nova (não congelada) do padrão global', () => {
    const a = defaultCategoryAppearance()
    a.bold = false
    expect(defaultCategoryAppearance().bold).toBe(true)
    expect(defaultCategoryAppearance()).toEqual(DEFAULT_LITURGY_APPEARANCE.category)
  })

  it('normaliza valores inválidos para o padrão', () => {
    expect(normalizeCategoryAppearance({ background: 'azul', titleSize: 'gigante', bold: 'sim' })).toEqual(defaultCategoryAppearance())
    expect(normalizeCategoryAppearance(null)).toEqual(defaultCategoryAppearance())
  })

  it('itens herdam fundo e cor do título só com a herança ligada', () => {
    const legacy = { ...defaultCategoryAppearance(), background: '#3a2a1e' }
    const accent = 'var(--ds-color-primary)'
    const accentBg = 'color-mix(in srgb, var(--ds-color-primary) 45%, var(--ds-color-surface-card, #242424))'
    expect(categoryLookForChildren({ categoryLook: normalizeCategoryAppearance(look) }, legacy, accent)).toBeNull()
    expect(categoryLookForChildren({ categoryLook: normalizeCategoryAppearance(look), inheritColor: true }, legacy, accent))
      .toEqual({ background: '#1e3a5f', titleColor: '#ffd600' })
    // Fundo no padrão: itens herdam a cor de realce (como a linha da categoria).
    expect(categoryLookForChildren({ categoryLook: defaultCategoryAppearance(), inheritColor: true }, legacy, accent))
      .toEqual({ background: accentBg, titleColor: '' })
    // Categoria antiga: as cores da global de antes não valem.
    expect(categoryLookForChildren({ inheritColor: true }, legacy, '#ffd600'))
      .toEqual({ background: 'color-mix(in srgb, #ffd600 45%, var(--ds-color-surface-card, #242424))', titleColor: '' })
    expect(categoryLookForChildren(null, legacy, accent)).toBeNull()
  })

  it('item: cor própria > herdada > padrão', () => {
    const inherited = { background: '#1e3a5f', titleColor: '#ffd600' }
    expect(resolveItemColors(null, null)).toBeNull()
    expect(resolveItemColors({ background: '#4a1f24', titleColor: '#66bb6a' }, inherited))
      .toEqual({ background: '#4a1f24', titleColor: '#66bb6a' })
    expect(resolveItemColors(null, inherited)).toEqual({
      background: 'color-mix(in srgb, #1e3a5f 38%, var(--ds-color-surface-card, #242424))',
      titleColor: '#ffd600',
    })
    expect(resolveItemColors(null, { background: '', titleColor: '' })).toBeNull()
    expect(normalizeItemLook({ background: 'azul', titleColor: '' })).toBeNull()
    expect(normalizeItemLook({ background: '#ABC', titleColor: '' })).toEqual({ background: '#aabbcc', titleColor: '' })
  })

  it('aparência e herança sobrevivem a salvar e recarregar; item comum não guarda', () => {
    saveLiturgyState(normalizeLiturgyState({
      weekdays: {
        saturday: [
          { ...category, categoryLook: look, inheritColor: true, categoryLogo: 'escola-sabatina' },
          { ...category, id: 'old', categoryLogo: '../x' },
          { ...category, id: 'm1', type: 'music', categoryId: 'c1', categoryLook: look, inheritColor: true, categoryLogo: 'adra', itemLook: { background: '#4A1F24', titleColor: 'x' } },
        ],
      },
    }))
    const [cat, old, music] = loadLiturgyState().weekdays.saturday
    expect(cat).toMatchObject({ categoryLook: { background: '#1e3a5f', titleSize: 'xl' }, inheritColor: true })
    expect(old?.categoryLook).toBeUndefined()
    expect(music?.categoryLook).toBeUndefined()
    expect(music?.inheritColor).toBeUndefined()
    expect(music?.itemLook).toEqual({ background: '#4a1f24', titleColor: '' })
    expect(cat?.itemLook).toBeUndefined()
    expect(cat?.categoryLogo).toBe('escola-sabatina')
    expect(old?.categoryLogo).toBeUndefined()
    expect(music?.categoryLogo).toBeUndefined()
  })
})

import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'
import { getUserPreference, setUserPreference } from '@shared/services/user-preferences'

import { LITURGY_ITEM_TYPES, type LiturgyItemType } from '../types/liturgy'

/**
 * Aparência da lista da liturgia na tela do operador: a linha das
 * categorias (fundo, título, horário, subtítulo) e a cor de cada tipo de
 * item. Não muda o que vai para as telas (isso é o Palco).
 */
export type LiturgyTitleAlign = 'left' | 'center'
export type LiturgyTitleSize = 'sm' | 'md' | 'lg' | 'xl'

export const LITURGY_TITLE_SIZES: LiturgyTitleSize[] = ['sm', 'md', 'lg', 'xl']

/** Espaço extra entre os itens: 0 = padrão; cada "+" soma um passo. */
export const LITURGY_ITEM_SPACING_MAX = 8
export const LITURGY_ITEM_SPACING_STEP_REM = 0.35

export function clampItemSpacing(value: unknown): number {
  const level = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0
  return Math.min(LITURGY_ITEM_SPACING_MAX, Math.max(0, level))
}

export interface LiturgyCategoryAppearance {
  /** Fundo da linha da categoria (#rrggbb); '' = o padrão do tema. */
  background: string
  titleAlign: LiturgyTitleAlign
  titleSize: LiturgyTitleSize
  bold: boolean
  uppercase: boolean
  /** Cor do título (#rrggbb); '' = a do tema. */
  titleColor: string
  showTime: boolean
  showSubtitle: boolean
}

export interface LiturgyAppearance {
  category: LiturgyCategoryAppearance
  /** Cor escolhida por tipo; ausente = a cor do próprio item. */
  typeColors: Partial<Record<LiturgyItemType, string>>
  /** Espaço extra entre os itens da liturgia toda (0…LITURGY_ITEM_SPACING_MAX). */
  itemSpacing: number
}

export const DEFAULT_LITURGY_APPEARANCE: LiturgyAppearance = Object.freeze({
  category: Object.freeze({
    background: '',
    titleAlign: 'left',
    titleSize: 'md',
    bold: true,
    uppercase: false,
    titleColor: '',
    showTime: true,
    showSubtitle: true,
  }),
  typeColors: Object.freeze({}),
  itemSpacing: 0,
}) as LiturgyAppearance

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

/** '#abc' → '#aabbcc'; inválida → ''. */
function color(value: unknown): string {
  if (typeof value !== 'string' || !HEX.test(value.trim())) return ''
  const hex = value.trim().toLowerCase()
  return hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

/** Linha de uma categoria (global antigo ou a própria da categoria). */
export function normalizeCategoryAppearance(raw: unknown): LiturgyCategoryAppearance {
  const cat = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const base = DEFAULT_LITURGY_APPEARANCE.category
  return {
    background: color(cat.background),
    titleAlign: cat.titleAlign === 'center' ? 'center' : base.titleAlign,
    titleSize: LITURGY_TITLE_SIZES.includes(cat.titleSize as LiturgyTitleSize)
      ? (cat.titleSize as LiturgyTitleSize)
      : base.titleSize,
    bold: bool(cat.bold, base.bold),
    uppercase: bool(cat.uppercase, base.uppercase),
    titleColor: color(cat.titleColor),
    showTime: bool(cat.showTime, base.showTime),
    showSubtitle: bool(cat.showSubtitle, base.showSubtitle),
  }
}

/**
 * Categoria antiga (sem configuração própria): herda da global de antes só o
 * formato do título; cores ficam no padrão (cor de realce do tema) e o
 * título não vem em maiúsculas.
 */
export function legacyCategoryAppearance(global: LiturgyCategoryAppearance): LiturgyCategoryAppearance {
  return { ...global, background: '', titleColor: '', uppercase: false }
}

/** Cores próprias de um item (não categoria); '' = padrão / herdada. */
export interface LiturgyItemLook {
  background: string
  titleColor: string
}

export function normalizeItemLook(raw: unknown): LiturgyItemLook | null {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const look = { background: color(source.background), titleColor: color(source.titleColor) }
  return look.background || look.titleColor ? look : null
}

/**
 * Cores finais de um item: a própria tem prioridade; sem ela, a herdada da
 * categoria (fundo herdado vira um tom); sem nada, null (aparência normal).
 */
export function resolveItemColors(
  own: LiturgyItemLook | null | undefined,
  inherited: { background: string; titleColor: string } | null | undefined,
): { background: string; titleColor: string } | null {
  const background = own?.background
    || (inherited?.background
      ? `color-mix(in srgb, ${inherited.background} 38%, var(--ds-color-surface-card, #242424))`
      : '')
  const titleColor = own?.titleColor || inherited?.titleColor || ''
  return background || titleColor ? { background, titleColor } : null
}

/** Configuração padrão da linha da categoria (cópia nova a cada chamada). */
export function defaultCategoryAppearance(): LiturgyCategoryAppearance {
  return { ...DEFAULT_LITURGY_APPEARANCE.category }
}

/**
 * O que os itens herdam da categoria (fundo e cor do título), só com
 * "itens herdam" ligado. null = itens com a aparência normal. Fundo no
 * padrão = a cor de realce da categoria (accent), como a linha dela.
 */
export function categoryLookForChildren(
  category: { categoryLook?: LiturgyCategoryAppearance; inheritColor?: boolean } | null | undefined,
  legacy: LiturgyCategoryAppearance,
  accent: string,
): { background: string; titleColor: string } | null {
  if (!category?.inheritColor) return null
  const look = category.categoryLook ?? legacyCategoryAppearance(legacy)
  const background = look.background
    || `color-mix(in srgb, ${accent} 45%, var(--ds-color-surface-card, #242424))`
  return { background, titleColor: look.titleColor }
}

export function normalizeLiturgyAppearance(raw: unknown): LiturgyAppearance {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const typeColors: Partial<Record<LiturgyItemType, string>> = {}
  if (source.typeColors && typeof source.typeColors === 'object') {
    for (const [type, value] of Object.entries(source.typeColors as Record<string, unknown>)) {
      const hex = color(value)
      if (hex && (LITURGY_ITEM_TYPES as readonly string[]).includes(type)) {
        typeColors[type as LiturgyItemType] = hex
      }
    }
  }
  return {
    category: normalizeCategoryAppearance(source.category),
    typeColors,
    itemSpacing: clampItemSpacing(source.itemSpacing),
  }
}

export function loadLiturgyAppearance(): LiturgyAppearance {
  return normalizeLiturgyAppearance(getUserPreference(USER_PREFERENCE_KEYS.liturgyAppearance, null))
}

export function saveLiturgyAppearance(appearance: LiturgyAppearance): LiturgyAppearance {
  const next = normalizeLiturgyAppearance(appearance)
  setUserPreference(USER_PREFERENCE_KEYS.liturgyAppearance, next)
  return next
}

/** Cor do tipo escolhida pelo operador; sem escolha, a cor do item. */
export function liturgyTypeColor(
  appearance: LiturgyAppearance,
  type: LiturgyItemType,
  itemColor: string,
): string {
  return appearance.typeColors[type] || itemColor
}

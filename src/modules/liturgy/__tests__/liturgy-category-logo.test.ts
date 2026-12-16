// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { createI18n } from 'vue-i18n'

vi.mock('@shared/services/desktop-bridge', () => ({
  isElectronShell: vi.fn(() => false),
  getDesktopBridge: vi.fn(() => null),
}))
vi.mock('../composables/useExternalPlayerChoices', async () => {
  const { ref } = await import('vue')
  return {
    useExternalPlayerChoices: () => ({
      globalPlayer: ref('associated'),
      playerOptions: ref([]),
      loadPlayerChoices: vi.fn(async () => {}),
      selectedPlayerId: vi.fn((id?: string) => id ?? 'associated'),
    }),
  }
})
vi.mock('@shared/components/MusicTrackActions.vue', () => ({
  default: { name: 'MusicTrackActions', template: '<div />' },
}))
vi.mock('@shared/components/IndependentProjectionButton.vue', () => ({
  default: { name: 'IndependentProjectionButton', template: '<button />' },
}))

import liturgyLocale from '../locales/pt-BR'
import LiturgyTimelineItem from '../components/LiturgyTimelineItem.vue'
import {
  buildLiturgyItemFromDraft,
  draftFromLiturgyItem,
} from '../services/liturgy-item-helpers'
import { normalizeLiturgyState } from '../services/liturgy-preferences'
import {
  buildLiturgyExport,
  parseLiturgyImport,
} from '../services/liturgy-transfer'
import { DEFAULT_LITURGY_ITEM_DRAFT } from '../types/liturgy'
import { parseJaLiturgy } from '../services/liturgy-ja-import'

const i18n = createI18n({ legacy: false, locale: 'pt-BR', messages: { 'pt-BR': liturgyLocale } })

const base = {
  subtitle: '',
  durationMs: 0,
  accentColor: '#FFD600',
  done: false,
}
const category = { ...base, id: 'c1', type: 'category', name: 'Escola Sabatina', startTime: '09:15', endTime: '10:15' }
const ctx = { musicList: [], bibleBooks: [] } as unknown as Parameters<typeof buildLiturgyItemFromDraft>[1]

function mountItem(item: Record<string, unknown>) {
  return mount(LiturgyTimelineItem, {
    props: { item, index: 0, selected: false, startLabel: '10:00', durationLabel: '0:00' },
    global: { plugins: [i18n] },
  })
}

describe('logo do separador — L1/L2/L3 render', () => {
  it('L1: separador com logoUrl renderiza img com alt = nome', () => {
    const w = mountItem({ ...category, logoUrl: 'https://x.test/logo.png' })
    const img = w.find('[data-testid="liturgy-category-logo"]')
    expect(img.exists()).toBe(true)
    expect(img.attributes('src')).toBe('https://x.test/logo.png')
    expect(img.attributes('alt')).toBe('Escola Sabatina')
  })

  it('L1: caminho local vira URL file://', () => {
    const w = mountItem({ ...category, logoUrl: '/home/u/logo ES.png' })
    expect(w.find('[data-testid="liturgy-category-logo"]').attributes('src')).toBe('file:///home/u/logo%20ES.png')
  })

  it('L1: sem logoUrl não renderiza nada', () => {
    expect(mountItem(category).find('[data-testid="liturgy-category-logo"]').exists()).toBe(false)
  })

  it('L2: item que não é category ignora logoUrl', () => {
    const w = mountItem({ ...base, id: 'm1', type: 'music', name: 'Digno', logoUrl: 'https://x.test/logo.png' })
    expect(w.find('[data-testid="liturgy-category-logo"]').exists()).toBe(false)
  })

  it('L3: onerror oculta a imagem; título e horário seguem', async () => {
    const w = mountItem({ ...category, logoUrl: 'https://x.test/quebrado.png' })
    await w.find('[data-testid="liturgy-category-logo"]').trigger('error')
    expect(w.find('[data-testid="liturgy-category-logo"]').exists()).toBe(false)
    expect(w.text()).toContain('Escola Sabatina')
    expect(w.find('.liturgy-item__type--range').exists()).toBe(true)
  })
})

describe('logo do separador — L4/L5 persistência', () => {
  const draft = { ...DEFAULT_LITURGY_ITEM_DRAFT, type: 'category' as const, name: 'ES', startTime: '09:00', logoUrl: '/a/logo.png' }

  it('L4: draft→item→draft preserva logoUrl (category)', () => {
    const item = buildLiturgyItemFromDraft(draft, ctx)
    expect(item.logoUrl).toBe('/a/logo.png')
    expect(draftFromLiturgyItem(item).logoUrl).toBe('/a/logo.png')
  })

  it('L4: remover (vazio) não grava logoUrl', () => {
    const item = buildLiturgyItemFromDraft({ ...draft, logoUrl: '  ' }, ctx)
    expect('logoUrl' in item).toBe(false)
  })

  it('D1/L2: tipo != category descarta logoUrl ao construir', () => {
    const item = buildLiturgyItemFromDraft(
      { ...DEFAULT_LITURGY_ITEM_DRAFT, type: 'annotation', name: 'N', categoryId: 'c1', logoUrl: '/a/logo.png' },
      ctx,
    )
    expect('logoUrl' in item).toBe(false)
  })

  it('L5: salvar/carregar (normalize) preserva logoUrl só em category', () => {
    const state = normalizeLiturgyState({
      weekdays: {
        saturday: [
          { ...category, logoUrl: '/a/logo.png' },
          { ...base, id: 'm1', type: 'annotation', name: 'N', categoryId: 'c1', logoUrl: '/a/x.png' },
        ],
      },
    })
    expect(state.weekdays.saturday[0]!.logoUrl).toBe('/a/logo.png')
    expect('logoUrl' in state.weekdays.saturday[1]!).toBe(false)
  })

  it('L5: export→import JSON preserva logoUrl', () => {
    const state = normalizeLiturgyState({ weekdays: { saturday: [{ ...category, logoUrl: 'https://x.test/l.png' }] } })
    const parsed = parseLiturgyImport(JSON.stringify(buildLiturgyExport(state)))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(parsed.data.weekdays.saturday[0]!.logoUrl).toBe('https://x.test/l.png')
  })

  it('L5: arquivo sem o campo importa sem erro e sem logoUrl', () => {
    const state = normalizeLiturgyState({ weekdays: { saturday: [category] } })
    const parsed = parseLiturgyImport(JSON.stringify(buildLiturgyExport(state)))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect('logoUrl' in parsed.data.weekdays.saturday[0]!).toBe(false)
  })

  it('L5: .ja do Delphi (sem campo de logo) importa sem erro', () => {
    const ja = ['[Geral]', '2=item_1', '[item_1]', 'tipo=anotacao', 'item=Aviso', 'subitem=Olá'].join('\n')
    expect(() => parseJaLiturgy(ja)).not.toThrow()
  })
})

// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createI18n } from 'vue-i18n'

const logos = vi.hoisted(() => ({
  local: new Set<string>(),
  ensure: vi.fn(),
  desktop: true,
}))
vi.mock('@shared/services/desktop-bridge', () => ({
  isElectronShell: vi.fn(() => false),
  isDesktopApp: () => logos.desktop,
  getDesktopBridge: vi.fn(() => null),
}))
vi.mock('../composables/useLiturgyLogos', () => ({
  useLiturgyLogos: () => ({
    isLocal: (id: string) => logos.local.has(id),
    ensure: logos.ensure,
    refresh: vi.fn(async () => {}),
  }),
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

describe('logo do separador — L1/L2/L3 render (logoId)', () => {
  beforeEach(() => {
    logos.local = new Set()
    logos.ensure.mockClear()
    logos.desktop = true
  })

  it('L1: logoId com arquivo local renderiza img local:// com alt = nome', () => {
    logos.local.add('escola-sabatina')
    const w = mountItem({ ...category, logoId: 'escola-sabatina' })
    const img = w.find('[data-testid="liturgy-category-logo"]')
    expect(img.exists()).toBe(true)
    expect(img.attributes('src')).toBe('local://media/modulos/liturgia/logos/escola-sabatina.png')
    expect(img.attributes('alt')).toBe('Escola Sabatina')
  })

  it('L1: sem logoId não renderiza nada nem baixa', () => {
    expect(mountItem(category).find('[data-testid="liturgy-category-logo"]').exists()).toBe(false)
    expect(logos.ensure).not.toHaveBeenCalled()
  })

  it('L2: item que não é category ignora logoId (sem img, sem download)', () => {
    logos.local.add('escola-sabatina')
    const w = mountItem({ ...base, id: 'm1', type: 'music', name: 'Digno', logoId: 'escola-sabatina' })
    expect(w.find('[data-testid="liturgy-category-logo"]').exists()).toBe(false)
    expect(logos.ensure).not.toHaveBeenCalled()
  })

  it('L3: arquivo ausente: sem img quebrada, título/horário intactos e dispara download sob demanda', () => {
    const w = mountItem({ ...category, logoId: 'escola-sabatina' })
    expect(w.find('[data-testid="liturgy-category-logo"]').exists()).toBe(false)
    expect(w.text()).toContain('Escola Sabatina')
    expect(w.find('.liturgy-item__type--range').exists()).toBe(true)
    expect(logos.ensure).toHaveBeenCalledWith('escola-sabatina')
  })

  it('L3: logoId desconhecido (manifesto antigo) não renderiza nem quebra', () => {
    const w = mountItem({ ...category, logoId: 'nao-existe' })
    expect(w.find('[data-testid="liturgy-category-logo"]').exists()).toBe(false)
    expect(w.text()).toContain('Escola Sabatina')
  })

  it('L3: onerror oculta a imagem; título e horário seguem', async () => {
    logos.local.add('escola-sabatina')
    const w = mountItem({ ...category, logoId: 'escola-sabatina' })
    await w.find('[data-testid="liturgy-category-logo"]').trigger('error')
    expect(w.find('[data-testid="liturgy-category-logo"]').exists()).toBe(false)
    expect(w.text()).toContain('Escola Sabatina')
    expect(w.find('.liturgy-item__type--range').exists()).toBe(true)
  })

  it('L8/D9: web (sem desktop) usa URL da API direto, sem baixar', () => {
    logos.desktop = false
    const w = mountItem({ ...category, logoId: 'escola-sabatina' })
    const src = w.find('[data-testid="liturgy-category-logo"]').attributes('src')
    expect(src).toMatch(/^https?:\/\/.+\/modulos\/liturgia\/logos\/escola-sabatina\.png$/)
    expect(logos.ensure).not.toHaveBeenCalled()
  })
})

describe('logo do separador — L4/L5 persistência', () => {
  const draft = { ...DEFAULT_LITURGY_ITEM_DRAFT, type: 'category' as const, name: 'ES', startTime: '09:00', logoId: 'escola-sabatina' }

  it('L4: draft→item→draft preserva logoId (category)', () => {
    const item = buildLiturgyItemFromDraft(draft, ctx)
    expect(item.logoId).toBe('escola-sabatina')
    expect(draftFromLiturgyItem(item).logoId).toBe('escola-sabatina')
  })

  it('L4: remover (vazio) não grava logoId', () => {
    const item = buildLiturgyItemFromDraft({ ...draft, logoId: '  ' }, ctx)
    expect('logoId' in item).toBe(false)
  })

  it('D1/L2: tipo != category descarta logoId ao construir', () => {
    const item = buildLiturgyItemFromDraft(
      { ...DEFAULT_LITURGY_ITEM_DRAFT, type: 'annotation', name: 'N', categoryId: 'c1', logoId: 'escola-sabatina' },
      ctx,
    )
    expect('logoId' in item).toBe(false)
  })

  it('L5: salvar/carregar (normalize) preserva logoId só em category', () => {
    const state = normalizeLiturgyState({
      weekdays: {
        saturday: [
          { ...category, logoId: 'escola-sabatina' },
          { ...base, id: 'm1', type: 'annotation', name: 'N', categoryId: 'c1', logoId: 'escola-sabatina' },
        ],
      },
    })
    expect(state.weekdays.saturday[0]!.logoId).toBe('escola-sabatina')
    expect('logoId' in state.weekdays.saturday[1]!).toBe(false)
  })

  it('L5: export→import JSON preserva logoId', () => {
    const state = normalizeLiturgyState({ weekdays: { saturday: [{ ...category, logoId: 'escola-sabatina' }] } })
    const parsed = parseLiturgyImport(JSON.stringify(buildLiturgyExport(state)))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(parsed.data.weekdays.saturday[0]!.logoId).toBe('escola-sabatina')
  })

  it('L5: arquivo sem o campo importa sem erro e sem logoId', () => {
    const state = normalizeLiturgyState({ weekdays: { saturday: [category] } })
    const parsed = parseLiturgyImport(JSON.stringify(buildLiturgyExport(state)))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect('logoId' in parsed.data.weekdays.saturday[0]!).toBe(false)
  })

  it('L5: .ja do Delphi (sem campo de logo) importa sem erro', () => {
    const ja = ['[Geral]', '2=item_1', '[item_1]', 'tipo=anotacao', 'item=Aviso', 'subitem=Olá'].join('\n')
    expect(() => parseJaLiturgy(ja)).not.toThrow()
  })
})

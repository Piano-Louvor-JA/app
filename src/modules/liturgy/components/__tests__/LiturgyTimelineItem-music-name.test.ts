// @vitest-environment jsdom
// SPEC piano-liturgia-nome-musica-item v1 (frozen): nome da música em linha
// própria abaixo do título do item MÚSICA. Contratos T1–T4.
import { mount } from '@vue/test-utils'
import { describe, it, expect, vi } from 'vitest'
import { createI18n } from 'vue-i18n'
import LiturgyTimelineItem from '../LiturgyTimelineItem.vue'
import liturgyLocale from '../../locales/pt-BR'
import type { LiturgyItem } from '../../types/liturgy'

vi.mock('@shared/services/desktop-bridge', () => ({
  isElectronShell: vi.fn(() => false),
  isDesktopApp: vi.fn(() => false),
  getDesktopBridge: vi.fn(() => null),
}))

vi.mock('@shared/components/MusicTrackActions.vue', () => ({
  default: {
    name: 'MusicTrackActions',
    template: '<div />',
  },
}))

const i18n = createI18n({
  legacy: false,
  locale: 'pt-BR',
  fallbackLocale: 'pt-BR',
  messages: { 'pt-BR': liturgyLocale as unknown as Record<string, unknown> },
})

function createItem(overrides: Partial<LiturgyItem> = {}): LiturgyItem {
  return {
    id: 'item-1',
    type: 'music',
    name: 'Hinário Adventista',
    ...overrides,
  } as LiturgyItem
}

function mountItem(item: LiturgyItem) {
  return mount(LiturgyTimelineItem, {
    props: {
      item,
      index: 0,
      startLabel: '',
      durationLabel: '',
      isCurrent: false,
      isNext: false,
      isPast: false,
    } as never,
    global: { plugins: [i18n], stubs: { teleport: true } },
  })
}

describe('LiturgyTimelineItem — nome da música abaixo do título (SPEC v1)', () => {
  it('T1: com complementaryTitle mostra complementar como título e name em linha própria abaixo', () => {
    const wrapper = mountItem(
      createItem({ name: 'Hinário Adventista', complementaryTitle: 'Hino de abertura' }),
    )
    expect(wrapper.find('h3.liturgy-item__name').text()).toBe('Título: Hino de abertura')
    const line = wrapper.find('[data-testid="liturgy-item-music-name"]')
    expect(line.exists()).toBe(true)
    expect(line.text()).toBe('Música: Hinário Adventista')
    expect(line.classes()).toContain('liturgy-item__file')
  })

  it('T2: sem complementaryTitle o título é o name e a linha abaixo não repete', () => {
    const wrapper = mountItem(createItem({ name: 'Hinário Adventista' }))
    expect(wrapper.find('h3.liturgy-item__name').text()).toBe('Título: Hinário Adventista')
    expect(wrapper.find('[data-testid="liturgy-item-music-name"]').exists()).toBe(false)
  })

  it('T2b: complementaryTitle só com espaços é tratado como ausente (sem linha repetida)', () => {
    const wrapper = mountItem(createItem({ name: 'Hinário', complementaryTitle: '   ' }))
    expect(wrapper.find('h3.liturgy-item__name').text()).toBe('Título: Hinário')
    expect(wrapper.find('[data-testid="liturgy-item-music-name"]').exists()).toBe(false)
  })

  it('T3: item MÚSICA sem name não renderiza linha extra', () => {
    const wrapper = mountItem(createItem({ name: '', complementaryTitle: 'Só complementar' }))
    expect(wrapper.find('[data-testid="liturgy-item-music-name"]').exists()).toBe(false)
  })

  it('T4: outros tipos (video) não ganham a linha de nome da música', () => {
    const wrapper = mountItem(
      createItem({ type: 'video', name: 'Vídeo X', complementaryTitle: 'Comp' } as Partial<LiturgyItem>),
    )
    // Comportamento atual preservado: displayName só usa complementar para music.
    expect(wrapper.find('h3.liturgy-item__name').text()).toBe('Título: Vídeo X')
    expect(wrapper.find('[data-testid="liturgy-item-music-name"]').exists()).toBe(false)
  })
})

// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createI18n } from 'vue-i18n'
import { nextTick } from 'vue'

vi.mock('@shared/composables/useAppConfirm', () => ({
  appConfirm: vi.fn(async () => false),
}))

vi.mock('@shared/services/user-preferences', () => {
  const store = new Map<string, unknown>()
  return {
    getUserPreference: vi.fn((key: string, fallback?: unknown) =>
      store.has(key) ? store.get(key) : fallback,
    ),
    setUserPreference: vi.fn((key: string, value: unknown) => {
      store.set(key, value)
    }),
  }
})

import ModuleShortcutsMapButton from '../ModuleShortcutsMapButton.vue'

const i18n = createI18n({
  legacy: false,
  locale: 'pt-BR',
  messages: {
    'pt-BR': {
      common: { ok: 'OK', close: 'Fechar' },
      shortcuts: {
        mapTitle: 'Mapa de atalhos',
        mapHint: 'Dica',
        hideBadgesMessage: 'Ocultar badges',
        enabledLabel: 'Habilitar atalhos',
        enabledHint: 'Ligados',
        disabledHint: 'Desligados',
        conflictTitle: 'Conflito',
        conflictMessage: '{combo} / {owner}',
        invalidTitle: 'Inválido',
        invalidMessage: 'Inválido',
        groups: {
          nav: 'Rodapé',
          albums: 'Central de Mídia',
          timers: 'Temporizadores',
          utilities: 'Utilitários',
          connections: 'Conexões remotas',
        },
        labels: {
          nav: {
            home: 'Início',
            albums: 'Central de Mídia',
            albumsLetter: 'Central de Mídia (M)',
            community: 'Comunidade',
            liturgy: 'Liturgia',
            bible: 'Bíblia',
            bibleLetter: 'Bíblia (busca)',
            utilities: 'Utilitários',
            settings: 'Configurações',
          },
          albums: {
            youtube: 'YouTube',
            fundosMusicais: 'Fundos',
            playlists: 'Playlists',
          },
          utilities: {
            clock: 'Relógio',
            timer: 'Cronômetro',
            countdown: 'Timer',
            random: 'Sorteio',
            sabbathSchool: 'ES',
            announcements: 'Anúncios',
          },
          settings: {
            transmission: 'Transmissão',
            remote: 'Remoto',
            palco: 'Palco',
          },
        },
      },
    },
  } as never,
})

describe('ModuleShortcutsMapButton', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.innerHTML = ''
  })

  it('abre o modal com o mapa ao clicar no botão do dock', async () => {
    const wrapper = mount(ModuleShortcutsMapButton, {
      attachTo: document.body,
      global: {
        plugins: [i18n],
        stubs: {
          ShortcutBadge: {
            props: ['shortcutId', 'shortcutKey', 'label'],
            template:
              '<button type="button" :data-testid="`shortcut-badge-${shortcutId}`">{{ shortcutKey }}</button>',
          },
          Teleport: true,
        },
      },
    })

    expect(wrapper.find('[data-testid="module-shortcuts-map-modal"]').exists()).toBe(
      false,
    )

    await wrapper.get('[data-testid="module-shortcuts-map-button"]').trigger('click')
    await nextTick()

    const modal = wrapper.get('[data-testid="module-shortcuts-map-modal"]')
    expect(modal.text()).toContain('Mapa de atalhos')
    expect(modal.find('[data-testid="module-shortcuts-map"]').exists()).toBe(true)
    expect(
      modal.find('[data-testid="shortcut-badge-settings.transmission"]').text(),
    ).toBe('T')

    // Habilitar atalhos: ligado por padrão; desligar apaga a lista e trava o ocultar.
    const enabledToggle = modal.get('[data-testid="shortcuts-enabled-toggle"]')
    expect(enabledToggle.attributes('aria-checked')).toBe('true')
    await enabledToggle.trigger('click')
    await nextTick()
    expect(modal.get('[data-testid="shortcuts-enabled-toggle"]').attributes('aria-checked')).toBe('false')
    expect(modal.get('[data-testid="shortcuts-hide-badges-toggle"]').attributes('disabled')).toBeDefined()
    expect(modal.find('.shortcuts-map__groups--off').exists()).toBe(true)
    await modal.get('[data-testid="shortcuts-enabled-toggle"]').trigger('click')
    await nextTick()
    expect(modal.get('[data-testid="shortcuts-hide-badges-toggle"]').attributes('disabled')).toBeUndefined()

    const hideToggle = modal.get('[data-testid="shortcuts-hide-badges-toggle"]')
    expect(hideToggle.attributes('aria-checked')).toBe('false')
    expect(hideToggle.text()).toContain('Ocultar badges')
    await hideToggle.trigger('click')
    await nextTick()
    expect(
      modal.get('[data-testid="shortcuts-hide-badges-toggle"]').attributes('aria-checked'),
    ).toBe('true')

    await wrapper.get('[data-testid="module-shortcuts-map-close"]').trigger('click')
    await nextTick()
    expect(wrapper.find('[data-testid="module-shortcuts-map-modal"]').exists()).toBe(
      false,
    )

    wrapper.unmount()
  })
})

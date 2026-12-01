// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest'

// mocks do que popup-main.ts importa — só o runtime de projeção
vi.mock('vue', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue')>()
  return { ...actual, createApp: vi.fn(() => ({ use: vi.fn(), mount: vi.fn(() => ({})) })) }
})
vi.mock('pinia', () => ({ createPinia: vi.fn(() => ({})) }))
vi.mock('@shared/components/ProjectionHost.vue', () => ({ default: { name: 'ProjectionHost', render: () => null } }))
vi.mock('@styles/tailwind.css', () => ({}))
vi.mock('@plugins/i18n', () => ({ default: {} }))
vi.mock('@design-system/composables', () => ({ useThemeManager: vi.fn() }))
vi.mock('@shared/composables/useUiZoom', () => ({ initUiZoom: vi.fn() }))

import { createApp } from 'vue'
import { initUiZoom } from '@shared/composables/useUiZoom'
import { useThemeManager } from '@design-system/composables'

describe('popup-main.ts (entrada leve S2)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.resetModules()
    document.documentElement.classList.remove('is-popup')
  })

  it('monta só o runtime de projeção: ProjectionHost + pinia + i18n, sem router/vuetify', async () => {
    await import('../popup-main')
    expect(createApp).toHaveBeenCalledTimes(1)
    expect(initUiZoom).toHaveBeenCalled()
    expect(useThemeManager).toHaveBeenCalled()
    // Fundo preto imediato (sem splash de boot)
    expect(document.documentElement.classList.contains('is-popup')).toBe(true)
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createI18n } from 'vue-i18n'

import { runRegisteredShortcut } from '@shared/composables/useModuleShortcuts'
import { useLiturgyStore } from '../../stores/useLiturgyStore'
import LiturgyView from '../LiturgyView.vue'

vi.mock('@shared/services/workspace-api', async (original) => ({
  ...(await original<object>()),
  readCatalogRecord: vi.fn(async () => null),
}))

describe('LiturgyView: atalhos', () => {
  beforeEach(() => localStorage.clear())

  it('liga painel e nova categoria enquanto montada, mostra os badges e solta ao sair', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const i18n = createI18n({ legacy: false, locale: 'en', missingWarn: false, fallbackWarn: false })
    const wrapper = shallowMount(LiturgyView, { global: { plugins: [pinia, i18n] } })
    const toggle = wrapper.get('.liturgy-view__sidebar-toggle')

    expect(await runRegisteredShortcut('liturgy.togglePanel')).toBe(true)
    await flushPromises()
    expect(toggle.attributes('aria-expanded')).toBe('true')

    expect(await runRegisteredShortcut('liturgy.newCategory')).toBe(true)
    expect(useLiturgyStore().itemDialogOpen).toBe(true)
    expect(useLiturgyStore().itemDraft.type).toBe('category')

    const badges = wrapper.findAll('shortcut-badge-stub').map((b) => b.attributes('shortcutid'))
    expect(badges).toEqual(['liturgy.togglePanel', 'liturgy.newCategory'])

    wrapper.unmount()
    expect(await runRegisteredShortcut('liturgy.togglePanel')).toBe(false)
    expect(await runRegisteredShortcut('liturgy.newCategory')).toBe(false)
  })
})

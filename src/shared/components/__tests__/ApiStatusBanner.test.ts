// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

const mockT = vi.fn((key: string) => key)
vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: mockT }),
}))

const state = ref<'ok' | 'offline'>('offline')
const dismissed = ref(false)
const dismissOfflineBanner = vi.fn(() => {
  dismissed.value = true
})

vi.mock('../../composables/useApiConnectivity', () => ({
  useApiConnectivityLifecycle: () => ({ state, dismissed, dismissOfflineBanner }),
}))

import ApiStatusBanner from '../ApiStatusBanner.vue'

describe('ApiStatusBanner', () => {
  beforeEach(() => {
    state.value = 'offline'
    dismissed.value = false
    dismissOfflineBanner.mockClear()
  })

  it('mostra a barra quando offline', () => {
    const wrapper = mount(ApiStatusBanner)
    expect(wrapper.find('[data-test="api-offline-banner"]').exists()).toBe(true)
  })

  it('esconde a barra quando dismissed', () => {
    dismissed.value = true
    const wrapper = mount(ApiStatusBanner)
    expect(wrapper.find('[data-test="api-offline-banner"]').exists()).toBe(false)
  })

  it('X chama dismissOfflineBanner', async () => {
    const wrapper = mount(ApiStatusBanner)
    await wrapper.find('[data-test="api-offline-dismiss"]').trigger('click')
    expect(dismissOfflineBanner).toHaveBeenCalledOnce()
  })
})

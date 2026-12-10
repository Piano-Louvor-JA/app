// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { describe, expect, it, vi } from 'vitest'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, string>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}))

import ShortcutBadge from '../ShortcutBadge.vue'

describe('ShortcutBadge', () => {
  it('mostra a tecla e emite change ao capturar', async () => {
    const wrapper = mount(ShortcutBadge, {
      props: {
        shortcutId: 'albums.youtube',
        shortcutKey: 'Y',
        label: 'YouTube',
      },
      attachTo: document.body,
    })

    const badge = wrapper.get('button.shortcut-badge')
    expect(badge.text()).toContain('Y')
    await badge.trigger('click')
    expect(badge.text()).toContain('…')
    expect(document.querySelector('[data-testid="shortcut-badge-legend"]')).toBeTruthy()
    expect(document.body.textContent).toContain('shortcuts.captureLegendBody')

    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'k', bubbles: true, cancelable: true }),
    )
    await nextTick()
    expect(wrapper.emitted('change')?.[0]).toEqual(['K'])
    expect(document.querySelector('[data-testid="shortcut-badge-legend"]')).toBeNull()
    wrapper.unmount()
  })

  it('Esc cancela a captura e some a legenda', async () => {
    const wrapper = mount(ShortcutBadge, {
      props: {
        shortcutId: 'albums.playlists',
        shortcutKey: 'P',
        label: 'Playlists',
      },
      attachTo: document.body,
    })
    await wrapper.get('button.shortcut-badge').trigger('click')
    expect(document.querySelector('[data-testid="shortcut-badge-legend"]')).toBeTruthy()
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    await nextTick()
    expect(wrapper.emitted('cancel')).toBeTruthy()
    expect(wrapper.emitted('change')).toBeFalsy()
    expect(document.querySelector('[data-testid="shortcut-badge-legend"]')).toBeNull()
    wrapper.unmount()
  })
})

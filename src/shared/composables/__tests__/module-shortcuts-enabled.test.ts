// @vitest-environment jsdom
/** Habilitar/desabilitar os atalhos: desligado, Ctrl+tecla não faz nada e as bolinhas somem. */
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

import ShortcutBadge from '@shared/components/ShortcutBadge.vue'
import {
  registerModuleShortcutAction,
  useGlobalModuleShortcuts,
  useModuleShortcutsState,
} from '../useModuleShortcuts'

beforeEach(() => {
  localStorage.clear()
  document.body.innerHTML = ''
})

function press(key: string) {
  window.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true }))
}

describe('habilitar atalhos', () => {
  it('desligado: Ctrl+Y não roda a ação e a bolinha some; religar volta tudo', async () => {
    const action = vi.fn()
    const stop = registerModuleShortcutAction('albums.youtube', action)
    let state!: ReturnType<typeof useModuleShortcutsState>
    const Host = defineComponent({
      setup() {
        useGlobalModuleShortcuts(() => false)
        state = useModuleShortcutsState()
        return () =>
          h('div', [
            h(ShortcutBadge, { shortcutId: 'albums.youtube', shortcutKey: 'Y', label: 'YouTube' }),
            h(ShortcutBadge, { shortcutId: 'albums.youtube', shortcutKey: 'Y', label: 'YouTube', pinned: true, class: 'pinned' }),
          ])
      },
    })
    const wrapper = mount(Host, { attachTo: document.body })
    expect(state.enabled.value).toBe(true)
    press('y')
    expect(action).toHaveBeenCalledTimes(1)
    expect(wrapper.findAll('button.shortcut-badge')).toHaveLength(2)

    state.setEnabled(false)
    await nextTick()
    press('y')
    expect(action).toHaveBeenCalledTimes(1)
    // Só a do mapa (pinned) continua.
    expect(wrapper.findAll('button.shortcut-badge')).toHaveLength(1)

    state.setEnabled(true)
    await nextTick()
    press('y')
    expect(action).toHaveBeenCalledTimes(2)
    expect(wrapper.findAll('button.shortcut-badge')).toHaveLength(2)

    stop()
    wrapper.unmount()
  })
})

describe('com diálogo modal aberto, o atalho global é do diálogo (guia do editor, etc.)', () => {
  it('Ctrl+tecla não roda a ação enquanto há [role=dialog][aria-modal=true]; volta ao fechar', async () => {
    const action = vi.fn()
    const stop = registerModuleShortcutAction('albums.youtube', action)
    const Host = defineComponent({
      setup() {
        useGlobalModuleShortcuts(() => false)
        return () => h('div')
      },
    })
    const wrapper = mount(Host, { attachTo: document.body })
    const dlg = document.createElement('div')
    dlg.setAttribute('role', 'dialog')
    dlg.setAttribute('aria-modal', 'true')
    document.body.appendChild(dlg)
    press('y')
    expect(action).not.toHaveBeenCalled()
    dlg.remove()
    press('y')
    expect(action).toHaveBeenCalledTimes(1)
    stop()
    wrapper.unmount()
  })
})

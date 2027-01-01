import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h } from 'vue'

import {
  findShortcutConflict,
  MODULE_SHORTCUT_GROUPS,
  resetModuleShortcut,
  setModuleShortcut,
  setShortcutsEnabled,
} from '@shared/services/module-shortcuts'
import {
  registerModuleShortcutAction,
  useGlobalModuleShortcuts,
} from '@shared/composables/useModuleShortcuts'

let projection = false
let wrapper: VueWrapper
const stops: Array<() => void> = []

function register(id: Parameters<typeof registerModuleShortcutAction>[0]) {
  const action = vi.fn()
  stops.push(registerModuleShortcutAction(id, action))
  return action
}

function press(key: string, init: KeyboardEventInit = {}, target: EventTarget = document.body) {
  const event = new KeyboardEvent('keydown', {
    key,
    ctrlKey: true,
    bubbles: true,
    cancelable: true,
    ...init,
  })
  target.dispatchEvent(event)
  return event
}

beforeEach(() => {
  localStorage.clear()
  projection = false
  wrapper = mount(
    defineComponent({
      setup() {
        useGlobalModuleShortcuts(() => projection)
        return () => h('div')
      },
    }),
    { attachTo: document.body },
  )
})

afterEach(() => {
  wrapper.unmount()
  for (const stop of stops.splice(0)) stop()
  document.body.innerHTML = ''
})

describe('comportamento existente', () => {
  it('Ctrl+N no editor cria estrofe e Ctrl+4 abre a Liturgia', () => {
    const stanza = register('community.newStanza')
    const nav = register('nav.liturgy')
    press('n')
    press('4')
    expect(stanza).toHaveBeenCalledTimes(1)
    expect(nav).toHaveBeenCalledTimes(1)
  })
})

describe('atalhos da Liturgia', () => {
  it('Ctrl+J e Ctrl+N disparam uma vez; J sem Ctrl não', () => {
    const panel = register('liturgy.togglePanel')
    const category = register('liturgy.newCategory')
    press('j', { ctrlKey: false })
    expect(panel).not.toHaveBeenCalled()
    press('j')
    press('n')
    expect(panel).toHaveBeenCalledTimes(1)
    expect(category).toHaveBeenCalledTimes(1)
  })

  it('desregistrado ao sair da tela, Ctrl+N volta para o editor', () => {
    const category = register('liturgy.newCategory')
    stops.pop()!()
    const stanza = register('community.newStanza')
    press('n')
    expect(category).not.toHaveBeenCalled()
    expect(stanza).toHaveBeenCalledTimes(1)
  })

  it('event.repeat não dispara de novo, mas segura o atalho do navegador', () => {
    const category = register('liturgy.newCategory')
    const event = press('n', { repeat: true })
    expect(category).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(true)
  })

  it.each([
    ['campo de texto', () => document.body.appendChild(document.createElement('input'))],
    ['diálogo modal', () => {
      const dialog = document.body.appendChild(document.createElement('div'))
      dialog.setAttribute('role', 'dialog')
      dialog.setAttribute('aria-modal', 'true')
      return document.body
    }],
    ['janela de projeção', () => { projection = true; return document.body }],
  ])('ignora: %s', (_name, arrange) => {
    const panel = register('liturgy.togglePanel')
    press('j', {}, arrange())
    expect(panel).not.toHaveBeenCalled()
  })

  it('ignora com atalhos desligados', () => {
    setShortcutsEnabled(false)
    wrapper.unmount()
    wrapper = mount(defineComponent({
      setup() {
        useGlobalModuleShortcuts(() => false)
        return () => h('div')
      },
    }))
    const panel = register('liturgy.togglePanel')
    press('j')
    expect(panel).not.toHaveBeenCalled()
  })
})

describe('mapa de atalhos', () => {
  it('grupo Liturgia lista os dois ids', () => {
    expect(MODULE_SHORTCUT_GROUPS.find((g) => g.id === 'liturgy')?.ids).toEqual([
      'liturgy.togglePanel',
      'liturgy.newCategory',
    ])
  })

  it('remapeia e restaura os três ids sem conflito falso', () => {
    for (const id of ['liturgy.togglePanel', 'liturgy.newCategory', 'community.newStanza'] as const) {
      expect(setModuleShortcut(id, 'Z').ok).toBe(true)
      const fallback = id === 'liturgy.togglePanel' ? 'J' : 'N'
      expect(resetModuleShortcut(id)).toEqual({ key: fallback })
    }
  })

  it('tecla repetida só entre telas diferentes, nunca contra global ou mesma tela', () => {
    expect(findShortcutConflict('N', 'liturgy.newCategory')).toBeNull()
    expect(findShortcutConflict('N', 'community.newStanza')).toBeNull()
    expect(findShortcutConflict('4', 'liturgy.newCategory')).toBe('nav.liturgy')
    expect(findShortcutConflict('J', 'nav.home')).toBe('liturgy.togglePanel')
    expect(findShortcutConflict('J', 'liturgy.newCategory')).toBe('liturgy.togglePanel')
    expect(findShortcutConflict('N', 'nav.home')).not.toBeNull()
  })
})

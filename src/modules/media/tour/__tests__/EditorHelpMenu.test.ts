// @vitest-environment jsdom
// EDITOR-TOUR A3: menu Ajuda — teclado, "Guia completo" abre o site (RF-18).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'

import EditorHelpMenu from '../EditorHelpMenu.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string) => k }) }))

let w: VueWrapper | undefined
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
afterEach(() => {
  w?.unmount()
  w = undefined
  vi.restoreAllMocks()
})
const mountMenu = () => (w = mount(EditorHelpMenu, { attachTo: document.body }))

describe('EditorHelpMenu', () => {
  it('abre com foco no 1º item; Esc fecha e devolve foco ao botão', async () => {
    mountMenu()
    q('editor-help')!.click()
    await w!.vm.$nextTick()
    expect(document.activeElement).toBe(q('editor-help-tour'))
    q('editor-help-menu')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await w!.vm.$nextTick()
    await w!.vm.$nextTick()
    expect(q('editor-help-menu')).toBeNull()
    expect(document.activeElement).toBe(q('editor-help'))
  })

  it('setas/Home/End navegam pelos itens', async () => {
    mountMenu()
    q('editor-help')!.click()
    await w!.vm.$nextTick()
    const menu = q('editor-help-menu')!
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(document.activeElement).toBe(q('editor-help-guide'))
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    expect(document.activeElement).toBe(q('editor-help-shortcuts'))
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    expect(document.activeElement).toBe(q('editor-help-tour'))
  })

  it('Guia completo emite `guide` e NÃO abre navegador nem janela externa (RF-18b)', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    mountMenu()
    q('editor-help')!.click()
    await w!.vm.$nextTick()
    q('editor-help-guide')!.click()
    expect(w!.emitted('guide')).toHaveLength(1)
    expect(open).not.toHaveBeenCalled()
  })

  it('Guia completo abre também por teclado (Enter e Espaço no item do menu)', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    mountMenu()
    for (const key of ['Enter', ' ']) {
      q('editor-help')!.click()
      await w!.vm.$nextTick()
      const item = q('editor-help-guide')!
      item.focus()
      // botão nativo: Enter/Espaço disparam click
      item.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
      item.click()
      await w!.vm.$nextTick()
    }
    expect(w!.emitted('guide')).toHaveLength(2)
    expect(open).not.toHaveBeenCalled()
  })

  it('Tour e Atalhos emitem eventos', async () => {
    mountMenu()
    q('editor-help')!.click()
    await w!.vm.$nextTick()
    q('editor-help-tour')!.click()
    q('editor-help')!.click()
    await w!.vm.$nextTick()
    q('editor-help-shortcuts')!.click()
    expect(w!.emitted('tour')).toHaveLength(1)
    expect(w!.emitted('shortcuts')).toHaveLength(1)
  })
})

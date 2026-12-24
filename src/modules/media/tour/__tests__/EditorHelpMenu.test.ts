// @vitest-environment jsdom
// EDITOR-TOUR A3: menu Ajuda — teclado, "Guia completo" abre o site (RF-18).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'

import EditorHelpMenu from '../EditorHelpMenu.vue'
import { buildEditorGuideUrl } from '@shared/constants/site'

let loc = 'pt-BR'
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string) => k, locale: { get value() { return loc } } }) }))

let w: VueWrapper | undefined
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
afterEach(() => {
  w?.unmount()
  w = undefined
  loc = 'pt-BR'
  vi.restoreAllMocks()
})
const mountMenu = () => (w = mount(EditorHelpMenu, { attachTo: document.body }))

describe('buildEditorGuideUrl (D7)', () => {
  it('pt-BR sem prefixo; demais com /{locale}', () => {
    expect(buildEditorGuideUrl('pt-BR')).toBe('https://pianolouvorja.com.br/docs/lyrics-editor')
    expect(buildEditorGuideUrl('en')).toBe('https://pianolouvorja.com.br/en/docs/lyrics-editor')
    expect(buildEditorGuideUrl('')).toBe('https://pianolouvorja.com.br/docs/lyrics-editor')
  })
})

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

  it('Tour e Atalhos emitem eventos; Guia abre o site com noopener no locale do app (RF-18)', async () => {
    loc = 'en'
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    mountMenu()
    q('editor-help')!.click()
    await w!.vm.$nextTick()
    q('editor-help-guide')!.click()
    expect(open).toHaveBeenCalledWith('https://pianolouvorja.com.br/en/docs/lyrics-editor', '_blank', 'noopener,noreferrer')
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

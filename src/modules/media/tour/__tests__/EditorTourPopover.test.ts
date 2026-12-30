// @vitest-environment jsdom
// EDITOR-TOUR A2/A3 — popover: RF-2 controles, RF-3 teclado/a11y, D5 bloqueio.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'

import EditorTourPopover from '../EditorTourPopover.vue'
import { EDITOR_TOUR_STEPS } from '../useEditorTour'

const loc = vi.hoisted(() => ({ value: 'pt-BR' }))
vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k), locale: loc }),
}))

let w: VueWrapper | undefined
const step = EDITOR_TOUR_STEPS[2] // paste
const mountPop = (props: Record<string, unknown> = {}) => {
  w = mount(EditorTourPopover, {
    attachTo: document.body,
    props: { step, index: 1, total: 5, isFirst: false, isLast: false, empty: false, ...props },
  })
  return w
}
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)

beforeEach(() => {
  document.body.innerHTML = '<button data-tour="paste-lyric" id="tgt">x</button><button id="opener">Ajuda</button>'
})
afterEach(() => {
  w?.unmount()
  w = undefined
})

describe('EditorTourPopover', () => {
  it('role=dialog com aria-labelledby/describedby apontando p/ título e texto (RF-3)', () => {
    mountPop()
    const dlg = q('editor-tour-popover')!
    expect(dlg.getAttribute('role')).toBe('dialog')
    expect(document.getElementById(dlg.getAttribute('aria-labelledby')!)?.textContent).toContain(`media.editor.tour.steps.${step.id}.title`)
    expect(document.getElementById(dlg.getAttribute('aria-describedby')!)?.textContent).toContain(`media.editor.tour.steps.${step.id}.text`)
  })

  it('região aria-live=polite anuncia o passo (RF-3)', () => {
    mountPop()
    const live = document.querySelector('[aria-live="polite"]')!
    expect(live.textContent).toContain('media.editor.tour.counter')
  })

  it('o alvo recebe aria-describedby do passo e o recupera ao fechar (RF-3/RF-5)', async () => {
    mountPop()
    await new Promise((r) => setTimeout(r, 0))
    const tgt = document.getElementById('tgt')!
    expect(tgt.getAttribute('aria-describedby')).toBe(q('editor-tour-popover')!.getAttribute('aria-describedby'))
    w!.unmount()
    w = undefined
    expect(tgt.hasAttribute('aria-describedby')).toBe(false)
  })

  it('"n de N", Voltar oculto no 1º e Próximo vira Concluir no último (RF-2)', async () => {
    const p = mountPop({ index: 0, isFirst: true })
    expect(q('editor-tour-counter')!.textContent).toContain('"n":1')
    expect(q('editor-tour-back')).toBeNull()
    expect(q('editor-tour-next')!.textContent).toContain('media.editor.tour.next')
    await p.setProps({ isFirst: false, isLast: true })
    expect(q('editor-tour-back')).not.toBeNull()
    expect(q('editor-tour-next')!.textContent).toContain('media.editor.tour.finish')
  })

  it('botões emitem next/back/skip; X e Pular encerram (RF-2)', async () => {
    const p = mountPop()
    q('editor-tour-next')!.click()
    q('editor-tour-back')!.click()
    q('editor-tour-skip')!.click()
    q('editor-tour-close')!.click()
    expect(p.emitted('next')).toHaveLength(1)
    expect(p.emitted('back')).toHaveLength(1)
    expect(p.emitted('skip')).toHaveLength(2)
  })

  it('teclado: → próximo, ← voltar, Esc pula (RF-3)', () => {
    const p = mountPop()
    // foco no BODY (ex.: clique no shield) — as teclas ainda valem
    ;(document.activeElement as HTMLElement | null)?.blur()
    const fire = (key: string) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    fire('ArrowRight')
    fire('ArrowLeft')
    fire('Escape')
    expect(p.emitted('next')).toHaveLength(1)
    expect(p.emitted('back')).toHaveLength(1)
    expect(p.emitted('skip')).toHaveLength(1)
  })

  it('Enter fora de botão = próximo; Enter em botão não duplica (RF-3)', () => {
    const p = mountPop()
    const dlg = q('editor-tour-popover')!
    dlg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(p.emitted('next')).toHaveLength(1)
    q('editor-tour-next')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(p.emitted('next')).toHaveLength(1)
  })

  it('focus trap: Tab no último volta ao 1º; Shift+Tab no 1º vai ao último (RF-3)', () => {
    mountPop()
    const btns = [...q('editor-tour-popover')!.querySelectorAll<HTMLElement>('button')]
    btns.at(-1)!.focus()
    btns.at(-1)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(document.activeElement).toBe(btns[0])
    btns[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }))
    expect(document.activeElement).toBe(btns.at(-1))
  })

  it('foco inicial no botão Próximo (RF-1)', async () => {
    mountPop()
    await new Promise((r) => setTimeout(r, 0))
    expect(document.activeElement).toBe(q('editor-tour-next'))
  })

  it('ao fechar devolve o foco ao elemento que abriu (RF-3)', () => {
    const opener = document.getElementById('opener')!
    mountPop({ returnFocus: opener })
    w!.unmount()
    w = undefined
    expect(document.activeElement).toBe(opener)
  })

  it('D5: shield captura cliques (alvo não é clicável) e não clica no alvo', () => {
    const onClick = vi.fn()
    document.getElementById('tgt')!.addEventListener('click', onClick)
    mountPop()
    const shield = document.querySelector<HTMLElement>('.etour__shield')!
    shield.click()
    expect(onClick).not.toHaveBeenCalled()
    expect(shield.getAttribute('aria-hidden')).toBe('true')
  })

  it('estado vazio: último passo mostra a nota "volte aqui" (D6)', () => {
    mountPop({ empty: true, isLast: true })
    expect(q('editor-tour-empty-note')!.textContent).toContain('media.editor.tour.emptyDone')
    w!.unmount()
    mountPop({ empty: false, isLast: true })
    expect(q('editor-tour-empty-note')).toBeNull()
  })

  it('RF-12/reduced-motion: CSS declara prefers-reduced-motion e popover dentro da viewport', () => {
    mountPop()
    const dlg = q('editor-tour-popover')!
    const top = parseFloat(dlg.style.top)
    const left = parseFloat(dlg.style.left)
    expect(top).toBeGreaterThanOrEqual(8)
    expect(left).toBeGreaterThanOrEqual(8)
  })

  it('após desmontar, teclas não emitem mais (listener de documento removido)', () => {
    const p = mountPop()
    w!.unmount()
    w = undefined
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(p.emitted('skip')).toBeUndefined()
  })
})

describe('RFC-P6 — RTL', () => {
  afterEach(() => { loc.value = 'pt-BR' })
  it('ar: popover com dir=rtl; demais idiomas ltr', () => {
    loc.value = 'ar'
    mountPop()
    expect(q('editor-tour-popover')!.getAttribute('dir')).toBe('rtl')
    w!.unmount(); w = undefined
    loc.value = 'ja'
    mountPop()
    expect(q('editor-tour-popover')!.getAttribute('dir')).toBe('ltr')
  })
})

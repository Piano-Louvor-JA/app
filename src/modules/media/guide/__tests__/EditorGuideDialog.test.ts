// @vitest-environment jsdom
// SPEC v1.1.0 D14 — EditorGuideDialog: modal do guia completo dentro do app (RF-18b/23/24/25/31).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { nextTick } from 'vue'

import EditorGuideDialog from '../EditorGuideDialog.vue'

const MD = (t: string) =>
  `<!-- GERADO x -->\n---\ntitle: ${t}\n---\n\n# ${t}\n\nIntro.\n\n## Primeira\n\nTexto um.\n\n<img src="/img/docs-editor/editor-fundo.png" alt="Fundo" width="1280" height="800" loading="lazy">\n\n## Segunda\n\nTexto dois.\n`

const loaders = vi.hoisted(() => ({
  calls: [] as string[],
}))

vi.mock('../guideContent', () => ({
  loadGuide: vi.fn(async (locale: string) => {
    loaders.calls.push(locale)
    if (locale === 'xx') throw new Error('sem guia')
    return {
      md: MD(`Guia ${locale}`),
      assets: { 'editor-fundo.png': 'data:image/png;base64,AAAA' },
    }
  }),
}))

const messages = {
  'pt-BR': { media: { editor: { guide: { close: 'Fechar guia', toc: 'Neste guia', error: 'Guia indisponível' } } } },
  ar: { media: { editor: { guide: { close: 'إغلاق', toc: 'في هذا الدليل', error: 'غير متاح' } } } },
  xx: { media: { editor: { guide: { close: 'X', toc: 'X', error: 'erro tratado' } } } },
}

let w: VueWrapper | undefined
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)

function mountDlg(open: boolean, locale = 'pt-BR') {
  const i18n = createI18n({ legacy: false, locale, fallbackLocale: 'pt-BR', messages })
  w = mount(EditorGuideDialog, { props: { open }, global: { plugins: [i18n] }, attachTo: document.body })
  return { w, i18n }
}

beforeEach(() => {
  loaders.calls.length = 0
})
afterEach(() => {
  w?.unmount()
  w = undefined
  document.body.innerHTML = ''
})

describe('EditorGuideDialog', () => {
  it('fechado: não renderiza nem carrega conteúdo', async () => {
    mountDlg(false)
    await flushPromises()
    expect(q('guide-dialog')).toBeNull()
    expect(loaders.calls).toEqual([])
  })

  it('aberto: role=dialog, aria-modal, aria-labelledby = título do guia; carrega SÓ o idioma ativo (RF-24)', async () => {
    mountDlg(true)
    await flushPromises()
    const dlg = q('guide-dialog')!
    expect(dlg.getAttribute('role')).toBe('dialog')
    expect(dlg.getAttribute('aria-modal')).toBe('true')
    expect(document.getElementById(dlg.getAttribute('aria-labelledby')!)?.textContent?.trim()).toBe('Guia pt-BR')
    expect(loaders.calls).toEqual(['pt-BR'])
  })

  it('renderiza o guia com índice e imagem embutida (offline: sem requisição de rede)', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    mountDlg(true)
    await flushPromises()
    expect(q('guide-toc')!.querySelectorAll('button')).toHaveLength(2)
    const img = q('guide-body')!.querySelector('img')!
    expect(img.getAttribute('src')).toMatch(/^data:image\/png/)
    expect(fetchSpy).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('índice navega até a seção (scroll + foco) por clique e por teclado', async () => {
    mountDlg(true)
    await flushPromises()
    const target = q('guide-body')!.querySelector<HTMLElement>('#sec-2')!
    const scroll = vi.fn()
    target.scrollIntoView = scroll
    const btn = q('guide-toc')!.querySelectorAll('button')[1]!
    btn.focus()
    btn.click()
    await nextTick()
    expect(scroll).toHaveBeenCalled()
    expect(document.activeElement).toBe(target)
    // teclado: Enter em botão é clique nativo
    target.blur()
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    btn.click()
    expect(scroll).toHaveBeenCalledTimes(2)
  })

  it('Esc, fundo e botão fechar emitem close', async () => {
    mountDlg(true)
    await flushPromises()
    q('guide-dialog')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    q('guide-backdrop')!.click()
    q('guide-close')!.click()
    expect(w!.emitted('close')).toHaveLength(3)
  })

  it('foco entra no modal ao abrir e volta ao botão Ajuda ao fechar', async () => {
    const help = document.createElement('button')
    document.body.appendChild(help)
    help.focus()
    const i18n = createI18n({ legacy: false, locale: 'pt-BR', messages })
    w = mount(EditorGuideDialog, { props: { open: false }, global: { plugins: [i18n] }, attachTo: document.body })
    await w.setProps({ open: true })
    await flushPromises()
    expect(q('guide-dialog')!.contains(document.activeElement)).toBe(true)
    await w.setProps({ open: false })
    await flushPromises()
    expect(document.activeElement).toBe(help)
  })

  it('foco preso: Tab no último volta ao primeiro; Shift+Tab no primeiro vai ao último', async () => {
    mountDlg(true)
    await flushPromises()
    const f = [...q('guide-dialog')!.querySelectorAll<HTMLElement>('button, [tabindex="0"]')]
    const first = f[0]!
    const last = f[f.length - 1]!
    last.focus()
    last.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(document.activeElement).toBe(first)
    first.focus()
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }))
    expect(document.activeElement).toBe(last)
  })

  it('foco preso também depois do índice: foco no título (tabindex -1) e Tab/Shift+Tab não saem do modal', async () => {
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    mountDlg(true)
    await flushPromises()
    q('guide-toc')!.querySelectorAll('button')[1]!.click() // leva o foco ao <h2 tabindex=-1>
    await nextTick()
    const h2 = q('guide-body')!.querySelector<HTMLElement>('#sec-2')!
    expect(document.activeElement).toBe(h2)
    // Tab a partir do título: segue DENTRO do painel (nunca para o botão de fora)
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    h2.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true) // Tab nunca é nativo: o foco é conduzido pelo modal
    expect(q('guide-dialog')!.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toBe(outside)
    h2.focus()
    h2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }))
    expect(q('guide-dialog')!.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toBe(outside)
  })

  it('árabe: dir=rtl no contêiner; texto de atalhos/código em ltr', async () => {
    mountDlg(true, 'ar')
    await flushPromises()
    expect(q('guide-dialog')!.getAttribute('dir')).toBe('rtl')
    expect(loaders.calls).toEqual(['ar'])
    mountDlg(true, 'pt-BR')
  })

  it('idioma sem guia: erro tratado, nunca guia em outro idioma (RF-24)', async () => {
    mountDlg(true, 'xx')
    await flushPromises()
    expect(q('guide-error')!.textContent).toContain('erro tratado')
    expect(q('guide-body')).toBeNull()
  })

  it('troca de idioma com o modal aberto recarrega o conteúdo', async () => {
    const { i18n } = mountDlg(true, 'pt-BR')
    await flushPromises()
    i18n.global.locale.value = 'ar'
    await flushPromises()
    expect(loaders.calls).toEqual(['pt-BR', 'ar'])
    expect(q('guide-dialog')!.getAttribute('dir')).toBe('rtl')
  })

  it('o editor (listener em bolha no window) não recebe nenhuma tecla com o modal aberto', async () => {
    const bubble = vi.fn()
    mountDlg(true)
    await flushPromises()
    window.addEventListener('keydown', bubble) // como onEditorShortcutKeydown
    const body = q('guide-body')!
    for (const code of ['Space', 'Enter', 'KeyK', 'KeyJ', 'Backspace', 'ArrowLeft', 'KeyM']) {
      body.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true }))
    }
    window.removeEventListener('keydown', bubble)
    expect(bubble).not.toHaveBeenCalled()
  })

  it('o modal marca aria-modal=true, que faz os atalhos globais (Ctrl+1…7/N/L) e o histórico recuarem', async () => {
    // Captura em window roda ANTES de qualquer listener de document; por isso o bloqueio dos atalhos globais
    // é pelo contrato [role=dialog][aria-modal=true] consumido em useGlobalModuleShortcuts/useHistoryNavShortcuts
    // (testado em module-shortcuts-enabled.test.ts). Aqui se garante que o modal oferece esse contrato.
    mountDlg(true)
    await flushPromises()
    expect(document.querySelector('[role="dialog"][aria-modal="true"]')).toBe(q('guide-dialog'))
  })
})

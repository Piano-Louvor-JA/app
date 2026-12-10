import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'

/**
 * public/vlibras/index.html roda num iframe same-origin: um loop de
 * MutationObserver lá dentro congela o renderer inteiro (janela principal
 * e popups de projeção compartilham o processo).
 */
const HOST_PAGE = resolve(process.cwd(), 'public/vlibras/index.html')

function inlineScript(): string {
  const html = readFileSync(HOST_PAGE, 'utf8')
  // Flag `i`: CodeQL exige casar também <SCRIPT> maiúsculo (js/bad-html-filtering-regexp).
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map((m) => m[1])
  expect(inline).toHaveLength(1)
  return inline[0]
}

const flush = () => new Promise((r) => setTimeout(r, 50))

describe('vlibras host page (index.html)', () => {
  it('não entra em loop de MutationObserver ao reafirmar a transparência', async () => {
    const dom = new JSDOM('<!doctype html><html><body><div id="gameContainer"></div></body></html>', {
      runScripts: 'outside-only',
    })
    const win = dom.window
    let writes = 0
    const original = win.CSSStyleDeclaration.prototype.setProperty
    win.CSSStyleDeclaration.prototype.setProperty = function (...args: Parameters<typeof original>) {
      writes++
      if (writes > 500) throw new Error('loop de MutationObserver')
      return original.apply(this, args)
    }

    win.eval(inlineScript())
    await flush()
    const afterBoot = writes

    // Unity cria o canvas e mexe no estilo do container.
    const canvas = win.document.createElement('canvas')
    win.document.getElementById('gameContainer')!.appendChild(canvas)
    win.document.getElementById('gameContainer')!.style.setProperty('background', 'white')
    await flush()

    expect(writes).toBeLessThan(500)
    expect(writes).toBeGreaterThan(afterBoot)
    expect(canvas.style.getPropertyValue('background-color')).toBe('rgba(0, 0, 0, 0)')
    expect(canvas.style.getPropertyPriority('background-color')).toBe('important')
  })
})

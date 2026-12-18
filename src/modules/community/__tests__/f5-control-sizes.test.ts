// @vitest-environment node
/**
 * Achado da prova no Electron real: botão "Registrar parecer" 721×24 e selects
 * com 23px de altura — controles que o usuário precisa PARECEREM botões e
 * serem clicáveis. Contrato de estilo nas telas novas da F5: todo controle
 * (button/select/input texto) declara min-height >= 40px.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const FILES = ['views/GmPanelView.vue', 'views/GovernanceView.vue', 'components/ContentReportDialog.vue', 'components/StrikeBanner.vue']
const MIN = 40

function css(file: string): string {
  const src = readFileSync(resolve(__dirname, '../../', file), 'utf8')
  return src.slice(src.indexOf('<style'))
}
/** min-height (px/rem) declarado numa regra que contém TODOS os seletores. */
function hasMinHeight(style: string, needle: RegExp): boolean {
  for (const m of style.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!needle.test(m[1]!)) continue
    const h = /min-height:\s*([\d.]+)(px|rem)/.exec(m[2]!)
    if (h) return (h[2] === 'rem' ? Number(h[1]) * 16 : Number(h[1])) >= MIN
  }
  return false
}

describe('alvos de toque/clique >= 40px nas telas da F5', () => {
  for (const f of FILES) {
    const style = css(f)
    it(`${f}: botões`, () => expect(hasMinHeight(style, /button/), 'button').toBe(true))
    if (/<select/.test(readFileSync(resolve(__dirname, '../../', f), 'utf8')))
      it(`${f}: selects`, () => expect(hasMinHeight(style, /select/), 'select').toBe(true))
  }
  it('campos de texto/e-mail do formulário de Governança', () => {
    expect(hasMinHeight(css('views/GovernanceView.vue'), /input/)).toBe(true)
  })
})

// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Regressão do bug "primeiro slide invade o segundo" (v1.38.x):
 * o seletor catch-all :where([class*='scr-']...) casa com scr-none-* e
 * injeta 250ms de transição fantasma mesmo com transições DESLIGADAS —
 * sem mudança de estado, nenhum transitionend dispara e o Vue segura o
 * elemento ~250ms (título sobre a primeira frase, em todo SO).
 * O fix adiciona .scr-none-*-active { transition-duration: 0s }.
 */
describe('screen-transitions.css — scr-none sem duração fantasma', () => {
  const css = readFileSync(
    fileURLToPath(new URL('../../../styles/screen-transitions.css', import.meta.url)),
    'utf-8',
  )

  it('zera a duração para scr-none (transição desligada)', () => {
    expect(css).toMatch(/\.scr-none-enter-active\s*,\s*\.scr-none-leave-active\s*\{[^}]*transition-duration:\s*0s/)
  })

  it('nenhuma regra scr-none com duração != 0 (evita re-introduzir duração fantasma)', () => {
    const rules = css.match(/\.scr-none[^{]*\{[^}]*\}/g) ?? []
    expect(rules.length).toBeGreaterThan(0)
    for (const rule of rules) {
      expect(rule).toMatch(/transition-duration:\s*0s/)
    }
  })
})

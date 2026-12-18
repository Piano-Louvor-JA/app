// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import FundosPlayModeBar from '../FundosPlayModeBar.vue'

function mountBar(continuous: boolean, order: 'sequential' | 'shuffle', disabled = false) {
  return mount(FundosPlayModeBar, {
    props: { mode: { continuous, order, autoVideo: false }, disabled, testid: 'pm' },
  })
}

describe('FundosPlayModeBar', () => {
  it('sempre uma ordem ativa, mesmo com a reprodução contínua desligada', () => {
    const w = mountBar(false, 'sequential')
    expect(w.get('[data-testid="pm-sequential"]').attributes('aria-checked')).toBe('true')
    expect(w.get('[data-testid="pm-shuffle"]').attributes('aria-checked')).toBe('false')
    expect(w.get('.fundos-play-mode__order').classes()).toContain('is-off')
    expect(w.text()).toContain('Sequencial')
    expect(w.text()).not.toContain('Tocar todos')
  })

  it('liga/desliga e troca a ordem emitindo o modo inteiro', async () => {
    const w = mountBar(false, 'sequential')
    await w.get('[data-testid="pm-continuous"]').setValue(true)
    await w.get('[data-testid="pm-shuffle"]').trigger('click')
    expect(w.emitted('update:mode')).toEqual([
      [{ continuous: true, order: 'sequential', autoVideo: false }],
      [{ continuous: false, order: 'shuffle', autoVideo: false }],
    ])
  })

  it('chave "Vídeo automático" ao lado da reprodução contínua', async () => {
    const w = mountBar(true, 'shuffle')
    expect(w.text()).toContain('Vídeo automático')
    await w.get('[data-testid="pm-auto-video"]').setValue(true)
    expect(w.emitted('update:mode')).toEqual([[{ continuous: true, order: 'shuffle', autoVideo: true }]])
  })

  it('clicar na ordem já ativa não emite (não dá para desmarcar)', async () => {
    const w = mountBar(true, 'shuffle')
    await w.get('[data-testid="pm-shuffle"]').trigger('click')
    expect(w.emitted('update:mode')).toBeUndefined()
  })

  it('desabilitado quando o painel não tem faixas', () => {
    const w = mountBar(true, 'sequential', true)
    expect(w.get('[data-testid="pm-continuous"]').attributes('disabled')).toBeDefined()
    expect(w.get('[data-testid="pm-sequential"]').attributes('disabled')).toBeDefined()
  })
})

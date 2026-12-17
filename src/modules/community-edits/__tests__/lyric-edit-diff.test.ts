import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string) => k, locale: { value: 'pt-BR' } }) }))

import LyricEditDiff from '../components/LyricEditDiff.vue'

const official = [
  { lyric: 'Somos a igreja', time: '00:10.000' },
  { lyric: 'do Senhor', time: '00:14.000' },
  { lyric: 'Amém', time: '00:20.000' },
]
const proposed = [
  { lyric: 'Somos a igreja', time: '00:10.000' },
  { lyric: 'do nosso Senhor', time: '00:14.500' },
  { lyric: 'Amém', time: '00:20.000' },
]

describe('LyricEditDiff (RF-6)', () => {
  it('lado a lado: original à esquerda, proposta à direita, e marca a alterada', () => {
    const w = mount(LyricEditDiff, { props: { official, proposed } })
    expect(w.findAll('[data-testid="diff-row"]')).toHaveLength(3)
    const changed = w.find('[data-kind="changed"]')
    expect(changed.find('[data-testid="diff-before"]').text()).toContain('do Senhor')
    expect(changed.find('[data-testid="diff-after"]').text()).toContain('do nosso Senhor')
  })

  it('destaca por palavra só o que mudou', () => {
    const w = mount(LyricEditDiff, { props: { official, proposed } })
    const marks = w.findAll('[data-kind="changed"] mark').map((m) => m.text())
    expect(marks).toEqual(['nosso'])
  })

  it('mostra Δ de tempo (antes → depois)', () => {
    const w = mount(LyricEditDiff, { props: { official, proposed } })
    const t = w.find('[data-kind="changed"] [data-testid="diff-time"]').text()
    expect(t).toContain('00:14.000')
    expect(t).toContain('00:14.500')
    expect(t).toContain('+500')
  })

  it('filtro "só alteradas" esconde as iguais', async () => {
    const w = mount(LyricEditDiff, { props: { official, proposed } })
    await w.find('[data-testid="diff-only-changed"]').setValue(true)
    expect(w.findAll('[data-testid="diff-row"]')).toHaveLength(1)
  })

  it('sem v-html: texto com marcação é escapado', () => {
    const w = mount(LyricEditDiff, {
      props: { official: [{ lyric: 'a', time: '00:01' }], proposed: [{ lyric: '<img src=x onerror=alert(1)>', time: '00:01' }] },
    })
    expect(w.find('img').exists()).toBe(false)
    expect(w.text()).toContain('<img src=x')
  })

  it('navegação por teclado: linhas focáveis; setas movem o foco', async () => {
    const w = mount(LyricEditDiff, { props: { official, proposed }, attachTo: document.body })
    const rows = w.findAll('[data-testid="diff-row"]')
    expect(rows[0]!.attributes('tabindex')).toBeDefined()
    await rows[0]!.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(rows[1]!.element)
    w.unmount()
  })
})

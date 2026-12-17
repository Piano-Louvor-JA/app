import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (k: string, p?: Record<string, unknown>) => (p ? `${k}|${JSON.stringify(p)}` : k), locale: { value: 'pt-BR' } }),
}))

import SubmitCorrectionDialog from '../components/SubmitCorrectionDialog.vue'

const official = [{ lyric: 'a', time: '00:01.000' }, { lyric: 'b', time: '00:05.000' }]
const proposed = [{ lyric: 'a', time: '00:01.000' }, { lyric: 'b2', time: '00:05.500' }]
const mk = (props: Record<string, unknown> = {}) =>
  mount(SubmitCorrectionDialog, { props: { open: true, name: 'Hino', official, proposed, ...props }, attachTo: document.body })

describe('SubmitCorrectionDialog (RF-5)', () => {
  it('fechado não renderiza', () => {
    expect(mk({ open: false }).find('[data-testid="submit-dialog"]').exists()).toBe(false)
  })

  it('mostra resumo N/M, o diff e o aviso de boa-fé (placeholder BD-2)', () => {
    const w = mk()
    const body = document.body.textContent ?? ''
    expect(body).toContain('submitSummary')
    expect(body).toContain('"stanzas":1')
    expect(document.querySelector('[data-testid="diff-row"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="submit-good-faith"]')?.textContent).toContain('goodFaithNotice')
    w.unmount()
  })

  it('confirmar emite confirm; cancelar e Esc emitem close', async () => {
    const w = mk()
    ;(document.querySelector('[data-testid="submit-confirm"]') as HTMLButtonElement).click()
    ;(document.querySelector('[data-testid="submit-cancel"]') as HTMLButtonElement).click()
    document.querySelector('[data-testid="submit-dialog"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await w.vm.$nextTick()
    expect(w.emitted('confirm')).toHaveLength(1)
    expect(w.emitted('close')!.length).toBeGreaterThanOrEqual(2)
    w.unmount()
  })

  it('busy bloqueia duplo envio', () => {
    const w = mk({ busy: true })
    expect((document.querySelector('[data-testid="submit-confirm"]') as HTMLButtonElement).disabled).toBe(true)
    w.unmount()
  })

  it('sem alterações: mostra "nenhuma alteração" e bloqueia confirmar', () => {
    const w = mk({ proposed: official })
    expect(document.body.textContent).toContain('submitSummaryNone')
    expect((document.querySelector('[data-testid="submit-confirm"]') as HTMLButtonElement).disabled).toBe(true)
    w.unmount()
  })
})

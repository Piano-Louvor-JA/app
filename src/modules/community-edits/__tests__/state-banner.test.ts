import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (k: string, p?: Record<string, unknown>) => (p ? `${k}|${JSON.stringify(p)}` : k), locale: { value: 'pt-BR' } }),
}))

import EditStateBanner from '../components/EditStateBanner.vue'

const m = (props: Record<string, unknown>) => mount(EditStateBanner, { props: { name: 'Somos a igreja', ...props } })

describe('EditStateBanner (RF-4)', () => {
  it.each([
    ['fresh', 'banner.fresh'],
    ['draft', 'banner.draft'],
    ['published', 'banner.published'],
    ['approved', 'banner.approved'],
    ['rejected', 'banner.rejected'],
  ])('estado %s usa a chave %s', (state, key) => {
    const w = m({ state, reason: 'letra diverge' })
    expect(w.find('[data-testid="edit-banner"]').text()).toContain(key)
  })

  it('SEMPRE mostra o contexto de correção com o nome da música', () => {
    const w = m({ state: 'published' })
    expect(w.find('[data-testid="edit-banner-context"]').text()).toContain('Somos a igreja')
  })

  it('rejeitada carrega o motivo', () => {
    expect(m({ state: 'rejected', reason: 'letra diverge' }).text()).toContain('letra diverge')
  })

  it('stale adiciona aviso e aria-live polite no estado', () => {
    const w = m({ state: 'draft', stale: true })
    expect(w.find('[data-testid="edit-banner-stale"]').exists()).toBe(true)
    expect(w.find('[data-testid="edit-banner-state"]').attributes('aria-live')).toBe('polite')
  })

  it('estado nunca depende só de cor: ícone + texto', () => {
    const w = m({ state: 'approved' })
    expect(w.find('[data-testid="edit-banner-state"] i').exists()).toBe(true)
    expect(w.find('[data-testid="edit-banner-state"]').text().length).toBeGreaterThan(0)
  })
})

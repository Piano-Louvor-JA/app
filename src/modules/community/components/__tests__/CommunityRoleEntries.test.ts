// @vitest-environment jsdom
/**
 * F5 RF-0.5 / AC-1,2 — entradas por papel no cabeçalho da Comunidade: comum
 * não vê nada; gm vê "Painel do GM"; admin vê "Painel do GM" + "Governança".
 * Revalida ao montar (abertura) e some quando o papel é revogado, sem relogin.
 * Também: StrikeBanner e a montagem na CommunityView (fiação mínima).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, enableAutoUnmount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const st = vi.hoisted(() => ({ gm: false, admin: false, refresh: vi.fn(async () => undefined), push: vi.fn(), listeners: new Set<() => void>() }))

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string) => k, locale: { value: 'pt-BR' } }) }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: st.push, back: vi.fn() }) }))
vi.mock('@modules/media/services/auth-client', () => ({
  hasCommunityRole: (r: 'admin' | 'gm') => (r === 'admin' ? st.admin : st.gm || st.admin),
  refreshRoles: st.refresh,
  getAuthSession: () => ({ token: 't', user: { id_user: 1 } }),
  onRolesChanged: (fn: () => void) => {
    st.listeners.add(fn)
    return () => st.listeners.delete(fn)
  },
}))

import CommunityRoleEntries from '../CommunityRoleEntries.vue'

// wrappers de testes anteriores não podem deixar listener de foco no window
enableAutoUnmount(afterEach)

beforeEach(() => {
  vi.clearAllMocks()
  st.gm = false
  st.admin = false
})

describe('CommunityRoleEntries', () => {
  it('comum: nenhuma entrada renderizada (nem Governança nem Painel do GM)', async () => {
    const w = mount(CommunityRoleEntries)
    await flushPromises()
    expect(w.find('[data-test="community-entry-gm"]').exists()).toBe(false)
    expect(w.find('[data-test="community-entry-governance"]').exists()).toBe(false)
  })
  it('gm: só "Painel do GM"', async () => {
    st.gm = true
    const w = mount(CommunityRoleEntries)
    await flushPromises()
    expect(w.find('[data-test="community-entry-gm"]').exists()).toBe(true)
    expect(w.find('[data-test="community-entry-governance"]').exists()).toBe(false)
  })
  it('admin: Painel do GM + Governança', async () => {
    st.admin = true
    const w = mount(CommunityRoleEntries)
    await flushPromises()
    expect(w.find('[data-test="community-entry-gm"]').exists()).toBe(true)
    expect(w.find('[data-test="community-entry-governance"]').exists()).toBe(true)
  })
  it('clique navega para a rota nomeada', async () => {
    st.admin = true
    const w = mount(CommunityRoleEntries)
    await flushPromises()
    await w.find('[data-test="community-entry-governance"]').trigger('click')
    expect(st.push).toHaveBeenCalledWith({ name: 'community-governance' })
    await w.find('[data-test="community-entry-gm"]').trigger('click')
    expect(st.push).toHaveBeenCalledWith({ name: 'community-gm' })
  })
  it('revalida os papéis a cada abertura (AC-2)', async () => {
    mount(CommunityRoleEntries)
    await flushPromises()
    expect(st.refresh).toHaveBeenCalledTimes(1)
  })
  it('papel revogado na revalidação some SEM novo login (AC-2)', async () => {
    st.gm = true
    st.refresh.mockImplementationOnce(async () => {
      st.gm = false // servidor revogou
    })
    const w = mount(CommunityRoleEntries)
    await flushPromises()
    expect(w.find('[data-test="community-entry-gm"]').exists()).toBe(false)
  })
  it('revalida também ao voltar o foco da janela (papel revogado em ≤ 10 min)', async () => {
    st.gm = true
    const w = mount(CommunityRoleEntries)
    await flushPromises()
    st.refresh.mockImplementationOnce(async () => {
      st.gm = false
    })
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(st.refresh).toHaveBeenCalledTimes(2)
    expect(w.find('[data-test="community-entry-gm"]').exists()).toBe(false)
    w.unmount()
    window.dispatchEvent(new Event('focus'))
    expect(st.refresh).toHaveBeenCalledTimes(2) // listener removido no unmount
  })
  it('entradas têm rótulo acessível (aria-label) e são botões reais (teclado)', async () => {
    st.admin = true
    const w = mount(CommunityRoleEntries)
    await flushPromises()
    const b = w.find('[data-test="community-entry-gm"]')
    expect(b.element.tagName).toBe('BUTTON')
    expect(b.attributes('aria-label')).toBe('moderation.gm.entry')
  })
})

describe('revogação observada fora do componente (achado da prova no Electron)', () => {
  it('papel zerado por OUTRO refresh (guard de rota, TTL ainda vigente) some do menu sem novo fetch', async () => {
    st.gm = true
    const w = mount(CommunityRoleEntries)
    await flushPromises()
    expect(w.find('[data-test="community-entry-gm"]').exists()).toBe(true)
    st.refresh.mockClear()
    // o guard forçou um refresh em outro lugar: o servidor revogou e a sessão mudou
    st.gm = false
    st.listeners.forEach((fn) => fn())
    await flushPromises()
    expect(w.find('[data-test="community-entry-gm"]').exists()).toBe(false)
    expect(st.refresh).not.toHaveBeenCalled() // reagiu à mudança, não re-buscou
  })
  it('desmontar remove o listener (sem vazamento)', async () => {
    const w = mount(CommunityRoleEntries)
    await flushPromises()
    expect(st.listeners.size).toBe(1)
    w.unmount()
    expect(st.listeners.size).toBe(0)
  })
})

describe('fiação na CommunityView (mínima, sem tocar nos testes existentes)', () => {
  const src = readFileSync(resolve(__dirname, '../../views/CommunityView.vue'), 'utf8')
  it('monta CommunityRoleEntries no cabeçalho de ações e StrikeBanner no topo', () => {
    expect(src).toContain('CommunityRoleEntries')
    expect(src).toContain('<CommunityRoleEntries')
    expect(src).toContain('<StrikeBanner')
  })
})

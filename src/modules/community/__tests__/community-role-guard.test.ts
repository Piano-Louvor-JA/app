// @vitest-environment jsdom
/**
 * F5 RF-0.5 / AC-1 — entradas "Governança" (admin) e "Painel do GM" (gm) na
 * Comunidade; comum não vê e a rota direta NEGA. UI é conforto: o 403 do
 * servidor é a barreira real (coberto em moderation-api.test.ts).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ gm: false, admin: false, refreshed: 0 }))

vi.mock('@modules/media/services/auth-client', () => ({
  hasCommunityRole: (r: 'admin' | 'gm') => (r === 'admin' ? state.admin : state.gm || state.admin),
  refreshRoles: vi.fn(async () => {
    state.refreshed++
  }),
}))

import { communityRoutes } from '../routes'
import { communityRoleGuard, visibleCommunityEntries } from '../services/community-role-guard'

const byName = new Map(communityRoutes.map((r) => [r.name, r]))

beforeEach(() => {
  state.gm = false
  state.admin = false
  state.refreshed = 0
})
afterEach(() => vi.clearAllMocks())

describe('rotas F5 declaram o papel exigido', () => {
  it('community-gm exige gm; community-governance exige admin; ambas na aba Comunidade', () => {
    expect(byName.get('community-gm')?.path).toBe('community/gm')
    expect(byName.get('community-gm')?.meta).toMatchObject({ navKey: 'community', requiresCommunityRole: 'gm' })
    expect(byName.get('community-governance')?.path).toBe('community/governance')
    expect(byName.get('community-governance')?.meta).toMatchObject({ navKey: 'community', requiresCommunityRole: 'admin' })
  })
  it('rotas pré-existentes NÃO ganham exigência de papel (regressão)', () => {
    for (const name of ['community', 'community-copy', 'community-copies', 'community-custom', 'community-my-collections', 'community-collection', 'community-ranking', 'community-tasks']) {
      expect(byName.get(name)?.meta?.requiresCommunityRole, name).toBeUndefined()
    }
  })
})

describe('communityRoleGuard (AC-1: URL direta sem papel nega)', () => {
  it('rota sem exigência passa direto, sem tocar a rede', async () => {
    expect(await communityRoleGuard({ meta: {} })).toBe(true)
    expect(state.refreshed).toBe(0)
  })
  it('usuário comum na rota gm → redireciona para a Comunidade', async () => {
    expect(await communityRoleGuard({ meta: { requiresCommunityRole: 'gm' } })).toEqual({ name: 'community' })
  })
  it('usuário comum na rota admin → redireciona', async () => {
    expect(await communityRoleGuard({ meta: { requiresCommunityRole: 'admin' } })).toEqual({ name: 'community' })
  })
  it('gm entra no painel mas é negado na governança', async () => {
    state.gm = true
    expect(await communityRoleGuard({ meta: { requiresCommunityRole: 'gm' } })).toBe(true)
    expect(await communityRoleGuard({ meta: { requiresCommunityRole: 'admin' } })).toEqual({ name: 'community' })
  })
  it('admin entra em ambas (admin pode tudo de GM)', async () => {
    state.admin = true
    expect(await communityRoleGuard({ meta: { requiresCommunityRole: 'gm' } })).toBe(true)
    expect(await communityRoleGuard({ meta: { requiresCommunityRole: 'admin' } })).toBe(true)
  })
  it('revalida os papéis ao abrir a rota protegida (AC-2: revogado perde acesso sem relogin)', async () => {
    await communityRoleGuard({ meta: { requiresCommunityRole: 'gm' } })
    expect(state.refreshed).toBe(1)
  })
  it('revogação detectada NA revalidação nega na mesma navegação', async () => {
    state.gm = true
    const mod = await import('@modules/media/services/auth-client')
    vi.mocked(mod.refreshRoles).mockImplementationOnce(async () => {
      state.gm = false // servidor revogou; refresh derruba o papel local
    })
    expect(await communityRoleGuard({ meta: { requiresCommunityRole: 'gm' } })).toEqual({ name: 'community' })
  })
})

describe('visibleCommunityEntries (menu da Comunidade)', () => {
  it('comum não vê nenhuma entrada', () => {
    expect(visibleCommunityEntries()).toEqual([])
  })
  it('gm vê só "Painel do GM"', () => {
    state.gm = true
    expect(visibleCommunityEntries().map((e) => e.key)).toEqual(['gm'])
  })
  it('admin vê Painel do GM e Governança', () => {
    state.admin = true
    expect(visibleCommunityEntries().map((e) => e.key)).toEqual(['gm', 'governance'])
  })
})

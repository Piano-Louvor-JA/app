/**
 * F5 RF-0.2 / AC-2 — AuthSession guarda `roles`; revalida a cada abertura com
 * cache máximo de 10 min; papel revogado perde acesso sem novo login.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ROLES_TTL_MS,
  getAuthSession,
  hasCommunityRole,
  onRolesChanged,
  refreshRoles,
  saveSession,
  type AuthSession,
} from '@modules/media/services/auth-client'

const KEY = 'louvorja.custom.auth'
const base: AuthSession = { token: 't', user: { id_user: 7, email: 'a@b.c', displayName: 'Ana' } }

function mockMe(status: number, body: unknown) {
  const f = vi.fn().mockResolvedValue({ ok: status >= 200 && status < 300, status, json: async () => body })
  vi.stubGlobal('fetch', f)
  return f
}

beforeEach(() => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  })
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-17T12:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('AuthSession com roles (RF-0.2)', () => {
  it('sessão antiga sem roles lê como [] sem erro', () => {
    localStorage.setItem(KEY, JSON.stringify(base))
    expect(getAuthSession()?.roles ?? []).toEqual([])
    expect(hasCommunityRole('gm')).toBe(false)
    expect(hasCommunityRole('admin')).toBe(false)
  })

  it('refreshRoles busca /auth/me e persiste roles + rolesFetchedAt', async () => {
    saveSession(base)
    const f = mockMe(200, { user: base.user, roles: [{ role: 'gm', status: 'active', term_end: null }] })
    await refreshRoles()
    expect(f).toHaveBeenCalledTimes(1)
    expect(String(f.mock.calls[0]![0])).toMatch(/\/auth\/me$/)
    expect(f.mock.calls[0]![1].headers).toMatchObject({ authorization: 'Bearer t', 'X-Tenant': 'piano' })
    expect(getAuthSession()?.roles).toEqual([{ role: 'gm', status: 'active', term_end: null }])
    expect(getAuthSession()?.rolesFetchedAt).toBe(Date.now())
    expect(hasCommunityRole('gm')).toBe(true)
  })

  it('dentro do TTL de 10 min não rebusca; passado o TTL rebusca', async () => {
    saveSession(base)
    const f = mockMe(200, { user: base.user, roles: [] })
    await refreshRoles()
    await refreshRoles()
    expect(f).toHaveBeenCalledTimes(1)
    vi.setSystemTime(Date.now() + ROLES_TTL_MS + 1)
    await refreshRoles()
    expect(f).toHaveBeenCalledTimes(2)
    expect(ROLES_TTL_MS).toBeLessThanOrEqual(10 * 60 * 1000)
  })

  it('force ignora o TTL (abertura do app / 403)', async () => {
    saveSession(base)
    const f = mockMe(200, { user: base.user, roles: [] })
    await refreshRoles()
    await refreshRoles({ force: true })
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('papel revogado some no próximo refresh sem novo login (AC-2)', async () => {
    saveSession(base)
    mockMe(200, { user: base.user, roles: [{ role: 'gm', status: 'active', term_end: null }] })
    await refreshRoles()
    expect(hasCommunityRole('gm')).toBe(true)
    mockMe(200, { user: base.user, roles: [] })
    await refreshRoles({ force: true })
    expect(hasCommunityRole('gm')).toBe(false)
    expect(getAuthSession()?.token).toBe('t') // continua logado
  })

  it('papel pausado NÃO concede poder (só status active)', async () => {
    saveSession(base)
    mockMe(200, { user: base.user, roles: [{ role: 'admin', status: 'paused', term_end: null }] })
    await refreshRoles()
    expect(hasCommunityRole('admin')).toBe(false)
  })

  it('admin satisfaz gm (admin pode tudo de GM)', async () => {
    saveSession(base)
    mockMe(200, { user: base.user, roles: [{ role: 'admin', status: 'active', term_end: null }] })
    await refreshRoles()
    expect(hasCommunityRole('gm')).toBe(true)
    expect(hasCommunityRole('admin')).toBe(true)
  })

  it('falha de rede/500 mantém o último estado conhecido de roles (não escala nem derruba)', async () => {
    saveSession({ ...base, roles: [{ role: 'gm', status: 'active', term_end: null }], rolesFetchedAt: 1 })
    mockMe(500, {})
    await refreshRoles({ force: true })
    expect(getAuthSession()?.roles).toEqual([{ role: 'gm', status: 'active', term_end: null }])
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    await refreshRoles({ force: true })
    expect(hasCommunityRole('gm')).toBe(true)
  })

  it('401 da API zera roles (sessão inválida não conserva poder)', async () => {
    saveSession({ ...base, roles: [{ role: 'admin', status: 'active', term_end: null }], rolesFetchedAt: 1 })
    mockMe(401, {})
    await refreshRoles({ force: true })
    expect(hasCommunityRole('admin')).toBe(false)
  })

  it('sem sessão: refreshRoles não chama a rede e hasCommunityRole é false', async () => {
    const f = mockMe(200, {})
    await refreshRoles({ force: true })
    expect(f).not.toHaveBeenCalled()
    expect(hasCommunityRole('gm')).toBe(false)
  })

  it('saveSession mantém os roles ao renovar só o token', () => {
    saveSession({ ...base, roles: [{ role: 'gm', status: 'active', term_end: null }], rolesFetchedAt: 5 })
    const cur = getAuthSession()!
    saveSession({ ...cur, token: 'novo' })
    expect(getAuthSession()?.roles).toEqual([{ role: 'gm', status: 'active', term_end: null }])
  })
})

describe('onRolesChanged (menu montado reage a refresh feito em outro lugar)', () => {
  it('notifica quando o refresh MUDA os papéis (revogação)', async () => {
    saveSession({ ...base, roles: [{ role: 'gm', status: 'active', term_end: null }], rolesFetchedAt: 1 })
    const spy = vi.fn()
    const off = onRolesChanged(spy)
    mockMe(200, { user: base.user, roles: [] })
    await refreshRoles({ force: true })
    expect(spy).toHaveBeenCalledTimes(1)
    off()
  })
  it('NÃO notifica quando os papéis continuam iguais', async () => {
    saveSession({ ...base, roles: [{ role: 'gm', status: 'active', term_end: null }], rolesFetchedAt: 1 })
    const spy = vi.fn()
    const off = onRolesChanged(spy)
    mockMe(200, { user: base.user, roles: [{ role: 'gm', status: 'active', term_end: null }] })
    await refreshRoles({ force: true })
    expect(spy).not.toHaveBeenCalled()
    off()
  })
  it('notifica no 401 que zera os papéis', async () => {
    saveSession({ ...base, roles: [{ role: 'admin', status: 'active', term_end: null }], rolesFetchedAt: 1 })
    const spy = vi.fn()
    const off = onRolesChanged(spy)
    mockMe(401, {})
    await refreshRoles({ force: true })
    expect(spy).toHaveBeenCalledTimes(1)
    off()
  })
  it('unsubscribe para de notificar; falha de rede não notifica', async () => {
    saveSession({ ...base, roles: [{ role: 'gm', status: 'active', term_end: null }], rolesFetchedAt: 1 })
    const spy = vi.fn()
    const off = onRolesChanged(spy)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    await refreshRoles({ force: true })
    expect(spy).not.toHaveBeenCalled()
    off()
    mockMe(200, { user: base.user, roles: [] })
    await refreshRoles({ force: true })
    expect(spy).not.toHaveBeenCalled()
  })
})

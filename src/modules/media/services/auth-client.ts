/**
 * Auth client para coletâneas custom — login simples e-mail + senha
 * contra POST /v1/custom/auth/{register,login,logout}.
 *
 * Sessão persiste no localStorage (chave louvorja.custom.auth).
 * O token é enviado como Authorization: Bearer em todas as chamadas
 * de escrita (create/update/delete) via authHeaders().
 */

export type AuthUser = {
  id_user: number
  email: string
  displayName: string
}

/** F5 RF-0.1: papel de comunidade vindo de /auth/me (fonte da verdade = servidor). */
export type CommunityRole = {
  role: 'admin' | 'gm'
  status: 'active' | 'paused'
  term_end: string | null
}

export type AuthSession = {
  token: string
  user: AuthUser
  /** F5 RF-0.2: ausente em sessões antigas (lido como []). */
  roles?: CommunityRole[]
  /** epoch ms da última revalidação de roles (TTL 10 min). */
  rolesFetchedAt?: number
}

const SESSION_KEY = 'louvorja.custom.auth'
const TENANT_HEADER = { 'X-Tenant': 'piano' }

function authRequestHeaders(headers: Record<string, string> = {}): Record<string, string> {
  return { ...TENANT_HEADER, ...headers }
}

function authBaseUrl(): string {
  const base = import.meta.env.VITE_PALCO_API_URL
  if (base) return `${base.replace(/\/$/, '')}/v1/custom/auth`
  return '/v1/custom/auth'
}

export function getAuthSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as AuthSession
    if (!parsed?.token || !Number.isInteger(parsed.user?.id_user) || parsed.user.id_user <= 0) {
      localStorage.removeItem(SESSION_KEY)
      return null
    }
    return parsed
  } catch {
    return null
  }
}

/** Salva/limpa a sessão local (usada também pelo firebase-client — login Google). */
export function saveSession(session: AuthSession | null): void {
  if (session?.token && Number.isInteger(session.user?.id_user) && session.user.id_user > 0) {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session))
  } else {
    localStorage.removeItem(SESSION_KEY)
  }
}

/** RF-0.2: cache máximo dos papéis antes de revalidar. */
export const ROLES_TTL_MS = 10 * 60 * 1000

/**
 * RF-0.5: poder efetivo no cliente (só conforto de UI — a barreira real é o
 * 403 do servidor). Só `active` conta; `admin` satisfaz `gm`.
 */
export function hasCommunityRole(role: 'admin' | 'gm'): boolean {
  const roles = getAuthSession()?.roles ?? []
  return roles.some(r => r.status === 'active' && (r.role === role || (role === 'gm' && r.role === 'admin')))
}

let rolesInFlight: Promise<void> | null = null

// UIs montadas (menu da Comunidade) reagem a mudança de papéis feita por
// QUALQUER refresh (guard de rota, foco, 403) — sem isso a revogação só
// aparecia no próximo mount/foco (achado da prova no Electron, AC-2).
const rolesListeners = new Set<() => void>()
export function onRolesChanged(fn: () => void): () => void {
  rolesListeners.add(fn)
  return () => rolesListeners.delete(fn)
}
const sameRoles = (a: CommunityRole[] = [], b: CommunityRole[] = []): boolean =>
  JSON.stringify(a.map(r => [r.role, r.status])) === JSON.stringify(b.map(r => [r.role, r.status]))
function commitRoles(current: AuthSession, roles: CommunityRole[]): void {
  const changed = !sameRoles(current.roles, roles)
  saveSession({ ...current, roles, rolesFetchedAt: Date.now() })
  if (changed) rolesListeners.forEach(fn => fn())
}

/**
 * RF-0.2 / AC-2: revalida os papéis em GET /auth/me. Respeita o TTL de 10 min
 * (`force` ignora: abertura do app, foco, 403). Falha de rede/5xx mantém o
 * último estado (fail-stale); 401 zera só os papéis (sessão inválida não
 * conserva poder) sem apagar a sessão — quem desloga é o fluxo de auth.
 */
export function refreshRoles(opts: { force?: boolean } = {}): Promise<void> {
  const session = getAuthSession()
  if (!session) return Promise.resolve()
  const fresh = session.rolesFetchedAt != null && Date.now() - session.rolesFetchedAt < ROLES_TTL_MS
  if (fresh && !opts.force) return Promise.resolve()
  if (rolesInFlight) return rolesInFlight
  rolesInFlight = (async () => {
    try {
      const response = await fetch(`${authBaseUrl()}/me`, {
        headers: authRequestHeaders({ authorization: `Bearer ${session.token}` }),
      })
      const current = getAuthSession()
      if (!current || current.token !== session.token) return // trocou de conta no meio
      if (response.status === 401) {
        commitRoles(current, [])
        return
      }
      if (!response.ok) return
      const json = (await response.json()) as { roles?: unknown }
      const roles = Array.isArray(json.roles)
        ? (json.roles as CommunityRole[]).filter(r => (r.role === 'admin' || r.role === 'gm') && (r.status === 'active' || r.status === 'paused'))
        : []
      commitRoles(current, roles)
    } catch {
      // fail-stale: mantém o último estado conhecido
    } finally {
      rolesInFlight = null
    }
  })()
  return rolesInFlight
}

/** Headers de auth p/ chamadas autenticadas. */
export function authHeaders(): Record<string, string> {
  const session = getAuthSession()
  if (!session) return {}
  return { authorization: `Bearer ${session.token}` }
}

/**
 * piano-unified-auth RF-03: token de auth ASSÍNCRONO.
 * Firebase user ativo → getIdToken() fresco (expira ~1h; localStorage ficaria stale).
 * Sem Firebase → token opaco da sessão local (legacy) ou null.
 */
export async function authTokenAsync(): Promise<string | null> {
  try {
    const { getAuth } = await import('firebase/auth')
    const user = getAuth().currentUser
    if (user) {
      const token = await user.getIdToken()
      if (token) return token
    }
  } catch {
    // Firebase indisponível → fallback sessão local
  }
  return getAuthSession()?.token ?? null
}

/** Headers assíncronos p/ chamadas autenticadas (token fresco). */
export async function authHeadersAsync(): Promise<Record<string, string>> {
  const token = await authTokenAsync()
  return token ? { authorization: `Bearer ${token}` } : {}
}

async function authRequest(
  path: 'register' | 'login',
  body: Record<string, string>,
): Promise<AuthSession | null> {
  try {
    const response = await fetch(`${authBaseUrl()}/${path}`, {
      method: 'POST',
      headers: authRequestHeaders({ 'content-type': 'application/json' }),
      body: JSON.stringify(body),
    })
    if (!response.ok) return null
    const json = (await response.json()) as AuthSession
    if (!json?.token || !json?.user) return null
    saveSession(json)
    return json
  } catch {
    return null
  }
}

export function register(
  email: string,
  password: string,
  displayName: string,
): Promise<AuthSession | null> {
  return authRequest('register', { email, password, displayName })
}

export function login(
  email: string,
  password: string,
): Promise<AuthSession | null> {
  return authRequest('login', { email, password })
}

/** Logout: invalida a sessão na API (best-effort) e limpa local. */
export async function logout(): Promise<void> {
  const session = getAuthSession()
  if (session) {
    try {
      await fetch(`${authBaseUrl()}/logout`, {
        method: 'POST',
        headers: authRequestHeaders({ authorization: `Bearer ${session.token}` }),
      })
    } catch {
      // best-effort — limpa local de qualquer forma
    }
  }
  saveSession(null)
}

export type DeleteAccountResult = 'ok' | 'password-required' | 'wrong-password' | 'unauthorized' | 'failed'

/**
 * Exclui a conta (DELETE /auth/me). Sessão legado manda a senha; sessão
 * Firebase não manda (o cliente reautentica no Firebase antes). Sucesso
 * limpa a sessão local.
 */
export async function deleteAccount(password?: string): Promise<DeleteAccountResult> {
  const token = await authTokenAsync()
  if (!token) return 'unauthorized'
  try {
    const response = await fetch(`${authBaseUrl()}/me`, {
      method: 'DELETE',
      headers: authRequestHeaders({ authorization: `Bearer ${token}`, 'content-type': 'application/json' }),
      body: JSON.stringify(password ? { password } : {}),
    })
    if (response.ok) {
      saveSession(null)
      return 'ok'
    }
    if (response.status === 400) return 'password-required'
    if (response.status === 403) return 'wrong-password'
    if (response.status === 401) return 'unauthorized'
    return 'failed'
  } catch {
    return 'failed'
  }
}

/**
 * Pede token de reset (POST /auth/forgot-password). A API responde 200
 * sempre; quando RESET_TOKEN_EXPOSE=1 (self-host sem SMTP) o token vem no
 * corpo e o fluxo segue direto na UI. Sem o flag, o token vai pelo suporte.
 * Retorna o token (quando exposto) ou null.
 */
export async function requestPasswordReset(email: string): Promise<string | null> {
  try {
    const response = await fetch(`${authBaseUrl()}/forgot-password`, {
      method: 'POST',
      headers: authRequestHeaders({ 'content-type': 'application/json' }),
      body: JSON.stringify({ email }),
    })
    if (!response.ok) return null
    const json = (await response.json()) as { ok?: boolean; token?: string }
    return json?.token ?? null
  } catch {
    return null
  }
}

/** Troca a senha com token de reset (POST /auth/reset-password). */
export async function resetPassword(token: string, password: string): Promise<boolean> {
  try {
    const response = await fetch(`${authBaseUrl()}/reset-password`, {
      method: 'POST',
      headers: authRequestHeaders({ 'content-type': 'application/json' }),
      body: JSON.stringify({ token, password }),
    })
    return response.ok
  } catch {
    return false
  }
}

export { clearAuthSession as clearSession }

function clearAuthSession(): void {
  saveSession(null)
}

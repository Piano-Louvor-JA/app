/**
 * F5 — fachada fina dos papéis para o módulo Community. A lógica vive em
 * auth-client (sessão); este módulo existe para que as telas da Comunidade
 * não dependam do shape completo do auth-client (testes existentes mockam o
 * auth-client só com getAuthSession/authTokenAsync) e para falhar FECHADO:
 * helper ausente ou erro => sem papel => sem entrada.
 */
import * as auth from '@modules/media/services/auth-client'

export function hasCommunityRole(role: 'admin' | 'gm'): boolean {
  try {
    return typeof auth.hasCommunityRole === 'function' ? auth.hasCommunityRole(role) : false
  } catch {
    return false
  }
}

export async function refreshRoles(opts: { force?: boolean } = {}): Promise<void> {
  try {
    if (typeof auth.refreshRoles === 'function') await auth.refreshRoles(opts)
  } catch {
    /* fail-stale: mantém o último estado */
  }
}

/** Assina mudanças de papel (fail-closed: sem o helper, nenhuma assinatura). */
export function onRolesChanged(fn: () => void): () => void {
  try {
    return typeof auth.onRolesChanged === 'function' ? auth.onRolesChanged(fn) : () => {}
  } catch {
    return () => {}
  }
}

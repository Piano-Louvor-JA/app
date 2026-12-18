/**
 * F5 RF-0.5 / AC-1 — guard de rota e entradas por papel. Só conforto de UI:
 * a barreira real é o 403 de `requireCommunityRole` no servidor.
 */
import { hasCommunityRole, refreshRoles } from '@modules/media/services/auth-client'

export type CommunityRoleName = 'admin' | 'gm'

export interface CommunityEntry {
  key: 'gm' | 'governance'
  role: CommunityRoleName
  route: string
  icon: string
  labelKey: string
}

/** "Painel do GM" (gm|admin) e "Governança" (admin) — uma entrada cada. */
export const COMMUNITY_ENTRIES: readonly CommunityEntry[] = [
  { key: 'gm', role: 'gm', route: 'community-gm', icon: 'ti-gavel', labelKey: 'moderation.gm.entry' },
  { key: 'governance', role: 'admin', route: 'community-governance', icon: 'ti-scale', labelKey: 'moderation.governance.entry' },
]

export function visibleCommunityEntries(): CommunityEntry[] {
  return COMMUNITY_ENTRIES.filter((e) => hasCommunityRole(e.role))
}

/**
 * Revalida os papéis ao abrir a rota protegida (RF-0.2; `force` ignora o TTL,
 * AC-2) e nega sem papel ativo — redireciona para a Comunidade.
 */
export async function communityRoleGuard(to: {
  meta: { requiresCommunityRole?: unknown }
}): Promise<true | { name: 'community' }> {
  const need = to.meta.requiresCommunityRole
  if (need !== 'admin' && need !== 'gm') return true
  await refreshRoles({ force: true })
  return hasCommunityRole(need) ? true : { name: 'community' }
}

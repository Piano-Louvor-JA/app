import type { RaffleChange } from './random-online-client'

/** Inscrito online e o texto que o representa na lista do sorteio. */
export interface OnlineEntry {
  id: number
  name: string
  last4: string
  holderId: number | null
  label: string
}

/** Compara nomes sem diferenciar caixa, acento e espaços. */
export function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** A lista só aceita textos únicos: homônimos ganham o final do celular. */
export function uniqueLabel(name: string, taken: ReadonlySet<string>, last4 = ''): string {
  if (!taken.has(name)) return name
  if (last4 && !taken.has(`${name} (${last4})`)) return `${name} (${last4})`
  for (let n = 2; ; n += 1) {
    const label = `${name} (${last4 ? `${last4} · ` : ''}${n})`
    if (!taken.has(label)) return label
  }
}

/** Junta as mudanças da API; repetir a mesma página não duplica ninguém. */
export function mergeChanges(
  current: readonly OnlineEntry[],
  changes: readonly RaffleChange[],
  takenLabels: Iterable<string>,
): { entries: OnlineEntry[]; added: string[]; removed: string[] } {
  const byId = new Map(current.map((entry) => [entry.id, entry]))
  const taken = new Set([...takenLabels, ...current.map((entry) => entry.label)])
  const added: string[] = []
  const removed: string[] = []

  for (const change of changes) {
    const known = byId.get(change.id)
    if (change.removed) {
      if (!known) continue
      byId.delete(change.id)
      removed.push(known.label)
      continue
    }
    if (known) continue
    const name = change.name.normalize('NFC')
    const label = uniqueLabel(name, taken, change.last4)
    taken.add(label)
    byId.set(change.id, {
      id: change.id,
      name,
      last4: change.last4,
      holderId: change.holderId,
      label,
    })
    added.push(label)
  }

  return { entries: [...byId.values()], added, removed }
}

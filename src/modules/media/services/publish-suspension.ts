/**
 * F5 RF-4.2 / AC-9 — registro persistido da suspensão de publicação (strike
 * nível 2 = 7 dias; nível 3 = ban de publicar). Gravado quando o servidor
 * responde 403 `publish-suspended`; lido pelo banner. O outbox NUNCA descarta
 * a fila por causa disto — só avisa. Consumo/pull seguem livres.
 */
const KEY = 'louvorja.publish-suspension.v1'

export interface PublishSuspension {
  until: string | null
  level: 2 | 3
}

export function getPublishSuspension(): PublishSuspension | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const v = JSON.parse(raw) as Partial<PublishSuspension>
    if (v.level !== 2 && v.level !== 3) return null
    return { until: typeof v.until === 'string' ? v.until : null, level: v.level }
  } catch {
    return null
  }
}

export function setPublishSuspension(s: PublishSuspension): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    /* sem storage: o aviso some, a fila continua preservada */
  }
}

export function clearPublishSuspension(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* noop */
  }
}

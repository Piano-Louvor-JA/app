/**
 * sync v2 (PG-054, SPEC §5.2/RF-003): envelope versionado do value_json.
 *
 * Escrita v2: {"v": <int>=1, "data": <objeto>} — SEMPRE envelopado.
 * Leitura: tolerante a payload bare v1 (legado, sem envelope) — o rollover
 * é natural por LWW, sem migração de dados (SPEC §9 / D2).
 *
 * RF-014: outbox pendente legado (bare) é reenviado como v2 SEM re-stamp
 * de client_uuid/updated_at — a ordem LWW é preservada.
 */

export const SYNC_ENVELOPE_VERSION = 1

/** Payload envelopado conforme SPEC §7: {"v": int>=1, "data": object}. */
export interface SyncEnvelope {
  v: number
  data: Record<string, unknown>
}

/** Resultado da leitura tolerante: conteúdo + proveniência. */
export interface UnwrappedEnvelope {
  enveloped: boolean
  version: number
  data: unknown
}

/** Reconhece um envelope v2 válido (v int >= 1 + data objeto). */
export function isSyncEnvelope(value: unknown): value is SyncEnvelope {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.v === 'number' &&
    Number.isInteger(record.v) &&
    record.v >= 1 &&
    typeof record.data === 'object' &&
    record.data !== null &&
    !Array.isArray(record.data)
  )
}

/**
 * Leitura tolerante (RF-003/RF-016): aceita envelope v2 e payload bare v1.
 * Envelope → devolve `data`; bare → devolve o payload como está.
 */
export function unwrapEnvelope(value: unknown): UnwrappedEnvelope {
  if (isSyncEnvelope(value)) {
    return { enveloped: true, version: value.v, data: value.data }
  }
  return { enveloped: false, version: 0, data: value }
}

/** Escrita v2 (RF-003): envelopa SEMPRE o conteúdo. */
export function wrapEnvelopeV2(data: unknown): SyncEnvelope {
  if (isSyncEnvelope(data)) return data
  return { v: SYNC_ENVELOPE_VERSION, data: (data ?? {}) as Record<string, unknown> }
}

/**
 * Garante wire v2 a partir de um value_json (string). Legado bare é
 * REENVOLVIDO como v2 — usado no flush para reenvio de fila pendente
 * (RF-014: o rewrap NÃO toca em client_uuid/updated_at — isso é papel
 * do chamador, que preserva a entry original).
 * Payload já envelopado sai byte-estável (JSON.parse → JSON.stringify
 * canônico do objeto).
 */
export function ensureEnvelopeV2Json(valueJson: string): string {
  let parsed: unknown
  try {
    parsed = JSON.parse(valueJson)
  } catch {
    // payload corrompido nunca deve virar dados: envelopa como data bruta
    // interpretável? NÃO — devolve o original intocado (pull tolerante no
    // outro lado ignora); corromper é pior que preservar.
    return valueJson
  }
  return JSON.stringify(wrapEnvelopeV2(parsed))
}

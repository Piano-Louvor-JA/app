import { getAuthSession } from '@modules/media/services/auth-client'
import { getUserPreference, registerPrefsChangedHook } from '@shared/services/user-preferences'
import {
  applyOperatorState,
  markLocalLiturgyPushed,
  markLocalPrefsPushed,
  markLocalScheduledPushed,
  SYNCABLE_PREF_KEYS,
  syncablePreferenceValue,
} from './operator-state-apply'
import { ensureEnvelopeV2Json, wrapEnvelopeV2 } from './sync-v2-envelope'
import { collectMediaRefs, stateForV2Write, type MediaRef } from './media-ref'
import { enqueueMediaDownload } from './media-download-queue'

/**
 * sync v2 fase 2 (app#336): outbox do estado do operador.
 *
 * Toda mutação do estado sincronizável grava AQUI primeiro (persistente,
 * sobrevive a reload/kill/sem rede) e um flush em batch envia pra
 * POST /v1/custom/sync com o Bearer da sessão real.
 *
 * Regras (offline-first inegociável):
 * - enqueue NUNCA toca rede
 * - coalescing por namespace+key (última escrita vence na fila)
 * - flush sem sessão real (placeholder id_user=0) NÃO envia — fica na fila
 * - falha de rede devolve os itens pra fila (nada se perde)
 *
 * sync v2 PG-054 (SPEC FROZEN v2.1.0):
 * - escrita SEMPRE envelopada v2 {"v":1,"data":…} (RF-003);
 * - path absoluto de máquina NUNCA entra em value_json (RF-007);
 * - fila pendente legada é reenviada como v2 SEM re-stamp (RF-014);
 * - flush envia `since` (cursor persistido) quando disponível (RF-010);
 * - resposta parcial aplicada idempotente; cursor novo persistido;
 * - media_refs do pull alimentam a fila de download verificável (RF-008).
 */

const OUTBOX_KEY = 'pianolouvorja:sync:outbox'
const CURSOR_KEY = 'pianolouvorja:sync:cursor'

export interface OutboxEntry {
  client_uuid: string
  namespace: string
  key: string
  value_json: string
  updated_at: number
  deleted_at: number | null
}

type OutboxStorage = Record<string, OutboxEntry>

function readOutbox(): OutboxStorage {
  try {
    return JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? '{}') as OutboxStorage
  } catch {
    return {}
  }
}

function writeOutbox(box: OutboxStorage): void {
  try {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(box))
  } catch {
    // quota — estado continua em memória da sessão
  }
}

export function outboxCount(): number {
  return Object.keys(readOutbox()).length
}

export function clearOutbox(): void {
  localStorage.removeItem(OUTBOX_KEY)
}

function coalesceKey(namespace: string, key: string): string {
  return `${namespace}::${key}`
}

function uuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  // randomUUID exige contexto seguro; getRandomValues também funciona no HTTP local.
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** Enfileira uma mutação do estado do operador. NUNCA toca rede. */
export function enqueueOperatorState(
  namespace: string,
  key: string,
  value: unknown,
  options: { mediaResolver?: (path: string) => MediaRef | null } = {},
): void {
  const box = readOutbox()
  const k = coalesceKey(namespace, key)
  const existing = box[k]
  // RF-003 (envelope v2) + RF-007 (path absoluto nunca entra no value_json)
  const wire = wrapEnvelopeV2(stateForV2Write(value, options.mediaResolver))
  box[k] = {
    client_uuid: existing?.client_uuid ?? uuid(),
    namespace,
    key,
    value_json: JSON.stringify(wire),
    updated_at: Date.now(),
    deleted_at: null,
  }
  writeOutbox(box)
}

let outboxFlushTimer: ReturnType<typeof setTimeout> | null = null

/**
 * Agenda o flush em bg (debounce 2s): agrupa mutações rápidas num único
 * POST. Compartilhado por todos os produtores de outbox (liturgia,
 * agendados, prefs...).
 */
export function scheduleOutboxFlush(delayMs = 2_000): void {
  if (outboxFlushTimer) clearTimeout(outboxFlushTimer)
  outboxFlushTimer = setTimeout(() => {
    outboxFlushTimer = null
    void flushOutbox().catch(() => {})
  }, delayMs)
}

/** Sessão real = token presente (placeholder id_user=0 também tem token — a API rejeita 401). */
function hasRealSession(): boolean {
  const session = getAuthSession()
  return Boolean(session?.token)
}

/**
 * Flush: envia a fila em um batch. Retorna o operator_state do servidor
 * (pull) quando houver, ou null se nada foi enviado (sem sessão / fila
 * vazia / falha — itens permanecem na fila).
 */
export type OperatorStateItem = {
  client_uuid: string
  namespace: string
  key: string
  value_json: string
  updated_at_ms: number
  deleted_at: number | null
}

export async function flushOutbox(): Promise<OperatorStateItem[] | null> {
  const box = readOutbox()
  const entries = Object.values(box)
  if (!hasRealSession()) return null

  const session = getAuthSession()
  const base = (
    import.meta.env.VITE_URL_DATABASE as string | undefined
  )?.replace(/\/+$/, '').replace(/\/json_db$/, '') ?? ''

  // RF-014: fila pendente legada (bare v1) é reenviada como v2 SEM re-stamp
  // de client_uuid/updated_at — a ordem LWW fica preservada.
  const wireEntries = entries.map((e) => ({
    ...e,
    value_json: ensureEnvelopeV2Json(e.value_json),
  }))

  // RF-010: diff incremental — `since` quando há cursor persistido
  const since = localStorage.getItem(CURSOR_KEY)

  let response: Response
  try {
    response = await fetch(`${base}/v1/custom/sync`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'X-Tenant': 'piano',
        authorization: `Bearer ${session!.token}`,
      },
      body: JSON.stringify({
        collections: [],
        operator_state: wireEntries,
        ...(since ? { since } : {}),
      }),
    })
  } catch {
    return null // rede — itens permanecem
  }

  if (!response.ok) {
    // 401 = sessão inválida (placeholder) → fica pra re-login; outros erros idem
    // C-04 (cursor inválido/expirado): diff é otimização, nunca fonte de
    // verdade — descartamos o cursor e o próximo flush volta a full pull.
    if (since) localStorage.removeItem(CURSOR_KEY)
    return null
  }

  const json = (await response.json()) as {
    operator_state?: Array<{
      client_uuid: string
      namespace: string
      key: string
      value_json: string
      updated_at_ms: number
      deleted_at: number | null
    }>
    cursor?: string
  }

  // RF-010: persiste o cursor novo (diff incremental da próxima chamada)
  if (typeof json.cursor === 'string' && json.cursor.length > 0) {
    localStorage.setItem(CURSOR_KEY, json.cursor)
  }

  // enviado com sucesso: limpa SOMENTE os itens que foram no batch
  const sent = new Set(entries.map((e) => e.client_uuid))
  const rest = readOutbox()
  for (const [k, entry] of Object.entries(rest)) {
    if (sent.has(entry.client_uuid)) delete rest[k]
  }
  writeOutbox(rest)

  // registra o instante do push (base do LWW) e aplica o pull do servidor
  const newestLocal = entries.reduce(
    (max, e) => Math.max(max, e.updated_at),
    Date.now(),
  )
  // LWW por namespace: cada produtor marca o SEU relógio (se veio no batch).
  const names = new Set(entries.map((e) => `${e.namespace}::${e.key}`))
  // F1 (t_fa05e62a): liturgia é stampada POR KEY REAL (liturgy::<idioma>) —
  // 'liturgy::week' nunca casa e o echo do próprio push re-aplicava o
  // value sanitizado, destruindo as bindings de mídia do estado local.
  if (names.has('scheduled::items')) markLocalScheduledPushed(newestLocal)
  if (names.has('prefs::values')) markLocalPrefsPushed(newestLocal)
  for (const e of entries) {
    if (e.namespace === 'liturgy') markLocalLiturgyPushed(newestLocal, e.key)
  }
  const serverItems = json.operator_state ?? []
  applyOperatorState(serverItems)
  // RF-007/RF-008: media_refs vindos do pull alimentam a fila de download
  // verificável (sha256 obrigatório; falha não corrompe o item).
  registerMediaDownloadsFromPull(serverItems, base)

  return serverItems
}

/**
 * URL de download de um media_ref — injetável (o blob anexo à conta vive
 * no storage de mídia; o endpoint real é resolvido pelo consumidor).
 */
let mediaRefUrlResolver: ((ref: MediaRef, base: string) => string | null) | null = null

export function setMediaRefUrlResolver(
  resolver: ((ref: MediaRef, base: string) => string | null) | null,
): void {
  mediaRefUrlResolver = resolver
}

function registerMediaDownloadsFromPull(items: OperatorStateItem[], base: string): void {
  for (const item of items) {
    if (item.deleted_at != null) continue
    if (item.namespace !== 'liturgy') continue
    let value: unknown
    try {
      value = JSON.parse(item.value_json)
    } catch {
      continue
    }
    for (const ref of collectMediaRefs(value)) {
      const url = mediaRefUrlResolver?.(ref, base)
      if (url) enqueueMediaDownload(ref, url)
    }
  }
}

/** app#336 fase 2: flush quando a rede volta (offline-first — nada fica pra trás). */
export function startOutboxTriggers(): () => void {
  const onOnline = () => {
    void flushOutbox().catch(() => {})
  }
  window.addEventListener('online', onOnline)

  // app#349 peça 2: preferências do operador — hook global gravado pelo
  // user-preferences; só keys da whitelist vão pro outbox (lote 'prefs::values').
  registerPrefsChangedHook((key) => {
    if (!SYNCABLE_PREF_KEYS.has(key)) return
    enqueueOperatorState('prefs', 'values', {
      [key]: syncablePreferenceValue(key, getUserPreference(key)),
    })
    scheduleOutboxFlush()
  })

  // pull no boot (rede disponível): puxa o estado da conta
  onOnline()
  return () => window.removeEventListener('online', onOnline)
}

/**
 * SPEC piano-sync-v2-post-login-pull: pull pós-login.
 *
 * Observa a sessão em polling leve e dispara flushOutbox() (push+pull
 * atômico) na transição sem-sessão → com-sessão. Anti-loop:
 * - mesmo token+uid → não dispara de novo;
 * - renovação de token com uid igual dentro de 60s → segurada (ruído de
 *   refresh do Firebase);
 * - troca de conta (uid diferente) → dispara sempre.
 * Zero acoplamento auth→sync: lê a sessão via getAuthSession().
 */
const WATCH_POLL_MS = 2_000
const WATCH_MIN_INTERVAL_MS = 60_000

let watchTimer: ReturnType<typeof setInterval> | null = null
let lastSeenToken: string | null = null
let lastSeenUid: number | null = null
let lastPullAt = 0

/** Testável: decide se a sessão observada exige um pull novo. */
export function shouldPullForSession(
  session: { token: string; user: { id_user: number } } | null,
  now: number,
): boolean {
  if (!session?.token) {
    lastSeenToken = null
    lastSeenUid = null
    return false
  }
  const uid = session.user.id_user
  if (session.token === lastSeenToken && uid === lastSeenUid) return false
  const uidChanged = lastSeenUid !== null && uid !== lastSeenUid
  if (uidChanged) {
    // F2 (t_fa05e62a, RF-006/C-11): o cursor global é da CONTA anterior —
    // com ele, o diff `seq > since` da conta nova devolve vazio e o app
    // adotaria o head da nova conta sem receber estado (estado de A
    // permaneceria sob sessão de B). Trocou uid ⇒ cursor descartado,
    // próximo flush é full pull (sem since).
    localStorage.removeItem(CURSOR_KEY)
  }
  const inWindow = now - lastPullAt < WATCH_MIN_INTERVAL_MS
  if (!uidChanged && inWindow) {
    // renovação de token na mesma conta: segura agora; o pendingToken garante
    // que o primeiro poll APÓS a janela dispare (não some com o refresh)
    pendingToken = session.token
    lastSeenUid = uid
    return false
  }
  lastSeenToken = session.token
  pendingToken = null
  lastSeenUid = uid
  lastPullAt = now
  return true
}

/** Token renovado durante a janela — dispara pull assim que ela abrir. */
let pendingToken: string | null = null

/** Liga o observador de sessão; retorna disposer. */
export function watchAuthSession(): () => void {
  if (watchTimer) return () => {}
  watchTimer = setInterval(() => {
    const session = getAuthSession()
    if (!shouldPullForSession(session, Date.now())) return
    void flushOutbox().catch(() => {})
  }, WATCH_POLL_MS)
  return () => {
    if (watchTimer) {
      clearInterval(watchTimer)
      watchTimer = null
    }
  }
}

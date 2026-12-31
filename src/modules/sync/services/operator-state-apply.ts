import { DEFAULT_PROJECTION_SETTINGS } from '@modules/settings/types/projection'
import { setUserPreference, getUserPreference, removeUserPreference } from '@shared/services/user-preferences'
import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'
import { activeLiturgyStateKey } from '@modules/liturgy/services/liturgy-preferences'
import { getCurrentApiPrefix } from './api-prefix'
import { unwrapEnvelope } from './sync-v2-envelope'
import { legacyAbsoluteMediaPaths } from './media-ref'

/**
 * sync v2 fase 2 — PULL: aplicar operator_state do servidor no local (LWW).
 *
 * - servidor com updated_at_ms MAIOR que o local → aplica (setUserPreference)
 * - servidor mais VELHO → local vence (nada muda)
 * - sem estado local (novo dispositivo) → aplica direto
 * - namespace desconhecida / payload inválido → ignorado sem quebrar
 * - registra o updatedAt do pull (key própria do outbox)
 *
 * sync v2 PG-054 (SPEC v2.1.0):
 * - leitura tolera envelope v2 {"v","data"} E payload bare v1 (RF-003);
 * - key 'week' é alias legado SÓ-LEITURA (RF-002): mapeada ao idioma
 *   default da frente (bridge provada no apk, B26);
 * - estado legado com filePath absoluto ⇒ mídia PENDENTE, item
 *   PRESERVADO (RF-007) — nunca descartar item por causa de mídia.
 *
 * Namespaces suportadas (app#336 + app#349):
 * - liturgy::<idioma> (alias legado 'week' no pull)
 * - scheduled::items → USER_PREFERENCE_KEYS.scheduledState
 * Cada namespace tem META KEY própria (LWW independente por namespace).
 */

const LEGACY_WEEK_ALIAS = 'week'
const PENDING_LEGACY_MEDIA_KEY = 'pianolouvorja:sync:media:pending-legacy'

/** Paths absolutos de estado legado aplicado — mídia pendente (RF-007). */
export function pendingLegacyMediaPaths(): string[] {
  try {
    return JSON.parse(localStorage.getItem(PENDING_LEGACY_MEDIA_KEY) ?? '[]') as string[]
  } catch {
    return []
  }
}

function markLegacyMediaPending(paths: string[]): void {
  if (paths.length === 0) return
  const known = new Set(pendingLegacyMediaPaths())
  for (const p of paths) known.add(p)
  try {
    localStorage.setItem(PENDING_LEGACY_MEDIA_KEY, JSON.stringify([...known]))
  } catch {
    // quota — pendências continuam no estado aplicado (item preservado)
  }
}

function liturgyMetaKey(prefix = getCurrentApiPrefix()): string {
  return `pianolouvorja:sync:liturgy:${prefix}:updatedAt`
}

function activeLiturgySyncKey(): string {
  return getCurrentApiPrefix()
}
const SCHEDULED_META_KEY = 'pianolouvorja:sync:scheduled:items:updatedAt'
const PREFS_META_KEY = 'pianolouvorja:sync:prefs:updatedAt'

/**
 * Whitelist de preferências que SINCRONIZAM entre dispositivos (app#349).
 * FORA desta lista NUNCA viaja — nem do servidor mais novo. Isso protege
 * tokens/sessão, estado transitório (random.session) e namespaces próprias
 * do sync (liturgy.state/scheduled.state têm operator_state dedicado).
 */
export const SYNCABLE_PREF_KEYS: ReadonlySet<string> = new Set([
  USER_PREFERENCE_KEYS.theme,
  USER_PREFERENCE_KEYS.blur,
  USER_PREFERENCE_KEYS.accent,
  USER_PREFERENCE_KEYS.accentCustom,
  USER_PREFERENCE_KEYS.interaction,
  USER_PREFERENCE_KEYS.interactionSpeed,
  USER_PREFERENCE_KEYS.autoBrightness,
  USER_PREFERENCE_KEYS.bibleSelectedVersion,
  USER_PREFERENCE_KEYS.projectionSettings,
  USER_PREFERENCE_KEYS.homeLocation,
  USER_PREFERENCE_KEYS.uiZoom,
  USER_PREFERENCE_KEYS.clockConfig,
  USER_PREFERENCE_KEYS.timerConfig,
  USER_PREFERENCE_KEYS.countdownConfig,
  USER_PREFERENCE_KEYS.sabbathSchoolConfig,
  USER_PREFERENCE_KEYS.randomConfig,
  USER_PREFERENCE_KEYS.language,
])

// Monitor IDs and return-screen activation belong to this computer, not the account.
const DEVICE_PROJECTION_KEYS = [
  'targetDisplayIds', 'declinedDisplayIds', 'monitorArrangement',
  'openReturnScreen', 'returnDisplayId', 'openFullscreenOnPrimary',
  'disablePrimaryWhenExtended', 'autoMinimizePlayer',
] as const

export function syncablePreferenceValue(key: string, value: unknown): unknown {
  if (key !== USER_PREFERENCE_KEYS.projectionSettings || !value || typeof value !== 'object') return value
  const shared = { ...value } as Record<string, unknown>
  for (const field of DEVICE_PROJECTION_KEYS) delete shared[field]
  return shared
}

interface OperatorStateItem {
  client_uuid: string
  namespace: string
  key: string
  value_json: string
  updated_at_ms: number
  deleted_at: number | null
}

function isValidLiturgyState(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'weekdays' in value &&
    typeof (value as Record<string, unknown>).weekdays === 'object'
  )
}

function isValidScheduledState(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as Record<string, unknown>).categories) &&
    Array.isArray((value as Record<string, unknown>).items)
  )
}

/**
 * Aplica os itens do servidor. Retorna true quando pelo menos um item
 * foi aplicado (e o estado local re-persistido).
 *
 * Tombstone (§8.2 A3/RF-015): item com deleted_at mais novo que o meta
 * local vence (LWW) ⇒ o estado correspondente SOME localmente; write
 * velho posterior NÃO revive (meta avança para o deleted_at). A exclusão
 * NÃO re-enfileira (§4.6) — removeUserPreference não roda hooks de sync.
 */
export function applyOperatorState(items: OperatorStateItem[]): boolean {
  let applied = false

  for (const item of items) {
    const isLiturgyKey =
      item.namespace === 'liturgy' &&
      (item.key === activeLiturgySyncKey() ||
        (item.key === LEGACY_WEEK_ALIAS && activeLiturgySyncKey() === 'pt'))
    const isScheduledKey = item.namespace === 'scheduled' && item.key === 'items'
    const isPrefsKey = item.namespace === 'prefs' && item.key === 'values'

    // Tombstone LWW: exclusão mais nova que o meta local ⇒ item some
    if (item.deleted_at != null && (isLiturgyKey || isScheduledKey || isPrefsKey)) {
      const metaKey = isLiturgyKey ? liturgyMetaKey() : isScheduledKey ? SCHEDULED_META_KEY : PREFS_META_KEY
      const localUpdatedAt = Number(localStorage.getItem(metaKey) ?? '0')
      if (item.deleted_at > localUpdatedAt) {
        if (isLiturgyKey) removeUserPreference(activeLiturgyStateKey())
        else if (isScheduledKey) removeUserPreference(USER_PREFERENCE_KEYS.scheduledState)
        else {
          for (const key of SYNCABLE_PREF_KEYS) removeUserPreference(key)
        }
        localStorage.setItem(metaKey, String(item.deleted_at))
        applied = true
      }
      continue
    }
    if (item.deleted_at != null) continue

    let parsed: unknown
    try {
      parsed = JSON.parse(item.value_json)
    } catch {
      continue
    }
    // RF-003: leitura tolerante — envelope v2 {"v","data"} ou bare v1
    const { data: value } = unwrapEnvelope(parsed)

    if (isLiturgyKey) {
      if (!isValidLiturgyState(value)) continue

      const metaKey = liturgyMetaKey()
      const localUpdatedAt = Number(localStorage.getItem(metaKey) ?? '0')
      if (item.updated_at_ms <= localUpdatedAt) continue // LWW: local vence

      setUserPreference(activeLiturgyStateKey(), value)
      localStorage.setItem(metaKey, String(item.updated_at_ms))
      // RF-007: estado legado com path absoluto ⇒ mídia pendente, item preservado
      markLegacyMediaPending(legacyAbsoluteMediaPaths(value))
      applied = true
      continue
    }

    if (item.namespace === 'scheduled' && item.key === 'items') {
      if (!isValidScheduledState(value)) continue

      const localUpdatedAt = Number(localStorage.getItem(SCHEDULED_META_KEY) ?? '0')
      if (item.updated_at_ms <= localUpdatedAt) continue // LWW: local vence

      setUserPreference(USER_PREFERENCE_KEYS.scheduledState, value)
      localStorage.setItem(SCHEDULED_META_KEY, String(item.updated_at_ms))
      applied = true
      continue
    }

    if (item.namespace === 'prefs' && item.key === 'values') {
      if (typeof value !== 'object' || value === null) continue

      const localUpdatedAt = Number(localStorage.getItem(PREFS_META_KEY) ?? '0')
      if (item.updated_at_ms <= localUpdatedAt) continue // LWW: local vence

      let prefApplied = false
      for (const [key, prefValue] of Object.entries(value as Record<string, unknown>)) {
        if (!SYNCABLE_PREF_KEYS.has(key)) continue // whitelist: fora nunca viaja
        if (key === USER_PREFERENCE_KEYS.projectionSettings) {
          if (!prefValue || typeof prefValue !== 'object' || Array.isArray(prefValue)) continue
          const local = getUserPreference<Record<string, unknown>>(key, {}) ?? {}
          const next = { ...local, ...syncablePreferenceValue(key, prefValue) as Record<string, unknown> }
          for (const field of DEVICE_PROJECTION_KEYS) next[field] = local[field] ?? DEFAULT_PROJECTION_SETTINGS[field]
          setUserPreference(key, next)
        } else setUserPreference(key, prefValue)
        prefApplied = true
      }
      if (prefApplied) {
        localStorage.setItem(PREFS_META_KEY, String(item.updated_at_ms))
        applied = true
      }
      continue
    }

    // namespace desconhecida → ignorada sem quebrar
  }

  return applied
}

/** Registra o instante do push local (base do LWW no próximo pull). Prefix = key de liturgia enviada. */
export function markLocalLiturgyPushed(atMs: number = Date.now(), prefix?: string): void {
  localStorage.setItem(liturgyMetaKey(prefix), String(atMs))
}

/** Registra o instante do push local das preferências (LWW da namespace prefs). */
export function markLocalPrefsPushed(atMs: number = Date.now()): void {
  localStorage.setItem(PREFS_META_KEY, String(atMs))
}

/** Registra o instante do push local dos agendados (LWW da namespace scheduled). */
export function markLocalScheduledPushed(atMs: number = Date.now()): void {
  localStorage.setItem(SCHEDULED_META_KEY, String(atMs))
}

/** Lê o estado atual da liturgia como operator_state item (uso no flush). */
export function currentLiturgyOperatorItem(): Omit<OperatorStateItem, 'client_uuid'> | null {
  const state = getUserPreference<unknown>(activeLiturgyStateKey(), null)
  if (!isValidLiturgyState(state)) return null
  return {
    namespace: 'liturgy',
    key: activeLiturgySyncKey(),
    value_json: JSON.stringify(state),
    updated_at_ms: Date.now(),
    deleted_at: null,
  }
}

/** Lê os agendados atuais como operator_state item (uso no flush). */
export function currentScheduledOperatorItem(): Omit<OperatorStateItem, 'client_uuid'> | null {
  const state = getUserPreference<unknown>(USER_PREFERENCE_KEYS.scheduledState, null)
  if (!isValidScheduledState(state)) return null
  return {
    namespace: 'scheduled',
    key: 'items',
    value_json: JSON.stringify(state),
    updated_at_ms: Date.now(),
    deleted_at: null,
  }
}

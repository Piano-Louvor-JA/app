/**
 * Atalhos de módulos/recursos (Ctrl + letra/número).
 * Persistidos em user_data; defaults por id. Conflito = mesma tecla em outro id.
 */
import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'
import {
  getUserPreference,
  setUserPreference,
} from '@shared/services/user-preferences'

/** Ids conhecidos — novos prints entram aqui com default. */
export type ModuleShortcutId =
  | 'nav.home'
  | 'nav.albums'
  | 'nav.albumsLetter'
  | 'nav.community'
  | 'nav.liturgy'
  | 'nav.bible'
  | 'nav.bibleLetter'
  | 'nav.utilities'
  | 'nav.settings'
  | 'albums.youtube'
  | 'albums.fundosMusicais'
  | 'albums.playlists'
  | 'utilities.clock'
  | 'utilities.timer'
  | 'utilities.countdown'
  | 'utilities.random'
  | 'utilities.sabbathSchool'
  | 'utilities.announcements'
  | 'settings.transmission'
  | 'settings.remote'
  | 'settings.palco'
  // Comunidade (editor de letras, /media/editor): ações da própria view.
  | 'community.newStanza'
  | 'community.showLyric'
  // Liturgia: só valem com a tela montada.
  | 'liturgy.togglePanel'
  | 'liturgy.newCategory'

export type ModuleShortcutBinding = {
  /** Letra A–Z ou dígito 0–9 (sempre upper). */
  key: string
}

export const MODULE_SHORTCUT_DEFAULTS: Record<ModuleShortcutId, ModuleShortcutBinding> =
  {
    // Rodapé: Central de Mídia (2 e M) e Bíblia (5 e B).
    'nav.home': { key: '1' },
    'nav.albums': { key: '2' },
    'nav.albumsLetter': { key: 'M' },
    'nav.community': { key: '3' },
    'nav.liturgy': { key: '4' },
    'nav.bible': { key: '5' },
    'nav.bibleLetter': { key: 'B' },
    'nav.utilities': { key: '6' },
    'nav.settings': { key: '7' },
    'albums.youtube': { key: 'Y' },
    'albums.fundosMusicais': { key: 'F' },
    'albums.playlists': { key: 'P' },
    // Relógio/Timer liberaram R e T para Conexões remotas (print).
    'utilities.clock': { key: 'H' },
    'utilities.timer': { key: 'C' },
    'utilities.countdown': { key: 'D' },
    'utilities.random': { key: 'S' },
    'utilities.sabbathSchool': { key: 'E' },
    'utilities.announcements': { key: 'A' },
    'settings.transmission': { key: 'T' },
    'settings.remote': { key: 'R' },
    'settings.palco': { key: 'O' },
    // Comunidade: N (Nova estrofe) e L (Letra) — livres no mapa v2.0.0.
    'community.newStanza': { key: 'N' },
    'community.showLyric': { key: 'L' },
    'liturgy.togglePanel': { key: 'J' },
    'liturgy.newCategory': { key: 'N' },
  }

/** Agrupamento do mapa de atalhos (modal do dock). */
export type ModuleShortcutGroupId =
  | 'nav'
  | 'albums'
  | 'timers'
  | 'utilities'
  | 'connections'
  | 'community'
  | 'liturgy'

export const MODULE_SHORTCUT_GROUPS: ReadonlyArray<{
  id: ModuleShortcutGroupId
  labelKey: string
  /** Rodapé: faixa larga com lista em 2 colunas; demais grupos ficam abaixo. */
  wide?: boolean
  ids: ReadonlyArray<ModuleShortcutId>
}> = [
  {
    id: 'nav',
    labelKey: 'shortcuts.groups.nav',
    wide: true,
    ids: [
      'nav.home',
      'nav.albums',
      'nav.albumsLetter',
      'nav.community',
      'nav.liturgy',
      'nav.bible',
      'nav.bibleLetter',
      'nav.utilities',
      'nav.settings',
    ],
  },
  {
    id: 'albums',
    labelKey: 'shortcuts.groups.albums',
    ids: ['albums.youtube', 'albums.fundosMusicais', 'albums.playlists'],
  },
  {
    id: 'timers',
    labelKey: 'shortcuts.groups.timers',
    ids: ['utilities.clock', 'utilities.timer', 'utilities.countdown'],
  },
  {
    id: 'utilities',
    labelKey: 'shortcuts.groups.utilities',
    ids: [
      'utilities.random',
      'utilities.sabbathSchool',
      'utilities.announcements',
    ],
  },
  {
    id: 'connections',
    labelKey: 'shortcuts.groups.connections',
    ids: ['settings.transmission', 'settings.remote', 'settings.palco'],
  },
  {
    id: 'community',
    labelKey: 'shortcuts.groups.community',
    ids: ['community.newStanza', 'community.showLyric'],
  },
  {
    id: 'liturgy',
    labelKey: 'shortcuts.groups.liturgy',
    ids: ['liturgy.togglePanel', 'liturgy.newCategory'],
  },
]

/** Ids de atalho por item do rodapé (Bíblia = 5 e B). */
export const DOCK_SHORTCUT_IDS: Record<string, ReadonlyArray<ModuleShortcutId>> = {
  home: ['nav.home'],
  albums: ['nav.albums', 'nav.albumsLetter'],
  community: ['nav.community'],
  liturgy: ['nav.liturgy'],
  bible: ['nav.bible', 'nav.bibleLetter'],
  utilities: ['nav.utilities'],
  settings: ['nav.settings'],
}

const ALL_IDS = Object.keys(MODULE_SHORTCUT_DEFAULTS) as ModuleShortcutId[]

export function normalizeShortcutKey(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  // KeyboardEvent.key: "a"/"A", "1", às vezes "KeyY" não — só key curto.
  if (/^[a-zA-Z]$/.test(trimmed)) return trimmed.toUpperCase()
  if (/^[0-9]$/.test(trimmed)) return trimmed
  return null
}

export function formatCtrlShortcut(key: string): string {
  return `Ctrl+${key}`
}

/** Preferência: esconder bolinhas fora do mapa de atalhos. */
export function getHideShortcutBadges(): boolean {
  try {
    return (
      getUserPreference<boolean>(
        USER_PREFERENCE_KEYS.moduleShortcutsHideBadges,
        false,
      ) === true
    )
  } catch {
    return false
  }
}

export function setHideShortcutBadges(hidden: boolean): boolean {
  const next = hidden === true
  setUserPreference(USER_PREFERENCE_KEYS.moduleShortcutsHideBadges, next)
  return next
}

/** Preferência: atalhos ligados. Padrão ligado; quem não gosta desliga no mapa. */
export function getShortcutsEnabled(): boolean {
  try {
    return (
      getUserPreference<boolean>(USER_PREFERENCE_KEYS.moduleShortcutsEnabled, true) !== false
    )
  } catch {
    return true
  }
}

export function setShortcutsEnabled(enabled: boolean): boolean {
  const next = enabled !== false
  setUserPreference(USER_PREFERENCE_KEYS.moduleShortcutsEnabled, next)
  return next
}

function isBinding(value: unknown): value is ModuleShortcutBinding {
  if (!value || typeof value !== 'object') return false
  const key = (value as ModuleShortcutBinding).key
  return typeof key === 'string' && normalizeShortcutKey(key) != null
}

export function loadModuleShortcuts(): Record<ModuleShortcutId, ModuleShortcutBinding> {
  // Storage bloqueado (getItem lançando, ex.: modo privado restrito) NÃO pode
  // quebrar o mount da view — cai nos defaults silenciosamente.
  let stored: Partial<Record<string, unknown>> = {}
  try {
    stored =
      getUserPreference<Partial<Record<string, unknown>>>(
        USER_PREFERENCE_KEYS.moduleShortcuts,
        {},
      ) ?? {}
  } catch {
    return { ...MODULE_SHORTCUT_DEFAULTS }
  }
  const result = { ...MODULE_SHORTCUT_DEFAULTS }
  if (!stored || typeof stored !== 'object') return result

  for (const id of ALL_IDS) {
    const entry = stored[id]
    if (!isBinding(entry)) continue
    const key = normalizeShortcutKey(entry.key)
    if (!key) continue
    result[id] = { key }
  }
  return result
}

export function getModuleShortcut(id: ModuleShortcutId): ModuleShortcutBinding {
  return loadModuleShortcuts()[id]
}

/** Telas que nunca estão montadas juntas: podem repetir tecla entre si. */
function screenOf(id: ModuleShortcutId): string | null {
  const scope = id.split('.')[0]!
  return scope === 'community' || scope === 'liturgy' ? scope : null
}

function canShareKey(a: ModuleShortcutId, b: ModuleShortcutId): boolean {
  const first = screenOf(a)
  const second = screenOf(b)
  return first !== null && second !== null && first !== second
}

/** Quem já usa esta tecla (exceto `exceptId`). */
export function findShortcutConflict(
  key: string,
  exceptId?: ModuleShortcutId,
  map: Record<ModuleShortcutId, ModuleShortcutBinding> = loadModuleShortcuts(),
): ModuleShortcutId | null {
  const normalized = normalizeShortcutKey(key)
  if (!normalized) return null
  for (const id of ALL_IDS) {
    if (id === exceptId) continue
    if (exceptId && canShareKey(id, exceptId)) continue
    if (map[id].key === normalized) return id
  }
  return null
}

export type SetShortcutResult =
  | { ok: true; binding: ModuleShortcutBinding }
  | { ok: false; reason: 'invalid' | 'conflict'; conflictId?: ModuleShortcutId }

export function setModuleShortcut(
  id: ModuleShortcutId,
  rawKey: string,
): SetShortcutResult {
  const key = normalizeShortcutKey(rawKey)
  if (!key) return { ok: false, reason: 'invalid' }

  const current = loadModuleShortcuts()
  const conflictId = findShortcutConflict(key, id, current)
  if (conflictId) return { ok: false, reason: 'conflict', conflictId }

  const next = { ...current, [id]: { key } }
  setUserPreference(USER_PREFERENCE_KEYS.moduleShortcuts, next)
  return { ok: true, binding: { key } }
}

export function resetModuleShortcut(id: ModuleShortcutId): ModuleShortcutBinding {
  const current = loadModuleShortcuts()
  const binding = MODULE_SHORTCUT_DEFAULTS[id]
  const conflictId = findShortcutConflict(binding.key, id, current)
  if (conflictId) {
    // Default ocupado: não grava; caller alerta.
    return current[id]
  }
  const next = { ...current, [id]: { ...binding } }
  setUserPreference(USER_PREFERENCE_KEYS.moduleShortcuts, next)
  return binding
}

/**
 * Ctrl+letra/número (sem Alt/Meta). Ignora se estiver digitando.
 */
export function matchCtrlShortcut(
  event: KeyboardEvent,
  map: Record<ModuleShortcutId, ModuleShortcutBinding> = loadModuleShortcuts(),
  isActive: (id: ModuleShortcutId) => boolean = () => true,
): ModuleShortcutId | null {
  if (!event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return null
  const key = normalizeShortcutKey(event.key)
  if (!key) return null
  for (const id of ALL_IDS) {
    if (map[id].key === key && isActive(id)) return id
  }
  return null
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag !== 'INPUT') return false
  const type = ((target as HTMLInputElement).type || 'text').toLowerCase()
  return ![
    'button',
    'checkbox',
    'radio',
    'range',
    'file',
    'reset',
    'submit',
    'color',
    'hidden',
  ].includes(type)
}

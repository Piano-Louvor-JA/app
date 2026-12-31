import {
  DEFAULT_RANDOM_RUNTIME,
  type RandomDrawMode,
  type RandomJoinInfo,
  type RandomRuntimeState,
} from '../types/random'

export type { RandomRuntimeState }

export const RANDOM_RUNTIME_CHANNEL = 'louvorja-random-runtime'
export const RANDOM_RUNTIME_STORAGE_KEY = 'louvorja-random-runtime-state'

function asString(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string')
}

function asMode(value: unknown): RandomDrawMode {
  return value === 'numbers' ? 'numbers' : 'names'
}

function asJoin(value: unknown): RandomJoinInfo | null {
  if (!value || typeof value !== 'object') return null
  const source = value as Record<string, unknown>
  const url = asString(source.url, '')
  if (!/^https?:\/\//i.test(url)) return null
  return {
    url,
    title: asString(source.title, ''),
    count: typeof source.count === 'number' ? source.count : 0,
  }
}

export function normalizeRandomRuntime(raw: unknown): RandomRuntimeState {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_RANDOM_RUNTIME, drawn: [] }
  }

  const source = raw as Record<string, unknown>

  return {
    currentDisplay: asString(source.currentDisplay, ''),
    isDrawing: source.isDrawing === true,
    projecting: source.projecting === true,
    drawn: asStringArray(source.drawn),
    mode: asMode(source.mode),
    join: asJoin(source.join),
  }
}

export function readRandomRuntimeFromStorage(): RandomRuntimeState {
  try {
    const raw = localStorage.getItem(RANDOM_RUNTIME_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_RANDOM_RUNTIME }
    return normalizeRandomRuntime(JSON.parse(raw) as unknown)
  } catch {
    return { ...DEFAULT_RANDOM_RUNTIME }
  }
}

export function writeRandomRuntimeToStorage(state: RandomRuntimeState): void {
  try {
    localStorage.setItem(RANDOM_RUNTIME_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // localStorage pode falhar em contextos restritos
  }
}

export function publishRandomRuntime(state: RandomRuntimeState): void {
  writeRandomRuntimeToStorage(state)

  try {
    const channel = new BroadcastChannel(RANDOM_RUNTIME_CHANNEL)
    channel.postMessage(state)
    channel.close()
  } catch {
    // BroadcastChannel pode não existir em ambientes antigos
  }
}

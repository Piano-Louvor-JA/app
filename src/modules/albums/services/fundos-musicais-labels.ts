import { getDesktopBridge } from '@shared/services/desktop-bridge'
import { FUNDOS_MUSICAIS_DEFAULTS } from './fundos-musicais-manifest'

const RECORD = 'fundos-musicais-labels'

export type FundosMusicaisLabels = Record<string, string>

/** Nome legível a partir do arquivo (sem renomear o arquivo). */
export function defaultLabelFromFileName(fileName: string): string {
  const base = String(fileName || '').replace(/\.mp3$/i, '')
  const withoutId = base.replace(/[_-][\w-]{11}$/, '')
  const spaced = withoutId.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!spaced) return base || fileName
  return spaced.replace(/\b\w/g, (ch) => ch.toUpperCase())
}

export function systemDefaultTitle(fileName: string): string | null {
  return FUNDOS_MUSICAIS_DEFAULTS.find((item) => item.fileName === fileName)?.title ?? null
}

export function resolveFundoLabel(fileName: string, labels: FundosMusicaisLabels): string {
  const custom = labels[fileName]?.trim()
  if (custom) return custom
  return systemDefaultTitle(fileName) ?? defaultLabelFromFileName(fileName)
}

export async function loadFundosLabels(): Promise<FundosMusicaisLabels> {
  const bridge = getDesktopBridge()
  const data = await bridge?.workspace?.getRecord<{ labels?: FundosMusicaisLabels }>(RECORD)
  if (!data?.labels || typeof data.labels !== 'object') return {}
  const out: FundosMusicaisLabels = {}
  for (const [key, value] of Object.entries(data.labels)) {
    if (typeof key === 'string' && typeof value === 'string' && value.trim()) {
      out[key] = value.trim()
    }
  }
  return out
}

export async function saveFundoLabel(fileName: string, label: string): Promise<FundosMusicaisLabels> {
  const bridge = getDesktopBridge()
  const current = await loadFundosLabels()
  const next = { ...current }
  const clean = label.trim()
  if (!clean) delete next[fileName]
  else next[fileName] = clean.slice(0, 120)
  await bridge?.workspace?.saveRecord(RECORD, { labels: next })
  return next
}

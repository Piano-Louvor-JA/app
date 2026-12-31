import { getDesktopBridge } from '@shared/services/desktop-bridge'

import type { FundoEntry, FundoScope } from '../stores/useFundosMusicaisPlayerStore'
import { loadFundosLabels, resolveFundoLabel } from './fundos-musicais-labels'
import { FUNDOS_MUSICAIS_DEFAULTS } from './fundos-musicais-manifest'

const ORDER_RECORD = 'fundos-musicais-order'

export type FundoOption = FundoEntry & {
  /** `system:<arquivo>` ou `user:<arquivo>`: o que o item da liturgia guarda. */
  key: string
  /** Fundo do sistema ainda não baixado: aparece, mas não toca. */
  downloaded: boolean
}

function applyOrder(fileNames: string[], order: unknown): string[] {
  const saved = Array.isArray(order) ? order : []
  const ordered = saved.filter((name): name is string => fileNames.includes(name))
  return [...ordered, ...fileNames.filter((name) => !ordered.includes(name))]
}

/** Fundos musicais com os nomes e a ordem da tela "Fundos Musicais". */
export async function listFundoOptions(): Promise<FundoOption[]> {
  const bridge = getDesktopBridge()
  const files = await bridge?.fundosMusicais?.list()
  if (!files?.ok) return []
  const [labels, order] = await Promise.all([
    loadFundosLabels(),
    bridge?.workspace?.getRecord<{ systemOrder?: unknown; userOrder?: unknown }>(ORDER_RECORD),
  ])
  const downloaded = new Set((files.systemFiles ?? []).map((file) => file.fileName))
  const toOption = (scope: FundoScope, fileName: string): FundoOption => ({
    key: `${scope}:${fileName}`,
    scope,
    fileName,
    title: resolveFundoLabel(fileName, labels),
    downloaded: scope === 'user' || downloaded.has(fileName),
  })
  return [
    ...applyOrder(FUNDOS_MUSICAIS_DEFAULTS.map((item) => item.fileName), order?.systemOrder).map((name) =>
      toOption('system', name),
    ),
    ...applyOrder((files.userFiles ?? []).map((file) => file.fileName), order?.userOrder).map((name) =>
      toOption('user', name),
    ),
  ]
}

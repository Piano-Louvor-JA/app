import { BROWSER_STORAGE_KEYS } from '@shared/constants/storage-keys'
import { defaultDatabaseBase, defaultFilesBase } from './api-env'
import { getBrowserItem, setBrowserItem } from '@shared/services/browser-storage'
import { getDesktopBridge, isDesktopApp } from '@shared/services/desktop-bridge'
import { cacheGet, cacheSet, purgeLegacySessionCache } from './workspace-cache'

/**
 * Versão do cache de catálogo. Bump força rebuild limpo no próximo boot:
 * o IndexedDB é por origin e nunca expira, então catálogo/letra velhos
 * ficavam para sempre (caso Ezequias: "Somos a Igreja" sem letra).
 * Cache antigo (`db:<arq>`) é órfão e é purgado pelo legado.
 */
export const CATALOG_CACHE_VERSION = 'v2'

function sessionCacheKey(filename: string): string {
  return `${BROWSER_STORAGE_KEYS.catalogSessionPrefix}${CATALOG_CACHE_VERSION}:${filename}`
}

/**
 * Migração one-shot (perf S1): o cache de catálogo vivia em sessionStorage
 * (~2,9MB por janela, duplicado main+popup; 281MB de LevelDB no userData).
 * Agora vive em IndexedDB (por origin). Limpa o legado no boot.
 */
let legacyPurged = false
async function purgeLegacyOnce(): Promise<void> {
  if (legacyPurged) return
  legacyPurged = true
  try {
    await purgeLegacySessionCache(BROWSER_STORAGE_KEYS.catalogSessionPrefix)
  } catch {
    // cache descartável — falha de limpeza não bloqueia o app
  }
}

/** Uso exclusivo em testes: rearma a migração one-shot. */
export function __resetLegacyPurgeForTests(): void {
  legacyPurged = false
}

export async function readCatalogRecord<T = unknown>(filename: string): Promise<T | null> {
  const key = sessionCacheKey(filename)
  const cached = await cacheGet<T>(key)
  if (cached != null) {
    void purgeLegacyOnce()
    return cached
  }

  const bridge = getDesktopBridge()
  if (!bridge) {
    void purgeLegacyOnce()
    return null
  }

  const data = await bridge.workspace.getRecord<T>(filename)
  if (data != null) {
    await cacheSet(key, data)
  }
  void purgeLegacyOnce()
  return data
}

export async function writeCatalogRecord(filename: string, data: unknown): Promise<boolean> {
  const bridge = getDesktopBridge()
  if (!bridge) return false

  const saved = await bridge.workspace.saveRecord(filename, data)
  if (saved) {
    await cacheSet(sessionCacheKey(filename), data)
  }
  return saved
}

export async function clearWorkspace(
  options?: { preserveMedia?: boolean },
): Promise<boolean> {
  const bridge = getDesktopBridge()
  if (!bridge) return false
  return bridge.workspace.clear(options)
}

export function resolveMediaUrl(relativePath: string): string {
  const cleanPath = relativePath.startsWith('/') ? relativePath.slice(1) : relativePath

  if (isDesktopApp()) {
    return `local://media/${cleanPath}`
  }

  const base =
    import.meta.env.VITE_URL_FILES ?? defaultFilesBase()
  return `${base}/${cleanPath}`
}

export function resolveDatabaseUrl(relativePath: string): string {
  // Default da nossa API — .env é gitignored e o CI não injeta VITE_*:
  // sem default aqui a build de release fica sem catálogo (hotfix 14/09).
  const base =
    import.meta.env.VITE_URL_DATABASE ?? defaultDatabaseBase()
  const normalizedBase = base.endsWith('/') ? base.slice(0, -1) : base
  const path = relativePath.startsWith('/') ? relativePath : `/${relativePath}`
  return `${normalizedBase}${path}`
}

/**
 * SPEC piano-bundle-sync v1.2.0 ADR-11: quem publica `/db/*` (manifest +
 * ZIPs) é o UPSTREAM, não a nossa API. Origem própria `VITE_URL_BUNDLES`,
 * nunca derivada de `VITE_URL_DATABASE`. Default público documentado
 * (https://api.louvorja.com.br); env ausente/vazia => default.
 */
const DEFAULT_BUNDLES_BASE = 'https://api.louvorja.com.br'

export function defaultBundlesBase(): string {
  return DEFAULT_BUNDLES_BASE
}

export function resolveBundlesUrl(relativePath: string): string {
  const raw = import.meta.env.VITE_URL_BUNDLES
  const base = typeof raw === 'string' && raw.trim() !== '' ? raw : DEFAULT_BUNDLES_BASE
  const normalizedBase = base.endsWith('/') ? base.slice(0, -1) : base
  const path = relativePath.startsWith('/') ? relativePath : `/${relativePath}`
  return `${normalizedBase}${path}`
}

/**
 * SPEC piano-bundle-sync v1.2.0 ADR-09: estado de sync por artifact
 * (`catalog` | `bible`), persistido no workspace via bridge.
 * schema 2 = contrato entry-wise real (manifest array; digest condicional).
 */
export type BundleSyncArtifact = 'catalog' | 'bible'

export type BundleSyncState = {
  manifestDigest: string
  checkedAtEpochMs: number
  appliedAtEpochMs: number
  schema: 2
}

const BUNDLE_STATE_KEY = 'bundleSync.state.v2'

type BundleStateFile = Partial<Record<BundleSyncArtifact, BundleSyncState>>

export async function readBundleSyncState(
  artifact: BundleSyncArtifact,
): Promise<BundleSyncState | null> {
  const file = await readCatalogRecord<BundleStateFile>(BUNDLE_STATE_KEY)
  return file?.[artifact] ?? null
}

export async function writeBundleSyncState(
  artifact: BundleSyncArtifact,
  state: BundleSyncState | null,
): Promise<void> {
  const file =
    (await readCatalogRecord<BundleStateFile>(BUNDLE_STATE_KEY)) ?? {}
  if (state == null) {
    delete file[artifact]
  } else {
    file[artifact] = state
  }
  await writeCatalogRecord(BUNDLE_STATE_KEY, file)
}

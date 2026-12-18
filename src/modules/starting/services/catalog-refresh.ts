import { WORKSPACE_RECORD_KEYS } from '@shared/constants/storage-keys'
import {
  readCatalogRecord,
  writeCatalogRecord,
} from '@shared/services/workspace-api'
import { fetchRemoteCatalogJson } from '@shared/services/remote-catalog'
import { getCurrentApiPrefix } from '@modules/sync/services/library-catalog'
import {
  downloadQueueSnapshot,
  enqueueDownload,
  subscribeDownloadQueue,
} from '@modules/sync/services/download-queue-service'

import type { CatalogCategory } from '@modules/sync/types/library'

/**
 * SPEC app#es-catalog-stale — revalidação do catálogo pós-warm-boot.
 *
 * O bootstrap grava `${lang}_categories` uma única vez; se ele rodou num
 * momento em que a API devolveu catálogo vazio, o cache fica vazio PARA
 * SEMPRE (leituras são cache-only). Este serviço revalida em background:
 * fetch quando TTL 24h vence OU cache tem 0 albums, com write-guard
 * conservador (nunca substitui cache bom por payload menor/vazio).
 *
 * Contrato #337: nunca roda no first boot; nunca toca bootstrapComplete,
 * Media/ ou downloaded_albums. Escopo do write: `${lang}_categories` +
 * `${lang}_musics` (SPEC piano-catalog-refresh-musics) + marcadores
 * catalog_refresh_checked_at / catalog_musics_refresh_checked_at.
 */

const TTL_MS = 24 * 3600_000
const QUEUE_ID = 'catalog:bg-refresh'

type RefreshMarker = {
  at: number
  lang: string
}

function totalAlbums(categories: unknown): number {
  if (!Array.isArray(categories)) return 0
  return categories.reduce<number>(
    (sum, category) =>
      sum + ((category as CatalogCategory)?.albums?.length ?? 0),
    0,
  )
}

/**
 * Revalida o catálogo do idioma corrente: `${lang}_categories` E
 * `${lang}_musics`, com ciclos independentes (marker próprio cada).
 * Sem UI, sem throw — erros são logados e o marcador só avança após
 * tentativa online com payload válido.
 */
export async function refreshCatalogIfStale(): Promise<void> {
  const lang = getCurrentApiPrefix()

  // Offline: nenhum dos ciclos tenta rede — caches intactos.
  if (!navigator.onLine) return

  await refreshCategoriesIfStale(lang)
  await refreshMusicsIfStale(lang)
}

/**
 * Ciclo de `${lang}_categories` (SPEC app#es-catalog-stale). Sem cache
 * local, o bootstrap é dono do first write — este ciclo revalida quando
 * o cache existe mas está vazio OU o TTL venceu.
 */
async function refreshCategoriesIfStale(lang: string): Promise<void> {
  const categoriesKey = `${lang}_categories`

  const cached = await readCatalogRecord<CatalogCategory[]>(categoriesKey)
  const cachedTotal = totalAlbums(cached)

  const marker = await readCatalogRecord<RefreshMarker>(
    WORKSPACE_RECORD_KEYS.catalogRefreshCheckedAt,
  )
  // TTL vale por idioma: revalidar pt não adia a revalidação de es.
  const ttlFresh =
    marker != null &&
    marker.lang === lang &&
    typeof marker.at === 'number' &&
    Date.now() - marker.at < TTL_MS

  // Cache saudável + TTL fresco → nada a fazer neste ciclo.
  if (cachedTotal > 0 && ttlFresh) return
  // ponytail: cache 0 ignora TTL — cura a cada boot até sarar.

  try {
    const fetched = await fetchRemoteCatalogJson<CatalogCategory[]>(categoriesKey)
    const fetchedTotal = totalAlbums(fetched)

    // Write-guard: só grava payload válido que não encolhe o catálogo.
    if (Array.isArray(fetched) && fetchedTotal > 0 && fetchedTotal >= cachedTotal) {
      const ok = await writeCatalogRecord(categoriesKey, fetched)
      if (ok) {
        window.dispatchEvent(
          new CustomEvent('louvorja:catalog-refreshed', {
            detail: { lang, totalAlbums: fetchedTotal },
          }),
        )
      }
    }

    // Marcador avança só após tentativa online com payload válido.
    if (Array.isArray(fetched)) {
      await writeCatalogRecord(WORKSPACE_RECORD_KEYS.catalogRefreshCheckedAt, {
        at: Date.now(),
        lang,
      } satisfies RefreshMarker)
    }
  } catch (error) {
    // Rede fora/erro: sem marcador — retry no próximo boot.
    console.warn('[starting] refresh de catálogo (categories) falhou', error)
  }
}

/**
 * Ciclo de `${lang}_musics` (SPEC piano-catalog-refresh-musics).
 * Marker PRÓPRIO (catalog_musics_refresh_checked_at) — desacoplado do ciclo
 * de categories. Write-guard por contagem de rows; offline-first: cache
 * local preservado em qualquer falha. Sem cache local, o bootstrap é dono
 * do first write — não busca. O marker avança SOMENTE após um write
 * bem-sucedido (payload rejeitado ou write falho = retry no próximo boot).
 */
async function refreshMusicsIfStale(lang: string): Promise<void> {
  const musicsKey = `${lang}_musics`

  const cachedRows = await readCatalogRecord<unknown[]>(musicsKey)
  // A5/contrato: sem cache local, nada a revalidar aqui.
  if (cachedRows == null) return

  const marker = await readCatalogRecord<RefreshMarker>(
    WORKSPACE_RECORD_KEYS.catalogMusicsRefreshCheckedAt,
  )
  const ttlFresh =
    marker != null &&
    marker.lang === lang &&
    typeof marker.at === 'number' &&
    Date.now() - marker.at < TTL_MS

  const cachedCount = Array.isArray(cachedRows) ? cachedRows.length : 0
  if (cachedCount > 0 && ttlFresh) return

  try {
    const fetched = await fetchRemoteCatalogJson<unknown[]>(musicsKey)

    // Write-guard: só grava payload válido que não encolhe o índice.
    // A3 (rework QA t_81e6e080): o marker só avança após um write
    // BEM-SUCEDIDO — payload vazio/menor ou write falho deixam o marker
    // intacto para o próximo boot tentar de novo.
    if (Array.isArray(fetched) && fetched.length > 0 && fetched.length >= cachedCount) {
      const ok = await writeCatalogRecord(musicsKey, fetched)
      if (ok) {
        await writeCatalogRecord(WORKSPACE_RECORD_KEYS.catalogMusicsRefreshCheckedAt, {
          at: Date.now(),
          lang,
        } satisfies RefreshMarker)
        window.dispatchEvent(
          new CustomEvent('louvorja:catalog-refreshed', {
            detail: { lang, scope: 'musics', totalRows: fetched.length },
          }),
        )
      }
    }
  } catch (error) {
    console.warn('[starting] refresh de catálogo (musics) falhou', error)
  }
}

/**
 * Após o warm boot, revalida o catálogo em background via fila unificada
 * (item `bg` — mesmo precedente de covers:bg-sync #338). Não bloqueia UI.
 */
export async function startCatalogBackgroundRefresh(): Promise<void> {
  await new Promise<void>((resolve) => {
    enqueueDownload({
      id: QUEUE_ID,
      label: 'Catálogo',
      priority: 'bg',
      task: async () => {
        await refreshCatalogIfStale()
      },
    })
    // resolve quando o item sai da fila de pendentes
    const check = () => {
      const item = downloadQueueSnapshot().find((q) => q.id === QUEUE_ID)
      if (item && item.status !== 'pending' && item.status !== 'running') {
        unsub()
        resolve()
      }
    }
    const unsub = subscribeDownloadQueue(() => check())
    check()
  })
}

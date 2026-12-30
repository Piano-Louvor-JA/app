// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * SPEC piano-catalog-refresh-musics — revalidação de `${lang}_musics`.
 * TTL 24h com marker PRÓPRIO (catalog_musics_refresh_checked_at), write-guard
 * por contagem de rows, offline-first, evento com scope 'musics'.
 * Não acopla os ciclos de categories e musics.
 */

const store = new Map<string, unknown>()

vi.mock('@shared/services/workspace-api', () => ({
  readCatalogRecord: vi.fn(async (key: string) => store.get(key) ?? null),
  writeCatalogRecord: vi.fn(async (key: string, value: unknown) => {
    store.set(key, value)
    return true
  }),
  clearWorkspace: vi.fn(async () => {}),
}))

vi.mock('@shared/services/desktop-bridge', () => ({
  getDesktopBridge: () => null,
}))

vi.mock('@modules/sync/services/library-catalog', () => ({
  getCurrentApiPrefix: () => 'es',
}))

const fetchRemoteCatalogJson = vi.fn()

vi.mock('@shared/services/remote-catalog', () => ({
  fetchRemoteCatalogJson: (...args: unknown[]) => fetchRemoteCatalogJson(...args),
}))

import { WORKSPACE_RECORD_KEYS } from '@shared/constants/storage-keys'
import { refreshCatalogIfStale } from '../catalog-refresh'

interface MusicRow {
  id_music: number
  name: string
  lyric: string
}

function musicsRows(count: number, lyric: string): MusicRow[] {
  return Array.from({ length: count }, (_, i) => ({
    id_music: 90000 + i,
    name: `Música ${i + 1}`,
    lyric,
  }))
}

const OLD = 'letra velha'
const NEW = 'letra nova'

function seedMusicsCache(rows: MusicRow[]): void {
  store.set('es_musics', rows)
}

function seedFreshMusicsMarker(): void {
  store.set(WORKSPACE_RECORD_KEYS.catalogMusicsRefreshCheckedAt, {
    at: Date.now() - 1 * 3600_000,
    lang: 'es',
  })
}

function seedStaleMusicsMarker(): void {
  store.set(WORKSPACE_RECORD_KEYS.catalogMusicsRefreshCheckedAt, {
    at: Date.now() - 25 * 3600_000,
    lang: 'es',
  })
}

function getMusicsMarker(): { at: number; lang: string } | undefined {
  return store.get(WORKSPACE_RECORD_KEYS.catalogMusicsRefreshCheckedAt) as
    | { at: number; lang: string }
    | undefined
}

beforeEach(() => {
  store.clear()
  fetchRemoteCatalogJson.mockReset()
  vi.clearAllMocks()
})

describe('refreshCatalogIfStale — SPEC piano-catalog-refresh-musics', () => {
  it('A1: musics stale → fetch, write com letra nova, marker próprio avança, evento scope musics', async () => {
    seedMusicsCache(musicsRows(3, OLD))
    seedStaleMusicsMarker()
    fetchRemoteCatalogJson.mockResolvedValue(musicsRows(3, NEW))
    const events: CustomEvent[] = []
    window.addEventListener('louvorja:catalog-refreshed', (e) =>
      events.push(e as CustomEvent),
    )

    await refreshCatalogIfStale()

    expect(fetchRemoteCatalogJson).toHaveBeenCalledWith('es_musics')
    const written = store.get('es_musics') as MusicRow[]
    expect(written).toHaveLength(3)
    expect(written.every((r) => r.lyric === NEW)).toBe(true)
    const marker = getMusicsMarker()
    expect(marker?.lang).toBe('es')
    expect(marker?.at).toBeGreaterThan(Date.now() - 60_000)
    const musicEvents = events.filter((e) => e.detail?.scope === 'musics')
    expect(musicEvents).toHaveLength(1)
    expect(musicEvents[0]!.detail).toMatchObject({ lang: 'es', totalRows: 3 })
  })

  it('A1: marker de musics AUSENTE mas cache presente → revalida (primeira rodada após deploy do fix)', async () => {
    seedMusicsCache(musicsRows(2, OLD))
    fetchRemoteCatalogJson.mockResolvedValue(musicsRows(2, NEW))

    await refreshCatalogIfStale()

    expect(fetchRemoteCatalogJson).toHaveBeenCalledWith('es_musics')
    expect((store.get('es_musics') as MusicRow[]).every((r) => r.lyric === NEW)).toBe(true)
  })

  it('A4: marker de musics fresco → zero fetch de musics', async () => {
    seedMusicsCache(musicsRows(3, OLD))
    seedFreshMusicsMarker()

    await refreshCatalogIfStale()

    expect(fetchRemoteCatalogJson).not.toHaveBeenCalledWith('es_musics')
    expect((store.get('es_musics') as MusicRow[]).every((r) => r.lyric === OLD)).toBe(true)
  })

  it('A4: marker de categories fresco NÃO segura a revalidação de musics (ciclos desacoplados)', async () => {
    seedMusicsCache(musicsRows(2, OLD))
    seedStaleMusicsMarker()
    // categories com cache saudável + TTL fresco: seu ciclo não roda
    store.set('es_categories', [
      { id_category: 12, name: 'CDs Oficiales/año', slug: 'aym', albums: [{ id_album: 1 }, { id_album: 2 }] },
    ])
    store.set(WORKSPACE_RECORD_KEYS.catalogRefreshCheckedAt, {
      at: Date.now() - 1 * 3600_000,
      lang: 'es',
    })
    fetchRemoteCatalogJson.mockImplementation(async (key: string) =>
      key === 'es_musics' ? musicsRows(2, NEW) : undefined,
    )

    await refreshCatalogIfStale()

    expect(fetchRemoteCatalogJson).toHaveBeenCalledTimes(1)
    expect(fetchRemoteCatalogJson).toHaveBeenCalledWith('es_musics')
  })

  it('A4: marker de musics fresco de OUTRO idioma não segura o idioma atual', async () => {
    seedMusicsCache(musicsRows(2, OLD))
    store.set(WORKSPACE_RECORD_KEYS.catalogMusicsRefreshCheckedAt, {
      at: Date.now() - 1 * 3600_000,
      lang: 'pt',
    })
    fetchRemoteCatalogJson.mockResolvedValue(musicsRows(2, NEW))

    await refreshCatalogIfStale()

    expect(fetchRemoteCatalogJson).toHaveBeenCalledWith('es_musics')
  })

  it('A2: fetch rejeita (rede fora) → cache preservado byte a byte, marker NÃO avança', async () => {
    const good = musicsRows(3, OLD)
    const staleMarker = { at: Date.now() - 25 * 3600_000, lang: 'es' }
    seedMusicsCache(good)
    store.set(WORKSPACE_RECORD_KEYS.catalogMusicsRefreshCheckedAt, staleMarker)
    fetchRemoteCatalogJson.mockRejectedValue(new Error('Failed to fetch'))

    await refreshCatalogIfStale()

    expect(store.get('es_musics')).toBe(good)
    expect(store.get(WORKSPACE_RECORD_KEYS.catalogMusicsRefreshCheckedAt)).toBe(staleMarker)
  })

  it('A2: offline (navigator.onLine=false) → nem tenta fetch de musics', async () => {
    seedMusicsCache(musicsRows(2, OLD))
    seedStaleMusicsMarker()
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    try {
      await refreshCatalogIfStale()
      expect(fetchRemoteCatalogJson).not.toHaveBeenCalled()
    } finally {
      onLine.mockRestore()
    }
  })

  it('A3: payload MENOR que cache → write-guard bloqueia gravação de musics', async () => {
    seedMusicsCache(musicsRows(5, OLD))
    seedStaleMusicsMarker()
    fetchRemoteCatalogJson.mockResolvedValue(musicsRows(2, NEW))

    await refreshCatalogIfStale()

    expect(store.get('es_musics') as MusicRow[]).toHaveLength(5)
    expect((store.get('es_musics') as MusicRow[]).every((r) => r.lyric === OLD)).toBe(true)
  })

  it('A3: payload vazio/inválido → cache preservado, sem write, sem evento', async () => {
    const good = musicsRows(3, OLD)
    seedMusicsCache(good)
    seedStaleMusicsMarker()
    fetchRemoteCatalogJson.mockResolvedValue([])
    const events: CustomEvent[] = []
    window.addEventListener('louvorja:catalog-refreshed', (e) =>
      events.push(e as CustomEvent),
    )

    await refreshCatalogIfStale()

    expect(store.get('es_musics')).toBe(good)
    expect(events.filter((e) => e.detail?.scope === 'musics')).toHaveLength(0)
  })

  it('A3 (rework): payload MENOR → cache preservado E marker NÃO avança (retry no próximo boot)', async () => {
    seedMusicsCache(musicsRows(5, OLD))
    const staleMarker = { at: Date.now() - 25 * 3600_000, lang: 'es' }
    store.set(WORKSPACE_RECORD_KEYS.catalogMusicsRefreshCheckedAt, staleMarker)
    fetchRemoteCatalogJson.mockResolvedValue(musicsRows(2, NEW))

    await refreshCatalogIfStale()

    expect(store.get('es_musics') as MusicRow[]).toHaveLength(5)
    expect((store.get('es_musics') as MusicRow[]).every((r) => r.lyric === OLD)).toBe(true)
    expect(store.get(WORKSPACE_RECORD_KEYS.catalogMusicsRefreshCheckedAt)).toBe(staleMarker)
  })

  it('A3 (rework): payload vazio/inválido → cache preservado, sem write, sem evento E marker NÃO avança', async () => {
    const good = musicsRows(3, OLD)
    seedMusicsCache(good)
    const staleMarker = { at: Date.now() - 25 * 3600_000, lang: 'es' }
    store.set(WORKSPACE_RECORD_KEYS.catalogMusicsRefreshCheckedAt, staleMarker)
    fetchRemoteCatalogJson.mockResolvedValue([])
    const events: CustomEvent[] = []
    window.addEventListener('louvorja:catalog-refreshed', (e) =>
      events.push(e as CustomEvent),
    )

    await refreshCatalogIfStale()

    expect(store.get('es_musics')).toBe(good)
    expect(events.filter((e) => e.detail?.scope === 'musics')).toHaveLength(0)
    expect(store.get(WORKSPACE_RECORD_KEYS.catalogMusicsRefreshCheckedAt)).toBe(staleMarker)
  })

  it('A3 (rework): payload válido mas write falha → sem evento E marker NÃO avança', async () => {
    seedMusicsCache(musicsRows(2, OLD))
    const staleMarker = { at: Date.now() - 25 * 3600_000, lang: 'es' }
    store.set(WORKSPACE_RECORD_KEYS.catalogMusicsRefreshCheckedAt, staleMarker)
    fetchRemoteCatalogJson.mockImplementation(async (key: string) =>
      key === 'es_musics' ? musicsRows(2, NEW) : undefined,
    )
    const { writeCatalogRecord } = await import('@shared/services/workspace-api')
    vi.mocked(writeCatalogRecord).mockImplementationOnce(async () => false)
    const events: CustomEvent[] = []
    window.addEventListener('louvorja:catalog-refreshed', (e) =>
      events.push(e as CustomEvent),
    )

    await refreshCatalogIfStale()

    expect(events.filter((e) => e.detail?.scope === 'musics')).toHaveLength(0)
    expect(store.get(WORKSPACE_RECORD_KEYS.catalogMusicsRefreshCheckedAt)).toBe(staleMarker)
  })

  it('A3 (rework): payload menor e marker AUSENTE → nada gravado, marker continua ausente', async () => {
    seedMusicsCache(musicsRows(4, OLD))
    fetchRemoteCatalogJson.mockResolvedValue([])

    await refreshCatalogIfStale()

    expect(store.get('es_musics') as MusicRow[]).toHaveLength(4)
    expect(store.has(WORKSPACE_RECORD_KEYS.catalogMusicsRefreshCheckedAt)).toBe(false)
  })

  it('A5/contrato: sem cache de musics → nada gravado, nada buscado (bootstrap dono do first write)', async () => {
    seedStaleMusicsMarker()

    await refreshCatalogIfStale()

    expect(fetchRemoteCatalogJson).not.toHaveBeenCalledWith('es_musics')
    expect(store.has('es_musics')).toBe(false)
  })
})

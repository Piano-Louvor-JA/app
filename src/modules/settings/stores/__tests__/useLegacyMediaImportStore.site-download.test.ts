// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@modules/sync/stores/useLocalLibraryStore', () => ({
  useLocalLibraryStore: () => ({
    reconcileFromLocalMedia: vi.fn().mockResolvedValue({ marked: 1 }),
  }),
}))

const originalLouvorja = window.louvorja

function setBridge(bridge: unknown) {
  Object.defineProperty(window, 'louvorja', {
    value: bridge,
    configurable: true,
    writable: true,
  })
}

describe('useLegacyMediaImportStore — download do site', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.restoreAllMocks()
  })

  afterEach(() => {
    setBridge(originalLouvorja)
  })

  it('consulta o site via main, baixa e importa o arquivo', async () => {
    const resolvePack = vi.fn().mockResolvedValue({
      available: true,
      url: 'https://drive.google.com/file/d/abc/view',
      downloadUrl: 'https://drive.google.com/uc?export=download&id=abc',
      fileName: 'LouvorJA-PIANO.tar.gz',
    })
    const downloadPack = vi.fn().mockResolvedValue({
      ok: true,
      path: '/tmp/LouvorJA-PIANO.tar.gz',
      reason: 'done',
    })
    const pickSaveFolder = vi.fn().mockResolvedValue('/tmp/midias')
    const analyze = vi.fn().mockResolvedValue({
      found: true,
      archive: true,
      missing: 1,
      present: 0,
      missingBytes: 10,
      totalBytes: 10,
      scanned: 0,
      counts: { covers: 0, music: 0, slides: 0 },
      configDir: '/tmp/LouvorJA-PIANO.tar.gz',
      lang: 'pt',
    })
    const importFn = vi.fn().mockResolvedValue({
      ok: true,
      imported: 2,
      skipped: 0,
      failed: 0,
      total: 2,
      reason: 'done',
    })
    const onDownloadProgress = vi.fn(() => () => {})
    const onImportProgress = vi.fn(() => () => {})

    setBridge({
      isElectron: true,
      platform: 'linux',
      legacyMedia: {
        analyze,
        import: importFn,
        pickSaveFolder,
        resolvePack,
        downloadPack,
        onDownloadProgress,
        onImportProgress,
      },
    })

    const { useLegacyMediaImportStore } = await import('../useLegacyMediaImportStore')
    const store = useLegacyMediaImportStore()
    await store.runSiteDownloadImport()

    expect(resolvePack).toHaveBeenCalled()
    expect(pickSaveFolder).toHaveBeenCalled()
    expect(downloadPack).toHaveBeenCalledWith({
      downloadUrl: 'https://drive.google.com/uc?export=download&id=abc',
      folder: '/tmp/midias',
      fileName: 'LouvorJA-PIANO.tar.gz',
    })
    expect(analyze).toHaveBeenCalledWith('/tmp/LouvorJA-PIANO.tar.gz')
    expect(importFn).toHaveBeenCalledWith('/tmp/LouvorJA-PIANO.tar.gz')
    expect(store.phase).toBe('done')
  })

  it('site indisponível → erro sem pedir pasta', async () => {
    const pickSaveFolder = vi.fn()
    setBridge({
      isElectron: true,
      platform: 'linux',
      legacyMedia: {
        pickSaveFolder,
        resolvePack: vi.fn().mockResolvedValue({ available: false, downloadUrl: '' }),
        downloadPack: vi.fn(),
        onDownloadProgress: vi.fn(() => () => {}),
        onImportProgress: vi.fn(() => () => {}),
        analyze: vi.fn(),
        import: vi.fn(),
      },
    })

    const { useLegacyMediaImportStore } = await import('../useLegacyMediaImportStore')
    const store = useLegacyMediaImportStore()
    await store.runSiteDownloadImport()

    expect(pickSaveFolder).not.toHaveBeenCalled()
    expect(store.phase).toBe('error')
    expect(store.errorKey).toBe('settings.general.legacyMediaSiteUnavailable')
  })

  it('cancelar pasta → volta a idle', async () => {
    setBridge({
      isElectron: true,
      platform: 'linux',
      legacyMedia: {
        pickSaveFolder: vi.fn().mockResolvedValue(null),
        resolvePack: vi.fn().mockResolvedValue({
          available: true,
          url: 'https://x',
          downloadUrl: 'https://x/d',
          fileName: 'a.tar.gz',
        }),
        downloadPack: vi.fn(),
        onDownloadProgress: vi.fn(() => () => {}),
        onImportProgress: vi.fn(() => () => {}),
        analyze: vi.fn(),
        import: vi.fn(),
      },
    })

    const { useLegacyMediaImportStore } = await import('../useLegacyMediaImportStore')
    const store = useLegacyMediaImportStore()
    await store.runSiteDownloadImport()
    expect(store.phase).toBe('idle')
  })
})

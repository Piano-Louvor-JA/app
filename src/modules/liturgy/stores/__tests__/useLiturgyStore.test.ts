import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultCategoryAppearance } from '../../services/liturgy-appearance'
import { createPinia, setActivePinia } from 'pinia'

// Mocks das dependências externas do store (bridge, services I/O)

// Mock do módulo de preferências (storage real quebra fora do Electron)
const prefsState: Record<string, unknown> = {}
vi.mock('../../services/liturgy-preferences', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/liturgy-preferences')>()
  return {
    ...actual,
    loadLiturgyState: vi.fn(() => actual.normalizeLiturgyState({})),
    saveLiturgyState: vi.fn((state: unknown) => { prefsState.liturgy = state }),
    // Fixture determinística: sem isso, o teste do clone depende do dia da
    // semana real (hydrate() seleciona hoje; domingo real exclui o weekday[0]
    // populado do cloneSources — flake só aos domingos, visto 2026-10-11).
    todayWeekday: vi.fn(() => 'friday' as const),
  }
})

vi.mock('@shared/services/desktop-bridge', () => ({
  getDesktopBridge: vi.fn(() => null),
}))
vi.mock('@shared/composables/useProjectionWindow', () => ({
  closeProjectionModule: vi.fn(),
}))
vi.mock('../../services/liturgy-actions', () => ({
  executeLiturgyItem: vi.fn(),
  openLiturgyMusicPlayer: vi.fn(),
  playLiturgyItemOnScreens: vi.fn(),
}))
vi.mock('../../services/liturgy-catalog', () => ({
  filterLiturgyMusicOptions: vi.fn((opts: unknown[]) => opts),
  loadLiturgyBibleBooks: vi.fn(async () => []),
  loadLiturgyMusicOptions: vi.fn(async () => []),
}))
vi.mock('../../services/liturgy-web-runtime', () => ({
  clearLiturgyWebRuntime: vi.fn(),
}))

import { loadLiturgyMusicOptions } from '../../services/liturgy-catalog'
import { useLiturgyStore } from '../useLiturgyStore'
import { DEFAULT_LITURGY_ITEM_DRAFT, LITURGY_DAY_TAB_ORDER } from '../../types/liturgy'

describe('useLiturgyStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  describe('estado inicial', () => {
    it('weekdays contém os 7 dias da semana', () => {
      const store = useLiturgyStore()
      expect(Object.keys(store.weekdays)).toHaveLength(7)
    })

    it('selectedDay default = hoje (um dia válido da tab order)', () => {
      const store = useLiturgyStore()
      expect(LITURGY_DAY_TAB_ORDER).toContain(store.selectedDay)
    })

    it('selectedCustomIndex inicia em 0', () => {
      const store = useLiturgyStore()
      expect(store.selectedCustomIndex).toBe(0)
    })

    it('itemDialog inicia fechado', () => {
      const store = useLiturgyStore()
      expect(store.itemDialogOpen).toBe(false)
      expect(store.editingIndex).toBeNull()
    })

    it('itemDraft inicia com defaults', () => {
      const store = useLiturgyStore()
      expect(store.itemDraft).toEqual(DEFAULT_LITURGY_ITEM_DRAFT)
    })
  })

  describe('selectDay', () => {
    it('muda o dia selecionado', () => {
      const store = useLiturgyStore()
      const outro = LITURGY_DAY_TAB_ORDER.find((d: string) => d !== store.selectedDay)
      if (outro) {
        store.selectDay(outro)
        expect(store.selectedDay).toBe(outro)
      }
    })
  })

  describe('itemDialog', () => {
    it('openAddDialog abre dialog com draft default', () => {
      const store = useLiturgyStore()
      store.itemDraft = { ...DEFAULT_LITURGY_ITEM_DRAFT, title: 'velho' }
      store.openAddDialog()
      expect(store.itemDialogOpen).toBe(true)
      expect(store.editingIndex).toBeNull()
    })

    it('closeItemDialog fecha e reseta', () => {
      const store = useLiturgyStore()
      store.openAddDialog()
      store.closeItemDialog()
      expect(store.itemDialogOpen).toBe(false)
    })

    it('setItemDraft atualiza o draft', () => {
      const store = useLiturgyStore()
      const draft = { ...DEFAULT_LITURGY_ITEM_DRAFT, title: 'Hino 1' }
      store.setItemDraft(draft)
      expect(store.itemDraft.title).toBe('Hino 1')
    })
  })

  describe('busca de músicas', () => {
    it('busca de música recebe os álbuns desativados da Central (e acompanha a mudança)', async () => {
      const store = useLiturgyStore()
      const { useAlbumsStore } = await import('@modules/albums/stores/useAlbumsStore')
      const { filterLiturgyMusicOptions } = await import('../../services/liturgy-catalog')
      const filter = vi.mocked(filterLiturgyMusicOptions)
      useAlbumsStore().setAlbumDisabled('hymnal_1996', true)
      store.setMusicSearchQuery('santo')
      void store.filteredMusic
      expect([...(filter.mock.calls.at(-1)![3] as Set<string>)]).toEqual(['hymnal_1996'])
      useAlbumsStore().setAlbumDisabled('hymnal_1996', false)
      void store.filteredMusic
      expect([...(filter.mock.calls.at(-1)![3] as Set<string>)]).toEqual([])
      localStorage.clear()
    })

    it('setMusicSearchQuery atualiza query', () => {
      const store = useLiturgyStore()
      store.setMusicSearchQuery('hino')
      expect(store.musicSearchQuery).toBe('hino')
    })

    it('refreshMusicCatalog substitui o catálogo após importação .slja', async () => {
      const store = useLiturgyStore()
      vi.mocked(loadLiturgyMusicOptions).mockResolvedValueOnce([
        { id: -3, title: 'Missão Para Todos', album: 'Local' },
      ] as never)
      await store.refreshMusicCatalog()
      expect(store.musicList).toEqual([
        { id: -3, title: 'Missão Para Todos', album: 'Local' },
      ])
    })
  })

  describe('setItemType', () => {
    it('muda o type do draft', () => {
      const store = useLiturgyStore()
      const types = ['song', 'moment', 'prayer'] as const
      const valid = types.find((t) => t !== store.itemDraft.type)
      if (valid) {
        store.setItemType(valid)
        expect(store.itemDraft.type).toBe(valid)
      }
    })
  })

  describe('sessão start/end', () => {
    it('setSessionStartFromInput com HH:mm válido define currentStartTime', () => {
      const store = useLiturgyStore()
      store.setSessionStartFromInput('19:30')
      expect(store.currentStartTime).toBe('19:30')
    })

    it('setSessionStartFromInput inválido não muda', () => {
      const store = useLiturgyStore()
      store.setSessionStartFromInput('25:99')
      expect(store.currentStartTime).toBeNull()
    })

    it('clearSessionStart limpa', () => {
      const store = useLiturgyStore()
      store.setSessionStartFromInput('19:30')
      store.clearSessionStart()
      expect(store.currentStartTime).toBeNull()
    })

    it('setSessionEndFromInput + clearSessionEnd', () => {
      const store = useLiturgyStore()
      store.setSessionEndFromInput('21:00')
      expect(store.currentEndTime).toBe('21:00')
      store.clearSessionEnd()
      expect(store.currentEndTime).toBeNull()
    })
  })

  describe('toggleDeletionLock', () => {
    it('sem key selecionada não faz nada (não crasha)', () => {
      const store = useLiturgyStore()
      expect(() => store.toggleDeletionLock()).not.toThrow()
    })

    it('alterna deletionLocked com dia selecionado', () => {
      const store = useLiturgyStore()
      const before = store.deletionLocked
      store.toggleDeletionLock()
      expect(store.deletionLocked).toBe(!before)
    })
  })

  describe('custom liturgies e clone (branches finais)', () => {
    it('criar liturgia custom: dialog, nome, seleção e persist', async () => {
      const store = useLiturgyStore()
      await store.hydrate()
      store.openCustomDialog()
      expect(store.customDialogOpen).toBe(true)
      store.newCustomName = 'Culto Extra'
      store.createCustomLiturgy()
      expect(store.customDialogOpen).toBe(false)
      expect(store.selectedDay).toBe('custom')
      expect(store.customLiturgies.length).toBeGreaterThan(0)
      expect(store.currentCustomTitle).toBe('Culto Extra')
    })

    it('createCustomLiturgy com nome vazio: ignora', async () => {
      const store = useLiturgyStore()
      await store.hydrate()
      store.openCustomDialog()
      store.newCustomName = '   '
      store.createCustomLiturgy()
      expect(store.customLiturgies.length).toBe(0)
    })

    it('removeCustomLiturgy: remove e ajusta índice', async () => {
      const store = useLiturgyStore()
      await store.hydrate()
      store.openCustomDialog()
      store.newCustomName = 'A'
      store.createCustomLiturgy()
      store.openCustomDialog()
      store.newCustomName = 'B'
      store.createCustomLiturgy()
      expect(store.customLiturgies.length).toBe(2)
      store.removeCustomLiturgy(0)
      expect(store.customLiturgies.length).toBe(1)
      expect(store.customLiturgies[0].name).toBe('B')
    })

    it('currentItems/currentNotes/currentStartTime em custom', async () => {
      const store = useLiturgyStore()
      await store.hydrate()
      store.openCustomDialog()
      store.newCustomName = 'X'
      store.createCustomLiturgy()
      expect(store.currentItems).toEqual([])
      store.currentNotes = 'nota da liturgia custom'
      expect(store.currentNotes).toBe('nota da liturgia custom')
    })

    it('cloneSources: lista weekdays com itens e customs', async () => {
      const store = useLiturgyStore()
      await store.hydrate()
      const day = LITURGY_DAY_TAB_ORDER[0]
      // fixa selectedDay ≠ day populado: cloneSources exclui o dia selecionado
      // e selectedDay inicia em todayWeekday() (falhava todo domingo)
      store.selectDay(LITURGY_DAY_TAB_ORDER[1])
      store.weekdays[day] = [
        { id: 'i1', type: 'music', name: 'Hino', durationMs: 1, categoryId: null, filePath: '', filePaths: [], musicId: 1, url: '', accentColor: '#000', startTime: null, endTime: null, done: false },
      ] as never
      const sources = store.cloneSources
      expect(sources.length).toBeGreaterThan(0)
      expect(store.canCloneLiturgy).toBe(true)
    })

    it('openCloneDialog + confirmClone copia itens', async () => {
      const store = useLiturgyStore()
      await store.hydrate()
      const day = LITURGY_DAY_TAB_ORDER[0]
      store.selectDay(LITURGY_DAY_TAB_ORDER[1])
      store.weekdays[day] = [
        { id: 'i1', type: 'music', name: 'Hino', durationMs: 1, categoryId: null, filePath: '', filePaths: [], musicId: 1, url: '', accentColor: '#000', startTime: null, endTime: null, done: false },
      ] as never
      store.openCloneDialog()
      expect(store.cloneDialogOpen).toBe(true)
      expect(store.cloneSourceKey).not.toBe('')
      store.cloneLiturgyFromSelected()
      expect(store.currentItems.length).toBe(1)
      expect(store.cloneDialogOpen).toBe(false)
    })

    it('setItemPlayer: set e remove playerId (682-692)', async () => {
      const store = useLiturgyStore()
      await store.hydrate()
      store.currentItems = [
        { id: 'i1', type: 'audio', name: 'Áudio', durationMs: 1, categoryId: null, filePath: '/a.mp3', filePaths: [], musicId: null, url: '', accentColor: '#000', startTime: null, endTime: null, done: false },
      ] as never
      store.setItemPlayer(0, 'vlc')
      expect((store.currentItems[0] as any).playerId).toBe('vlc')
      store.setItemPlayer(0, 'default')
      expect((store.currentItems[0] as any).playerId).toBeUndefined()
    })

    it('setCategoryLook: aparência própria da categoria e herança; item comum ignora', async () => {
      const store = useLiturgyStore()
      await store.hydrate()
      store.currentItems = [
        { id: 'c1', type: 'category', name: 'Regência', durationMs: 0, categoryId: null, filePath: '', filePaths: [], musicId: null, url: '', accentColor: '#000', startTime: null, endTime: null, done: false },
        { id: 'i1', type: 'audio', name: 'Áudio', durationMs: 1, categoryId: 'c1', filePath: '/a.mp3', filePaths: [], musicId: null, url: '', accentColor: '#000', startTime: null, endTime: null, done: false },
      ] as never
      const look = { ...defaultCategoryAppearance(), background: '#1E3A5F', titleAlign: 'center' as const }
      store.setCategoryLook(0, { look, inherit: true })
      expect(store.currentItems[0]).toMatchObject({ categoryLook: { background: '#1e3a5f', titleAlign: 'center' }, inheritColor: true })
      store.setCategoryLook(0, { inherit: false })
      expect((store.currentItems[0] as any).inheritColor).toBeUndefined()
      expect((store.currentItems[0] as any).categoryLook.background).toBe('#1e3a5f')
      store.setCategoryLook(1, { inherit: true })
      expect((store.currentItems[1] as any).inheritColor).toBeUndefined()
      store.setCategoryLook(9, { inherit: true })
      expect(store.currentItems).toHaveLength(2)
    })

    it('setCategoryLook: logo da categoria; vazio/inválido remove; item comum ignora', async () => {
      const store = useLiturgyStore()
      await store.hydrate()
      store.currentItems = [
        { id: 'c1', type: 'category', name: 'Escola Sabatina', durationMs: 0, categoryId: null, filePath: '', filePaths: [], musicId: null, url: '', accentColor: '#000', startTime: null, endTime: null, done: false },
        { id: 'i1', type: 'audio', name: 'Áudio', durationMs: 1, categoryId: 'c1', filePath: '/a.mp3', filePaths: [], musicId: null, url: '', accentColor: '#000', startTime: null, endTime: null, done: false },
      ] as never
      store.setCategoryLook(0, { logo: 'escola-sabatina' })
      expect((store.currentItems[0] as any).categoryLogo).toBe('escola-sabatina')
      store.setCategoryLook(0, { inherit: true })
      expect((store.currentItems[0] as any).categoryLogo).toBe('escola-sabatina')
      store.setCategoryLook(0, { logo: '../x' })
      expect((store.currentItems[0] as any).categoryLogo).toBeUndefined()
      store.setCategoryLook(1, { logo: 'adra' })
      expect((store.currentItems[1] as any).categoryLogo).toBeUndefined()
    })

    it('setItemLook: cores próprias do item; vazio volta ao padrão; categoria ignora', async () => {
      const store = useLiturgyStore()
      await store.hydrate()
      store.currentItems = [
        { id: 'c1', type: 'category', name: 'Regência', durationMs: 0, categoryId: null, filePath: '', filePaths: [], musicId: null, url: '', accentColor: '#000', startTime: null, endTime: null, done: false },
        { id: 'i1', type: 'audio', name: 'Áudio', durationMs: 1, categoryId: 'c1', filePath: '/a.mp3', filePaths: [], musicId: null, url: '', accentColor: '#000', startTime: null, endTime: null, done: false },
      ] as never
      store.setItemLook(1, { background: '#4A1F24', titleColor: '' })
      expect((store.currentItems[1] as any).itemLook).toEqual({ background: '#4a1f24', titleColor: '' })
      store.setItemLook(1, { background: '', titleColor: '' })
      expect((store.currentItems[1] as any).itemLook).toBeUndefined()
      store.setItemLook(0, { background: '#4a1f24', titleColor: '' })
      expect((store.currentItems[0] as any).itemLook).toBeUndefined()
      store.setItemLook(9, { background: '#4a1f24', titleColor: '' })
      expect(store.currentItems).toHaveLength(2)
    })

    it('countdown: start exige endTime (171)', async () => {
      const store = useLiturgyStore()
      await store.hydrate()
      expect(store.canStartCountdown).toBe(false)
      store.currentEndTime = '23:59'
      expect(store.canStartCountdown).toBe(true)
      store.startCountdown()
      expect(store.countdownRunning).toBe(true)
      store.stopCountdown()
      expect(store.countdownRunning).toBe(false)
    })
  })
})

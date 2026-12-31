import {
  appendImportedLiturgy,
  buildLiturgyExport,
  hasLiturgyContent,
  replaceWithImportedLiturgy,
  type LiturgyExport,
} from '../services/liturgy-transfer'
import { defineStore } from 'pinia'
import { getCurrentApiPrefix } from '@modules/sync/services/api-prefix'
import { useScheduledStore } from './useScheduledStore'
import { computed, onScopeDispose, ref, watch } from 'vue'
import type { Router } from 'vue-router'

import { getDesktopBridge } from '@shared/services/desktop-bridge'
import { prepareLiturgyVideos } from '../services/video-prepare'

/** Motor PPTX global (Configurações → Player & Apresentação): auto|powerpoint|libreoffice. */
async function getPresentationEnginePref(): Promise<
  'auto' | 'powerpoint' | 'libreoffice'
> {
  try {
    const engine = await getDesktopBridge()?.presentation?.getEngine?.()
    if (engine === 'powerpoint' || engine === 'libreoffice') return engine
  } catch {
    // default
  }
  return 'auto'
}
import { closeProjectionModule } from '@shared/composables/useProjectionWindow'

import type { MediaPlaybackMode } from '@modules/media/types/media'

import {
  executeLiturgyItem,
  openLiturgyMusicPlayer,
  playLiturgyItemOnScreens,
} from '../services/liturgy-actions'
import {
  filterLiturgyMusicOptions,
  loadLiturgyBibleBooks,
  loadLiturgyMusicOptions,
} from '../services/liturgy-catalog'
import {
  buildLiturgyItemFromDraft,
  clampMomentDurationMs,
  cloneLiturgyItems,
  duplicateLiturgyItem,
  createLiturgyItemId,
  draftFromLiturgyItem,
  findCategoryInsertIndex,
  isLiturgyItemDraftValid,
  isLiturgyMediaPlayType,
  reconcileMusicItemTitles,
  reorderLiturgyItems,
} from '../services/liturgy-item-helpers'
import {
  loadLiturgyState,
  saveLiturgyState,
  todayWeekday,
} from '../services/liturgy-preferences'
import { clearLiturgyWebRuntime } from '../services/liturgy-web-runtime'
import { toggleAnnotationProjection, useAnnotationProjection } from '../services/annotation-projection'
import { canOpenAnnotationTextControl, openAnnotationTextControl } from '../services/annotation-text-control'
import { parseJaLiturgy } from '../services/liturgy-ja-import'
import { enrichItemsDurations } from '../services/liturgy-duration-enrich'
import {
  DEFAULT_LITURGY_ITEM_DRAFT,
  DEFAULT_MOMENT_DURATION_MS,
  getTypeDotColor,
  LITURGY_DAY_TAB_ORDER,
  LITURGY_WEEKDAYS,
  type CustomLiturgy,
  type LiturgyBibleBookOption,
  type LiturgyCloneSource,
  type LiturgyDayKey,
  type LiturgyItem,
  type LiturgyItemDraft,
  type LiturgyItemType,
  type LiturgyMusicOption,
  type LiturgyPersistedState,
  type LiturgyWeekday,
  type WeekdayLiturgies,
  type WeekdayNotes,
  type WeekdaySessionTimes,
} from '../types/liturgy'
import { pad2 } from '../services/liturgy-format'
import { useAlbumsStore } from '@modules/albums/stores/useAlbumsStore'
import {
  enqueueOperatorState,
  scheduleOutboxFlush,
} from '@modules/sync/services/sync-outbox-service'
import {
  defaultCategoryAppearance,
  normalizeCategoryAppearance,
  normalizeItemLook,
  type LiturgyCategoryAppearance,
  type LiturgyItemLook,
} from '../services/liturgy-appearance'
import { normalizeLiturgyLogoId } from '../services/liturgy-logos'

export const useLiturgyStore = defineStore('liturgy', () => {
  const initialState = loadLiturgyState()
  const weekdays = ref<WeekdayLiturgies>(initialState.weekdays)
  const dayNotes = ref<WeekdayNotes>(initialState.dayNotes)
  const daySessionTimes = ref<WeekdaySessionTimes>(initialState.daySessionTimes)
  const customLiturgies = ref<CustomLiturgy[]>(initialState.customLiturgies)

  // Vídeo que o player do Piano não decodifica já é convertido em segundo
  // plano, de todos os dias e avulsas (SPEC video-compat RF-05).
  watch(
    [weekdays, customLiturgies],
    () => {
      prepareLiturgyVideos([
        ...Object.values(weekdays.value).flat(),
        ...customLiturgies.value.flatMap((custom) => custom.items ?? []),
      ])
    },
    { deep: true, immediate: true },
  )
  const deletionLocks = ref<Record<string, boolean>>(initialState.deletionLocks)

  const selectedDay = ref<LiturgyDayKey>(todayWeekday())
  const selectedCustomIndex = ref(0)
  const siteProjectionItemId = ref<string | null>(null)
  const videoProjectionItemId = ref<string | null>(null)
  const selectedItemIndex = ref<number | null>(null)

  const musicList = ref<LiturgyMusicOption[]>([])
  const bibleBooks = ref<LiturgyBibleBookOption[]>([])
  const musicSearchQuery = ref('')
  const catalogLoading = ref(false)
  const lastActionMessageKey = ref<string | null>(null)

  const itemDialogOpen = ref(false)
  const editingIndex = ref<number | null>(null)
  /** Diálogo aberto via "Adicionar sub item": categoria fixa, sem opção de category. */
  const itemDialogLockedCategory = ref(false)
  /** Diálogo aberto via toolbar: só cria categoria (esconde seletor de tipo). */
  const itemDialogHideTypePicker = ref(false)
  const itemDraft = ref<LiturgyItemDraft>({ ...DEFAULT_LITURGY_ITEM_DRAFT })

  const customDialogOpen = ref(false)
  const newCustomName = ref('')
  const cloneDialogOpen = ref(false)
  const cloneSourceKey = ref('')

  const sessionStartedAt = ref<number | null>(null)
  const countdownRunning = ref(false)
  const hydrated = ref(false)

  const currentCustom = computed(() => {
    if (selectedDay.value !== 'custom') return null
    return customLiturgies.value[selectedCustomIndex.value] ?? null
  })

  const currentStartTime = computed({
    get(): string | null {
      if (selectedDay.value === 'custom') {
        return currentCustom.value?.startTime ?? null
      }
      return daySessionTimes.value[selectedDay.value]?.startTime ?? null
    },
    set(value: string | null) {
      if (selectedDay.value === 'custom') {
        const custom = customLiturgies.value[selectedCustomIndex.value]
        if (!custom) return
        customLiturgies.value[selectedCustomIndex.value] = {
          ...custom,
          startTime: value,
        }
      } else {
        daySessionTimes.value = {
          ...daySessionTimes.value,
          [selectedDay.value]: {
            ...daySessionTimes.value[selectedDay.value],
            startTime: value,
          },
        }
      }
      persist()
    },
  })

  const currentEndTime = computed({
    get(): string | null {
      if (selectedDay.value === 'custom') {
        return currentCustom.value?.endTime ?? null
      }
      return daySessionTimes.value[selectedDay.value]?.endTime ?? null
    },
    set(value: string | null) {
      if (selectedDay.value === 'custom') {
        const custom = customLiturgies.value[selectedCustomIndex.value]
        if (!custom) return
        customLiturgies.value[selectedCustomIndex.value] = {
          ...custom,
          endTime: value,
        }
      } else {
        daySessionTimes.value = {
          ...daySessionTimes.value,
          [selectedDay.value]: {
            ...daySessionTimes.value[selectedDay.value],
            endTime: value,
          },
        }
      }
      persist()
    },
  })

  const canStartCountdown = computed(() => Boolean(currentEndTime.value))

  const currentItems = computed<LiturgyItem[]>({
    get() {
      if (selectedDay.value === 'custom') {
        return currentCustom.value?.items ?? []
      }
      return weekdays.value[selectedDay.value] ?? []
    },
    set(items) {
      if (selectedDay.value === 'custom') {
        const custom = customLiturgies.value[selectedCustomIndex.value]
        if (!custom) return
        customLiturgies.value[selectedCustomIndex.value] = {
          ...custom,
          items,
        }
      } else {
        weekdays.value = {
          ...weekdays.value,
          [selectedDay.value]: items,
        }
      }
      persist()
    },
  })

  const currentNotes = computed({
    get() {
      if (selectedDay.value === 'custom') {
        return currentCustom.value?.notes ?? ''
      }
      /* v8 ignore next 1 -- normalizeNotes sempre cria os 7 dias; ?? inalcançável */
      return dayNotes.value[selectedDay.value] ?? ''
    },
    set(value: string) {
      if (selectedDay.value === 'custom') {
        const custom = customLiturgies.value[selectedCustomIndex.value]
        if (!custom) return
        customLiturgies.value[selectedCustomIndex.value] = {
          ...custom,
          notes: value,
        }
      } else {
        dayNotes.value = {
          ...dayNotes.value,
          [selectedDay.value]: value,
        }
      }
      persist()
    },
  })

  /** Fontes com itens para clonar no dia/avulsa atual (vazio). */
  const cloneSources = computed((): LiturgyCloneSource[] => {
    const sources: LiturgyCloneSource[] = []

    for (const day of LITURGY_DAY_TAB_ORDER) {
      /* v8 ignore next 2 -- normalizeWeekdays sempre cria os 7 dias */
      const items = weekdays.value[day] ?? []
      if (items.length === 0) continue
      if (selectedDay.value === day) continue
      sources.push({
        kind: 'weekday',
        day,
        labelKey: `liturgy.days.${day}`,
        itemCount: items.length,
      })
    }

    customLiturgies.value.forEach((custom, index) => {
      if (custom.items.length === 0) return
      if (
        selectedDay.value === 'custom' &&
        selectedCustomIndex.value === index
      ) {
        return
      }
      sources.push({
        kind: 'custom',
        id: custom.id,
        index,
        name: custom.name,
        itemCount: custom.items.length,
      })
    })

    return sources
  })

  const canCloneLiturgy = computed(
    () =>
      currentItems.value.length === 0 &&
      cloneSources.value.length > 0 &&
      (selectedDay.value !== 'custom' || currentCustom.value != null),
  )

  function deletionLockKey(): string | null {
    if (selectedDay.value === 'custom') {
      const custom = currentCustom.value
      return custom ? `custom:${custom.id}` : null
    }
    return selectedDay.value
  }

  const deletionLocked = computed({
    get(): boolean {
      const key = deletionLockKey()
      if (!key) return false
      return Boolean(deletionLocks.value[key])
    },
    set(value: boolean) {
      const key = deletionLockKey()
      if (!key) return
      const next = { ...deletionLocks.value }
      if (value) next[key] = true
      else delete next[key]
      deletionLocks.value = next
      persist()
    },
  })

  const currentTitleKey = computed(() => {
    if (selectedDay.value === 'custom') {
      return currentCustom.value
        ? null
        : 'liturgy.custom.title'
    }
    return `liturgy.days.${selectedDay.value}`
  })

  const currentCustomTitle = computed(() => currentCustom.value?.name ?? '')

  const selectedItem = computed(() => {
    if (selectedItemIndex.value == null) return null
    return currentItems.value[selectedItemIndex.value] ?? null
  })

  const filteredMusic = computed(() =>
    filterLiturgyMusicOptions(
      musicList.value,
      musicSearchQuery.value,
      itemDraft.value.musicId,
      // Álbuns desativados na Central: músicas só deles vêm apagadas e não dá para escolher.
      useAlbumsStore().disabledAlbums,
    ),
  )

  const isDraftValid = computed(() => isLiturgyItemDraftValid(itemDraft.value))

  const categoryOptions = computed(() => {
    const base = currentItems.value
      .filter((item) => item.type === 'category')
      .map((item) => ({ id: item.id, name: item.name }))
    // Placeholder agendado: o "categoria" dele é uma ROTAÇÃO do store agendado
    // (ex.: Provai e Vede) — 1 click resolve a entrada da data no culto.
    if (itemDraft.value.type === 'scheduled') {
      const rotations = useScheduledStore()
      return [
        ...base,
        ...rotations.categories.map((rot) => ({ id: rot.id, name: rot.name })),
      ]
    }
    return base
  })

  const complementaryTitleSuggestions = computed(() => {
    const titles = new Set<string>()

    const collectFromItems = (items: LiturgyItem[]) => {
      for (const item of items) {
        if (item.type !== 'music') continue
        const title = item.complementaryTitle?.trim()
        if (title) titles.add(title)
      }
    }

    for (const day of LITURGY_WEEKDAYS) {
      collectFromItems(weekdays.value[day])
    }
    for (const custom of customLiturgies.value) {
      collectFromItems(custom.items)
    }

    return [...titles].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  })

  const selectedMusic = computed(
    () =>
      musicList.value.find((entry) => entry.id === itemDraft.value.musicId) ??
      null,
  )

  const musicCatalogEmpty = computed(
    () => hydrated.value && musicList.value.length === 0,
  )

  const verseChapterOptions = computed(() => {
    if (itemDraft.value.verseBookId == null) return []
    const book = bibleBooks.value.find(
      (entry) => entry.id === itemDraft.value.verseBookId,
    )
    if (!book) return []
    return Array.from({ length: book.chapters }, (_, index) => index + 1)
  })

  /**
   * Importa liturgia .ja (LouvorJA Delphi) por dia.
   * mode='merge' (padrão): itens duplicados são pulados.
   * mode='overwrite': o dia importado SUBSTITUI o existente inteiro.
   * Retorna { added, skipped, days, hasDuplicates }.
   */
  async function importJaDays(
    parsed: import('../services/liturgy-ja-import').JaLiturgy,
    mode: 'merge' | 'overwrite' = 'merge',
  ) {
    let added = 0
    let skipped = 0
    let hasDuplicates = false
    const days: string[] = []
    const enriched = await enrichJaDurations(parsed)
    for (const [day, items] of Object.entries(enriched)) {
      const weekday = day as LiturgyWeekday
      const existing = weekdays.value[weekday] ?? []
      if (mode === 'overwrite') {
        /* v8 ignore next 1 -- enrichJaDurations normaliza dia ausente pra []; ?? inalcançável */
        weekdays.value = { ...weekdays.value, [weekday]: [...(items ?? [])] }
        /* v8 ignore next 1 -- idem: items sempre array */
        added += items?.length ?? 0
        days.push(day)
        continue
      }
      const next = [...existing]
      /* v8 ignore next 1 -- enrichJaDurations normaliza dia ausente pra []; ?? [] inalcançável */
      for (const item of items ?? []) {
        const dup = existing.some(
          (e) =>
            e.type === item.type &&
            e.name === item.name &&
            e.musicId === item.musicId &&
            e.filePath === item.filePath,
        )
        if (dup) {
          skipped++
          hasDuplicates = true
          continue
        }
        next.push(item)
        added++
      }
      weekdays.value = { ...weekdays.value, [weekday]: next }
      days.push(day)
    }
    persist()
    return {
    setItemDurationMs, added, skipped, days, hasDuplicates }
  }

  /**
   * Pré-checa quantos itens do .ja já existem (sem alterar nada) —
   * usado pra decidir entre merge (pular) ou overwrite (substituir).
   */
  function countJaDuplicates(parsed: import('../services/liturgy-ja-import').JaLiturgy) {
    let duplicates = 0
    for (const [day, items] of Object.entries(parsed)) {
      const existing = weekdays.value[day as LiturgyWeekday] ?? []
      for (const item of items ?? []) {
        if (
          existing.some(
            (e) =>
              e.type === item.type &&
              e.name === item.name &&
              e.musicId === item.musicId &&
              e.filePath === item.filePath,
          )
        ) {
          duplicates++
        }
      }
    }
    return duplicates
  }

  /**
   * Duração automática: música → catálogo (musicList); vídeo/áudio →
   * ffprobe do arquivo quando o caminho existe localmente (imports do
   * Delphi trazem caminhos Windows — ficam 0).
   */
  async function enrichJaDurations(
    parsed: import('../services/liturgy-ja-import').JaLiturgy,
  ): Promise<import('../services/liturgy-ja-import').JaLiturgy> {
    const byId = new Map(musicList.value.map((m) => [m.id, m]))
    const probeCache = new Map<string, number>()
    const result: import('../services/liturgy-ja-import').JaLiturgy = {}
    for (const [day, items] of Object.entries(parsed)) {
      result[day as LiturgyWeekday] = await Promise.all(
        (items ?? []).map(async (item) => {
          if (item.type === 'music' && item.musicId != null) {
            const opt = byId.get(item.musicId)
            if (opt?.durationMs) return { ...item, durationMs: opt.durationMs }
            return item
          }
          if (
            item.durationMs === 0 &&
            item.filePath &&
            (item.type === 'video' || item.type === 'other_files')
          ) {
            let probed = probeCache.get(item.filePath)
            if (probed === undefined) {
              const { probeMediaDurationMs } = await import(
                '../services/media-probe'
              )
              probed = await probeMediaDurationMs(item.filePath)
              probeCache.set(item.filePath, probed)
            }
            if (probed > 0) return { ...item, durationMs: probed }
          }
          return item
        }),
      )
    }
    return result
  }

  /** Estado atual da semana (dias, notas, avulsas, horários e cadeados). */
  function currentState(): LiturgyPersistedState {
    return {
      weekdays: weekdays.value,
      dayNotes: dayNotes.value,
      daySessionTimes: daySessionTimes.value,
      customLiturgies: customLiturgies.value,
      deletionLocks: deletionLocks.value,
    }
  }

  /** A semana tem algo (dia com itens ou avulsa): importar pergunta antes. */
  const liturgyHasContent = computed(() => hasLiturgyContent(currentState()))

  /** Arquivo de exportação da semana (Dom a Sáb + Avulsas + notas). */
  function exportLiturgy(): LiturgyExport {
    return buildLiturgyExport(currentState())
  }

  /** Importa a semana: substitui ou acrescenta no fim de cada dia; salva. */
  function importLiturgy(data: LiturgyExport, mode: 'replace' | 'append') {
    const next =
      mode === 'replace'
        ? replaceWithImportedLiturgy(currentState(), data)
        : appendImportedLiturgy(currentState(), data)
    weekdays.value = next.weekdays
    dayNotes.value = next.dayNotes
    customLiturgies.value = next.customLiturgies
    selectedItemIndex.value = null
    persist()
  }

  function persist() {
    saveLiturgyState({
      weekdays: weekdays.value,
      dayNotes: dayNotes.value,
      daySessionTimes: daySessionTimes.value,
      customLiturgies: customLiturgies.value,
      deletionLocks: deletionLocks.value,
    })
  try { localStorage.setItem(`sync.modified.v1.liturgy.${getCurrentApiPrefix()}`, new Date().toISOString()) } catch { /* storage indisponível não impede a edição local */ }
    // sync v2 (app#336): toda mutação enfileira no outbox (local-first) e
    // agenda flush em bg — sem rede o item fica na fila (nada se perde).
    try {
      enqueueOperatorState('liturgy', getCurrentApiPrefix(), {
        weekdays: weekdays.value,
        dayNotes: dayNotes.value,
        daySessionTimes: daySessionTimes.value,
        customLiturgies: customLiturgies.value,
        deletionLocks: deletionLocks.value,
      })
      scheduleOutboxFlush()
    } catch {
      // outbox nunca bloqueia o fluxo local
    }
  }

  async function hydrate() {
    if (hydrated.value) return

    const state = loadLiturgyState()
    weekdays.value = state.weekdays
    dayNotes.value = state.dayNotes
    daySessionTimes.value = state.daySessionTimes
    customLiturgies.value = state.customLiturgies
    deletionLocks.value = state.deletionLocks
    selectedDay.value = todayWeekday()
    countdownRunning.value = false

    catalogLoading.value = true
    try {
      const [music, books] = await Promise.all([
        loadLiturgyMusicOptions(),
        loadLiturgyBibleBooks(),
      ])
      musicList.value = music
      bibleBooks.value = books

      let changed = false
      const nextWeekdays = { ...weekdays.value }
      for (const day of Object.keys(nextWeekdays) as LiturgyWeekday[]) {
        // Catálogo chegou DEPOIS do import (.ja/.louvorja com durationMs: 0):
        // mesma passada reconcilia títulos E preenche durações zeradas da API.
        const enriched = await enrichItemsDurations(nextWeekdays[day], music)
        const reconciled = reconcileMusicItemTitles(enriched, music)
        if (reconciled !== nextWeekdays[day]) {
          nextWeekdays[day] = reconciled
          changed = true
        }
      }
      weekdays.value = nextWeekdays

      customLiturgies.value = await Promise.all(
        customLiturgies.value.map(async (custom) => {
          const enriched = await enrichItemsDurations(custom.items, music)
          const reconciled = reconcileMusicItemTitles(enriched, music)
          if (reconciled === custom.items) return custom
          changed = true
          return { ...custom, items: reconciled }
        }),
      )

      if (changed) persist()
    } finally {
      catalogLoading.value = false
    }

    hydrated.value = true
  }

  function selectDay(day: LiturgyDayKey) {
    selectedDay.value = day
    selectedItemIndex.value = null
    sessionStartedAt.value = null
    countdownRunning.value = false
    if (day === 'custom' && customLiturgies.value.length === 0) {
      selectedCustomIndex.value = 0
    } else if (
      day === 'custom' &&
      selectedCustomIndex.value >= customLiturgies.value.length
    ) {
      selectedCustomIndex.value = Math.max(0, customLiturgies.value.length - 1)
    }
  }

  function selectCustomLiturgy(index: number) {
    selectedCustomIndex.value = index
    selectedItemIndex.value = null
    sessionStartedAt.value = null
    countdownRunning.value = false
  }

  function normalizeTimeHHmm(value: string): string | null {
    const match = value.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/)
    if (!match) return null
    const hours = Number(match[1])
    const minutes = Number(match[2])
    if (
      !Number.isFinite(hours) ||
      !Number.isFinite(minutes) ||
      hours > 23 ||
      minutes > 59
    ) {
      return null
    }
    return `${pad2(hours)}:${pad2(minutes)}`
  }

  function setSessionStartFromInput(value: string) {
    const normalized = normalizeTimeHHmm(value)
    if (normalized == null) return
    currentStartTime.value = normalized
  }

  function clearSessionStart() {
    currentStartTime.value = null
  }

  function setSessionEndFromInput(value: string) {
    const normalized = normalizeTimeHHmm(value)
    if (normalized == null) return
    currentEndTime.value = normalized
  }

  function clearSessionEnd() {
    currentEndTime.value = null
    countdownRunning.value = false
    sessionStartedAt.value = null
  }

  function startCountdown() {
    if (!currentEndTime.value) return
    sessionStartedAt.value = Date.now()
    countdownRunning.value = true
  }

  function stopCountdown() {
    countdownRunning.value = false
    sessionStartedAt.value = null
  }

  function openAddDialog() {
    editingIndex.value = null
    itemDialogLockedCategory.value = false
    itemDialogHideTypePicker.value = true
    musicSearchQuery.value = ''
    itemDraft.value = {
      ...DEFAULT_LITURGY_ITEM_DRAFT,
      type: 'category',
      accentColor: getTypeDotColor('category'),
      durationMs: 0,
      categoryId: null,
    }
    musicRemovedFrom = null
    itemDialogOpen.value = true
  }

  /** Abre o diálogo de novo item já vinculado à categoria informada. */
  function openAddSubItemDialog(categoryId: string) {
    editingIndex.value = null
    itemDialogLockedCategory.value = true
    itemDialogHideTypePicker.value = false
    musicSearchQuery.value = ''
    itemDraft.value = {
      ...DEFAULT_LITURGY_ITEM_DRAFT,
      categoryId,
    }
    musicRemovedFrom = null
    itemDialogOpen.value = true
  }

  /**
   * Arquivos soltos na liturgia: abre o diálogo com tipo detectado e path
   * preenchidos; o operador confirma a categoria (e pode trocar o tipo).
   */
  function openDroppedFilesDialog(
    draft: import('../types/liturgy').LiturgyItemDraft,
    options?: { lockCategory?: boolean },
  ) {
    editingIndex.value = null
    itemDialogLockedCategory.value = Boolean(options?.lockCategory && draft.categoryId)
    itemDialogHideTypePicker.value = false
    musicSearchQuery.value = ''
    itemDraft.value = { ...draft }
    musicRemovedFrom = null
    itemDialogOpen.value = true
  }

  function setItemDraft(draft: LiturgyItemDraft) {
    itemDraft.value = draft
  }

  function setMusicSearchQuery(query: string) {
    musicSearchQuery.value = query
  }

  function setItemType(type: LiturgyItemType) {
    itemDraft.value = {
      ...itemDraft.value,
      type,
      accentColor: getTypeDotColor(type),
      durationMs:
        type === 'category'
          ? 0
          : itemDraft.value.durationMs || DEFAULT_MOMENT_DURATION_MS,
      categoryId: type === 'category' ? null : itemDraft.value.categoryId,
      startTime: type === 'category' ? itemDraft.value.startTime : '',
      endTime: type === 'category' ? itemDraft.value.endTime : '',
    }
  }

  function openEditDialog(index: number) {
    if (deletionLocked.value) return
    const item = currentItems.value[index]
    if (!item) return
    editingIndex.value = index
    itemDialogLockedCategory.value = false
    itemDialogHideTypePicker.value = item.type === 'category'
    itemDraft.value = draftFromLiturgyItem(item)
    // Motor PPTX: sem override no item, mostra o global das Configurações.
    if (item.type === 'presentation' && !item.presentationEngine) {
      void getPresentationEnginePref().then((engine) => {
        itemDraft.value = { ...itemDraft.value, presentationEngine: engine }
      })
    }
    musicSearchQuery.value = ''
    musicRemovedFrom = null
    itemDialogOpen.value = true
  }

  function closeItemDialog() {
    itemDialogOpen.value = false
    editingIndex.value = null
    itemDialogLockedCategory.value = false
    itemDialogHideTypePicker.value = false
  }

  function setItemPlayer(index: number, playerId: string) {
    const item = currentItems.value[index]
    if (!item || (item.type !== 'audio' && item.type !== 'video')) return
    currentItems.value = currentItems.value.map((entry, i) => {
      if (i !== index) return entry
      if (!playerId || playerId === 'default') {
        const next = { ...entry }
        delete next.playerId
        return next
      }
      return { ...entry, playerId }
    })
  }

  /** Aparência da linha de uma categoria e a herança pelos itens dela. */
  function setCategoryLook(
    index: number,
    patch: { look?: LiturgyCategoryAppearance; inherit?: boolean; logo?: string },
  ) {
    const item = currentItems.value[index]
    if (!item || item.type !== 'category') return
    currentItems.value = currentItems.value.map((entry, i) => {
      if (i !== index) return entry
      const next = { ...entry }
      if (patch.look) next.categoryLook = normalizeCategoryAppearance(patch.look)
      if (patch.inherit !== undefined) {
        if (patch.inherit) next.inheritColor = true
        else delete next.inheritColor
      }
      if (patch.logo !== undefined) {
        const logo = normalizeLiturgyLogoId(patch.logo)
        if (logo) next.categoryLogo = logo
        else delete next.categoryLogo
      }
      return next
    })
  }

  /** Cores próprias de um item; vazio = volta ao padrão (ou à herdada). */
  function setItemLook(index: number, look: LiturgyItemLook) {
    const item = currentItems.value[index]
    if (!item || item.type === 'category') return
    const normalized = normalizeItemLook(look)
    currentItems.value = currentItems.value.map((entry, i) => {
      if (i !== index) return entry
      const next = { ...entry }
      if (normalized) next.itemLook = normalized
      else delete next.itemLook
      return next
    })
  }

  function saveItemDraft() {
    if (!isDraftValid.value) return false

    if (selectedDay.value === 'custom' && !currentCustom.value) {
      lastActionMessageKey.value = 'liturgy.messages.customRequired'
      return false
    }

    const draft = itemDraft.value
    const item = buildLiturgyItemFromDraft(draft, {
      musicList: musicList.value,
      bibleBooks: bibleBooks.value,
      existingId:
        editingIndex.value != null
          ? currentItems.value[editingIndex.value]?.id
          : undefined,
      done:
        editingIndex.value != null
          ? currentItems.value[editingIndex.value]?.done
          : false,
    })

    if (item.type === 'category') {
      // Editar não apaga a aparência da linha; categoria nova nasce no padrão.
      const previous = editingIndex.value != null ? currentItems.value[editingIndex.value] : undefined
      if (previous?.type === 'category') {
        if (previous.categoryLook) item.categoryLook = previous.categoryLook
        if (previous.inheritColor) item.inheritColor = true
        if (previous.categoryLogo) item.categoryLogo = previous.categoryLogo
      } else {
        item.categoryLook = defaultCategoryAppearance()
      }
    } else if (editingIndex.value != null) {
      // Editar o item não apaga as cores dele.
      const previous = currentItems.value[editingIndex.value]
      if (previous?.itemLook) item.itemLook = previous.itemLook
    }

    const next = [...currentItems.value]
    if (editingIndex.value != null) {
      const previous = next[editingIndex.value]
      const movedToAnotherCategory =
        item.type !== 'category' &&
        Boolean(item.categoryId) &&
        previous?.categoryId !== item.categoryId

      if (movedToAnotherCategory && item.categoryId) {
        const without = next.filter((_, i) => i !== editingIndex.value)
        const insertAt = findCategoryInsertIndex(without, item.categoryId)
        without.splice(insertAt, 0, item)
        currentItems.value = without
      } else {
        next.splice(editingIndex.value, 1, item)
        currentItems.value = next
      }
    } else if (item.type !== 'category' && item.categoryId) {
      const insertAt = findCategoryInsertIndex(next, item.categoryId)
      next.splice(insertAt, 0, item)
      currentItems.value = next
    } else {
      next.push(item)
      currentItems.value = next
    }
    closeItemDialog()
    return true
  }

  function removeItem(index: number) {
    if (deletionLocked.value) return
    const target = currentItems.value[index]
    if (!target) return

    const removeIds = new Set<string>([target.id])
    if (target.type === 'category') {
      for (const item of currentItems.value) {
        if (item.type !== 'category' && item.categoryId === target.id) {
          removeIds.add(item.id)
        }
      }
    }

    const selected = selectedItemIndex.value
    let removedBeforeSelected = 0
    let selectedRemoved = false

    const next = currentItems.value.filter((item, i) => {
      if (!removeIds.has(item.id)) return true
      if (selected != null && i < selected) removedBeforeSelected += 1
      if (selected === i) selectedRemoved = true
      return false
    })

    currentItems.value = next

    if (selectedRemoved) {
      selectedItemIndex.value = null
    } else if (selected != null && removedBeforeSelected > 0) {
      selectedItemIndex.value = selected - removedBeforeSelected
    }
  }

  /** Clona o subitem na linha seguinte (mesmo categoryId; não aplica a categorias). */
  function duplicateItem(index: number) {
    if (deletionLocked.value) return false
    const target = currentItems.value[index]
    if (!target || target.type === 'category') return false
    const cloned = duplicateLiturgyItem(target)
    if (!cloned) return false
    const next = [...currentItems.value]
    next.splice(index + 1, 0, cloned)
    currentItems.value = next
    selectedItemIndex.value = index + 1
    return true
  }

  function clearAllItems() {
    if (deletionLocked.value) return
    currentItems.value = []
    selectedItemIndex.value = null
  }

  function toggleDeletionLock() {
    if (deletionLockKey() == null) return
    deletionLocked.value = !deletionLocked.value
  }

  function syncCategoryDoneFromChildren(items: LiturgyItem[]): LiturgyItem[] {
    return items.map((item) => {
      if (item.type !== 'category') return item
      const children = items.filter(
        (child) => child.type !== 'category' && child.categoryId === item.id,
      )
      if (children.length === 0) return item
      const allDone = children.every((child) => child.done)
      return { ...item, done: allDone }
    })
  }

  function clearSelectionIfMatches(
    predicate: (item: LiturgyItem, index: number) => boolean,
  ) {
    const selected = selectedItemIndex.value
    if (selected == null) return
    const item = currentItems.value[selected]
    if (item && predicate(item, selected)) {
      selectedItemIndex.value = null
    }
  }

  function toggleItemDone(index: number) {
    const target = currentItems.value[index]
    if (!target) return

    const nextDone = !target.done

    if (target.type === 'category') {
      currentItems.value = currentItems.value.map((item) => {
        if (item.id === target.id) return { ...item, done: nextDone }
        if (item.categoryId === target.id) return { ...item, done: nextDone }
        return item
      })
      if (nextDone) {
        clearSelectionIfMatches(
          (item) => item.id === target.id || item.categoryId === target.id,
        )
      }
      return
    }

    const next = currentItems.value.map((item, i) =>
      i === index ? { ...item, done: nextDone } : item,
    )
    currentItems.value = syncCategoryDoneFromChildren(next)

    if (nextDone) {
      clearSelectionIfMatches((_, i) => i === index)
      if (target.categoryId) {
        const categoryId = target.categoryId
        clearSelectionIfMatches((item) => item.id === categoryId && item.done)
      }
    }
  }

  /** Marca item de mídia como concluído ao tocar (não desmarca). */
  function markItemDone(index: number) {
    const target = currentItems.value[index]
    if (!target || target.done || target.type === 'category') return
    const isTextOrSite = target.type === 'site' || target.type === 'annotation'
    if (!isLiturgyMediaPlayType(target.type) && !isTextOrSite) return

    const next = currentItems.value.map((item, i) =>
      i === index ? { ...item, done: true } : item,
    )
    currentItems.value = syncCategoryDoneFromChildren(next)

    // Site/texto continuam selecionados enquanto o operador usa seus controles.
    if (isTextOrSite) return
    clearSelectionIfMatches((_, i) => i === index)
    if (target.categoryId) {
      const categoryId = target.categoryId
      /* v8 ignore next 1 -- selectItem força seleção=index (markItemStarted) e L860 já a limpa; predicate inalcançável */
      clearSelectionIfMatches((item) => item.id === categoryId && item.done)
    }
  }

  function reorderItems(fromIndex: number, toIndex: number) {
    if (fromIndex === toIndex) return

    const previous = currentItems.value
    const selectedId =
      selectedItemIndex.value != null
        ? previous[selectedItemIndex.value]?.id
        : null

    const next = reorderLiturgyItems(previous, fromIndex, toIndex)
    if (next === previous) return
    currentItems.value = next

    if (selectedId) {
      const mapped = next.findIndex((item) => item.id === selectedId)
      /* v8 ignore next 1 -- reorder nunca descarta item; mapped<0 inalcançável */
      selectedItemIndex.value = mapped >= 0 ? mapped : null
    }
  }

  function markItemStarted(index: number) {
    selectedItemIndex.value = index
    const item = currentItems.value[index]
    if (!item) return null

    if (!currentStartTime.value) {
      const now = new Date()
      currentStartTime.value = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`
    }
    if (sessionStartedAt.value == null) {
      sessionStartedAt.value = Date.now()
    }

    return item
  }

  async function selectItem(index: number, router: Router) {
    const item = markItemStarted(index)
    if (!item) return

    const result = await executeLiturgyItem(item, router)
    if (item.type === 'site') {
      siteProjectionItemId.value = null
    } else if (
      item.type === 'online_video' ||
      item.type === 'video' ||
      item.type === 'images' ||
      item.type === 'pdf' ||
      item.type === 'presentation'
    ) {
      videoProjectionItemId.value = null
    }
    lastActionMessageKey.value = result.messageKey ?? null
    if (result.ok && !result.stillOn) markItemDone(index)
  }

  /** Atualiza a duração de um item (ex.: vídeo local lido do arquivo no web). */
  function setItemDurationMs(itemId: string, durationMs: number): void {
    if (!Number.isFinite(durationMs) || durationMs <= 0) return
    currentItems.value = currentItems.value.map((item) =>
      item.id === itemId ? { ...item, durationMs } : item,
    )
  }

  /**
   * Controles do álbum/hinário na linha de música:
   * cantado, instrumental ou slides sem áudio (abre /media).
   */
  async function playMusicMode(
    index: number,
    mode: MediaPlaybackMode,
    router: Router,
    options?: { project?: boolean },
  ) {
    const item = markItemStarted(index)
    if (!item || item.type !== 'music') {
      lastActionMessageKey.value = 'liturgy.messages.catalogEmpty'
      return false
    }

    const result = await openLiturgyMusicPlayer(item, mode, {
      // O controle remoto pode abrir primeiro e projetar pela seta da barra.
      project: options?.project ?? true,
    })
    lastActionMessageKey.value = result.messageKey ?? null
    if (!result.ok) return false

    markItemDone(index)
    await router.push({ name: 'media' })
    return true
  }

  /**
   * Controles da linha de playlist: áudio, playback, sem áudio ou aleatório.
   */
  async function playPlaylistMode(
    index: number,
    mode: MediaPlaybackMode,
    router: Router,
    options?: { shuffled?: boolean },
  ) {
    const item = markItemStarted(index)
    if (!item || item.type !== 'playlist') {
      lastActionMessageKey.value = 'liturgy.messages.playlistMissing'
      return false
    }

    const result = await executeLiturgyItem(item, router, {
      day: selectedDay.value,
      playbackMode: mode,
      shuffled: options?.shuffled,
    })
    lastActionMessageKey.value = result.messageKey ?? null
    if (!result.ok) return false

    markItemDone(index)
    return true
  }

  /** Play nas telas estendidas (abre controle se preciso e dispara play). */
  async function playItemOnScreens(index: number) {
    selectedItemIndex.value = index
    const item = currentItems.value[index]
    if (!item) return

    if (!currentStartTime.value) {
      const now = new Date()
      currentStartTime.value = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`
    }
    if (sessionStartedAt.value == null) {
      sessionStartedAt.value = Date.now()
    }

    if (item.type === 'annotation') {
      // Desktop: mesmo player do aviso de texto (projetar, telas, conexões, tamanho).
      if (canOpenAnnotationTextControl()) {
        const opened = await openAnnotationTextControl(item)
        lastActionMessageKey.value = opened ? null : 'liturgy.messages.projectionFailed'
        if (opened) markItemDone(index)
        return
      }
      const wasProjecting = useAnnotationProjection().projectingItemId.value === item.id
      const projecting = await toggleAnnotationProjection(item)
      if (projecting) markItemDone(index)
      lastActionMessageKey.value =
        !wasProjecting && !projecting ? 'liturgy.messages.projectionFailed' : null
      return
    }

    if (item.type === 'site') {
      const projection = getDesktopBridge()?.projection
      // Controle já aberto: só liga/desliga as telas; não reabre o popup.
      const state = await projection?.getNavigationState?.()
      if (state) {
        const toggled = await projection?.toggleSiteScreens?.()
        if (toggled) {
          siteProjectionItemId.value = state.projecting ? null : item.id
          markItemDone(index)
          lastActionMessageKey.value = null
          return
        }
      }

      // Controle fechado: abre controle + projeção.
      siteProjectionItemId.value = item.id
    } else if (
      item.type === 'online_video' ||
      item.type === 'video' ||
      item.type === 'images' ||
      item.type === 'pdf' ||
      item.type === 'presentation'
    ) {
      const projection = getDesktopBridge()?.projection
      // Controle já aberto: apenas liga/desliga as telas.
      const state = await projection?.getPlaybackState?.()
      if (state) {
        const toggled = await projection?.toggleVideoScreens?.()
        if (toggled) {
          const turningOn = !state.projecting
          videoProjectionItemId.value = turningOn ? item.id : null
          lastActionMessageKey.value = null
          if (turningOn) markItemDone(index)
          return
        }
      }

      // Controle fechado: abre controle + projeção.
      videoProjectionItemId.value = item.id
    }

    const result = await playLiturgyItemOnScreens(item)
    if (!result.ok && item.type === 'site') {
      siteProjectionItemId.value = null
    } else if (
      !result.ok &&
      (item.type === 'online_video' ||
        item.type === 'video' ||
        item.type === 'images' ||
        item.type === 'pdf' ||
        item.type === 'presentation')
    ) {
      videoProjectionItemId.value = null
    }
    lastActionMessageKey.value = result.messageKey ?? null
    if (result.ok && !result.stillOn) markItemDone(index)
  }

  /** Encerra projeção web da liturgia (header global / sync). */
  async function clearWebProjection() {
    clearLiturgyWebRuntime()
    const bridge = getDesktopBridge()
    await bridge?.projection?.closeUrl?.()
    closeProjectionModule()
    siteProjectionItemId.value = null
    videoProjectionItemId.value = null
    lastActionMessageKey.value = null
  }

  /**
   * Mantém o botão da liturgia sincronizado com o da janela de controle
   * (ambos refletem state.projecting do processo principal).
   */
  async function syncSiteProjectionState() {
    const projection = getDesktopBridge()?.projection
    if (!projection) return

    const [siteState, videoState] = await Promise.all([
      projection.getNavigationState?.() ?? null,
      projection.getPlaybackState?.() ?? null,
    ])

    if (!siteState) {
      if (siteProjectionItemId.value != null) {
        siteProjectionItemId.value = null
      }
    } else if (siteState.projecting) {
      if (siteProjectionItemId.value == null) {
        const selected =
          selectedItemIndex.value != null
            ? currentItems.value[selectedItemIndex.value]
            : null
        const siteItem =
          selected?.type === 'site'
            ? selected
            : currentItems.value.find((entry) => entry.type === 'site')
        if (siteItem) {
          siteProjectionItemId.value = siteItem.id
        }
      }
    } else if (siteProjectionItemId.value != null) {
      siteProjectionItemId.value = null
    }

    if (!videoState?.projecting) {
      if (videoProjectionItemId.value != null) {
        videoProjectionItemId.value = null
      }
      return
    }

    if (videoProjectionItemId.value != null) return
    const selected =
      selectedItemIndex.value != null
        ? currentItems.value[selectedItemIndex.value]
        : null
    if (
      selected?.type === 'online_video' ||
      selected?.type === 'video' ||
      selected?.type === 'images' ||
      selected?.type === 'pdf' ||
      selected?.type === 'presentation'
    ) {
      videoProjectionItemId.value = selected.id
      return
    }
    const videoItem = currentItems.value.find(
      (entry) =>
        entry.type === 'online_video' ||
        entry.type === 'video' ||
        entry.type === 'images' ||
        entry.type === 'pdf' ||
        entry.type === 'presentation',
    )
    if (videoItem) videoProjectionItemId.value = videoItem.id
  }

  function openCustomDialog() {
    newCustomName.value = ''
    customDialogOpen.value = true
  }

  function closeCustomDialog() {
    customDialogOpen.value = false
    newCustomName.value = ''
  }

  function createCustomLiturgy() {
    const name = newCustomName.value.trim()
    if (!name) return

    customLiturgies.value = [
      ...customLiturgies.value,
      {
        id: createLiturgyItemId(),
        name,
        items: [],
        notes: '',
        startTime: null,
        endTime: null,
      },
    ]
    selectedDay.value = 'custom'
    selectedCustomIndex.value = customLiturgies.value.length - 1
    selectedItemIndex.value = null
    persist()
    closeCustomDialog()
  }

  function removeCustomLiturgy(index: number) {
    const removed = customLiturgies.value[index]
    customLiturgies.value = customLiturgies.value.filter((_, i) => i !== index)
    if (removed) {
      const key = `custom:${removed.id}`
      if (deletionLocks.value[key]) {
        const next = { ...deletionLocks.value }
        delete next[key]
        deletionLocks.value = next
      }
    }
    if (selectedCustomIndex.value >= customLiturgies.value.length) {
      selectedCustomIndex.value = Math.max(0, customLiturgies.value.length - 1)
    }
    selectedItemIndex.value = null
    persist()
  }

  function cloneSourceKeyOf(source: LiturgyCloneSource): string {
    return source.kind === 'weekday'
      ? `weekday:${source.day}`
      : `custom:${source.id}`
  }

  function openCloneDialog() {
    if (!canCloneLiturgy.value) return
    const first = cloneSources.value[0]
    /* v8 ignore next 1 -- canCloneLiturgy true garante sources>0; fallback '' inalcançável */
    cloneSourceKey.value = first ? cloneSourceKeyOf(first) : ''
    cloneDialogOpen.value = true
  }

  function closeCloneDialog() {
    cloneDialogOpen.value = false
    cloneSourceKey.value = ''
  }

  function resolveCloneSourceItems(key: string): LiturgyItem[] | null {
    if (key.startsWith('weekday:')) {
      const day = key.slice('weekday:'.length) as LiturgyWeekday
      if (!(LITURGY_WEEKDAYS as readonly string[]).includes(day)) return null
      /* v8 ignore next 2 -- normalizeWeekdays sempre cria os 7 dias; ?? []/null inalcançáveis */
      const items = weekdays.value[day] ?? []
      return items.length > 0 ? items : null
    }
    if (key.startsWith('custom:')) {
      const id = key.slice('custom:'.length)
      const custom = customLiturgies.value.find((entry) => entry.id === id)
      if (!custom || custom.items.length === 0) return null
      return custom.items
    }
    return null
  }

  function cloneLiturgyFromSelected() {
    if (currentItems.value.length > 0) return
    if (selectedDay.value === 'custom' && !currentCustom.value) return

    const sourceItems = resolveCloneSourceItems(cloneSourceKey.value)
    if (!sourceItems) return

    currentItems.value = cloneLiturgyItems(sourceItems)
    selectedItemIndex.value = null
    closeCloneDialog()
  }

  /**
   * app#331: recarrega SÓ o catálogo de músicas (pós-import .slja) —
   * sem hydrate completo, a música nova aparece na busca do dialog.
   */
  async function refreshMusicCatalog() {
    musicList.value = await loadLiturgyMusicOptions()
  }

  /**
   * Re-import sem F5 (app#412): o import `.louvorja` grava no storage direto
   * (`louvorja-adapter.ts`); este handler recarrega o estado do disco e reconcilia
   * com o catálogo de música, sem recarregar a janela.
   */
  async function reloadImportedState() {
    const state = loadLiturgyState()
    weekdays.value = state.weekdays
    dayNotes.value = state.dayNotes
    daySessionTimes.value = state.daySessionTimes
    customLiturgies.value = state.customLiturgies
    deletionLocks.value = state.deletionLocks
    if (selectedItemIndex.value != null) selectedItemIndex.value = null

    const music = musicList.value
    if (music.length === 0) return

    const nextWeekdays = { ...weekdays.value }
    let changed = false
    for (const day of Object.keys(nextWeekdays) as LiturgyWeekday[]) {
      const enriched = await enrichItemsDurations(nextWeekdays[day], music)
      const reconciled = reconcileMusicItemTitles(enriched, music)
      if (reconciled !== nextWeekdays[day]) {
        nextWeekdays[day] = reconciled
        changed = true
      }
    }
    weekdays.value = nextWeekdays

    customLiturgies.value = await Promise.all(
      customLiturgies.value.map(async (custom) => {
        const enriched = await enrichItemsDurations(custom.items, music)
        const reconciled = reconcileMusicItemTitles(enriched, music)
        if (reconciled === custom.items) return custom
        changed = true
        return { ...custom, items: reconciled }
      }),
    )

    if (changed) persist()
  }

  const onLiturgyImported = () => {
    void reloadImportedState()
  }
  window.addEventListener('liturgy:imported', onLiturgyImported)
  onScopeDispose(() => {
    window.removeEventListener('liturgy:imported', onLiturgyImported)
  })

  /** Música removida (X) no diálogo: a próxima escolha conta como troca. */
  let musicRemovedFrom: number | null = null

  function onMusicPick(musicId: number) {
    const music = musicList.value.find((entry) => entry.id === musicId)
    if (!music) {
      itemDraft.value = {
        ...itemDraft.value,
        musicId,
        durationMs: 0,
      }
      return
    }

    // Criar: trocar a música força o título novo e limpa anotações da anterior
    // (feedback 25/11). Editar: mantém título e anotações já digitados.
    // Mesma música de novo não mexe; campo vazio recebe o nome.
    const previous = itemDraft.value.musicId ?? musicRemovedFrom
    musicRemovedFrom = null
    const changed = previous != null && previous !== musicId
    const preserveMeta = editingIndex.value != null && changed
    const fullName = music.displayLabel || music.name
    // Ao editar, o campo de título vem com o nome da música antiga quando o
    // item não tinha título próprio. Esse nome não é título do operador: manter
    // ele fazia a linha da liturgia mostrar a música antiga (caso real de usuário).
    const typedName = itemDraft.value.name.trim()
    const keepTypedName = preserveMeta && typedName !== '' && !isPreviousMusicName(typedName, previous)
    itemDraft.value = {
      ...itemDraft.value,
      musicId,
      durationMs:
        music.durationMs && music.durationMs > 0
          ? clampMomentDurationMs(music.durationMs)
          : 0,
      name: preserveMeta
        ? keepTypedName ? typedName : fullName
        : changed
          ? fullName
          : itemDraft.value.name.trim() || fullName,
      ...(changed && !preserveMeta ? { subtitle: '', notesHtml: '', notes: '' } : {}),
    }
  }

  /** O texto é só o nome da música anterior (catálogo ou nome gravado no item), não um título próprio. */
  function isPreviousMusicName(name: string, previousMusicId: number | null): boolean {
    const previousMusic =
      previousMusicId != null ? musicList.value.find((entry) => entry.id === previousMusicId) : undefined
    const names = new Set<string>()
    if (previousMusic) {
      if (previousMusic.displayLabel) names.add(previousMusic.displayLabel.trim())
      if (previousMusic.name) names.add(previousMusic.name.trim())
    }
    const editing = editingIndex.value != null ? currentItems.value[editingIndex.value] : undefined
    if (editing?.type === 'music' && !editing.complementaryTitle?.trim() && editing.name) {
      names.add(editing.name.trim())
    }
    return names.has(name)
  }

  function clearMusicPick() {
    if (itemDraft.value.musicId != null) musicRemovedFrom = itemDraft.value.musicId
    itemDraft.value = {
      ...itemDraft.value,
      musicId: null,
    }
  }

  function onBookPick(bookId: number) {
    itemDraft.value = {
      ...itemDraft.value,
      verseBookId: bookId,
      verseChapter: 1,
    }
    const book = bibleBooks.value.find((entry) => entry.id === bookId)
    if (book && !itemDraft.value.name.trim()) {
      itemDraft.value = {
        ...itemDraft.value,
        name: book.name,
      }
    }
  }

  function clearActionMessage() {
    lastActionMessageKey.value = null
  }

  function setActionMessage(messageKey: string | null) {
    lastActionMessageKey.value = messageKey
  }

  function setNotes(value: string) {
    currentNotes.value = value
  }

  return {
    weekdays,
    dayNotes,
    daySessionTimes,
    customLiturgies,
    selectedDay,
    selectedCustomIndex,
    siteProjectionItemId,
    videoProjectionItemId,
    selectedItemIndex,
    musicList,
    bibleBooks,
    musicSearchQuery,
    catalogLoading,
    lastActionMessageKey,
    itemDialogOpen,
    editingIndex,
    itemDialogLockedCategory,
    itemDialogHideTypePicker,
    itemDraft,
    customDialogOpen,
    newCustomName,
    cloneDialogOpen,
    cloneSourceKey,
    sessionStartedAt,
    countdownRunning,
    hydrated,
    currentItems,
    currentNotes,
    currentStartTime,
    currentEndTime,
    canStartCountdown,
    cloneSources,
    canCloneLiturgy,
    deletionLocked,
    currentTitleKey,
    currentCustomTitle,
    selectedItem,
    filteredMusic,
    selectedMusic,
    musicCatalogEmpty,
    isDraftValid,
    categoryOptions,
    complementaryTitleSuggestions,
    verseChapterOptions,
    hydrate,
    selectDay,
    importJaDays,
    countJaDuplicates,
    selectCustomLiturgy,
    setSessionStartFromInput,
    clearSessionStart,
    setSessionEndFromInput,
    clearSessionEnd,
    startCountdown,
    stopCountdown,
    openAddDialog,
    openAddSubItemDialog,
    openDroppedFilesDialog,
    setItemDraft,
    setMusicSearchQuery,
    setItemType,
    openEditDialog,
    closeItemDialog,
    saveItemDraft,
    setItemPlayer,
    setCategoryLook,
    setItemLook,
    removeItem,
    duplicateItem,
    clearAllItems,
    toggleDeletionLock,
    toggleItemDone,
    reorderItems,
    selectItem,
    playMusicMode,
    playPlaylistMode,
    playItemOnScreens,
    clearWebProjection,
    syncSiteProjectionState,
    openCustomDialog,
    closeCustomDialog,
    createCustomLiturgy,
    removeCustomLiturgy,
    openCloneDialog,
    closeCloneDialog,
    cloneLiturgyFromSelected,
    onMusicPick,
    exportLiturgy,
    importLiturgy,
    hasLiturgyContent: liturgyHasContent,
    refreshMusicCatalog,
    clearMusicPick,
    onBookPick,
    clearActionMessage,
    setActionMessage,
    setNotes,
    setItemDurationMs,
  }
})

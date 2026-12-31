<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { listFundoOptions, type FundoOption } from '@modules/albums/services/fundos-catalog'
import { listPlaylists } from '@modules/albums/services/playlist-storage'
import { useAnnouncementsStore } from '@modules/announcements/stores/useAnnouncementsStore'
import { getDesktopBridge, isDesktopApp } from '@shared/services/desktop-bridge'
import { appConfirm } from '@shared/composables/useAppConfirm'
import type {
  FileDialogFilter,
  PresentationEngine,
} from '@shared/types/desktop-bridge'

import {
  DEFAULT_LITURGY_COUNTDOWN_MS,
  DEFAULT_MOMENT_DURATION_MS,
  getTypeDotColor,
  INTERNAL_FILE_TYPES,
  LITURGY_TIMER_TOOLS,
  LITURGY_TYPE_GROUPS,
  MOMENT_DURATION_MAX_MS,
  MOMENT_DURATION_MIN_MS,
  MOMENT_DURATION_STEP_MS,
  TYPES_WITHOUT_DURATION,
  type LiturgyItemDraft,
  type LiturgyItemType,
  type LiturgyMusicOption,
} from '../types/liturgy'
import { probeMediaDurationMs } from '../services/media-probe'
import { useScheduledStore } from '../stores/useScheduledStore'
import { useExternalPlayerChoices } from '../composables/useExternalPlayerChoices'
import {
  importSljaAsLiturgyMusic,
  type SljaImportSource,
} from '../services/import-slja-to-liturgy'
import {
  formatMomentDuration,
  isLiturgyItemDraftValid,
  isValidLiturgyUrl,
  normalizeTimerTool,
} from '../services/liturgy-item-helpers'
import { PRESENTATION_EXTENSIONS, titleFromFilePath } from '../services/liturgy-file-detect'
import { normalizeLiturgyTimeHHmm } from '../services/liturgy-format'
import {
  fetchOnlineVideoInfo,
  fetchSiteLinkInfo,
  linkInfoDraftPatch,
  type LinkAutoFill,
} from '../services/link-info'
import { notesHtmlToPlainText, plainTextToNotesHtml } from '../services/rich-notes'
import LiturgyRichNotesEditor from './LiturgyRichNotesEditor.vue'
import LiturgyTitleColorPicker from './LiturgyTitleColorPicker.vue'

const props = defineProps<{
  refreshImportedCatalog?: () => Promise<void>
  open: boolean
  draft: LiturgyItemDraft
  isEditing: boolean
  isValid: boolean
  /** Sub-item: oculta tipo category e o select de categoria (já vinculada). */
  lockCategory?: boolean
  /** Toolbar: cria só categoria — oculta o seletor de tipo. */
  hideTypePicker?: boolean
  categoryOptions: Array<{ id: string; name: string }>
  complementaryTitleSuggestions: string[]
  musicOptions: LiturgyMusicOption[]
  musicQuery: string
  musicCatalogEmpty: boolean
  selectedMusic: LiturgyMusicOption | null
}>()

const emit = defineEmits<{
  close: []
  save: []
  'update:draft': [draft: LiturgyItemDraft]
  'update:musicQuery': [query: string]
  'pick-music': [musicId: number]
  'clear-music': []
  /** app#331: pós-import .slja — o pai recarrega o catálogo de músicas. */
  'slja-imported': [musicId: number]
}>()

const { t } = useI18n()
const showValidation = ref(false)
const filePickerBusy = ref(false)
const filePickerError = ref<string | null>(null)

const hasTypeSelection = computed(() => props.draft.type != null)
const isCategory = computed(() => props.draft.type === 'category')
const isMusic = computed(() => props.draft.type === 'music')
const isPlaylist = computed(() => props.draft.type === 'playlist')
const isAnnotation = computed(() => props.draft.type === 'annotation')
const isBackgroundMusic = computed(() => props.draft.type === 'background_music')
const isTimers = computed(() => props.draft.type === 'timers')
const isAnnouncement = computed(() => props.draft.type === 'announcement')

// app#331 RF-1: importar .slja direto no item de música
const sljaInputEl = ref<HTMLInputElement | null>(null)
const sljaImporting = ref(false)
const sljaMessage = ref('')
const sljaError = ref(false)
const sljaRun = ref(0)

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) {
      sljaRun.value += 1
      sljaImporting.value = false
      sljaMessage.value = ''
      sljaError.value = false
    }
  },
)

async function onImportSljaFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || sljaImporting.value) return
  const run = sljaRun.value
  sljaImporting.value = true
  sljaMessage.value = ''
  sljaError.value = false
  try {
    const source: SljaImportSource = {
      bytes: await file.arrayBuffer(),
      name: file.name,
    }
    const imported = await importSljaAsLiturgyMusic(source, {
      // Regra: banco só recebe com aprovação. Recusou = salva só no app
      // (local) — sem fricção, sem erro.
      confirmUpload: () =>
        appConfirm({
          title: t('liturgy.slja.uploadTitle', { name: file.name }),
          message: t('liturgy.slja.uploadMessage'),
          confirmLabel: t('liturgy.slja.uploadConfirm'),
          cancelLabel: t('liturgy.slja.uploadCancel'),
        }),
    })
    if (run !== sljaRun.value) return
    // web#174 (referência): recarrega o catálogo ANTES da seleção valer —
    // sem isso o id novo não existe em musicList, selectedMusic fica null
    // e o submit é bloqueado (música "não toca").
    await props.refreshImportedCatalog?.()
    if (run !== sljaRun.value) return
    emit('slja-imported', imported.displayMusicId)
    // seleção + título + duração num ÚNICO patch: props.draft aqui ainda é
    // stale — um segundo patch sobrescreveria o musicId do primeiro (race).
    patch({
      musicId: imported.displayMusicId,
      durationMs:
        imported.durationMs > 0 ? imported.durationMs : props.draft.durationMs,
      ...(props.draft.name.trim() ? {} : { name: imported.name }),
    })
    sljaMessage.value = imported.local
      ? t(
          imported.imagesOmitted
            ? 'liturgy.slja.importedLocalNoImages'
            : 'liturgy.slja.importedLocal',
          {
            name: imported.name,
            slides: imported.slides,
          },
        )
      : t('liturgy.slja.imported', {
          name: imported.name,
          slides: imported.slides,
        })
  } catch (error) {
    sljaError.value = true
    // slja-storage: quota do localStorage NÃO é mais engolida — informa
    // "armazenamento cheio" em vez de sucesso falso com dados perdidos.
    const isQuota =
      error instanceof DOMException &&
      (error.name === 'QuotaExceededError' || error.name === 'QuotaExceeded')
    sljaMessage.value = isQuota
      ? t('liturgy.slja.importStorageFull')
      : t('liturgy.slja.importFailed')
  } finally {
    if (run === sljaRun.value) sljaImporting.value = false
  }
}

const musicRequiredMissing = computed(
  () => isMusic.value && props.draft.musicId == null,
)
const playlistRequiredMissing = computed(
  () => isPlaylist.value && !props.draft.playlistId?.trim(),
)
const nameRequiredMissing = computed(() => props.draft.name.trim().length === 0)
const startTimeRequiredMissing = computed(
  () => isCategory.value && !normalizeLiturgyTimeHHmm(props.draft.startTime),
)
// SPEC t_50c9ac95 (A1): end é OPCIONAL — vazio não gera erro. MAS se
// preenchido e inválido (ex.: '99:99'), mostra erro (review deleg_3ba5e284):
// o helper rejeita o save e o usuário precisa saber por quê.
const endTimeRequiredMissing = computed(() => false)
const endTimeInvalidFilled = computed(
  () =>
    isCategory.value &&
    Boolean(props.draft.endTime) &&
    !normalizeLiturgyTimeHHmm(props.draft.endTime),
)
const endTimeFieldError = computed(() => endTimeInvalidFilled.value)
// Categoria OPCIONAL (paridade web ff8b481): sem erro de validação.
const categoryRequiredMissing = computed(() => false)

const durationLabel = computed(() => formatMomentDuration(props.draft.durationMs))

const showFilePath = computed(
  () =>
    props.draft.type != null && INTERNAL_FILE_TYPES.includes(props.draft.type),
)

const isImagesType = computed(() => props.draft.type === 'images')

const selectedFilePaths = computed(() => {
  if (props.draft.filePaths.length > 0) return props.draft.filePaths
  if (props.draft.filePath.trim()) return [props.draft.filePath.trim()]
  return [] as string[]
})

const fileButtonLabel = computed(() => {
  const hasFile = selectedFilePaths.value.length > 0
  const type = props.draft.type

  if (type === 'images') {
    return hasFile
      ? t('liturgy.fields.changeFilesButton')
      : t('liturgy.fields.selectFilesButton')
  }
  if (type === 'audio') {
    return hasFile
      ? t('liturgy.fields.changeAudioButton')
      : t('liturgy.fields.selectAudioButton')
  }
  if (type === 'video') {
    return hasFile
      ? t('liturgy.fields.changeVideoButton')
      : t('liturgy.fields.selectVideoButton')
  }
  if (type === 'pdf') {
    return hasFile
      ? t('liturgy.fields.changePdfButton')
      : t('liturgy.fields.selectPdfButton')
  }
  if (type === 'presentation') {
    return hasFile
      ? t('liturgy.fields.changePresentationButton')
      : t('liturgy.fields.selectPresentationButton')
  }
  return hasFile
    ? t('liturgy.fields.changeFileButton')
    : t('liturgy.fields.selectFileButton')
})

const showUrl = computed(
  () => props.draft.type === 'site' || props.draft.type === 'online_video',
)

const urlRequiredMissing = computed(
  () => showUrl.value && !isValidLiturgyUrl(props.draft.url),
)

const nameFieldError = computed(
  () => showValidation.value && nameRequiredMissing.value,
)
const startTimeFieldError = computed(
  () => showValidation.value && startTimeRequiredMissing.value,
)
// endTimeFieldError já declarado acima (endTimeInvalidFilled — review fix).
const musicFieldError = computed(
  () => showValidation.value && musicRequiredMissing.value,
)
const playlistFieldError = computed(
  () => showValidation.value && playlistRequiredMissing.value,
)
const fundoFieldError = computed(() => showValidation.value && !props.draft.fundoKey)
const timerFieldError = computed(() => showValidation.value && !props.draft.timerTool)
const announcementFieldError = computed(() => showValidation.value && !props.draft.announcementId)
const countdownFieldError = computed(
  () => showValidation.value && props.draft.timerTool === 'countdown' && props.draft.durationMs <= 0,
)
const categoryFieldError = computed(
  () => showValidation.value && categoryRequiredMissing.value,
)
const urlFieldError = computed(
  () => showValidation.value && urlRequiredMissing.value,
)

const showMusicResults = computed(
  () => isMusic.value && props.musicQuery.trim().length > 0,
)

const momentNameLabel = computed(() => {
  if (isCategory.value) return t('liturgy.dialog.categoryMomentName')
  if (isMusic.value) return t('liturgy.dialog.complementaryTitle')
  return t('liturgy.dialog.momentName')
})

const momentNamePlaceholder = computed(() => {
  if (isCategory.value) return t('liturgy.namePlaceholders.category')
  if (isMusic.value) return t('liturgy.dialog.complementaryTitlePlaceholder')
  return t('liturgy.dialog.momentNamePlaceholder')
})

const dialogTitle = computed(() => {
  if (props.isEditing && isCategory.value) {
    return t('liturgy.dialog.editCategoryTitle')
  }
  if (props.isEditing) return t('liturgy.dialog.editTitle')
  if (props.lockCategory) return t('liturgy.dialog.addSubItemTitle')
  if (props.hideTypePicker) return t('liturgy.dialog.addCategoryTitle')
  return t('liturgy.dialog.title')
})

const scheduledStore = useScheduledStore()
const rotationOptions = computed(() => scheduledStore.categories)
/** Playlists da Central de Mídia — relidas ao abrir o diálogo. */
const playlistOptions = ref(listPlaylists())
watch(
  () => props.open,
  (open) => {
    if (open) playlistOptions.value = listPlaylists()
  },
)

/** Fundos Musicais — relidos ao abrir o diálogo (nomes, ordem e downloads mudam lá). */
const fundoOptions = ref<FundoOption[]>([])
const fundosLoaded = ref(false)
watch(
  () => props.open && isBackgroundMusic.value,
  async (needed) => {
    if (!needed) return
    fundosLoaded.value = false
    fundoOptions.value = await listFundoOptions().catch(() => [])
    fundosLoaded.value = true
  },
  { immediate: true },
)
/** Avisos criados no módulo de Anúncios, separados pelas listas de lá. */
const announcementsStore = useAnnouncementsStore()
const announcementLists = computed(() => announcementsStore.lists.filter((list) => list.items.length > 0))

const fundoGroups = computed(() =>
  [
    { scope: 'system', labelKey: 'liturgy.fields.fundosSystem' },
    { scope: 'user', labelKey: 'liturgy.fields.fundosUser' },
  ]
    .map((group) => ({
      ...group,
      options: fundoOptions.value.filter((option) => option.scope === group.scope),
    }))
    .filter((group) => group.options.length > 0),
)

const typeGroups = computed(() => {
  const groups = LITURGY_TYPE_GROUPS.map((group) => ({
    ...group,
    types: props.lockCategory
      ? group.types.filter((chip) => chip.value !== 'category')
      : [...group.types],
  })).filter((group) => group.types.length > 0)

  if (props.draft.type === 'verse') {
    return [
      ...groups,
      {
        id: 'legacy' as const,
        labelKey: 'liturgy.dialog.groups.legacy',
        toneClass: 'primary' as const,
        types: [{ value: 'verse' as LiturgyItemType, dot: '#9ecaff' }],
      },
    ]
  }
  return groups
})

const showCategoryField = computed(
  () => hasTypeSelection.value && !isCategory.value && !props.lockCategory,
)

const showDurationTitleRow = computed(
  () =>
    isTimers.value
      ? props.draft.timerTool === 'countdown'
      : props.draft.type != null && !TYPES_WITHOUT_DURATION.includes(props.draft.type),
)

watch(
  () => props.open,
  (open) => {
    if (open) {
      showValidation.value = false
      filePickerError.value = null
    }
  },
)

watch(
  () => props.draft.type,
  () => {
    showValidation.value = false
  },
)


function patch(partial: Partial<LiturgyItemDraft>) {
  emit('update:draft', { ...props.draft, ...partial })
}

function selectType(type: LiturgyItemType) {
  if (sljaImporting.value) return
  if (props.lockCategory && type === 'category') return

  const previousType = props.draft.type
  const next: Partial<LiturgyItemDraft> = {
    type,
    accentColor: getTypeDotColor(type),
  }
  if (type === 'category') {
    next.durationMs = 0
    next.categoryId = null
  } else {
    if (previousType === 'category' || previousType == null) {
      next.durationMs =
        props.draft.durationMs > 0
          ? props.draft.durationMs
          : DEFAULT_MOMENT_DURATION_MS
    }
    if (TYPES_WITHOUT_DURATION.includes(type)) next.durationMs = 0
    next.categoryId = props.draft.categoryId ?? null
    next.startTime = ''
    next.endTime = ''
  }
  if (type !== 'music') {
    next.musicId = null
  } else if (previousType !== 'music') {
    next.name = ''
  }
  if (type !== 'playlist') {
    next.playlistId = null
  } else if (previousType !== 'playlist') {
    next.name = ''
    next.subtitle = ''
  }
  // Recurso interno: o nome vem da escolha; ao sair dele, não sobra no outro tipo.
  const resources: Array<LiturgyItemType | null> = [
    'background_music',
    'timers',
    'sabbath_school',
    'announcement',
  ]
  if (type !== previousType && (resources.includes(type) || resources.includes(previousType))) {
    next.name = type === 'sabbath_school' ? t('liturgy.types.sabbath_school') : ''
    next.durationMs = 0
    next.fundoKey = null
    next.fundoTitle = ''
    next.timerTool = null
    next.announcementId = null
  }
  patch(next)
  if (type !== 'music') {
    emit('update:musicQuery', '')
  }
}

function bumpDuration(deltaSteps: number) {
  const next = props.draft.durationMs + deltaSteps * MOMENT_DURATION_STEP_MS
  const clamped = Math.min(
    MOMENT_DURATION_MAX_MS,
    Math.max(MOMENT_DURATION_MIN_MS, next),
  )
  patch({ durationMs: clamped })
}

function onNameInput(event: Event) {
  patch({ name: (event.target as HTMLInputElement).value })
}

/**
 * Editar: trocou a música, o arquivo ou o link → lembra o operador de revisar
 * o título descritivo (Sim foca o campo; Não só esconde o aviso).
 */
const nameInputEl = ref<HTMLInputElement | null>(null)
const detailsInputEl = ref<HTMLTextAreaElement | null>(null)
const titleReviewPrompt = ref(false)
/** Mesmo aviso para "Anotações e Detalhes", só quando já há texto nelas. */
const notesReviewPrompt = ref(false)
const titleReviewEl = ref<HTMLElement | null>(null)
const notesReviewEl = ref<HTMLElement | null>(null)

/** O aviso nasce no fim da área com rolagem: rola até ele para não ficar cortado. */
function revealReviewPrompts() {
  void nextTick(() => {
    for (const el of [titleReviewEl.value, notesReviewEl.value]) {
      el?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
    }
  })
}
let sourceBaseline: string | null = null
let lastPromptedSource: string | null = null

function draftSourceKey(draft: LiturgyItemDraft): string {
  return JSON.stringify([
    draft.type,
    draft.musicId ?? null,
    (draft.filePath ?? '').trim(),
    (draft.filePaths ?? []).join('|'),
    (draft.url ?? '').trim(),
    draft.playlistId ?? null,
    draft.fundoKey ?? null,
    draft.timerTool ?? null,
    draft.announcementId ?? null,
  ])
}

watch(
  () => [props.open, props.isEditing] as const,
  ([isOpen, editing]) => {
    titleReviewPrompt.value = false
    notesReviewPrompt.value = false
    lastPromptedSource = null
    sourceBaseline = isOpen && editing ? draftSourceKey(props.draft) : null
  },
  { immediate: true },
)

watch(
  () => draftSourceKey(props.draft),
  (key) => {
    if (sourceBaseline == null || isCategory.value || isAnnotation.value) return
    if (key === sourceBaseline) {
      titleReviewPrompt.value = false
      notesReviewPrompt.value = false
      lastPromptedSource = null
      return
    }
    if (key === lastPromptedSource) return
    lastPromptedSource = key
    titleReviewPrompt.value = true
    notesReviewPrompt.value = (props.draft.subtitle ?? '').trim() !== ''
    revealReviewPrompts()
  },
)

function onTitleReviewYes() {
  titleReviewPrompt.value = false
  void nextTick(() => {
    nameInputEl.value?.focus()
    nameInputEl.value?.select()
  })
}

function onTitleReviewNo() {
  titleReviewPrompt.value = false
}

function onNotesReviewYes() {
  notesReviewPrompt.value = false
  void nextTick(() => {
    detailsInputEl.value?.focus()
    detailsInputEl.value?.select()
  })
}

function onNotesReviewNo() {
  notesReviewPrompt.value = false
}

function readTimeInput(id: string): string {
  const input = document.getElementById(id) as HTMLInputElement | null
  return input?.value ?? ''
}

function asDraftTime(raw: string): string {
  return normalizeLiturgyTimeHHmm(raw) ?? raw.trim()
}

function onStartTimeInput(event: Event) {
  patch({ startTime: asDraftTime((event.target as HTMLInputElement).value) })
}

function onEndTimeInput(event: Event) {
  patch({ endTime: asDraftTime((event.target as HTMLInputElement).value) })
}

function onDetailsInput(event: Event) {
  patch({ subtitle: (event.target as HTMLTextAreaElement).value })
}

// Anotação antiga (só texto) abre no editor como HTML equivalente
const annotationHtml = computed(
  () => props.draft.notesHtml || plainTextToNotesHtml(props.draft.subtitle ?? ''),
)

function onRichNotesInput(html: string) {
  patch({ notesHtml: html, subtitle: notesHtmlToPlainText(html) })
}

function onUrlInput(event: Event) {
  const url = (event.target as HTMLInputElement).value
  patch({ url })
  scheduleLinkInfo(url)
}

// Vídeo online e site: ao colar o link, preenche título, anotações (canal/site + descrição) e duração
const LINK_INFO_DEBOUNCE_MS = 400
const linkInfoLoading = ref<'video' | 'site' | null>(null)
let linkInfoTimer: ReturnType<typeof setTimeout> | null = null
let linkInfoRun = 0
let linkInfoUrl = ''
let linkAutoFilled: LinkAutoFill = { name: '', subtitle: '' }

function linkInfoKind(): 'video' | 'site' | null {
  if (props.draft.type === 'online_video') return 'video'
  // Página de outro site só é lida pelo desktop (o navegador bloqueia por CORS)
  if (props.draft.type === 'site' && getDesktopBridge()?.siteInfo) return 'site'
  return null
}

function cancelLinkInfo() {
  if (linkInfoTimer) clearTimeout(linkInfoTimer)
  linkInfoTimer = null
  linkInfoRun += 1
  linkInfoLoading.value = null
}

function scheduleLinkInfo(url: string) {
  const kind = linkInfoKind()
  if (!kind) return
  const trimmed = url.trim()
  if (trimmed && trimmed === linkInfoUrl) return
  cancelLinkInfo()
  linkInfoUrl = ''
  if (!trimmed) return
  linkInfoTimer = setTimeout(() => void loadLinkInfo(kind, trimmed), LINK_INFO_DEBOUNCE_MS)
}

async function loadLinkInfo(kind: 'video' | 'site', url: string) {
  linkInfoTimer = null
  const run = ++linkInfoRun
  linkInfoUrl = url
  linkInfoLoading.value = kind
  const bridge = getDesktopBridge()
  const deps = { ytInfo: bridge?.ytInfo, siteInfo: bridge?.siteInfo }
  const info = kind === 'video' ? await fetchOnlineVideoInfo(url, deps) : await fetchSiteLinkInfo(url, deps)
  if (run !== linkInfoRun) return
  linkInfoLoading.value = null
  if (!info) {
    linkInfoUrl = ''
    return
  }
  if (linkInfoKind() !== kind || props.draft.url.trim() !== url) return
  const next = linkInfoDraftPatch(
    props.draft,
    info,
    (name) => t(kind === 'video' ? 'liturgy.dialog.videoChannel' : 'liturgy.dialog.siteName', { name }),
    linkAutoFilled,
  )
  linkAutoFilled = { name: next.name ?? '', subtitle: next.subtitle ?? '' }
  patch(next)
}

watch(
  () => props.open,
  () => {
    cancelLinkInfo()
    linkInfoUrl = props.draft.url.trim()
    linkAutoFilled = { name: '', subtitle: '' }
  },
)

onBeforeUnmount(cancelLinkInfo)

function fileFiltersForType(type: LiturgyItemType | null): FileDialogFilter[] {
  const all = { name: t('liturgy.fileFilters.all'), extensions: ['*'] }
  switch (type) {
    case 'audio':
      return [
        { name: t('liturgy.fileFilters.audio'), extensions: ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'wma'] },
        all,
      ]
    case 'video':
      return [
        { name: t('liturgy.fileFilters.video'), extensions: ['mp4', 'mkv', 'avi', 'mov', 'wmv', 'webm'] },
        all,
      ]
    case 'images':
      return [
        {
          name: t('liturgy.fileFilters.images'),
          extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg'],
        },
        all,
      ]
    case 'pdf':
      return [
        { name: t('liturgy.fileFilters.pdf'), extensions: ['pdf'] },
        all,
      ]
    case 'presentation':
      return [
        { name: t('liturgy.fileFilters.presentation'), extensions: [...PRESENTATION_EXTENSIONS] },
        all,
      ]
    default:
      return [
        {
          name: t('liturgy.fileFilters.media'),
          extensions: [
            'mp4',
            'mkv',
            'avi',
            'mov',
            'wmv',
            'webm',
            'jpg',
            'jpeg',
            'png',
            'gif',
            'webp',
            'pdf',
            ...PRESENTATION_EXTENSIONS,
          ],
        },
        { name: t('liturgy.fileFilters.all'), extensions: ['*'] },
      ]
  }
}

async function selectLocalFile() {
  filePickerError.value = null
  if (!isDesktopApp()) {
    filePickerError.value = t('liturgy.fields.fileDesktopOnly')
    return
  }

  const bridge = getDesktopBridge()
  if (!bridge?.dialog?.openFile) {
    filePickerError.value = t('liturgy.fields.fileDesktopOnly')
    return
  }

  const multiple = isImagesType.value
  filePickerBusy.value = true
  try {
    const result = await bridge.dialog.openFile({
      title: fileButtonLabel.value,
      filters: fileFiltersForType(props.draft.type),
      multiple,
    })
    if (!result) return

    const paths = (Array.isArray(result) ? result : [result])
      .map((entry) => String(entry).trim())
      .filter(Boolean)
    if (paths.length === 0) return

    const next: Partial<LiturgyItemDraft> = {
      filePath: paths[0]! /* length check acima garante índice 0 */,
      filePaths: multiple ? paths : [],
    }
    // Duração automática de mídia local (vídeo/áudio) via ffprobe.
    if (!multiple && paths[0]) {
      const probed = await probeMediaDurationMs(paths[0])
      if (probed > 0) next.durationMs = probed
    }
    // Criar: trocar arquivo força título do novo e limpa anotações do anterior.
    // Editar: mantém título e anotações já digitados (só path/duração mudam).
    // Campo vazio recebe o nome; o mesmo arquivo de novo não mexe em nada.
    const previous = (props.draft.filePath ?? '').trim()
    const changed = Boolean(previous) && previous !== paths[0]
    const preserveMeta = props.isEditing && changed
    if (!preserveMeta && (changed || !props.draft.name.trim())) {
      if (multiple && paths.length > 1) {
        next.name = t('liturgy.fields.filesSelected', { count: paths.length })
      } else {
        next.name = titleFromFilePath(paths[0]!)
      }
    }
    if (changed && !props.isEditing) {
      Object.assign(next, { subtitle: '', notesHtml: '', notes: '' })
    }
    patch(next)
  } finally {
    filePickerBusy.value = false
  }
}

function onCategoryChange(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  patch({ categoryId: value || null })
}

/** Rotação agendada: campo PRÓPRIO — nunca move o item na árvore da liturgia. */
function onRotationChange(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  patch({ scheduledRotationId: value || null })
}

/** Playlist da Central: preenche nome e subtítulo ("N músicas") ao escolher. */
function onPlaylistChange(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  const playlist = listPlaylists().find((entry) => entry.id === value)
  if (!playlist) {
    patch({ playlistId: null })
    return
  }
  const count = playlist.items.length
  patch({
    playlistId: playlist.id,
    name: playlist.name,
    subtitle:
      count === 1
        ? t('liturgy.messages.playlistTrackCountOne')
        : t('liturgy.messages.playlistTrackCount', { count }),
  })
}

/** Título ainda vazio ou igual ao da escolha anterior: acompanha a nova. */
function nameForChoice(previous: string, next: string): string {
  const current = props.draft.name.trim()
  return !current || current === previous ? next : props.draft.name
}

function onFundoChange(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  const fundo = fundoOptions.value.find((option) => option.key === value)
  const title = fundo?.title ?? ''
  patch({
    fundoKey: fundo?.key ?? null,
    fundoTitle: title,
    name: nameForChoice(props.draft.fundoTitle ?? '', title),
  })
}

function onAnnouncementChange(event: Event) {
  const next = announcementsStore.findAnnouncement((event.target as HTMLSelectElement).value)
  const previous = announcementsStore.findAnnouncement(props.draft.announcementId ?? '')
  patch({
    announcementId: next?.id ?? null,
    name: nameForChoice(previous?.title.trim() ?? '', next?.title.trim() ?? ''),
  })
}

function onTimerToolChange(event: Event) {
  const tool = normalizeTimerTool((event.target as HTMLSelectElement).value)
  const previous = props.draft.timerTool ? t(`utilities.${props.draft.timerTool}`) : ''
  patch({
    timerTool: tool,
    name: nameForChoice(previous, tool ? t(`utilities.${tool}`) : ''),
    durationMs: tool === 'countdown' ? props.draft.durationMs || DEFAULT_LITURGY_COUNTDOWN_MS : 0,
  })
}

const { loadPlayerChoices } = useExternalPlayerChoices()
watch(
  () => [props.open, props.draft.type] as const,
  ([open, type]) => {
    if (open && (type === 'audio' || type === 'video')) {
      void loadPlayerChoices([props.draft.playerId])
    }
  },
  { immediate: true },
)

/** Opções de motor PPTX: as 3 fixas + "Outro app…" (custom com executável). */
const engineOptions = ref<PresentationEngine[]>([
  'auto',
  'powerpoint',
  'libreoffice',
  'custom',
])

/**
 * Troca o motor do item. Escolhendo 'custom', abre o seletor de aplicativo
 * e só aplica se o usuário escolher um executável válido.
 */
async function onEngineChange(option: PresentationEngine) {
  if (option !== 'custom') {
    patch({ presentationEngine: option })
    return
  }
  const bridge = getDesktopBridge()
  if (!bridge?.dialog?.openFile || !bridge?.presentation?.setCustomApp) {
    patch({ presentationEngine: 'custom' })
    return
  }
  try {
    const picked = await bridge.dialog.openFile({
      title: t('liturgy.fields.customAppTitle'),
      multiple: false,
    })
    const appPath = Array.isArray(picked) ? picked[0] : picked
    if (typeof appPath === 'string' && appPath.trim()) {
      const ok = await bridge.presentation.setCustomApp(appPath.trim())
      if (ok) patch({ presentationEngine: 'custom' })
    }
  } catch {
    /* usuário cancelou — mantém o engine atual */
  }
}

function onMusicQueryInput(event: Event) {
  emit('update:musicQuery', (event.target as HTMLInputElement).value)
}

function pickMusic(musicId: number) {
  emit('pick-music', musicId)
  emit('update:musicQuery', '')
}

function clearMusic() {
  emit('clear-music')
  emit('update:musicQuery', '')
}

function onSubmit(event: Event) {
  if (sljaImporting.value) {
    event.preventDefault()
    return
  }
  event.preventDefault()

  const nextDraft = isCategory.value
    ? {
        ...props.draft,
        startTime: asDraftTime(readTimeInput('moment-start-time') || props.draft.startTime),
        endTime: asDraftTime(readTimeInput('moment-end-time') || props.draft.endTime),
      }
    : { ...props.draft }

  emit('update:draft', nextDraft)

  if (!isLiturgyItemDraftValid(nextDraft)) {
    showValidation.value = true
    if (nextDraft.name.trim().length === 0) {
      document.getElementById('moment-name')?.focus()
    } else if (isCategory.value && !normalizeLiturgyTimeHHmm(nextDraft.startTime)) {
      document.getElementById('moment-start-time')?.focus()
    } else if (
      isCategory.value &&
      nextDraft.endTime &&
      !normalizeLiturgyTimeHHmm(nextDraft.endTime)
    ) {
      document.getElementById('moment-end-time')?.focus()
    }
    return
  }

  showValidation.value = false
  emit('save')
}

/** Pontos claros (ex.: branco) precisam de contorno no tema escuro. */
function isLightDot(hex: string): boolean {
  const value = hex.replace('#', '')
  if (value.length !== 6) return false
  const r = Number.parseInt(value.slice(0, 2), 16)
  const g = Number.parseInt(value.slice(2, 4), 16)
  const b = Number.parseInt(value.slice(4, 6), 16)
  return (r * 299 + g * 587 + b * 114) / 1000 > 180
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="moment-dialog-backdrop"
    >
      <section
        class="moment-dialog"
        role="dialog"
        aria-modal="true"
        :aria-label="dialogTitle"
      >
        <header class="moment-dialog__header">
          <div class="moment-dialog__heading">
            <div
              class="moment-dialog__badge"
              aria-hidden="true"
            >
              <i class="ti ti-plus" />
            </div>
            <h2 class="moment-dialog__title">
              {{ dialogTitle }}
            </h2>
          </div>
          <button
            type="button"
            class="moment-dialog__close"
            :aria-label="t('liturgy.actions.discard')"
            :disabled="sljaImporting"
              @click="!sljaImporting && emit('close')"
          >
            <i
              class="ti ti-x"
              aria-hidden="true"
            />
          </button>
        </header>

        <form
          class="moment-dialog__form"
          novalidate
          @submit="onSubmit"
        >
          <div class="moment-dialog__body">
          <div
            v-if="!hideTypePicker"
            class="moment-dialog__section"
          >
            <span class="moment-dialog__label">
              {{ t('liturgy.dialog.itemType') }}
            </span>

            <div
              class="moment-dialog__type-panel"
              :class="{
                'moment-dialog__type-panel--has-selection': hasTypeSelection,
              }"
            >
              <div
                v-for="(group, groupIndex) in typeGroups"
                :key="group.id"
                class="moment-dialog__group"
                :class="{ 'moment-dialog__group--divided': groupIndex > 0 }"
              >
                <p
                  class="moment-dialog__group-label"
                  :class="`moment-dialog__group-label--${group.toneClass}`"
                >
                  {{ t(group.labelKey) }}
                </p>
                <div class="moment-dialog__chips">
                  <button
                    v-for="chip in group.types"
                    :key="chip.value"
                    type="button"
                    class="moment-dialog__chip"
                    :class="{
                      'moment-dialog__chip--active': draft.type === chip.value,
                      'moment-dialog__chip--muted':
                        hasTypeSelection && draft.type !== chip.value,
                    }"
                    :title="t(`liturgy.typeDescriptions.${chip.value}`)"
                    :disabled="sljaImporting"
                    @click="selectType(chip.value)"
                  >
                    <span
                      class="moment-dialog__dot"
                      :class="{ 'moment-dialog__dot--light': isLightDot(chip.dot) }"
                      :style="{ backgroundColor: chip.dot, boxShadow: `0 0 8px ${chip.dot}99` }"
                      aria-hidden="true"
                    />
                    {{ t(`liturgy.types.${chip.value}`) }}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <template v-if="hasTypeSelection">
          <div
            v-if="showUrl"
            class="moment-dialog__section"
          >
            <label
              class="moment-dialog__label"
              :class="{ 'moment-dialog__label--error': urlFieldError }"
              for="moment-url"
            >
              {{ t('liturgy.fields.url') }}
              <span
                class="moment-dialog__required"
                aria-hidden="true"
              >*</span>
            </label>
            <input
              id="moment-url"
              class="moment-dialog__input"
              :class="{ 'moment-dialog__input--error': urlFieldError }"
              type="url"
              :value="draft.url"
              placeholder="https://"
              :aria-invalid="urlFieldError"
              @input="onUrlInput"
            >
            <p
              v-if="linkInfoLoading"
              class="moment-dialog__hint"
              role="status"
            >
              {{ t(linkInfoLoading === 'video' ? 'liturgy.dialog.videoInfoLoading' : 'liturgy.dialog.siteInfoLoading') }}
            </p>
            <p
              v-if="urlFieldError"
              class="moment-dialog__field-error"
            >
              {{ t('liturgy.dialog.urlInvalid') }}
            </p>
          </div>

          <div
            v-if="isMusic"
            class="moment-dialog__section"
          >
            <label
              class="moment-dialog__label"
              :class="{ 'moment-dialog__label--error': musicFieldError }"
              for="moment-music-search"
            >
              {{ t('liturgy.fields.selectMusic') }}
              <span
                class="moment-dialog__required"
                aria-hidden="true"
              >*</span>
            </label>

            <div
              class="moment-dialog__music"
              :class="{ 'moment-dialog__music--error': musicFieldError }"
            >
              <div
                class="moment-dialog__music-search"
                :class="{ 'moment-dialog__music-search--error': musicFieldError }"
              >
                <i
                  class="ti ti-search"
                  aria-hidden="true"
                />
                <input
                  id="moment-music-search"
                  class="moment-dialog__music-input"
                  type="search"
                  :value="musicQuery"
                  :placeholder="t('liturgy.fields.searchMusic')"
                  :aria-invalid="musicFieldError"
                  autocomplete="off"
                  @input="onMusicQueryInput"
                >
              </div>

              <ul
                v-if="showMusicResults && musicOptions.length > 0"
                class="moment-dialog__music-results"
                role="listbox"
              >
                <li
                  v-for="option in musicOptions"
                  :key="option.id"
                >
                  <button
                    type="button"
                    class="moment-dialog__music-option"
                    :class="{
                      'moment-dialog__music-option--active':
                        draft.musicId === option.id,
                      'moment-dialog__music-option--disabled': option.disabled,
                    }"
                    role="option"
                    :aria-selected="draft.musicId === option.id"
                    :disabled="option.disabled"
                    :aria-disabled="option.disabled ? 'true' : undefined"
                    @click="pickMusic(option.id)"
                  >
                    <span class="moment-dialog__music-option-title">
                      {{ option.displayLabel }}
                    </span>
                    <span class="moment-dialog__music-option-meta">
                      {{ option.albumNames }}
                    </span>
                    <span v-if="option.disabled" class="moment-dialog__music-option-disabled">
                      <i class="ti ti-eye-off" aria-hidden="true" />
                      {{ t('liturgy.fields.albumDisabled') }}
                    </span>
                  </button>
                </li>
              </ul>

              <p
                v-else-if="showMusicResults"
                class="moment-dialog__type-hint"
              >
                {{ t('liturgy.messages.catalogEmpty') }}
              </p>

              <p
                v-else-if="musicCatalogEmpty"
                class="moment-dialog__type-hint"
              >
                {{ t('liturgy.messages.catalogEmpty') }}
              </p>

              <div
                v-if="selectedMusic"
                class="moment-dialog__music-selected"
              >
                <div class="moment-dialog__music-selected-text">
                  <span class="moment-dialog__music-selected-label">
                    {{ selectedMusic.displayLabel }}
                  </span>
                  <span
                    v-if="selectedMusic.albumNames"
                    class="moment-dialog__music-selected-meta"
                  >
                    {{ selectedMusic.albumNames }}
                  </span>
                </div>
                <button
                  type="button"
                  class="moment-dialog__music-clear"
                  :aria-label="t('liturgy.actions.discard')"
                  @click="clearMusic"
                >
                  <i
                    class="ti ti-x"
                    aria-hidden="true"
                  />
                </button>
              </div>

              <!-- app#331 RF-1: importar .slja direto no item de música -->
              <div class="moment-dialog__music-import">
                <input
                  ref="sljaInputEl"
                  type="file"
                  accept=".slja,.zip"
                  class="moment-dialog__slja-input"
                  data-testid="slja-file-input"
                  @change="onImportSljaFile"
                >
                <button
                  type="button"
                  class="moment-dialog__slja-btn"
                  data-testid="slja-import-btn"
                  :disabled="sljaImporting"
                  @click="sljaInputEl?.click()"
                >
                  <i
                    class="ti ti-file-zip"
                    aria-hidden="true"
                  />
                  {{ sljaImporting
                    ? t('liturgy.slja.importing')
                    : t('liturgy.slja.importButton') }}
                </button>
                <p
                  v-if="sljaMessage"
                  class="moment-dialog__slja-message"
                  :class="{
                    'moment-dialog__slja-message--error': sljaError,
                  }"
                  role="status"
                >
                  {{ sljaMessage }}
                </p>
              </div>
            </div>
          </div>

          <div
            class="moment-dialog__row"
            :class="{
              'moment-dialog__row--name-only': !showDurationTitleRow && !showCategoryField,
              'moment-dialog__row--with-category': showDurationTitleRow && showCategoryField,
              'moment-dialog__row--title-category': !showDurationTitleRow && showCategoryField,
              'moment-dialog__row--duration-title':
                showDurationTitleRow && !showCategoryField,
            }"
          >
            <div
              v-if="showDurationTitleRow"
              class="moment-dialog__section moment-dialog__section--duration"
            >
              <span class="moment-dialog__label">
                {{ t('liturgy.dialog.duration') }}
              </span>
              <div class="moment-dialog__stepper">
                <button
                  type="button"
                  class="moment-dialog__step-btn"
                  :aria-label="t('liturgy.dialog.durationDecrease')"
                  @click="bumpDuration(-1)"
                >
                  <i
                    class="ti ti-minus"
                    aria-hidden="true"
                  />
                </button>
                <span class="moment-dialog__step-value">
                  {{ durationLabel }}
                </span>
                <button
                  type="button"
                  class="moment-dialog__step-btn"
                  :aria-label="t('liturgy.dialog.durationIncrease')"
                  @click="bumpDuration(1)"
                >
                  <i
                    class="ti ti-plus"
                    aria-hidden="true"
                  />
                </button>
              </div>
              <p
                v-if="countdownFieldError"
                class="moment-dialog__error"
              >
                {{ t('liturgy.fields.countdownRequired') }}
              </p>
            </div>

            <div class="moment-dialog__section">
              <p
                v-if="isCategory"
                class="moment-dialog__type-hint"
              >
                {{ t('liturgy.typeDescriptions.category') }}
              </p>
              <label
                class="moment-dialog__label"
                :class="{ 'moment-dialog__label--error': nameFieldError }"
                for="moment-name"
              >
                {{ momentNameLabel }}
                <span
                  class="moment-dialog__required"
                  aria-hidden="true"
                >*</span>
              </label>
              <div
                class="moment-dialog__name-row"
                :class="{ 'moment-dialog__name-row--color': isAnnotation }"
              >
                <LiturgyTitleColorPicker
                  v-if="isAnnotation"
                  :model-value="draft.titleColor ?? ''"
                  @update:model-value="patch({ titleColor: $event })"
                />
                <input
                  id="moment-name"
                  ref="nameInputEl"
                  class="moment-dialog__input"
                  :class="{ 'moment-dialog__input--error': nameFieldError }"
                  :style="isAnnotation && draft.titleColor ? { color: draft.titleColor } : undefined"
                  type="text"
                  :value="draft.name"
                  :placeholder="momentNamePlaceholder"
                  :list="isMusic ? 'moment-complementary-titles' : undefined"
                  :aria-invalid="nameFieldError"
                  :aria-required="true"
                  autocomplete="off"
                  @input="onNameInput"
                >
              </div>
              <div
                v-if="titleReviewPrompt"
                ref="titleReviewEl"
                class="moment-dialog__title-review"
                role="status"
              >
                <span class="moment-dialog__title-review-text">{{ t('liturgy.dialog.titleReviewPrompt') }}</span>
                <button
                  type="button"
                  class="moment-dialog__title-review-btn moment-dialog__title-review-btn--yes"
                  @click="onTitleReviewYes"
                >
                  {{ t('liturgy.dialog.titleReviewYes') }}
                </button>
                <button
                  type="button"
                  class="moment-dialog__title-review-btn"
                  @click="onTitleReviewNo"
                >
                  {{ t('liturgy.dialog.titleReviewNo') }}
                </button>
              </div>
              <datalist
                v-if="isMusic && complementaryTitleSuggestions.length > 0"
                id="moment-complementary-titles"
              >
                <option
                  v-for="title in complementaryTitleSuggestions"
                  :key="title"
                  :value="title"
                />
              </datalist>
            </div>

            <div
              v-if="isCategory"
              class="moment-dialog__times"
            >
              <div class="moment-dialog__section moment-dialog__section--start-time">
                <label
                  class="moment-dialog__label"
                  :class="{ 'moment-dialog__label--error': startTimeFieldError }"
                  for="moment-start-time"
                >
                  {{ t('liturgy.dialog.categoryStartTime') }}
                  <span
                    class="moment-dialog__required"
                    aria-hidden="true"
                  >*</span>
                </label>
                <input
                  id="moment-start-time"
                  class="moment-dialog__input moment-dialog__input--time"
                  :class="{ 'moment-dialog__input--error': startTimeFieldError }"
                  type="time"
                  step="60"
                  :value="draft.startTime"
                  :aria-label="t('liturgy.dialog.categoryStartTime')"
                  :aria-invalid="startTimeFieldError"
                  :aria-required="true"
                  @input="onStartTimeInput"
                  @change="onStartTimeInput"
                >
                <p
                  v-if="startTimeFieldError"
                  class="moment-dialog__field-error"
                >
                  {{ t('liturgy.dialog.categoryTimeRequired') }}
                </p>
              </div>

              <div class="moment-dialog__section moment-dialog__section--end-time">
                <label
                  class="moment-dialog__label"
                  :class="{ 'moment-dialog__label--error': endTimeFieldError }"
                  for="moment-end-time"
                >
                  {{ t('liturgy.dialog.categoryEndTime') }}
                  <!-- SPEC t_50c9ac95 (A1): fim OPCIONAL — sem '*' nem erro. -->
                </label>
                <input
                  id="moment-end-time"
                  class="moment-dialog__input moment-dialog__input--time"
                  :class="{ 'moment-dialog__input--error': endTimeFieldError }"
                  type="time"
                  step="60"
                  :value="draft.endTime"
                  :aria-label="t('liturgy.dialog.categoryEndTime')"
                  :aria-invalid="endTimeFieldError"
                  :aria-required="false"
                  @input="onEndTimeInput"
                  @change="onEndTimeInput"
                >
                <p
                  v-if="endTimeFieldError"
                  class="moment-dialog__field-error"
                >
                  {{ t('liturgy.dialog.categoryTimeRequired') }}
                </p>
              </div>
            </div>

            <div
              v-if="draft.type === 'scheduled'"
              class="moment-dialog__section"
            >
              <label
                class="moment-dialog__label"
                :class="{ 'moment-dialog__label--error': categoryFieldError }"
                for="moment-rotation"
              >
                {{
                  t('liturgy.dialog.rotationField')
                }}
                <span
                  class="moment-dialog__required"
                  aria-hidden="true"
                >*</span>
              </label>
              <select
                id="moment-rotation"
                class="moment-dialog__input moment-dialog__select"
                :value="draft.scheduledRotationId ?? ''"
                :aria-invalid="categoryFieldError"
                @change="onRotationChange"
              >
                <option value="">
                  {{ t('liturgy.dialog.categoryPlaceholder') }}
                </option>
                <option
                  v-for="option in rotationOptions"
                  :key="option.id"
                  :value="option.id"
                >
                  {{ option.name }}
                </option>
              </select>
              <p
                v-if="categoryFieldError"
                class="moment-dialog__error"
              >
                {{ t('liturgy.dialog.categoryRequired') }}
              </p>
            </div>
            <div
              v-if="isPlaylist"
              class="moment-dialog__section"
            >
              <label
                class="moment-dialog__label"
                :class="{ 'moment-dialog__label--error': playlistFieldError }"
                for="moment-playlist"
              >
                {{ t('liturgy.fields.selectPlaylist') }}
                <span
                  class="moment-dialog__required"
                  aria-hidden="true"
                >*</span>
              </label>
              <select
                id="moment-playlist"
                class="moment-dialog__input moment-dialog__select"
                :class="{ 'moment-dialog__input--error': playlistFieldError }"
                data-testid="moment-playlist"
                :value="draft.playlistId ?? ''"
                :aria-invalid="playlistFieldError"
                @change="onPlaylistChange"
              >
                <option value="">
                  {{ t('liturgy.fields.playlistPlaceholder') }}
                </option>
                <option
                  v-for="option in playlistOptions"
                  :key="option.id"
                  :value="option.id"
                >
                  {{ option.name }}
                </option>
              </select>
              <p
                v-if="playlistOptions.length === 0"
                class="moment-dialog__hint"
              >
                {{ t('liturgy.messages.playlistCatalogEmpty') }}
              </p>
              <p
                v-if="playlistFieldError"
                class="moment-dialog__error"
              >
                {{ t('liturgy.fields.playlistRequired') }}
              </p>
            </div>
            <div
              v-if="isBackgroundMusic"
              class="moment-dialog__section moment-dialog__section--resource"
            >
              <label
                class="moment-dialog__label"
                :class="{ 'moment-dialog__label--error': fundoFieldError }"
                for="moment-fundo"
              >
                {{ t('liturgy.fields.selectFundo') }}
                <span
                  class="moment-dialog__required"
                  aria-hidden="true"
                >*</span>
              </label>
              <select
                id="moment-fundo"
                class="moment-dialog__input moment-dialog__select"
                :class="{ 'moment-dialog__input--error': fundoFieldError }"
                data-testid="moment-fundo"
                :value="draft.fundoKey ?? ''"
                :aria-invalid="fundoFieldError"
                @change="onFundoChange"
              >
                <option value="">
                  {{ t('liturgy.fields.fundoPlaceholder') }}
                </option>
                <optgroup
                  v-for="group in fundoGroups"
                  :key="group.scope"
                  :label="t(group.labelKey)"
                >
                  <option
                    v-for="option in group.options"
                    :key="option.key"
                    :value="option.key"
                    :disabled="!option.downloaded"
                  >
                    {{ option.downloaded ? option.title : t('liturgy.fields.fundoNotDownloaded', { name: option.title }) }}
                  </option>
                </optgroup>
              </select>
              <p
                v-if="fundosLoaded && !fundoOptions.some((option) => option.downloaded)"
                class="moment-dialog__hint"
              >
                {{ t('liturgy.fields.fundosEmpty') }}
              </p>
              <p
                v-if="fundoFieldError"
                class="moment-dialog__error"
              >
                {{ t('liturgy.fields.fundoRequired') }}
              </p>
            </div>
            <div
              v-if="isTimers"
              class="moment-dialog__section moment-dialog__section--resource"
            >
              <label
                class="moment-dialog__label"
                :class="{ 'moment-dialog__label--error': timerFieldError }"
                for="moment-timer-tool"
              >
                {{ t('liturgy.fields.selectTimer') }}
                <span
                  class="moment-dialog__required"
                  aria-hidden="true"
                >*</span>
              </label>
              <select
                id="moment-timer-tool"
                class="moment-dialog__input moment-dialog__select"
                :class="{ 'moment-dialog__input--error': timerFieldError }"
                data-testid="moment-timer-tool"
                :value="draft.timerTool ?? ''"
                :aria-invalid="timerFieldError"
                @change="onTimerToolChange"
              >
                <option value="">
                  {{ t('liturgy.fields.timerPlaceholder') }}
                </option>
                <option
                  v-for="tool in LITURGY_TIMER_TOOLS"
                  :key="tool"
                  :value="tool"
                >
                  {{ t(`utilities.${tool}`) }}
                </option>
              </select>
              <p
                v-if="timerFieldError"
                class="moment-dialog__error"
              >
                {{ t('liturgy.fields.timerRequired') }}
              </p>
            </div>
            <div
              v-if="isAnnouncement"
              class="moment-dialog__section moment-dialog__section--resource"
            >
              <div class="moment-dialog__label-row">
                <label
                  class="moment-dialog__label"
                  :class="{ 'moment-dialog__label--error': announcementFieldError }"
                  for="moment-announcement"
                >
                  {{ t('liturgy.fields.selectAnnouncement') }}
                  <span
                    class="moment-dialog__required"
                    aria-hidden="true"
                  >*</span>
                </label>
                <p
                  id="moment-announcement-hint"
                  class="moment-dialog__notice"
                >
                  <i
                    class="ti ti-info-circle"
                    aria-hidden="true"
                  />
                  {{ t('liturgy.fields.announcementsHint') }}
                </p>
              </div>
              <select
                id="moment-announcement"
                class="moment-dialog__input moment-dialog__select"
                :class="{ 'moment-dialog__input--error': announcementFieldError }"
                data-testid="moment-announcement"
                aria-describedby="moment-announcement-hint"
                :value="draft.announcementId ?? ''"
                :aria-invalid="announcementFieldError"
                @change="onAnnouncementChange"
              >
                <option value="">
                  {{ t('liturgy.fields.announcementPlaceholder') }}
                </option>
                <optgroup
                  v-for="list in announcementLists"
                  :key="list.id"
                  :label="list.name"
                >
                  <option
                    v-for="entry in list.items"
                    :key="entry.id"
                    :value="entry.id"
                  >
                    {{ entry.title || t('announcements.untitled') }} ({{ t(`announcements.kinds.${entry.kind}`) }})
                  </option>
                </optgroup>
              </select>
              <p
                v-if="announcementFieldError"
                class="moment-dialog__error"
              >
                {{ t('liturgy.fields.announcementRequired') }}
              </p>
            </div>
            <div
              v-if="showCategoryField && draft.type !== 'scheduled'"
              class="moment-dialog__section"
            >
              <label
                class="moment-dialog__label"
                :class="{ 'moment-dialog__label--error': categoryFieldError }"
                for="moment-category"
              >
                {{ t('liturgy.dialog.categoryField') }}
              </label>
              <select
                id="moment-category"
                class="moment-dialog__input moment-dialog__select"
                :class="{ 'moment-dialog__input--error': categoryFieldError }"
                :value="draft.categoryId ?? ''"
                :aria-invalid="categoryFieldError"
                @change="onCategoryChange"
              >
                <option value="">
                  {{ t('liturgy.dialog.categoryPlaceholder') }}
                </option>
                <option
                  v-for="option in categoryOptions"
                  :key="option.id"
                  :value="option.id"
                >
                  {{ option.name }}
                </option>
              </select>
              <p
                v-if="categoryOptions.length === 0"
                class="moment-dialog__type-hint"
              >
                {{ t('liturgy.dialog.categoryOptionalHint') }}
              </p>
            </div>
          </div>

          <div
            v-if="showFilePath"
            class="moment-dialog__section"
          >
            <span class="moment-dialog__label">
              {{ t('liturgy.fields.selectFile') }}
            </span>
            <button
              type="button"
              class="moment-dialog__file-btn"
              :disabled="filePickerBusy"
              @click="selectLocalFile"
            >
              <i
                class="ti ti-folder-open"
                aria-hidden="true"
              />
              {{ fileButtonLabel }}
            </button>
            <p
              v-if="isImagesType && selectedFilePaths.length > 0"
              class="moment-dialog__file-path"
            >
              {{
                t('liturgy.fields.filesSelected', {
                  count: selectedFilePaths.length,
                })
              }}
            </p>
            <ul
              v-if="isImagesType && selectedFilePaths.length > 0"
              class="moment-dialog__file-list"
            >
              <li
                v-for="(path, index) in selectedFilePaths"
                :key="`${index}-${path}`"
                :title="path"
              >
                {{ path.split(/[\\/]/).pop() || path }}
              </li>
            </ul>
            <p
              v-else-if="draft.filePath"
              class="moment-dialog__file-path"
              :title="draft.filePath"
            >
              {{ draft.filePath }}
            </p>
            <p
              v-if="filePickerError"
              class="moment-dialog__field-error"
            >
              {{ filePickerError }}
            </p>

            <!-- Engine de conversão: só para itens de apresentação (PPTX) -->
            <div
              v-if="draft.type === 'presentation'"
              class="moment-dialog__engine"
              data-test="liturgy-ppt-engine"
            >
              <span class="moment-dialog__label">
                {{ t('liturgy.fields.presentationEngine') }}
              </span>
              <div
                class="moment-dialog__engine-options"
                role="radiogroup"
                :aria-label="t('liturgy.fields.presentationEngine')"
              >
                <button
                  v-for="option in engineOptions"
                  :key="option"
                  type="button"
                  role="radio"
                  :aria-checked="(draft.presentationEngine ?? 'auto') === option"
                  :class="{ selected: (draft.presentationEngine ?? 'auto') === option }"
                  :data-test="`liturgy-engine-${option}`"
                  @click="onEngineChange(option)"
                >
                  {{
                    option === 'custom'
                      ? t('liturgy.fields.engineCustom')
                      : t(`liturgy.fields.engine.${option}`)
                  }}
                </button>
              </div>
              <p class="moment-dialog__engine-hint">
                {{ t('liturgy.fields.presentationEngineHint') }}
              </p>
            </div>

            <!-- Player: gerido pela linha (LiturgyTimelineItem) / Configurações → Player & Apresentação. Select do modal removido (redundante). -->
          </div>

          <div class="moment-dialog__section">
            <label
              id="moment-details-label"
              class="moment-dialog__label"
              for="moment-details"
            >
              {{ t('liturgy.dialog.notesTitle') }}
            </label>
            <LiturgyRichNotesEditor
              v-if="draft.type === 'annotation'"
              :model-value="annotationHtml"
              :placeholder="t('liturgy.dialog.notesPlaceholder')"
              labelledby="moment-details-label"
              @update:model-value="onRichNotesInput"
            />
            <textarea
              v-else
              id="moment-details"
              ref="detailsInputEl"
              class="moment-dialog__textarea"
              rows="4"
              :value="draft.subtitle"
              :placeholder="t('liturgy.dialog.notesPlaceholder')"
              @input="onDetailsInput"
            />
            <div
              v-if="notesReviewPrompt && draft.type !== 'annotation'"
              ref="notesReviewEl"
              class="moment-dialog__title-review moment-dialog__title-review--notes"
              role="status"
            >
              <span class="moment-dialog__title-review-text">{{ t('liturgy.dialog.notesReviewPrompt') }}</span>
              <button
                type="button"
                class="moment-dialog__title-review-btn moment-dialog__title-review-btn--yes"
                @click="onNotesReviewYes"
              >
                {{ t('liturgy.dialog.titleReviewYes') }}
              </button>
              <button
                type="button"
                class="moment-dialog__title-review-btn"
                @click="onNotesReviewNo"
              >
                {{ t('liturgy.dialog.titleReviewNo') }}
              </button>
            </div>
          </div>
          </template>
          </div>

          <footer class="moment-dialog__footer">
            <p
              v-if="showValidation"
              class="moment-dialog__field-error moment-dialog__form-error"
              role="alert"
            >
              {{ t('liturgy.dialog.formInvalid') }}
            </p>
            <button
              type="button"
              class="moment-dialog__discard"
              :disabled="sljaImporting"
              @click="!sljaImporting && emit('close')"
            >
              {{ t('liturgy.actions.discard') }}
            </button>
            <button
              type="submit"
              class="moment-dialog__submit"
              :disabled="sljaImporting"
            >
              <i
                class="ti ti-check"
                aria-hidden="true"
              />
              {{ isEditing ? t('liturgy.actions.save') : t('liturgy.actions.addToService') }}
            </button>
          </footer>
        </form>
      </section>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.moment-dialog__music-option--disabled {
  opacity: 0.45;
  filter: grayscale(0.8);
  cursor: not-allowed;
}

.moment-dialog__music-option-disabled {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.75rem;
  font-weight: 600;
}

.moment-dialog-backdrop {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: flex;
  align-items: center;
  justify-content: center;
  /* Reserva o dock inferior para o rodapé do modal não ficar coberto. */
  padding: 1rem 1rem max(1rem, 4.75rem);
  background: rgb(0 0 0 / 55%);
  backdrop-filter: blur(2px);
}

.moment-dialog {
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(58rem, 100%);
  max-height: min(92dvh, 56rem);
  overflow: hidden;
  border-radius: 1rem 0 1rem 0;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 10%, transparent);
  background: var(--ds-color-surface-card, #242424);
  box-shadow: 0 24px 80px rgba(0, 0, 0, 0.45);
  color: var(--ds-color-on-surface);
}

.moment-dialog__header {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.85rem 1.15rem 0.75rem;
  border-bottom: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 8%, transparent);
  background: var(--ds-color-surface-card, #242424);
}

.moment-dialog__heading {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 0.7rem;
}

.moment-dialog__close {
  flex-shrink: 0;
  width: 2rem;
  height: 2rem;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ds-color-on-surface-variant, var(--ds-color-on-surface));
  cursor: pointer;

  &:hover {
    color: var(--ds-color-primary);
    background: color-mix(in srgb, var(--ds-color-on-surface) 8%, transparent);
  }

  i {
    font-size: 1.25rem;
  }
}

.moment-dialog__badge {
  flex-shrink: 0;
  width: 2.15rem;
  height: 2.15rem;
  border-radius: 999px;
  display: grid;
  place-items: center;
  background: color-mix(in srgb, var(--ds-color-primary) 14%, transparent);
  border: 1px solid color-mix(in srgb, var(--ds-color-primary) 30%, transparent);
  color: var(--ds-color-primary);

  i {
    font-size: 1.15rem;
    font-weight: 600;
  }
}

.moment-dialog__title {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.3;
  color: var(--ds-color-on-surface);
}

.moment-dialog__form {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0;
  min-height: 0;
  overflow: hidden;
}

.moment-dialog__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 1.1rem;
  min-height: 0;
  padding: 0.95rem 1.15rem 0.85rem;
  overflow-x: hidden;
  overflow-y: auto;
}

.moment-dialog__section {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  min-width: 0;
}

.moment-dialog__label {
  padding-inline: 0.15rem;
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--ds-color-on-surface-variant, var(--ds-color-on-surface));
  opacity: 0.85;

  &--error {
    color: var(--ds-color-error, #ffb4ab);
    opacity: 1;
  }
}

.moment-dialog__required {
  margin-left: 0.15rem;
  color: var(--ds-color-error, #ffb4ab);
  font-weight: 700;
}

.moment-dialog__field-error {
  margin: 0;
  font-size: 0.72rem;
  line-height: 1.35;
  color: var(--ds-color-error, #ffb4ab);
}

.moment-dialog__title-review {
  display: flex;
  flex-shrink: 0;
  scroll-margin-bottom: 0.85rem;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.45rem;
  padding: 0.45rem 0.6rem;
  border-radius: 0.6rem;
  background: color-mix(in srgb, var(--ds-color-primary) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--ds-color-primary) 28%, transparent);
  font-size: 0.78rem;
  line-height: 1.35;
}

.moment-dialog__title-review-text {
  flex: 1 1 12rem;
  min-width: 0;
}

.moment-dialog__title-review-btn {
  padding: 0.2rem 0.75rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, #fff 18%, transparent);
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.moment-dialog__title-review-btn--yes {
  border-color: transparent;
  background: var(--ds-color-primary);
  color: var(--ds-color-on-primary, #1b1b1b);
  font-weight: 600;
}

/* A escolha do recurso preenche o título: vem antes dele, na largura toda. */
.moment-dialog__section--resource {
  grid-column: 1 / -1;
  order: -1;
}

.moment-dialog__label-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.25rem 1rem;
}

.moment-dialog__notice {
  margin: 0;
  color: var(--ds-color-primary);
  font-size: 0.75rem;
  line-height: 1.4;
}

.moment-dialog__hint {
  margin: 0;
  font-size: 0.72rem;
  line-height: 1.35;
  color: var(--ds-color-on-surface-variant, rgba(255, 255, 255, 0.65));
}

.moment-dialog__type-panel {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 0.85rem;
  border-radius: 0.9rem 0 0.9rem 0;
  border: 1px solid color-mix(in srgb, #fff 10%, transparent);
  background: var(--ds-color-surface-container-high, #2a2a2a);
}

.moment-dialog__group {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;

  &--divided {
    padding-top: 0.65rem;
    border-top: 1px solid color-mix(in srgb, #fff 5%, transparent);
  }
}

.moment-dialog__group-label {
  margin: 0;
  padding-inline: 0.15rem;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.01em;

  &--primary {
    color: color-mix(in srgb, var(--ds-color-primary) 70%, transparent);
  }

  &--secondary {
    color: color-mix(in srgb, var(--ds-color-secondary, #78d6d2) 70%, transparent);
  }

  &--tertiary {
    color: color-mix(in srgb, var(--ds-color-tertiary, #ffb77b) 70%, transparent);
  }
}

.moment-dialog__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.moment-dialog__chip {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 2rem;
  padding: 0.35rem 0.7rem;
  border-radius: 0.55rem 0 0.55rem 0;
  border: 1px solid color-mix(in srgb, #fff 10%, transparent);
  background: color-mix(in srgb, #fff 5%, transparent);
  color: var(--ds-color-on-surface-variant, var(--ds-color-on-surface));
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  transition:
    color 160ms ease,
    background-color 160ms ease,
    border-color 160ms ease,
    box-shadow 160ms ease,
    transform 140ms ease,
    filter 180ms ease,
    opacity 180ms ease;

  &:hover {
    color: #fff;
    background: color-mix(in srgb, #fff 10%, transparent);
    border-color: color-mix(in srgb, #fff 20%, transparent);
    transform: scale(1.02);
  }

  &--active {
    color: var(--ds-color-primary);
    background: color-mix(in srgb, var(--ds-color-primary) 12%, transparent);
    border-color: color-mix(in srgb, var(--ds-color-primary) 30%, transparent);
    box-shadow: 0 0 12px color-mix(in srgb, var(--ds-color-primary) 18%, transparent);
    filter: none;
    opacity: 1;
  }

  &--muted {
    filter: grayscale(1);
    opacity: 0.42;
    color: color-mix(in srgb, var(--ds-color-on-surface) 48%, transparent);
    border-color: color-mix(in srgb, #fff 6%, transparent);
    background: color-mix(in srgb, #fff 3%, transparent);
    box-shadow: none;

    .moment-dialog__dot {
      box-shadow: none !important;
      background: color-mix(in srgb, var(--ds-color-on-surface) 35%, transparent) !important;
      border-color: transparent;
    }

    &:hover {
      filter: grayscale(0.65);
      opacity: 0.72;
      color: color-mix(in srgb, var(--ds-color-on-surface) 78%, transparent);
      transform: none;
    }
  }
}

.moment-dialog__dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 999px;
  flex-shrink: 0;
  transition:
    background-color 180ms ease,
    box-shadow 180ms ease,
    border-color 180ms ease;

  &--light {
    border: 1px solid color-mix(in srgb, #fff 55%, #000);
    box-shadow: 0 0 8px rgba(255, 255, 255, 0.45) !important;
  }
}

.moment-dialog__row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.9rem;

  &--name-only {
    grid-template-columns: 1fr;
  }

  &--duration-title {
    grid-template-columns: minmax(6.25rem, 7.25rem) minmax(0, 1fr);
  }

  &--with-category {
    grid-template-columns:
      minmax(6.25rem, 7.25rem) minmax(12rem, 1.7fr) minmax(8rem, 0.95fr);
  }

  &--title-category {
    grid-template-columns: minmax(12rem, 1.7fr) minmax(8rem, 0.95fr);
  }
}

.moment-dialog__times {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 10rem));
  gap: 0.9rem;
  align-items: start;
}

.moment-dialog__type-hint {
  margin: 0 0 0.35rem;
  font-size: 0.72rem;
  line-height: 1.35;
  color: var(--ds-color-on-surface-variant, var(--ds-color-on-surface));
  opacity: 0.78;
}

.moment-dialog__stepper {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-height: 2.5rem;
  padding: 0.35rem 0.55rem;
  border-radius: 0.65rem 0 0.65rem 0;
  border: 1px solid color-mix(in srgb, #fff 10%, transparent);
  background: var(--ds-color-surface-container, #201f1f);
}

.moment-dialog__step-btn {
  width: 1.85rem;
  height: 1.85rem;
  border: 0;
  border-radius: 0.5rem 0 0.5rem 0;
  display: grid;
  place-items: center;
  background: color-mix(in srgb, #fff 5%, transparent);
  color: var(--ds-color-on-surface);
  cursor: pointer;
  transition:
    color 160ms ease,
    background-color 160ms ease,
    transform 120ms ease;

  &:hover {
    color: var(--ds-color-primary);
    background: color-mix(in srgb, #fff 10%, transparent);
  }

  &:active {
    transform: scale(0.9);
  }
}

.moment-dialog__step-value {
  font-size: 0.9rem;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: #fff;
  font-variant-numeric: tabular-nums;
}

.moment-dialog__file-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  width: 100%;
  min-height: 2.5rem;
  padding: 0.55rem 0.9rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-primary) 35%, transparent);
  border-radius: 0.65rem 0 0.65rem 0;
  background: color-mix(in srgb, var(--ds-color-primary) 14%, transparent);
  color: var(--ds-color-primary);
  font-size: 0.875rem;
  font-weight: 700;
  cursor: pointer;
  transition:
    color 160ms ease,
    background-color 160ms ease,
    border-color 160ms ease;

  i {
    font-size: 1.15rem;
    line-height: 1;
  }

  &:hover:not(:disabled) {
    background: color-mix(in srgb, var(--ds-color-primary) 22%, transparent);
    border-color: color-mix(in srgb, var(--ds-color-primary) 50%, transparent);
  }

  &:disabled {
    opacity: 0.55;
    cursor: default;
    filter: grayscale(0.4);
  }
}

.moment-dialog__file-path {
  margin: 0.45rem 0 0;
  font-size: 0.72rem;
  line-height: 1.35;
  word-break: break-all;
  color: color-mix(in srgb, var(--ds-color-on-surface) 58%, transparent);
}

.moment-dialog__file-list {
  margin: 0.35rem 0 0;
  padding: 0.4rem 0.55rem;
  max-height: 7rem;
  overflow: auto;
  list-style: none;
  border-radius: 0.55rem 0 0.55rem 0;
  border: 1px solid color-mix(in srgb, #fff 8%, transparent);
  background: color-mix(in srgb, #fff 4%, transparent);

  li {
    margin: 0;
    padding: 0.18rem 0;
    font-size: 0.72rem;
    line-height: 1.3;
    color: color-mix(in srgb, var(--ds-color-on-surface) 68%, transparent);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.moment-dialog__name-row--color {
  display: flex;
  align-items: stretch;
  gap: 0.4rem;

  .moment-dialog__input {
    flex: 1;
    min-width: 0;
  }
}

.moment-dialog__input {
  width: 100%;
  min-height: 2.5rem;
  padding: 0.5rem 0.85rem;
  border: 1px solid color-mix(in srgb, #fff 10%, transparent);
  border-radius: 0.65rem 0 0.65rem 0;
  background: var(--ds-color-surface-container-low, #1c1b1b);
  color: #fff;
  font-size: 0.875rem;
  line-height: 1.35;

  &::placeholder {
    color: color-mix(in srgb, var(--ds-color-on-surface-variant) 40%, transparent);
  }

  &:focus {
    outline: 2px solid color-mix(in srgb, var(--ds-color-primary) 50%, transparent);
    outline-offset: 0;
  }

  &--error {
    border-color: color-mix(in srgb, var(--ds-color-error, #ffb4ab) 65%, transparent);
    background: color-mix(in srgb, var(--ds-color-error, #ffb4ab) 8%, transparent);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--ds-color-error, #ffb4ab) 25%, transparent);

    &:focus {
      outline-color: color-mix(in srgb, var(--ds-color-error, #ffb4ab) 55%, transparent);
    }
  }

  &--time {
    width: auto;
    max-width: 10rem;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    color-scheme: dark;
  }
}

.moment-dialog__select {
  appearance: none;
  cursor: pointer;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath fill='%239ecaff' d='M1 1l5 5 5-5'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 0.85rem center;
  padding-right: 2.25rem;
}

.moment-dialog__music {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.moment-dialog__music-search {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  min-height: 2.5rem;
  padding: 0.4rem 0.85rem;
  border: 1px solid color-mix(in srgb, #fff 10%, transparent);
  border-radius: 0.65rem 0 0.65rem 0;
  background: var(--ds-color-surface-container-low, #1c1b1b);
  color: var(--ds-color-primary);

  i {
    font-size: 1.1rem;
    flex-shrink: 0;
  }

  &:focus-within {
    outline: 2px solid color-mix(in srgb, var(--ds-color-primary) 50%, transparent);
    outline-offset: 0;
  }

  &--error {
    border-color: color-mix(in srgb, var(--ds-color-error, #ffb4ab) 65%, transparent);
    background: color-mix(in srgb, var(--ds-color-error, #ffb4ab) 8%, transparent);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--ds-color-error, #ffb4ab) 25%, transparent);
    color: var(--ds-color-error, #ffb4ab);

    &:focus-within {
      outline-color: color-mix(in srgb, var(--ds-color-error, #ffb4ab) 55%, transparent);
    }
  }
}

.moment-dialog__music-input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: #fff;
  font-size: 0.875rem;
  line-height: 1.35;
  outline: none;

  &::placeholder {
    color: color-mix(in srgb, var(--ds-color-on-surface-variant) 40%, transparent);
  }
}

.moment-dialog__music-results {
  list-style: none;
  margin: 0;
  padding: 0.25rem;
  max-height: 11rem;
  overflow: auto;
  border-radius: 0.65rem 0 0.65rem 0;
  border: 1px solid color-mix(in srgb, #fff 10%, transparent);
  background: var(--ds-color-surface-container-high, #2a2a2a);
}

.moment-dialog__music-option {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.1rem;
  padding: 0.45rem 0.7rem;
  border: 0;
  border-radius: 0.5rem 0 0.5rem 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;

  &:hover {
    background: color-mix(in srgb, #fff 6%, transparent);
  }

  &--active {
    background: color-mix(in srgb, var(--ds-color-primary) 14%, transparent);
  }
}

.moment-dialog__music-option-title {
  font-size: 0.8125rem;
  font-weight: 600;
  color: #fff;
}

.moment-dialog__music-option-meta {
  font-size: 0.68rem;
  color: var(--ds-color-on-surface-variant, var(--ds-color-on-surface));
  opacity: 0.8;
}

.moment-dialog__music-selected {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.55rem 0.7rem;
  border-radius: 0.65rem 0 0.65rem 0;
  border: 1px solid color-mix(in srgb, var(--ds-color-secondary, #78d6d2) 35%, transparent);
  background: color-mix(in srgb, var(--ds-color-secondary, #78d6d2) 12%, transparent);
}

.moment-dialog__music-selected-text {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
  flex: 1;
}

.moment-dialog__music-selected-label {
  font-size: 0.8125rem;
  font-weight: 600;
  color: #fff;
}

.moment-dialog__music-selected-meta {
  font-size: 0.68rem;
  color: var(--ds-color-on-surface-variant, var(--ds-color-on-surface));
  opacity: 0.85;
}

.moment-dialog__music-clear {
  width: 1.7rem;
  height: 1.7rem;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ds-color-on-surface);
  cursor: pointer;

  &:hover {
    background: color-mix(in srgb, #fff 10%, transparent);
  }
}

.moment-dialog__textarea {
  width: 100%;
  min-height: 4.5rem;
  resize: vertical;
  padding: 0.7rem 0.85rem;
  border-radius: 0.65rem 0 0.65rem 0;
  border: 1px solid color-mix(in srgb, #fff 10%, transparent);
  background: var(--ds-color-surface-container-low, #1c1b1b);
  color: var(--ds-color-on-surface-variant, var(--ds-color-on-surface));
  font-size: 0.8125rem;
  line-height: 1.4;

  &::placeholder {
    color: color-mix(in srgb, var(--ds-color-on-surface-variant) 30%, transparent);
  }

  &:focus {
    outline: 2px solid color-mix(in srgb, var(--ds-color-primary) 30%, transparent);
    outline-offset: 0;
  }
}

.moment-dialog__footer {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: flex-end;
  gap: 0.85rem;
  padding: 0.75rem 1.15rem 1rem;
  border-top: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 8%, transparent);
  background: var(--ds-color-surface-card, #242424);
}

.moment-dialog__form-error {
  margin-right: auto;
}

.moment-dialog__discard {
  border: 0;
  background: transparent;
  color: var(--ds-color-on-surface-variant, var(--ds-color-on-surface));
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    color: #fff;
  }
}

.moment-dialog__submit {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.15rem;
  padding: 0.4rem 1rem;
  border: 0;
  border-radius: 0.6rem 0 0.6rem 0;
  background: var(--ds-color-primary);
  color: var(--ds-color-on-primary);
  font-size: 0.8125rem;
  font-weight: 700;
  letter-spacing: 0.01em;
  cursor: pointer;
  box-shadow: 0 4px 16px
    color-mix(in srgb, var(--ds-color-primary) 22%, transparent);
  transition:
    box-shadow 180ms ease,
    transform 140ms ease;

  &:hover:not(:disabled) {
    box-shadow: 0 6px 20px
      color-mix(in srgb, var(--ds-color-primary) 35%, transparent);
    transform: translateY(-1px);
  }

  &:active:not(:disabled) {
    transform: scale(0.98);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  i {
    font-size: 0.9rem;
  }
}

@media (max-width: 720px) {
  .moment-dialog__header,
  .moment-dialog__body,
  .moment-dialog__footer {
    padding-inline: 0.9rem;
  }

  .moment-dialog__row {
    grid-template-columns: 1fr;
    gap: 0.85rem;
  }

  .moment-dialog__footer {
    flex-direction: column-reverse;
    align-items: stretch;
  }

  .moment-dialog__submit {
    justify-content: center;
  }
}
.moment-dialog__engine {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin-top: 0.5rem;
}
.moment-dialog__engine-options {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
}
.moment-dialog__engine-options button {
  padding: 0.375rem 0.75rem;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: transparent;
  color: inherit;
  font-size: 0.8125rem;
  font-weight: 600;
  cursor: pointer;
}
.moment-dialog__engine-options button.selected {
  background: var(--ds-color-primary, #04549b);
  border-color: transparent;
  color: #fff;
}
.moment-dialog__engine-hint {
  font-size: 0.75rem;
  opacity: 0.55;
}

/* app#331 RF-1: importar .slja direto no item */
.moment-dialog__music-import {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin-top: 0.55rem;
}

.moment-dialog__slja-input {
  display: none;
}

.moment-dialog__slja-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  padding: 0.5rem 0.85rem;
  border: 1px dashed color-mix(in srgb, var(--ds-color-on-surface) 30%, transparent);
  border-radius: 0.5rem;
  background: transparent;
  color: var(--ds-color-on-surface-variant, var(--ds-color-on-surface));
  font-size: 0.82rem;
  cursor: pointer;

  &:hover:not(:disabled) {
    border-color: var(--ds-color-primary);
    color: var(--ds-color-primary);
  }

  &:disabled {
    opacity: 0.55;
    cursor: wait;
  }
}

.moment-dialog__slja-message {
  margin: 0;
  font-size: 0.75rem;
  color: var(--ds-color-on-surface-variant, var(--ds-color-on-surface));

  &--error {
    color: var(--ds-color-error, #ff5252);
  }
}
</style>

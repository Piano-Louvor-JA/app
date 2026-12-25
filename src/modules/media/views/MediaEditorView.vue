<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'

import MediaStageRenderer from '../components/MediaStageRenderer.vue'
import AppConfirm from '@shared/components/AppConfirm.vue'
import { FLOATING_STACK_ORDER, useFloatingDrag } from '@shared/composables/useFloatingDrag'
import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'
import { getAuthSession } from '../services/auth-client'
import { authSession } from '@modules/auth/services/auth-session-ref'
import { getAuthReadiness } from '@modules/auth/services/firebase-client'
import { startOutboxLoop } from '../services/outbox-loop'
import {
  getLocalMusic as getLocalMusicById,
  isLocalId,
  listLocalCollections,
  updateLocalCollection,
  updateLocalLyric,
  updateLocalMusic,
} from '../services/local-custom-store'
import { deleteMedia, getMedia, putMedia } from '../services/local-media-store'
import {
  addOfficialMusicToCollection,
  copyCustomMusic,
  listAllCustomMusics,
} from '../services/custom-catalog'
import {
  filterAlbumMusicIndex,
  loadAlbumMusicIndex,
} from '@modules/albums/services/album-music-search'
import type { AlbumSearchHit } from '@modules/albums/types/albums'
import {
  createCustomCollection,
  createCustomLyric,
  createCustomMusic,
  customFileUrl,
  deleteCustomCollection,
  deleteCustomLyric,
  deleteCustomMusic,
  listCustomCollections,
  listCustomMusics,
  updateCustomCollection,
  updateCustomLyric,
  updateCustomMusic,
  uploadCustomFile,
  audioDataUrlFromBase64,
} from '../services/custom-catalog'
import type {
  CollectionVisibility,
  CustomCollectionSummary,
  CustomMusicSummary,
} from '../services/custom-catalog'
import PublicationRulesCard from '../components/PublicationRulesCard.vue'
import ContentAside from '../components/ContentAside.vue'
import CreateCollectionDialog from '../components/CreateCollectionDialog.vue'
import EditorLayoutSwitch from '../components/EditorLayoutSwitch.vue'
import EditorLayoutChooserDialog from '../components/EditorLayoutChooserDialog.vue'
import EditorHelpMenu from '../tour/EditorHelpMenu.vue'
import EditorTourPopover from '../tour/EditorTourPopover.vue'
import EditorGuideDialog from '../guide/EditorGuideDialog.vue'
import { useEditorTour } from '../tour/useEditorTour'
import { useEditorLayoutStore, type EditorLayoutId } from '../stores/useEditorLayoutStore'
import type { PickableSingle } from '../components/SinglesPicker.vue'
import { customApiUrl } from '../services/custom-catalog'
import { flattenLyricStanzas, splitLyricText, splitVoicePrefix } from '../services/lyric-split'
import { diffLyricBlock, lyricsToBlockText } from '../services/lyric-block-diff'
import type { LyricPhrase } from '../services/lyric-split'
import { buildSlja, parseSljaFile } from '../../../shared/services/slja'
import type { SljaArchive, SljaSlide } from '../../../shared/services/slja'
import { getDesktopBridge } from '../../../shared/services/desktop-bridge'
import { collectionNameForImport } from '../services/import-collection-name'
import { useNavigationHistory } from '@shared/composables/useNavigationHistory'
import {
  registerModuleShortcutAction,
  useModuleShortcutsState,
} from '@shared/composables/useModuleShortcuts'
import {
  formatCtrlShortcut,
} from '@shared/services/module-shortcuts'

/**
 * Editor de letras v1 (web)
 * - Lista coletâneas customizadas (Minhas Coletâneas)
 * - Cria coletânea / música / estrofes
 * - Timing por estrofe (time) e background (image_url por estrofe)
 * v1: salvamento direto na API a cada ação (sem draft local)
 */

type EditorLyric = {
  id: number | null
  lyric: string
  /** Voz/label opcional (ex.: "Homens", "Coro") — persiste como aux_lyric. */
  auxLyric: string
  time: string
  /** Fim da frase (MM:SS.mmm) — vazio = vai até o início da próxima. */
  timeEnd: string
  imageUrl: string
}

type EditorMusic = {
  id: number
  name: string
  lyrics: EditorLyric[]
}

const router = useRouter()
const route = useRoute()

const { t } = useI18n()
// Sessão principal (header) — feedback Ezequias: um login só no app.
const collections = ref<CustomCollectionSummary[]>([])
// Privacidade da NOVA coletânea (default PRIVADO — opt-in pra publicar).
const newCollectionVisibility = ref<CollectionVisibility>('private')
const selectedCollectionId = ref<number | null>(null)
const musics = ref<CustomMusicSummary[]>([])
/** Estado de trabalho da música local selecionada (SPEC t_deed74b5). */
const musicStatus = ref<'draft' | 'published'>('published')

/** Publicar exige sessão (adendo 24/11: sem autenticação nada sai do rascunho). */
const isSignedIn = computed(() => getAuthSession() != null)

/** Publica a música local selecionada: draft → published. */
async function onPublishMusic(): Promise<void> {
  const id = selectedMusicId.value
  if (id == null || !(id < 0)) return
  if (getAuthSession() == null) return
  const { publishLocalMusic } = await import('../services/local-custom-store')
  if (publishLocalMusic(id)) {
    musicStatus.value = 'published'
    notify(t('media.editor.publishedLocal', { name: musicName.value }))
  } else {
    notify(t('media.editor.publishFailed'))
  }
}
const selectedMusicId = ref<number | null>(null)
const musicName = ref('')

/* ---------- RF-01 (SPEC-crud-comunidade-hub v1.0.0): rename de música ---------- */
// Campo editável do nome no cabeçalho (padrão do rename de coletânea).
// Online: PUT updateCustomMusic(id, { name }). Local (id negativo): patch no
// store local. Só música CUSTOM do usuário — oficial (modo sugestão) não renomeia.
const renameDraft = ref('')
const renameBusy = ref(false)
const canRenameMusic = computed(
  () =>
    (getAuthSession() != null || (selectedMusicId.value ?? 0) < 0) &&
    selectedMusicId.value != null &&
    editOfficialId.value == null,
)

async function onRenameMusic(): Promise<void> {
  const id = selectedMusicId.value
  const name = renameDraft.value.trim()
  if (id == null || !name || renameBusy.value) return
  renameBusy.value = true
  try {
    if (isLocalId(id)) {
      if (updateLocalMusic(id, { name })) {
        musicName.value = name
        notify(t('media.editor.renamed'))
      } else {
        notify(t('media.editor.renameFailed'), true)
      }
      return
    }
    if (await updateCustomMusic(id, { name })) {
      musicName.value = name
      notify(t('media.editor.renamed'))
    } else {
      notify(t('media.editor.renameFailed'), true)
    }
  } finally {
    renameBusy.value = false
  }
}
const lyrics = ref<EditorLyric[]>([])
const loading = ref(false)
const saving = ref(false)
const statusMessage = ref('')
const snackbarOpen = ref(false)

/* ---------- Edição de música OFICIAL como sugestão (RF-01, SPEC piano-community-edits) ---------- */
const editOfficialId = ref<number | null>(null)

/** Abre modo sugestão: carrega track oficial (resolver aplica local/applied p/ contexto) e trava escopo letra/timing. */
async function loadOfficialForSuggestion(musicId: number): Promise<void> {
  editOfficialId.value = musicId
  selectedMusicId.value = null
  loading.value = true
  notify('')
  try {
    const { resolveMediaTrack } = await import('@modules/media/services/custom-catalog')
    const track = await resolveMediaTrack(musicId)
    if (!track) {
      notify(t('media.editor.officialMusicNotFound'), true)
      editOfficialId.value = null
      return
    }
    musicName.value = track.name
    lyrics.value = (track.lyrics ?? []).map((s) => ({
      id: s.order,
      lyric: s.lyric,
      auxLyric: s.auxLyric ?? '',
      time: s.time ?? '00:00',
      timeEnd: s.timeEnd ?? '',
      imageUrl: s.imageUrl ?? '',
    }))
    notify('')
    const { getLocalEdit } = await import('@modules/community-edits/services/local-edits-store')
    const local = getLocalEdit(musicId)
    if (local?.lyrics) {
      try {
        const editedSlides = JSON.parse(local.lyrics) as Array<{ lyric?: string; time?: string }>
        lyrics.value = lyrics.value.map((row, index) => ({
          ...row,
          lyric: editedSlides[index]?.lyric ?? row.lyric,
          time: editedSlides[index]?.time ?? row.time,
        }))
      } catch {
        // Corrupt local edit: retain the resolved official/applied track.
      }
    }
  } finally {
    loading.value = false
  }
}

/** Salva sugestão: somente letra/timing → saveLocalEdit (draft). Nunca faz PUT no catálogo oficial. */
async function onSaveOfficialSuggestion(): Promise<void> {
  if (editOfficialId.value == null) return
  const { saveLocalEdit } = await import('@modules/community-edits/services/local-edits-store')
  const slides = lyrics.value.map((row, i) => ({
    order: i + 1,
    lyric: row.lyric,
    showSlide: true,
    time: row.time,
    instrumentalTime: '',
    imageUrl: row.imageUrl || null,
    imagePosition: null,
    frameDataUrl: null,
  }))
  saveLocalEdit(editOfficialId.value, {
    lyrics: JSON.stringify(slides),
    timing: null,
    status: 'draft',
  })
  notify(t('media.editor.editSavedLocal'))
}

/** statusMessage + snackbar juntos (toast). Mensagem vazia só limpa, sem abrir toast. */
function notify(message: string, isError = false): void {
  const text = message.trim()
  statusMessage.value = text
  isErrorFlag.value = isError
  snackbarOpen.value = text.length > 0
}

/** Status de erro ganha ícone/cor distintos no toast (regex OU flag explícita). */
const isErrorStatus = computed(() =>
  isErrorFlag.value ||
  /falha|erro|indispon|não foi possível|incorret/i.test(statusMessage.value),
)

/** Flag explícita de erro setada por notify(msg, true). */
const isErrorFlag = ref(false)

/** Progresso 0..1 da estrofe dentro do intervalo até a próxima (barra estilo /media). */
function stanzaProgress(index: number): number {
  if (index !== activeStanzaIndex.value || !isPlaying.value) return 0
  const start = timeToMs(lyrics.value[index]!.time)
  const next = lyrics.value[index + 1]
  const end = next ? timeToMs(next.time) : start + 1
  if (end <= start) return 0
  return Math.min(1, Math.max(0, (currentTimeMs.value - start) / (end - start)))
}

const newCollectionName = ref('')
const newMusicName = ref('')
const newSingleName = ref('')
/** Assets de imagem upados no último import .slja (path → url) */
const uploadedAssets = ref<Array<{ path: string; url: string; idFile: number }>>([])

const hasSelection = computed(() => selectedMusicId.value != null || editOfficialId.value != null)

/* ---------- Aside de coletâneas colapsável ---------- */
const asideCollapsed = ref(false)

// EDITOR-LAYOUTS F1: layout = atributo em .editor (um template, N layouts em CSS).
const layoutStore = useEditorLayoutStore()
layoutStore.hydrate()

// EDITOR-TOUR: tour contextual (somente leitura). 1º acesso = abre sozinho (antes do modal de
// layout); depois, só pelo botão Ajuda.
const tour = useEditorTour()
const helpMenuRef = ref<InstanceType<typeof EditorHelpMenu> | null>(null)
function onStartTour(): void {
  if (!tour.start()) notify(t('media.editor.tour.nothing'))
}
/** Ajuda → Guia completo: modal dentro do app (SPEC editor-tour-guia v1.1.0 RF-18b); somente leitura. */
const showGuide = ref(false)
/** Destaque temporário da legenda de atalhos (Ajuda → Atalhos). Sai por prazo, blur ou desmontagem. */
const SHORTCUTS_HIGHLIGHT_MS = 6000
const shortcutsHighlight = ref(false)
let shortcutsHighlightTimer: ReturnType<typeof setTimeout> | null = null
function clearShortcutsHighlight(): void {
  if (shortcutsHighlightTimer != null) clearTimeout(shortcutsHighlightTimer)
  shortcutsHighlightTimer = null
  shortcutsHighlight.value = false
}
/** "Atalhos" do menu Ajuda: rola, foca e destaca a legenda já visível no rodapé (sem toast). */
function onHelpShortcuts(): void {
  const el = document.querySelector<HTMLElement>('[data-testid="editor-shortcuts-hint"]')
  if (!el) {
    notify(t('media.editor.tour.nothing'))
    return
  }
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  el.scrollIntoView?.({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
  shortcutsHighlight.value = true
  if (shortcutsHighlightTimer != null) clearTimeout(shortcutsHighlightTimer)
  shortcutsHighlightTimer = setTimeout(clearShortcutsHighlight, SHORTCUTS_HIGHLIGHT_MS)
  el.focus({ preventScroll: true })
}
onUnmounted(clearShortcutsHighlight)
/** Modal de escolha: só no 1º acesso (D8); pular/fechar = piano + visto. */
const showLayoutChooser = ref(!layoutStore.chosen)
/**
 * Tour e modal nunca simultâneos: o modal só aparece com o tour fechado (concluir/pular/Esc) e
 * sem tour automático pendente. Reabrir o tour por Ajuda nunca abre o modal por conta própria.
 */
const tourAutoPending = ref(false)
const tourDue = computed(() => tour.state.value.seenAt == null && tour.state.value.skippedAt == null)
const chooserVisible = computed(
  () =>
    hasSelection.value &&
    showLayoutChooser.value &&
    !tour.active.value &&
    !tourAutoPending.value &&
    // tour ainda devido (música carregando): o modal espera; nunca antes do tour
    !(tourDue.value && loading.value),
)
/** 1ª edição (sem seenAt/skippedAt): abre o tour sozinho assim que a área de edição montou. */
async function maybeAutoStartTour(): Promise<void> {
  if (tour.state.value.seenAt != null || tour.state.value.skippedAt != null) return
  if (tour.active.value || !hasSelection.value) return
  tourAutoPending.value = true
  // Música ainda carregando (letra/áudio assíncronos): espera, senão passos (ex.: player) somem.
  try {
    if (loading.value) return
    await nextTick()
    // Com áudio vinculado o player (Teleport) monta depois das estrofes: espera ele existir
    // (limite curto) para o passo "player" não ser omitido por corrida. Sem áudio, não espera.
    for (let i = 0; i < 20 && audioSrc.value && !document.querySelector('[data-tour="editor-player"]'); i++) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
      await nextTick()
    }
    if (loading.value) return
    // Sem alvos (ex.: edição oficial sem painel): não prende o usuário — segue para o modal.
    tour.start()
  } finally {
    tourAutoPending.value = false
  }
}
watch([hasSelection, loading], ([has, busy]) => {
  if (has && !busy) void maybeAutoStartTour()
})
onMounted(() => {
  if (hasSelection.value) void maybeAutoStartTour()
})
const chooserDraft = ref<EditorLayoutId>(layoutStore.layout)
function onChooserContinue(): void {
  layoutStore.setLayout(chooserDraft.value)
  showLayoutChooser.value = false
}
function onChooserSkip(): void {
  layoutStore.markChosen()
  showLayoutChooser.value = false
}

/* ── Barra de seleção v3.2 (UX Rafael 13/12) ────────────────────────────────
 * Coletâneas e músicas viram comboboxes pesquisáveis no topo: painéis
 * laterais saem, área de trabalho máxima. Filtro live por nome (case
 * insensitive). Menus fecham ao selecionar (e um fecha o outro). */
const collectionMenuOpen = ref(false)
const musicMenuOpen = ref(false)
const collectionFilter = ref('')
const musicFilter = ref('')
/** Coletâneas REAIS (agrupamentos). O backing "Singles" não é
 * agrupamento — fica fora de toda a UI de coletâneas (Rafael 13/12). */
const realCollections = computed(() =>
  collections.value.filter((c) => c.name !== SINGLES_COLLECTION_NAME),
)
const filteredCollections = computed(() => {
  const q = collectionFilter.value.trim().toLowerCase()
  if (!q) return realCollections.value
  return realCollections.value.filter((c) => c.name.toLowerCase().includes(q))
})
const filteredMusics = computed(() => {
  const q = musicFilter.value.trim().toLowerCase()
  if (!q) return musics.value
  return musics.value.filter((m) => m.name.toLowerCase().includes(q))
})

/** Dropdown de músicas/singles sempre disponível: sem coletânea selecionada,
 * abrir nele cai direto na coletânea fixa "Singles" (o diferencial do fluxo
 * de single: uma música, sem passar por coletânea — UX Rafael 13/12). */
async function onMusicMenuToggle(): Promise<void> {
  musicMenuOpen.value = !musicMenuOpen.value
  collectionMenuOpen.value = false
  if (musicMenuOpen.value && selectedCollectionId.value == null) {
    // Reaproveita o backing "Singles" já carregado antes de criar um novo —
    // nunca gera duplicata (bug reportado: dois "Singles" nenhum funcional).
    const existing = collections.value.find((c) => c.name === SINGLES_COLLECTION_NAME)
    const singlesId = existing?.id ?? (await resolveSinglesCollection())
    if (singlesId != null && singlesId !== selectedCollectionId.value) {
      selectedCollectionId.value = singlesId
      await onCollectionChange()
    }
  }
}

/* ---------- Painel "Letra" (estilo playlist da /media) ---------- */
const lyricPaneOpen = ref(true)

/* ---------- Atalhos da Comunidade (paridade v2.0.0 do mapa de atalhos) ----------
 * Mesma registry global de module-shortcuts: o listener vive no App.vue
 * (useGlobalModuleShortcuts) e a view registra as ações enquanto montada.
 * Ctrl+N = Nova estrofe, Ctrl+L = mostrar/ocultar painel de letra. */
const { shortcuts: moduleShortcuts } = useModuleShortcutsState()

/** Valor de `aria-keyshortcuts` (Ctrl+N -> Control+N). Atalho remapeável no mapa de atalhos. */
function ariaShortcut(key: string): string {
  return `Control+${key}`
}

function toggleLyricPane() {
  if (!hasSelection.value) return
  lyricPaneOpen.value = !lyricPaneOpen.value
}

const stopShortcutActions = [
  registerModuleShortcutAction('community.newStanza', () => onAddStanza()),
  registerModuleShortcutAction('community.showLyric', () => {
    toggleLyricPane()
  }),
]
onUnmounted(() => {
  for (const stop of stopShortcutActions) stop()
})

/* ---------- SPEC-editor-ux-v1: único "+" com menu + menu ⋮ por coletânea ---------- */
const addMenuOpen = ref(false)
const kebabOpenId = ref<number | null>(null)
const renamingId = ref<number | null>(null)
const renameCollectionDraft = ref('')

/* ---------- F1 (SPEC-editor-colecoes-ux v1.1.0): modais de criação ---------- */
const showCreateCollection = ref(false)
const createCollectionBusy = ref(false)
const pickableSingles = ref<PickableSingle[]>([])
const showNewSingleModal = ref(false)
const newSingleInputEl = ref<HTMLInputElement | null>(null)

/** Teto p/ listar singles no dialog: API pendurada não trava a criação (cai p/ locais). */
const PICKER_LIST_TIMEOUT_MS = 4000

/** Abre o dialog já com os singles que existem (local + remoto) p/ reaproveitar. */
async function openCreateCollection(): Promise<void> {
  pendingCreatedCollection = null
  showCreateCollection.value = true
  try {
    const all = await listAllCustomMusics({ timeoutMs: PICKER_LIST_TIMEOUT_MS })
    pickableSingles.value = all.map((m) => ({
      id: m.id,
      name: m.name,
      collectionName: m.collectionName,
      status: m.status,
    }))
  } catch {
    pickableSingles.value = []
  }
}

/**
 * Cria a coleção e COPIA cada single escolhido (reuso = cópia, rotulado na UI).
 * Falha ao criar → nada é copiado e o dialog fica aberto. Falha parcial → o que
 * já foi copiado é MANTIDO e avisa quantos falharam. Falha TOTAL → o dialog
 * fica aberto e a coleção já criada é REUSADA no reenvio (nunca cria duplicata).
 */
let pendingCreatedCollection: { id: number; name: string } | null = null
const isReservedCollectionName = (name: string): boolean =>
  name.trim().toLowerCase() === SINGLES_COLLECTION_NAME.toLowerCase()

async function onSubmitCreateCollection(payload: { name: string; singleIds: number[] }): Promise<void> {
  if (createCollectionBusy.value) return
  // "Singles" é o backing oculto: criar outra com esse nome duplicaria a view.
  if (isReservedCollectionName(payload.name)) {
    notify(t('media.editor.reservedCollectionName'), true)
    return
  }
  createCollectionBusy.value = true
  try {
    const localOnly = !getAuthSession()
    let created: { id: number } | null =
      pendingCreatedCollection?.name === payload.name ? pendingCreatedCollection : null
    if (!created) {
      created = await createCustomCollection(payload.name, undefined, undefined, 'private')
      if (!created) {
        notify(t('media.editor.createCollectionFailed'), true)
        return
      }
      pendingCreatedCollection = { id: created.id, name: payload.name }
    }
    let failed = 0
    let existed = 0
    for (const sourceId of payload.singleIds) {
      const copied = await copyCustomMusic(created.id, sourceId)
      if (!copied) failed++
      else if (copied.existed) existed++
    }
    allCustomMusicsCache = null
    await refreshCollections()
    selectedCollectionId.value = created.id
    await onCollectionChange()
    if (failed > 0) {
      notify(t('media.editor.createdWithFailures', { failed, total: payload.singleIds.length }), true)
      if (failed === payload.singleIds.length) return
    } else if (existed > 0) {
      // AC3: dedupe é por NOME (custom-catalog): homônimos colapsam. Avisar, não calar.
      notify(t('media.editor.existedNotice', { n: existed }))
    } else {
      notify(localOnly ? t('media.editor.createdLocally') : t('media.editor.createdVisibility', { visibility: t('media.visibility.private') }))
    }
    pendingCreatedCollection = null
    showCreateCollection.value = false
  } finally {
    createCollectionBusy.value = false
  }
}

/** Single via modal: reaproveita onCreateSingle e fecha só se deu certo. */
async function onSubmitNewSingle(): Promise<void> {
  await onCreateSingle()
  if (!newSingleName.value) showNewSingleModal.value = false
}

function onAddMenuAction(kind: 'collection' | 'single' | 'official'): void {
  addMenuOpen.value = false
  if (kind === 'collection') {
    newCollectionName.value = ''
    void openCreateCollection()
  } else if (kind === 'single') {
    newSingleName.value = ''
    showNewSingleModal.value = true
    void nextTick(() => newSingleInputEl.value?.focus())
  } else {
    officialSearch.value = ''
    void nextTick(() =>
      document.querySelector<HTMLInputElement>('[data-testid="official-search"]')?.focus(),
    )
  }
}

function onKebabAction(kind: 'cover' | 'rename' | 'delete', collectionId: number): void {
  kebabOpenId.value = null
  // O ⋮ age SEMPRE na coletânea da linha clicada: se não é a selecionada,
  // seleciona-a antes (bug fix 13/12 — antes delete/capa aplicavam na
  // selecionada atual, que podia ser OUTRA linha).
  if (kind === 'cover' || kind === 'delete') {
    if (collectionId !== selectedCollectionId.value) {
      selectedCollectionId.value = collectionId
      void onCollectionChange()
    }
  }
  if (kind === 'cover') coverInput.value?.click()
  else if (kind === 'rename') {
    const c = collections.value.find((x) => x.id === collectionId)
    renamingId.value = collectionId
    renameCollectionDraft.value = c?.name ?? ''
    void nextTick(() =>
      document.querySelector<HTMLInputElement>('[data-testid="collection-rename-input"]')?.focus(),
    )
  } else {
    requestDelete('collection')
  }
}

async function onRenameCollection(): Promise<void> {
  const id = renamingId.value
  const name = renameCollectionDraft.value.trim()
  if (id == null || !name) return
  saving.value = true
  try {
    const updated = await updateCustomCollection(id, { name })
    if (!updated) {
      notify(t('media.editor.renameCollectionFailed'), true)
      return
    }
    collections.value = collections.value.map((c) => (c.id === id ? updated : c))
    renamingId.value = null
    notify(t('media.editor.collectionRenamedToast'))
  } finally {
    saving.value = false
  }
}

async function refreshCollections(): Promise<void> {
  loading.value = true
  try {
    collections.value = await listCustomCollections()
  } finally {
    loading.value = false
  }
  await loadAsideLists()
}

async function onCollectionChange(): Promise<void> {
  selectedMusicId.value = null
  lyrics.value = []
  musicName.value = ''
  if (selectedCollectionId.value == null) {
    musics.value = []
    return
  }
  // Backing "Singles" = TODAS as músicas (coletânea é só agrupamento:
  // Rafael 13/12 — dropdown de singles nunca fica vazio quando há
  // músicas em outros agrupamentos).
  const col = collections.value.find((c) => c.id === selectedCollectionId.value)
  if (col != null && col.name === SINGLES_COLLECTION_NAME) {
    loading.value = true
    try {
      musics.value = await listAllCustomMusics()
    } finally {
      loading.value = false
    }
    return
  }
  loading.value = true
  try {
    musics.value = await listCustomMusics(selectedCollectionId.value)
    collectionMusics.value = { ...collectionMusics.value, [selectedCollectionId.value]: musics.value }
  } finally {
    loading.value = false
  }
}

/* ---------- F2 (SPEC v1.2.0): lateral = lista unificada + modal de gestão ---------- */
/** Músicas reais por coleção, p/ a lateral listá-las expandidas (cache por sessão da view). */
const collectionMusics = ref<Record<number, CustomMusicSummary[]>>({})
/** Singles soltos = músicas do backing "Singles" (coleção fixa oculta). */
const singleMusics = ref<CustomMusicSummary[]>([])
const manageOpen = ref(false)

async function loadAsideLists(): Promise<void> {
  const next: Record<number, CustomMusicSummary[]> = {}
  await Promise.all(
    realCollections.value.map(async (c) => {
      try {
        next[c.id] = await listCustomMusics(c.id)
      } catch {
        next[c.id] = collectionMusics.value[c.id] ?? []
      }
    }),
  )
  collectionMusics.value = next
  const singlesCol = collections.value.find((c) => c.name === SINGLES_COLLECTION_NAME)
  try {
    singleMusics.value = singlesCol ? await listCustomMusics(singlesCol.id) : []
  } catch {
    /* mantém a lista anterior: falha de rede não esvazia a lateral */
  }
}

async function onAsideSelectCollection(id: number | null): Promise<void> {
  selectedCollectionId.value = id
  await onCollectionChange()
}

async function onAsideSelectMusic(id: number): Promise<void> {
  // A música pode viver numa coleção diferente da selecionada (single ou resultado de busca).
  const owner = Object.entries(collectionMusics.value).find(([, list]) => list.some((m) => m.id === id))
  const singlesCol = collections.value.find((c) => c.name === SINGLES_COLLECTION_NAME)
  const ownerId = owner ? Number(owner[0]) : singlesCol?.id ?? null
  if (ownerId != null && ownerId !== selectedCollectionId.value) {
    selectedCollectionId.value = ownerId
    const keep = id
    await onCollectionChange()
    selectedMusicId.value = keep
  }
  await onSelectMusic(id)
}

function openManage(): void {
  manageOpen.value = true
}

/** Gestão (modal): reaproveita os fluxos existentes e fecha o modal ao delegar. */
function onManageAction(kind: 'collection' | 'single' | 'cover' | 'rename' | 'delete'): void {
  manageOpen.value = false
  if (kind === 'collection' || kind === 'single') {
    onAddMenuAction(kind)
    return
  }
  const id = selectedCollectionId.value
  if (id == null || isSinglesView.value) return
  onKebabAction(kind, id)
}

/** Rename/hino oficial/música nova ficam NO modal (ele não fecha até concluir). */
async function onManageRename(): Promise<void> {
  await onRenameCollection()
  if (renamingId.value == null) manageOpen.value = false
}
function startManageRename(): void {
  const c = selectedCollection.value
  if (!c) return
  renamingId.value = c.id
  renameCollectionDraft.value = c.name
}
async function onManageAddOfficial(officialMusicId: number, name: string): Promise<void> {
  await onAddOfficial(officialMusicId, name)
  await loadAsideLists()
}
async function onManageReuse(music: ReusableMusic): Promise<void> {
  await onReuseMusic(music)
  await loadAsideLists()
}
async function onManageCreateMusic(): Promise<void> {
  await onCreateMusic()
  await loadAsideLists()
  if (!newMusicName.value) manageOpen.value = false
}

async function onCreateCollection(): Promise<void> {
  const name = newCollectionName.value.trim()
  if (!name) return
  saving.value = true
  try {
    // Sem auth = cria LOCAL (ids negativos, só nesta máquina) — regra de
    // produto 12/09. Com auth sobe pra API. O roteamento é interno do
    // custom-catalog (createCustomCollection decide pelo getAuthSession).
    const localOnly = !getAuthSession()
    const result = await createCustomCollection(
      name,
      undefined,
      undefined,
      newCollectionVisibility.value,
    )
    if (result) {
      newCollectionName.value = ''
      await refreshCollections()
      selectedCollectionId.value = result.id
      await onCollectionChange()
      notify(
        localOnly
          ? t('media.editor.createdLocally')
          : t('media.editor.createdVisibility', { visibility: newCollectionVisibility.value === 'public' ? t('media.visibility.public') : t('media.visibility.private') }),
      )
      newCollectionVisibility.value = 'private'
    } else {
      notify(t('media.editor.createCollectionFailed'), true)
    }
  } finally {
    saving.value = false
  }
}

/** Cria N registros de letra pra uma música já criada (split em frases).
 * Retorna quantos criou; usado pelo "Colar letra" e pela criação de música.
 * Linhas com marcador de voz (Homens:/Mulheres:/Todos:/Coro:) viram
 * aux_lyric separado — a lyric nasce SEM o prefixo (RF-1.3). */
async function createLyricEntries(
  musicId: number,
  texts: string[],
): Promise<number> {
  let created = 0
  for (const raw of texts) {
    const { voice, text } = splitVoicePrefix(raw)
    const result = await createCustomLyric(musicId, {
      lyric: text,
      time: '00:00',
      ...(voice ? { aux_lyric: voice } : {}),
    })
    if (result) {
      lyrics.value.push({
        id: result.id,
        lyric: text,
        auxLyric: voice ?? '',
        time: '00:00',
        timeEnd: '',
        imageUrl: '',
      })
      created += 1
    }
  }
  return created
}

async function onCreateMusic(): Promise<void> {
  const name = newMusicName.value.trim()
  if (!name || selectedCollectionId.value == null) return
  saving.value = true
  try {
    const result = await createCustomMusic(selectedCollectionId.value, { name })
    if (result) {
      newMusicName.value = ''
      // Letra colada junto na criação: música já nasce com os slides por frase.
      const pasted = newMusicLyrics.value
      newMusicLyrics.value = ''
      await onCollectionChange()
      selectedMusicId.value = result.id
      musicName.value = name
      lyrics.value = []
      if (pasted.trim()) {
        const phrases = flattenLyricStanzas(splitLyricText(pasted)).map((p) => p.text)
        const created = await createLyricEntries(result.id, phrases)
        notify(`${created} frase(s) criadas`)
      }
      notify(t('media.editor.musicCreated'))
    } else {
      notify(t('media.editor.createMusicFailed'))
    }
  } finally {
    saving.value = false
  }
}

/* ---------- Single (adendo 24/11): música avulsa sem coletânea visível ---------- */
// O modelo exige música→coletânea; single = música na coletânea fixa "Singles",
// criada localmente sob demanda (sem auth não sobe nada pra API).
const SINGLES_COLLECTION_NAME = 'Singles'

async function resolveSinglesCollection(): Promise<number | null> {
  const { listLocalCollections, createLocalCollection } = await import(
    '../services/local-custom-store'
  )
  let singles = listLocalCollections().find((c) => c.name === SINGLES_COLLECTION_NAME)
  if (!singles) singles = createLocalCollection(SINGLES_COLLECTION_NAME)
  if (getAuthSession()) {
    // Autenticado: usa coletânea remota privada "Singles" (cria se não existir).
    const remote = (await listCustomCollections()).find(
      (c) => c.name === SINGLES_COLLECTION_NAME,
    )
    return remote?.id ?? singles.id
  }
  return singles.id
}

async function onCreateSingle(): Promise<void> {
  const name = newSingleName.value.trim()
  if (!name) return
  saving.value = true
  try {
    const collectionId = await resolveSinglesCollection()
    if (collectionId == null) {
      notify(t('media.editor.singlesPrepareFailed'), true)
      return
    }
    const result = await createCustomMusic(collectionId, { name })
    if (result) {
      newSingleName.value = ''
      await refreshCollections()
      selectedCollectionId.value = collectionId
      await onCollectionChange()
      selectedMusicId.value = result.id
      musicName.value = name
      lyrics.value = []
      notify(getAuthSession() ? t('media.editor.singleCreated', { name }) : t('media.editor.singleCreatedLocal', { name }))
    } else {
      notify(t('media.editor.singleCreateFailed'))
    }
  } finally {
    saving.value = false
  }
}


/* ---------- Adicionar hino oficial à coletânea (busca no catálogo) ---------- */

const officialSearch = ref('')
const officialSearchResults = ref<AlbumSearchHit[]>([])

function onOfficialSearchInput(): void {
  const query = officialSearch.value.trim()
  if (!query) {
    officialSearchResults.value = []
    return
  }
  void (async () => {
    const index = await loadAlbumMusicIndex()
    officialSearchResults.value = filterAlbumMusicIndex(index, query).slice(0, 8)
  })()
}

async function onAddOfficial(officialMusicId: number, name: string): Promise<void> {
  if (selectedCollectionId.value == null) return
  saving.value = true
  try {
    const result = await addOfficialMusicToCollection(selectedCollectionId.value, officialMusicId, name)
    if (result) {
      officialSearch.value = ''
      officialSearchResults.value = []
      await onCollectionChange()
      notify(t('media.editor.addedToCollection', { name }))
    } else {
      notify(t('media.editor.addHymnFailed'))
    }
  } finally {
    saving.value = false
  }
}

function onAddOfficialFromSearch(): void {
  const first = officialSearchResults.value[0]
  if (first) void onAddOfficial(first.musicId, first.displayTitle || first.name)
}

/* ---------- Reutilizar música custom existente (outra coletânea) ---------- */

interface ReusableMusic {
  id: number
  name: string
  collectionName?: string
  isCurrent: boolean
  /** Estado de trabalho local (SPEC t_deed74b5) — badge na busca de reuso. */
  status?: 'draft' | 'published'
}

const reuseSearch = ref('')
const reuseResults = ref<ReusableMusic[]>([])
let allCustomMusicsCache: Array<CustomMusicSummary & { collectionName?: string; collectionId?: number }> | null = null

function onReuseSearchInput(): void {
  const query = reuseSearch.value.trim().toLowerCase()
  if (!query) {
    reuseResults.value = []
    return
  }
  // Fold diacrítico (padrão product-search): "missao" acha "MISSÃO".
  const normalize = (s: string): string =>
    s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const queryFold = normalize(query)
  void (async () => {
    if (allCustomMusicsCache == null) {
      allCustomMusicsCache = await listAllCustomMusics()
    }
    const cached = allCustomMusicsCache
    if (!cached) return
    reuseResults.value = cached
      .filter((m) => normalize(m.name.toLowerCase()).includes(queryFold))
      .slice(0, 8)
      .map((m) => ({
        id: m.id,
        name: m.name,
        collectionName: m.collectionName,
        isCurrent: m.collectionId === selectedCollectionId.value,
        status: m.status,
      }))
  })()
}

async function onReuseMusic(music: ReusableMusic): Promise<void> {
  if (selectedCollectionId.value == null || music.isCurrent) return
  saving.value = true
  try {
    const result = await copyCustomMusic(selectedCollectionId.value, music.id)
    if (result) {
      reuseSearch.value = ''
      reuseResults.value = []
      allCustomMusicsCache = null
      await onCollectionChange()
      selectedMusicId.value = result.id
      await onSelectMusic(result.id)
      notify(t('media.editor.copiedWithMedia', { name: music.name }))
    } else {
      notify(t('media.editor.copyMusicFailed'))
    }
  } finally {
    saving.value = false
  }
}

/* ---------- Capa da coletânea (upload/remoção no editor) ---------- */

const coverInput = ref<HTMLInputElement | null>(null)

// t_c68a47ac (cover privacy, decisão Rafael 27/11): capa fica LOCAL
// (IndexedDB) enquanto deslogado; ao autenticar, capa local existente →
// upload pra API com escolha de privacidade (default: privada).
const pendingCoverUpload = ref(false)
const pendingCoverPrivacy = ref<'private' | 'public'>('private')

const selectedCollection = computed(
  () => collections.value.find((c) => c.id === selectedCollectionId.value) ?? null,
)

/** Cover local (IndexedDB) da coletânea local selecionada, se houver. */
function localCollectionCoverMediaId(collectionId: number | null): string | null {
  if (collectionId == null || !isLocalId(collectionId)) return null
  const local = listLocalCollections().find((c) => c.id === collectionId)
  return local?.coverMediaId ?? null
}

/**
 * Upload da cover local pendente: lê o blob do IndexedDB, sobe pra API e
 * aplica na coletânea com a privacidade escolhida pelo usuário.
 */
async function uploadLocalCover(
  collectionId: number,
  coverMediaId: string,
  privacy: 'private' | 'public',
): Promise<boolean> {
  const bytes = await getMedia(coverMediaId)
  if (!bytes) return false
  const data: Uint8Array =
    bytes instanceof Uint8Array
      ? bytes
      : new Uint8Array(await bytes.arrayBuffer())
  const uploaded = await uploadCustomFile(data, 'capa.png', 'imagens')
  if (!uploaded) return false
  const updated = await updateCustomCollection(collectionId, {
    cover_url: uploaded.url,
    cover_private: privacy === 'public' ? false : true,
  })
  return !!updated
}

/** Login chegou: se a coletânea local selecionada tem capa, oferece o upload. */
async function onAuthMaybeOfferCoverUpload(): Promise<void> {
  if (!getAuthSession() || selectedCollectionId.value == null) return
  if (!localCollectionCoverMediaId(selectedCollectionId.value)) return
  pendingCoverUpload.value = true
}

/** Confirmou o upload da capa pendente com a privacidade escolhida. */
async function onConfirmPendingCover(privacy: 'private' | 'public'): Promise<void> {
  pendingCoverUpload.value = false
  const collectionId = selectedCollectionId.value
  const coverMediaId = localCollectionCoverMediaId(collectionId)
  if (collectionId == null || coverMediaId == null) return
  saving.value = true
  try {
    // Coletânea local ainda não existe na API: cria antes de subir a capa.
    let targetId = collectionId
    if (isLocalId(collectionId)) {
      const current = selectedCollection.value
      const created = await createCustomCollection(
        current?.name ?? 'Minha Coletânea',
        current?.description ?? undefined,
        undefined,
        'private',
      )
      if (!created) {
        notify(t('media.editor.coverUploadFailed'), true)
        return
      }
      targetId = created.id
      await refreshCollections()
      selectedCollectionId.value = created.id
    }
    const ok = await uploadLocalCover(targetId, coverMediaId, privacy)
    if (ok) {
      await refreshCollections()
      notify(privacy === 'public'
        ? 'Capa enviada — visível para todos'
        : 'Capa enviada — visível só para você')
    } else {
      notify(t('media.editor.coverUploadFailed'), true)
    }
  } finally {
    saving.value = false
  }
}

/** Recusa a oferta: mantém a capa local (nada sobe). */
function onDismissPendingCover(): void {
  pendingCoverUpload.value = false
}

// Login/logout em runtime: authSession é ref global do useAuth (singleton
// de módulo) — login via dialog do header dispara sem recarregar página.
// t_c68a47ac: ao autenticar com capa local pendente, oferece o upload.
let lastAuthState = !!getAuthSession()
watch(authSession, (session) => {
  const loggedIn = !!session
  if (loggedIn && !lastAuthState) void onAuthMaybeOfferCoverUpload()
  lastAuthState = loggedIn
})

/* ---------- SPEC v3.1 (Rafael 24/11): single ≠ coletânea ----------
 * Música é single ATÉ entrar numa coletânea. A coletânea fixa "Singles" é
 * apenas backing store invisível — na view de singles, as ferramentas de
 * COMPOSIÇÃO (nova música/reutilizar/hino oficial) não fazem sentido e
 * ficam ocultas (v-if, não disabled). Excluir música muda pro cabeçalho
 * da edição (única ação de gestão que um single tem, além da capa). */
const isSinglesView = computed(
  () => selectedCollection.value?.name === SINGLES_COLLECTION_NAME,
)

/* ---------- Capa do SINGLE (v3.1): cover por música ---------- */
const musicCoverInput = ref<HTMLInputElement | null>(null)

async function onMusicCoverFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  const musicId = selectedMusicId.value
  if (!file || musicId == null) return
  saving.value = true
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (isLocalId(musicId)) {
      // Local: blob no IndexedDB (coverMediaId) — offline-first, nunca sobe.
      const mediaId = `local-music-${musicId}-cover`
      await putMedia(mediaId, bytes)
      updateLocalMusic(musicId, { coverMediaId: mediaId })
      notify(t('media.editor.singleCoverUpdated'))
    } else {
      const uploaded = await uploadCustomFile(bytes, file.name, 'imagens')
      if (!uploaded) {
        notify(t('media.editor.coverUploadFailed'), true)
        return
      }
      const ok = await updateCustomMusic(musicId, { id_file_image: uploaded.idFile })
      if (!ok) {
        notify(t('media.editor.coverSaveFailed'), true)
        return
      }
      notify(t('media.editor.singleCoverUpdated'))
    }
  } finally {
    saving.value = false
  }
}

/* ---------- Privacidade da coletânea selecionada (t_35e4d3ea) ---------- */

const visibilityBusy = ref(false)
// Modal de regras: abre sob demanda e automaticamente na 1a vez que publica
const rulesOpen = ref(false)
const RULES_SEEN_KEY = 'louvorja.publishRulesSeen'
function onRulesModalClose(): void {
  rulesOpen.value = false
  try {
    localStorage.setItem(RULES_SEEN_KEY, '1')
  } catch {
    /* storage cheio/indisponivel: modal só abre de novo na proxima vez */
  }
}

function onChangeVisibilityWithRules(next: CollectionVisibility): Promise<void> {
  const alreadySeen = (() => {
    try {
      return localStorage.getItem(RULES_SEEN_KEY) === '1'
    } catch {
      return false
    }
  })()
  // 1a vez tornando publica: modal com as regras antes de persistir
  if (next === 'public' && !alreadySeen) {
    rulesOpen.value = true
    return Promise.resolve()
  }
  return onChangeVisibility(next)
}

async function onChangeVisibility(next: CollectionVisibility): Promise<void> {
  const current = selectedCollection.value
  if (!current || visibilityBusy.value) return
  if ((current.visibility ?? 'public') === next) return
  if (isLocalId(current.id)) {
    // Local (sem auth): só alterna o estado da UI (nada sobe pra rede).
    current.visibility = next
    notify(next === 'public'
      ? t('media.editor.createdLocalPublic')
      : t('media.editor.createdLocalPrivate'))
    return
  }
  visibilityBusy.value = true
  try {
    const updated = await updateCustomCollection(current.id, { visibility: next })
    if (updated) {
      current.visibility = next
      notify(next === 'public'
        ? t('media.editor.publicVisible')
        : t('media.editor.privateVisible'))
    } else {
      notify(t('media.editor.privacyFailed'), true)
    }
  } finally {
    visibilityBusy.value = false
  }
}

async function onCoverFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || selectedCollectionId.value == null) return
  saving.value = true
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    // t_c68a47ac: deslogado → capa LOCAL em IndexedDB (nunca sobe).
    if (isLocalId(selectedCollectionId.value)) {
      const mediaId = `local-collection-${selectedCollectionId.value}-cover`
      await putMedia(mediaId, bytes)
      updateLocalCollection(selectedCollectionId.value, { coverMediaId: mediaId })
      collections.value = collections.value.map((c) =>
        c.id === selectedCollectionId.value ? { ...c, coverUrl: mediaId } : c,
      )
      notify('Capa salva no aparelho — entre com sua conta para enviar à rede')
      return
    }
    const uploaded = await uploadCustomFile(bytes, file.name, 'imagens')
    if (!uploaded) {
      notify(t('media.editor.coverUploadFailed'))
      return
    }
    const updated = await updateCustomCollection(selectedCollectionId.value, {
      cover_url: uploaded.url,
      // default da decisão 27/11: capa privada (opt-in p/ pública)
      cover_private: true,
    })
    if (!updated) {
      notify(t('media.editor.coverSaveFailed'))
      return
    }
    collections.value = collections.value.map((c) =>
      c.id === selectedCollectionId.value ? updated : c,
    )
    notify(t('media.editor.coverUpdated'))
  } finally {
    saving.value = false
  }
}

async function onRemoveCover(): Promise<void> {
  if (selectedCollectionId.value == null) return
  saving.value = true
  try {
    const updated = await updateCustomCollection(selectedCollectionId.value, {
      cover_url: null,
    })
    if (!updated) {
      notify(t('media.editor.coverRemoveFailed'))
      return
    }
    collections.value = collections.value.map((c) =>
      c.id === selectedCollectionId.value ? updated : c,
    )
    notify(t('media.editor.coverRemoved'))
  } finally {
    saving.value = false
  }
}

/** Caixa "Colar letra": texto cru → split em frases/estrofes → pré-visualização. */
const pasteOpen = ref(false)
const pasteText = ref('')
const newMusicLyrics = ref('')
const pastePreview = computed<LyricPhrase[]>(() => flattenLyricStanzas(splitLyricText(pasteText.value)))

/** EDITOR-LETRA-BLOCO: abre PRÉ-PREENCHIDO com a letra toda (editar em bloco). */
function onOpenPaste(): void {
  pasteText.value = lyricsToBlockText(lyrics.value)
  pasteOpen.value = true
}

/** Confirma o bloco: DIFF contra `lyrics` — só grava o que mudou (preserva
 * time/timeEnd/fundo das frases intocadas). Falha parcial mantém o modal e o
 * que já foi gravado; reconfirmar reenvia só o que ainda difere. */
async function onConfirmPaste(): Promise<void> {
  const musicId = selectedMusicId.value
  if (musicId == null) return
  const ops = diffLyricBlock(lyrics.value, pasteText.value)
  if (ops.length === 0) {
    pasteOpen.value = false
    return
  }
  saving.value = true
  let ok = 0
  let failed = 0
  try {
    for (const op of ops) {
      if (op.kind === 'update') {
        const row = lyrics.value.find((l) => l.id === op.id)
        const voiceChanged = row != null && row.auxLyric !== op.voice
        const done = await updateCustomLyric(op.id, {
          lyric: op.text,
          ...(voiceChanged ? { aux_lyric: op.voice } : {}),
        })
        if (done && row) {
          row.lyric = op.text
          row.auxLyric = op.voice
          ok += 1
        } else {
          failed += 1
        }
      } else if (op.kind === 'create') {
        const result = await createCustomLyric(musicId, {
          lyric: op.text,
          time: '00:00',
          ...(op.voice ? { aux_lyric: op.voice } : {}),
        })
        if (result) {
          lyrics.value.push({
            id: result.id,
            lyric: op.text,
            auxLyric: op.voice,
            time: '00:00',
            timeEnd: '',
            imageUrl: '',
          })
          ok += 1
        } else {
          failed += 1
        }
      } else if (await deleteCustomLyric(op.id)) {
        lyrics.value = lyrics.value.filter((l) => l.id !== op.id)
        ok += 1
      } else {
        failed += 1
      }
    }
  } catch {
    failed += 1
  } finally {
    saving.value = false
  }
  if (failed > 0) {
    notify(t('media.editor.pasteLyricPartial', { ok, failed }), true)
    return
  }
  pasteOpen.value = false
  notify(t('media.editor.pasteLyricApplied', { n: ok }))
}

async function onAddStanza(): Promise<void> {
  if (selectedMusicId.value == null) return
  saving.value = true
  try {
    const result = await createCustomLyric(selectedMusicId.value, {
      lyric: t('media.editor.addStanza'),
      time: '00:00',
    })
    if (result) {
      lyrics.value.push({ id: result.id, lyric: t('media.editor.addStanza'), auxLyric: '', time: '00:00', timeEnd: '', imageUrl: '' })
      notify(t('media.editor.stanzaAdded'))
    } else {
      notify(t('media.editor.addStanzaFailed'))
    }
  } finally {
    saving.value = false
  }
}

/* ---------- SPEC editor-letras-bg-upload (2026-12-07): RF-1/RF-2 ----------
 * Upload LOCAL de background por estrofe (file picker) — reuso do asset
 * pipeline /custom/... (uploadCustomFile 'imagens'); campo URL permanece.
 * Local (id negativo): blob no IndexedDB (imageMediaId), nunca sobe. */
const stanzaBgInput = ref<HTMLInputElement | null>(null)
let stanzaBgTargetIndex = 0

/** BG interno (blob:/data:) — não é link útil pro usuário; o campo URL fica escondido. */
function isLocalStanzaBg(url: string): boolean {
  return /^(blob:|data:)/i.test(url)
}

/** Remove o background da estrofe (persiste: imageMediaId local / id_file_image remoto). */
async function onStanzaBgRemove(index: number): Promise<void> {
  const stanza = lyrics.value[index]
  if (!stanza || !stanza.imageUrl || saving.value) return
  if (stanza.id == null) return
  saving.value = true
  try {
    if (isLocalId(stanza.id)) {
      await deleteMedia(`local-lyric-${stanza.id}-bg`)
      // image_url: null cobre o legado data: URL inline (senão o bg voltaria no reload).
      updateLocalLyric(stanza.id, { imageMediaId: null, image_url: null })
    } else {
      await updateCustomLyric(stanza.id, { id_file_image: null })
    }
    stanza.imageUrl = ''
  } finally {
    saving.value = false
  }
}

/** Sobe 1 imagem e aplica às estrofes dadas. Retorna nº de estrofes OK. */
async function applyStanzaBackground(stanzas: EditorLyric[], file: File): Promise<number> {
  const valid = stanzas.filter((s): s is EditorLyric & { id: number } => s.id != null)
  if (valid.length === 0) return 0
  const bytes = new Uint8Array(await file.arrayBuffer())
  let uploaded: { idFile: number; url: string } | null | undefined
  let okCount = 0
  for (const stanza of valid) {
    if (isLocalId(stanza.id)) {
      // Local: 1 blob no IndexedDB por estrofe (mesmo asset repetido = mesmo id).
      const mediaId = `local-lyric-${stanza.id}-bg`
      await putMedia(mediaId, bytes)
      if (updateLocalLyric(stanza.id, { imageMediaId: mediaId })) {
        stanza.imageUrl = URL.createObjectURL(file)
        okCount++
      }
    } else {
      // Remoto: sobe 1x (cache) e persiste id_file_image em cada estrofe.
      if (uploaded === undefined) uploaded = await uploadCustomFile(bytes, file.name, 'imagens')
      if (uploaded && (await updateCustomLyric(stanza.id, { id_file_image: uploaded.idFile }))) {
        stanza.imageUrl = uploaded.url
        okCount++
      }
    }
  }
  return okCount
}

async function onStanzaBgFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  const stanza = lyrics.value[stanzaBgTargetIndex]
  if (!file || !stanza) return
  saving.value = true
  try {
    const ok = await applyStanzaBackground([stanza], file)
    notify(ok > 0 ? t('media.editor.bgSaved') : t('media.editor.bgUploadFailed'), ok === 0)
  } finally {
    saving.value = false
  }
}

async function onSaveStanza(index: number): Promise<void> {
  const stanza = lyrics.value[index]
  if (stanza?.id == null) return
  saving.value = true
  try {
    const ok = await updateCustomLyric(stanza.id, {
      lyric: stanza.lyric,
      aux_lyric: (stanza.auxLyric ?? '').trim(),
      time: stanza.time,
      time_end: stanza.timeEnd || null,
    })
    notify(ok ? t('media.editor.stanzaSaved') : t('media.editor.saveStanzaFailed'))
  } finally {
    saving.value = false
  }
}

async function onSelectMusic(id: number): Promise<void> {
  selectedMusicId.value = id
  // Combobox v3.2: selecionou no dropdown → fecha o menu.
  musicMenuOpen.value = false
  loading.value = true
  notify('')
  // Música LOCAL (id negativo, sem auth): carrega do localStorage, sem fetch.
  if (id < 0) {
    try {
      const local = getLocalMusicById(id)
      if (!local) {
        notify(t('media.editor.musicMissing'))
        selectedMusicId.value = null
        musicName.value = ''
        lyrics.value = []
        loadAudioForMusic(null)
        await refreshCollections()
        return
      }
      musicName.value = local.name
      // Estado de trabalho local (SPEC t_deed74b5) — badge/botão Publicar.
      musicStatus.value = local.status ?? 'published'
      // Bg local (IndexedDB): resolve blob → objectURL p/ preview no editor.
      lyrics.value = await Promise.all(local.lyrics.map(async (row) => {
        let imageUrl = ''
        if (row.imageMediaId) {
          const blob = await getMedia(row.imageMediaId)
          if (blob) imageUrl = URL.createObjectURL(blob)
        } else {
          imageUrl = row.image_url ?? ''
        }
        return {
          id: row.id,
          lyric: row.lyric,
          auxLyric: row.aux_lyric ?? '',
          time: row.time ?? '00:00',
          timeEnd: row.time_end ?? '',
          imageUrl,
        }
      }))
      await loadAudioForMusic(local.audioBase64 || local.audioMediaId ? `local:${local.id}` : null)
      if (local.officialMusicId != null) {
        notify(t('media.editor.officialLinked'))
      }
    } finally {
      loading.value = false
    }
    return
  }
  try {
    const response = await fetch(customApiUrl(`/musics/${id}`))
    if (response.ok) {
      const data = (await response.json()) as {
        name: string
        audio_url?: string | null
        official_music_id?: number | null
        lyrics?: Array<{
          id_lyric: number
          lyric: string
          lyric_aux?: string | null
          time: string
          time_end?: string | null
          image_url?: string | null
        }>
      }
      // Link p/ hino oficial: editor mostra aviso (edição de letra fica no hinário oficial)
      if (typeof data.official_music_id === 'number' && data.official_music_id > 0) {
        notify(t('media.editor.officialLinked'))
      }
      musicName.value = data.name
      lyrics.value = (data.lyrics ?? []).map((row) => ({
        id: row.id_lyric,
        lyric: row.lyric,
        auxLyric: row.lyric_aux ?? '',
        time: row.time ?? '00:00',
        timeEnd: row.time_end ?? '',
        imageUrl: row.image_url ?? '',
      }))
      await loadAudioForMusic(data.audio_url ?? null)
    } else if (response.status === 404) {
      // Música não existe mais (apagada em outra sessão/coletânea):
      // limpa a seleção em vez de deixar a tela em estado quebrado.
      notify(t('media.editor.musicMissing'))
      selectedMusicId.value = null
      musicName.value = ''
      lyrics.value = []
      loadAudioForMusic(null)
      await refreshCollections()
    } else {
      notify(t('media.editor.loadMusicFailed'))
    }
  } catch {
    notify(t('media.editor.apiUnavailable'))
  } finally {
    loading.value = false
  }
}

function onBack(): void {
  // Dentro da EDIÇÃO de uma música, o 1º Voltar sai só da edição (de volta ao
  // "Comece por aqui") — sem trocar de rota; o 2º já usa o histórico (Rafael 17/12).
  if (hasSelection.value) {
    editOfficialId.value = null
    selectedMusicId.value = null
    lyrics.value = []
    musicName.value = ''
    loadAudioForMusic(null)
    return
  }
  // um passo atrás (de onde o usuário veio); sem histórico (entrada direta) cai na comunidade
  const history = useNavigationHistory()
  if (history.canGoBack.value) history.back()
  else void router.push({ name: 'community' })
}

/* ---------- Import / Export .slja ---------- */

const fileInputEl = ref<HTMLInputElement | null>(null)

function onImportSlja(): void {
  fileInputEl.value?.click()
}

/** Casa a imagem de um slide do .slja com um asset por NOME EXATO do arquivo
 * (basename, case-insensitive). O includes() bidirecional casava "" (entrada
 * de diretório) com qualquer slide e mandava todas as frases pro mesmo blob. */
function matchAssetPath(imageName: string): (path: string) => boolean {
  const want = imageName.toLowerCase().replace(/^.*[/\\]/, '')
  return (path) => {
    const have = path.toLowerCase().replace(/^.*[/\\]/, '')
    return have !== '' && (have === want || (want !== '' && (have.endsWith(want) || want.endsWith(have))))
  }
}

async function onImportFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  // RF-02: múltiplos arquivos → cada um vira SUA coletânea (nome = título,
  // sufixo (2)/(3) em colisão). Um arquivo segue o fluxo de sempre.
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (files.length === 0) return
  if (files.length > 1) {
    for (const file of files) {
      await importSingleSlja(file)
    }
    return
  }
  await importSingleSlja(files[0]!)
}

async function importSingleSlja(file: File): Promise<void> {
  loading.value = true
  notify('')
  try {
    // Espera a revalidação da sessão no boot (coalescing; teto de 8s —
    // offline segue com o que tem localmente, sem travar o import).
    await Promise.race([
      getAuthReadiness(),
      new Promise<void>((resolve) => setTimeout(resolve, 8_000)),
    ])
    const buffer = await file.arrayBuffer()
    // Aceita .slja direto OU .slja.zip (wrapper que o WhatsApp cria)
    const archive = await parseSljaFile(buffer, file.name)
    const innerName = (archive as { innerName?: string }).innerName

    // Nome da música: título do arquivo .slja, mas ignora fallbacks genéricos do
    // parser (v<versao> / "Sem título") — nesses casos usa o nome do arquivo.
    const genericTitle = /^v[\d.]+$/.test(archive.title?.trim() ?? '') || !archive.title?.trim()
    const name = genericTitle
      ? (innerName ?? file.name).replace(/\.slja(\.zip)?$/i, '')
      : archive.title.trim()

    // RF-02 (SPEC-editor-ux-v2): import .slja = 1 música órfã (collectionId=null)
    // por arquivo. Não cria coletânea "Singles" se não houver colisão.
    const importBaseName = name
    const importCollectionName = collectionNameForImport(
      importBaseName,
      collections.value,
    )
    let collectionId = selectedCollectionId.value
    if (collectionId == null) { // MÚSICA SEM COLETÂNEA (ÓRFÃ)
      // RF-02 v2 + v3.1 (UI): single = música na coletânea fixa "Singles"
      // (invisível na UI — isSinglesView); modelo exige música→coletânea.
      collectionId = await resolveSinglesCollection()
      if (collectionId == null) {
        notify(t('media.editor.singlesPrepareFailed'), true)
        return
      }
    } else if (importCollectionName !== importBaseName) {
      // Colisão: usa a existente ou cria uma (mantém o comportamento antigo para
      // evitar perda de dados de usuário, mas não cria 'Singles' aqui)
      const existing = collections.value.find(
        (c) => c.name === importCollectionName,
      )
      if (existing) {
        collectionId = existing.id
      } else {
        const created = await createCustomCollection(importCollectionName)
        if (!created) {
          notify(t('media.editor.importCollectionFailed'))
          return
        }
        collectionId = created.id
      }
      await refreshCollections()
      selectedCollectionId.value = collectionId
    }

    const createdMusic = await createCustomMusic(collectionId, { name })
    if (!createdMusic) {
      notify(t('media.editor.sljaMusicFailed'), true)
      return
    }
    selectedMusicId.value = createdMusic.id
    musicName.value = name
    lyrics.value = []

    // Mídia embutida no .slja (áudio + imagens de fundo).
    // OFFLINE-FIRST: música local (id negativo, sem sessão) guarda áudio/bg
    // em IndexedDB — reprodução/projeção funcionam sem servidor. Música
    // remota segue com upload pra API.
    const isLocalMusic = isLocalId(createdMusic.id)
    const hasSession = Boolean(getAuthSession())
    let uploadedAudio: { idFile: number; url: string } | null = null
    let localAudioPath: string | null = null
    const localImageMediaIds = new Map<string, string>() // asset.path → IndexedDB id
    let localAssetIndex = 0

    if (archive.audio?.bytes?.length) {
      if (isLocalMusic) {
        const mediaId = `local-music-${createdMusic.id}-audio`
        await putMedia(mediaId, archive.audio.bytes)
        updateLocalMusic(createdMusic.id, {
          audioMediaId: mediaId,
          audioBase64: null,
          audioName: archive.audio.name,
        })
        localAudioPath = `local:${createdMusic.id}`
        notify(t('media.editor.importedLocalAudio', { name: file.name }))
      } else {
        uploadedAudio = await uploadCustomFile(
          archive.audio.bytes,
          archive.audio.name,
          'audio',
        )
        if (uploadedAudio) {
          await updateCustomMusic(createdMusic.id, { id_file_audio: uploadedAudio.idFile })
          notify(t('media.editor.importedAudio', { name: file.name }))
        } else {
          console.error('Falha no upload de áudio do .slja', { file: archive.audio.name })
          notify(t('media.editor.importedAudioFailed', { name: file.name }), true)
        }
      }
    } else if (hasSession) {
      notify(t('media.editor.imported', { name: file.name }))
    }

    if (archive.assets?.length) {
      if (isLocalMusic) {
        // Bg local em IndexedDB: sem upload e sem estourar quota do localStorage.
        for (const asset of archive.assets) {
          const mediaId = `local-music-${createdMusic.id}-image-${localAssetIndex++}`
          await putMedia(mediaId, asset.bytes)
          localImageMediaIds.set(asset.path, mediaId)
        }
      } else {
        const uploaded: Array<{ path: string; url: string; idFile: number }> = []
        for (const asset of archive.assets) {
          const up = await uploadCustomFile(asset.bytes, asset.path, 'imagens')
          if (up) uploaded.push({ path: asset.path, url: up.url, idFile: up.idFile })
        }
        uploadedAssets.value = uploaded
      }
    }
    if (!isLocalMusic && !hasSession && (archive.audio?.bytes?.length || archive.assets?.length)) {
      notify(t('media.editor.noAccountMedia'), true)
    }

    /** imageUrl → id_file (remoto) ou data: URL (local) */
    const imageIdByUrl = new Map(uploadedAssets.value.map((a) => [a.url, a.idFile]))

    // Slides CAPA do .slja NÃO viram estrofe: o player já projeta a capa
    // automática (buildMediaSlides, order -1 com o nome da música). Importar
    // o slide de título duplicava a capa na projeção e deslocava a
    // sincronia da letra inteira (relato Rafael 10/09).
    const sortedSlides = [...archive.slides].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    // BG do 1º slide (nome da música) = imagem do slide CAPA do .slja (16:9).
    // Sem isso o título caía no fallback coverUrl (capa quadrada ou nada).
    // Local: reusa o blob já gravado em IndexedDB pelo mesmo asset; remoto:
    // reusa a URL já upada. O slide CAPA em si NÃO vira frase.
    const coverSlide = sortedSlides.find((slide) => slide.type === 'CAPA')
    if (coverSlide?.image?.name) {
      const coverAsset = coverSlide.image.name.toLowerCase()
      if (isLocalMusic) {
        const match = [...localImageMediaIds.entries()].find(([path]) => matchAssetPath(coverAsset)(path))
        if (match) {
          await updateLocalMusic(createdMusic.id, { backgroundMediaId: match[1] })
        }
      } else {
        const match = uploadedAssets.value.find((a) => matchAssetPath(coverAsset)(a.path))
        if (match) await updateCustomMusic(createdMusic.id, { id_file_image: match.idFile })
      }
    }
    const slides = sortedSlides.filter((slide) => slide.type !== 'CAPA')
    let importedCount = 0
    let failedLyrics = 0
    for (const slide of slides) {
      const text = slide.lyric.trim()
      if (!text) continue
      // Background do slide: remoto → URL upada; local → data: URL do asset
      let imageUrl = ''
      let imageMediaId: string | undefined
      if (slide.image?.name && isLocalMusic && localImageMediaIds.size) {
        const match = [...localImageMediaIds.entries()].find(([path]) =>
          matchAssetPath(slide.image!.name)(path),
        )
        if (match) imageMediaId = match[1]
      } else if (slide.image?.name && uploadedAssets.value.length) {
        const match = uploadedAssets.value.find((a) => matchAssetPath(slide.image!.name)(a.path))
        if (match) imageUrl = match.url
      }
      const created = await createCustomLyric(createdMusic.id, {
        lyric: text,
        ...(slide.auxiliaryLyric?.trim() ? { aux_lyric: slide.auxiliaryLyric.trim() } : {}),
        time: formatMsAsTime(slide.timeMs),
        id_file_image: imageIdByUrl.get(imageUrl),
        imageMediaId,
      })
      if (created) {
        importedCount++
        // No modo local o bg vive em IndexedDB (imageMediaId) — resolve o
        // objectURL agora pra preview/projeção refletirem na hora.
        let stanzaImageUrl = imageUrl
        if (!stanzaImageUrl && imageMediaId) {
          const blob = await getMedia(imageMediaId)
          if (blob) stanzaImageUrl = URL.createObjectURL(blob)
        }
        lyrics.value.push({
          id: created.id,
          lyric: text,
          auxLyric: slide.auxiliaryLyric?.trim() ?? '',
          time: formatMsAsTime(slide.timeMs),
          timeEnd: '',
          imageUrl: stanzaImageUrl,
        })
      } else {
        failedLyrics++
        console.error('Falha ao criar estrofe do .slja', { slide: slide.order, musicId: createdMusic.id })
      }
    }
    if (failedLyrics > 0) {
      notify(
        `Importado com falhas: ${importedCount} frases OK, ${failedLyrics} falharam — verifique conexão/login`,
        true,
      )
    } else if (!statusMessage.value) {
      notify(t('media.editor.importedStanzas', { count: importedCount, name: file.name }))
    }

    // Pós-import: reflete tudo na UI — sidebar da coletânea, áudio no player,
    // estrofes com timing (já populadas acima).
    await refreshCollections()
    if (selectedCollectionId.value !== collectionId) {
      selectedCollectionId.value = collectionId
    }
    musics.value = await listCustomMusics(collectionId)
    loadAudioForMusic(localAudioPath ?? uploadedAudio?.url ?? null)
  } catch (error) {
    console.error('Falha ao importar .slja', error)
    notify(t('media.editor.invalidSlja'))
  } finally {
    loading.value = false
  }
}

/** ms -> HH:MM:SS para o input[type=time] e DB.
 * SEMPRE 3 partes: "00:17" seria lido como 17 MINUTOS pelo player
 * (convenção MM:SS do .slja/DB), dessincronizando os slides. */
function formatMsAsTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000)
  const h = String(Math.floor(totalSeconds / 3600)).padStart(2, '0')
  const m = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0')
  const s = String(totalSeconds % 60).padStart(2, '0')
  return `${h}:${m}:${s}`
}

async function onExportSlja(): Promise<void> {
  if (selectedMusicId.value == null || lyrics.value.length === 0) return
  saving.value = true
  notify('')
  try {
    const fileName = `${musicName.value || 'apresentacao'}.slja`
    const slides: SljaSlide[] = lyrics.value.map((stanza, index) => ({
      lyric: stanza.lyric,
      auxiliaryLyric: (stanza.auxLyric ?? '').trim() || undefined,
      type: (index === 0 ? 'CAPA' : 'LETRA') as 'CAPA' | 'LETRA',
      timeMs: timeToMs(stanza.time),
      order: index + 1,
    }))
    const archive: SljaArchive = {
      title: musicName.value || 'Sem título',
      version: 'piano-web-editor',
      slides,
    }

    // Áudio da música embarcado (mesma origem do player do editor).
    try {
      const audioBytes = await exportAudioBytes()
      if (audioBytes) {
        archive.audio = { name: exportAudioName(), bytes: audioBytes }
      }
    } catch (error) {
      console.warn('Export .slja: áudio não embarcado', error)
    }

    const buffer = await buildSlja(archive)
    const bytes = new Uint8Array(buffer)

    // Electron: "Salvar como" nativo (usuário escolhe a pasta e VÊ onde fica).
    const bridge = getDesktopBridge()
    if (bridge?.dialog?.saveBinary) {
      const result = await bridge.dialog.saveBinary({
        fileName,
        bytes,
        title: 'Exportar apresentação .slja',
        filters: [{ name: 'Apresentação LouvorJA', extensions: ['slja'] }],
      })
      if (result.ok) notify(t('media.editor.exportSavedTo', { path: result.filePath }))
      else if (result.reason !== 'cancelled') notify(t('media.editor.exportFailed'), true)
    } else {
      // Browser/PWA: download normal (pasta de downloads do navegador).
      const blob = new Blob([bytes], { type: 'application/zip' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = fileName
      anchor.click()
      URL.revokeObjectURL(url)
      notify(t('media.editor.exportSuccess'))
    }
  } catch (error) {
    console.error('Falha ao exportar .slja', error)
    notify(t('media.editor.exportFailed'), true)
  } finally {
    saving.value = false
  }
}

/** Bytes do áudio da música selecionada (IndexedDB, data URL ou API) — para embarcar no .slja. */
async function exportAudioBytes(): Promise<Uint8Array | null> {
  const path = audioUrl.value
  if (!path) return null
  const src = audioSrc.value
  if (!src) return null
  const local = path.startsWith('local:') ? getLocalMusicById(Number(path.slice('local:'.length))) : null
  if (local?.audioMediaId) {
    const blob = await getMedia(local.audioMediaId)
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null
  }
  const response = await fetch(src)
  if (!response.ok) return null
  return new Uint8Array(await response.arrayBuffer())
}

/** Nome do arquivo de áudio dentro do .slja (preserva a extensão original). */
function exportAudioName(): string {
  const local = audioUrl.value?.startsWith('local:')
    ? getLocalMusicById(Number(audioUrl.value.slice('local:'.length)))
    : null
  const name = local?.audioName
  if (name && /\.[a-z0-9]{2,5}$/i.test(name)) return name
  const ext = audioSrc.value?.startsWith('data:audio/')
    ? audioSrc.value.slice(5, audioSrc.value.indexOf(';'))
    : 'mp3'
  return `audio.${ext}`
}
/** Converte "HH:MM:SS[.mmm]", "MM:SS[.mmm]" ou segundos em ms. parseFloat preserva
 * os milissegundos (parseInt descartava "00:19.909" → 19000). */
function timeToMs(time: string): number {
  const trimmed = time.trim()
  if (!trimmed) return 0
  if (!trimmed.includes(':')) {
    const n = Number.parseFloat(trimmed)
    return Number.isFinite(n) ? n * 1000 : 0
  }
  const parts = trimmed.split(':').map((part) => Number.parseFloat(part) || 0)
  // "HH:MM:SS" (3 partes) OU "MM:SS" (2 partes, formato do .slja/DB) — nunca HH:MM
  if (parts.length === 3) return (parts[0]! * 3600 + parts[1]! * 60 + parts[2]!) * 1000
  if (parts.length === 2) return (parts[0]! * 60 + parts[1]!) * 1000
  return 0
}

/** Fim da estrofe `index` em ms: fim explícito (timeEnd) ou o início da próxima. */
function stanzaEndMs(index: number): number | null {
  const explicit = lyrics.value[index]?.timeEnd
  if (explicit) return timeToMs(explicit)
  const next = lyrics.value[index + 1]
  return next && next.time ? timeToMs(next.time) : null
}

/** Duração da estrofe (fim − início), null se não dá pra saber. */
function stanzaDurationMs(index: number): number | null {
  const startMs = timeToMs(lyrics.value[index]?.time ?? '')
  const endMs = stanzaEndMs(index)
  if (endMs == null || !lyrics.value[index]?.time) return null
  return Math.max(0, endMs - startMs)
}

/* ---------- Deleção (coletânea / música / estrofe) — via AppConfirm ---------- */

type ConfirmKind = 'collection' | 'music' | 'stanza'
const confirmOpen = ref(false)
const confirmKind = ref<ConfirmKind>('collection')
const confirmPayload = ref<{ stanzaIndex?: number }>({})

const confirmTitle = computed(() => {
  if (confirmKind.value === 'collection') return t('media.editor.confirmDeleteCollection')
  if (confirmKind.value === 'music') return t('media.editor.confirmDeleteMusic')
  return t('media.editor.confirmDeleteStanza')
})

const confirmMessage = computed(() => {
  if (confirmKind.value === 'collection') {
    const current = collections.value.find((c) => c.id === selectedCollectionId.value)
    return current
      ? t('media.editor.confirmCollectionNamed', { name: current.name })
      : t('media.editor.confirmCollection')
  }
  if (confirmKind.value === 'music') {
    return t('media.editor.confirmMusic', { name: musicName.value })
  }
  return t('media.editor.confirmStanza')
})

function requestDelete(kind: ConfirmKind, payload: { stanzaIndex?: number } = {}): void {
  confirmKind.value = kind
  confirmPayload.value = payload
  confirmOpen.value = true
}

async function onConfirmDelete(): Promise<void> {
  confirmOpen.value = false
  if (confirmKind.value === 'collection') await doDeleteCollection()
  else if (confirmKind.value === 'music') await doDeleteMusic()
  else await doDeleteStanza(confirmPayload.value.stanzaIndex ?? -1)
}

async function doDeleteCollection(): Promise<void> {
  const id = selectedCollectionId.value
  const current = collections.value.find((c) => c.id === id)
  if (id == null || !current) return
  saving.value = true
  try {
    if (await deleteCustomCollection(id)) {
      selectedMusicId.value = null
      selectedCollectionId.value = null
      lyrics.value = []
      musicName.value = ''
      await refreshCollections()
      notify(t('media.editor.collectionDeleted', { name: current.name }))
    } else {
      notify(t('media.editor.deleteCollectionFailed'), true)
    }
  } finally {
    saving.value = false
  }
}

async function doDeleteMusic(): Promise<void> {
  const id = selectedMusicId.value
  if (id == null) return
  saving.value = true
  try {
    if (await deleteCustomMusic(id)) {
      selectedMusicId.value = null
      lyrics.value = []
      musicName.value = ''
      loadAudioForMusic(null)
      if (selectedCollectionId.value != null) {
        musics.value = await listCustomMusics(selectedCollectionId.value)
      }
      notify(t('media.editor.musicDeleted'))
    } else {
      notify(t('media.editor.deleteMusicFailed'), true)
    }
  } finally {
    saving.value = false
  }
}

async function doDeleteStanza(index: number): Promise<void> {
  const stanza = lyrics.value[index]
  if (!stanza) return
  saving.value = true
  try {
    if (stanza.id != null && !(await deleteCustomLyric(stanza.id))) {
      notify(t('media.editor.deleteStanzaFailed'), true)
      return
    }
    lyrics.value.splice(index, 1)
    notify(t('media.editor.stanzaDeleted'))
  } finally {
    saving.value = false
  }
}

/* ---------- Player de áudio + sync manual ---------- */

const audioEl = ref<HTMLAudioElement | null>(null)
const audioUrl = ref<string | null>(null)
const audioSrc = ref<string | null>(null)
const isPlaying = ref(false)
const currentTimeMs = ref(0)
const activeStanzaIndex = ref(-1)
/** Miniatura/prévia: nasce SEMPRE expandida (UX Rafael 13/12 — o botão de
 * expandir/prévia compacta saiu; quem minimiza é o player embutido). */
const previewExpanded = ref(true)

/* ---------- UX Rafael 13/12: player flutuante ao rolar (padrão media-chrome) ----------
 * Player EMBUTIDO em tamanho normal no painel de prévia; quando o preview rola
 * para fora da vista (.editor__main é quem rola), o player vira MINI e FLUTUANTE
 * (teleporte para o body, arrastável, posição persistida) com botão RESTAURAR
 * que devolve o player ao painel. Nunca fullscreen. */
const playerFloating = ref(false)
const previewEl = ref<HTMLElement | null>(null)
/** Slides: topo (px, relativo ao .editor__main) onde o formulário da estrofe começa =
 *  logo abaixo do palco inteiro (preview + player + legenda). Medido, não estimado. */
const editorMainEl = ref<HTMLElement | null>(null)
const slidesEditTop = ref<number | null>(null)
let stageResizeObserver: ResizeObserver | null = null
function measureSlidesEditTop(): void {
  const main = editorMainEl.value
  const row = main?.querySelector<HTMLElement>('.editor__stage-row')
  if (!main || !row) {
    slidesEditTop.value = null
    return
  }
  slidesEditTop.value = Math.round(
    row.getBoundingClientRect().bottom - main.getBoundingClientRect().top + main.scrollTop + 8,
  )
}
const playerRoot = ref<HTMLElement | null>(null)
/** Minimização MANUAL (UX Rafael 13/12): usuário ocultou o player do painel
 * para trabalhar só com o flutuante. Soma à flutuação automática (scroll). */
const playerManualFloat = ref(false)
let previewVisibilityObserver: IntersectionObserver | null = null

/** Flutuante = saiu da vista ao rolar OU o usuário minimizou por vontade. */
const playerIsFloating = computed(() => playerFloating.value || playerManualFloat.value)

/** Volume do player do editor (UX Rafael 13/12): aplica no <audio> e persiste. */
function loadPlayerVolume(): number {
  try {
    const raw = localStorage.getItem(USER_PREFERENCE_KEYS.editorPlayerVolume)
    if (raw == null) return 1
    const v = Number(raw)
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1
  } catch {
    return 1
  }
}
const playerVolume = ref(loadPlayerVolume())

function onPlayerVolumeInput(event: Event) {
  const target = event.target as HTMLInputElement
  playerVolume.value = Number(target.value) / 100
}

/** Mudo com memória: clicar no ícone silencia; clicar de novo volta ao
 * último volume usado (nunca volta pra 0 — volta pro valor anterior). */
let lastNonZeroVolume = 1
function togglePlayerMute() {
  if (playerVolume.value > 0) {
    lastNonZeroVolume = playerVolume.value
    playerVolume.value = 0
  } else {
    playerVolume.value = lastNonZeroVolume > 0 ? lastNonZeroVolume : 1
  }
}

watch(playerVolume, (v) => {
  try {
    localStorage.setItem(USER_PREFERENCE_KEYS.editorPlayerVolume, String(v))
  } catch {
    // storage bloqueado: volume da sessão segue funcionando
  }
  if (audioEl.value) audioEl.value.volume = v
})

// Áudio (re)carregado herda o volume escolhido
watch(audioSrc, () => {
  if (audioEl.value) audioEl.value.volume = playerVolume.value
})

const { positionStyle: playerDragStyle, dragging: playerDragging, onPointerDown: onPlayerPointerDown } =
  useFloatingDrag(playerRoot, USER_PREFERENCE_KEYS.editorPlayerPosition, {
    stackOrder: FLOATING_STACK_ORDER.media,
  })

function observePreviewVisibility() {
  previewVisibilityObserver?.disconnect()
  previewVisibilityObserver = null
  const target = previewEl.value
  if (!target) return
  const scrollRoot = document.querySelector('.editor__main') as HTMLElement | null
  previewVisibilityObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        // Fora da vista = player flutua (só faz sentido com áudio carregado;
        // sem áudio o player nem renderiza — v-if do template).
        // Clássico/Slides: palco+player são FIXOS (só a lista rola) — nunca flutua por scroll.
        playerFloating.value = !entry.isIntersecting && layoutStore.layout === 'piano'
      }
    },
    { root: scrollRoot, threshold: 0.35 },
  )
  previewVisibilityObserver.observe(target)
}

watch(previewEl, () => {
  observePreviewVisibility()
})

/** Restaurar: player volta ao painel (encaixe imediato) e o preview é trazido
 * de volta à vista — o usuário decide quando, a qualquer momento. */
function restorePlayer() {
  playerFloating.value = false
  playerManualFloat.value = false
  previewEl.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}

onUnmounted(() => {
  previewVisibilityObserver?.disconnect()
  previewVisibilityObserver = null
  stageResizeObserver?.disconnect()
  stageResizeObserver = null
  window.removeEventListener('keydown', onEditorShortcutKeydown)
})

/* ── Atalhos de produtividade do editor (UX Rafael 13/12) ──────────────────
 * Teclas LIVRES no mapa v2.0.0 do Ezequias (Ctrl+letra é do registry global):
 * Espaço play/pause · Enter início · Shift+Enter fim · ↓/↑ estrofes ·
 * ←/→ seek ±2s (Shift = ±100ms, acerto fino em milissegundos) ·
 * K alterna player flutuante ↔ painel · J oculta/mostra painéis ·
 * Backspace = Voltar. Guardas (padrão HK-1): nunca com foco em campo de
 * texto; combos com Ctrl/Cmd/Alt pertencem ao registry, nunca interceptados. */
const EDITOR_SEEK_COARSE_MS = 2000
const EDITOR_SEEK_FINE_MS = 100

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el || typeof el.closest !== 'function') return false
  return !!el.closest(
    'input, textarea, select, [contenteditable="true"], [contenteditable=""]',
  )
}

function seekByMs(deltaMs: number): void {
  const el = audioEl.value
  if (!el) return
  const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : Infinity
  el.currentTime = Math.min(Math.max(0, el.currentTime + deltaMs / 1000), dur)
  currentTimeMs.value = el.currentTime * 1000
  syncStanzaHighlight()
}

watch(
  () => [layoutStore.layout, hasSelection.value, lyrics.value.length, previewEl.value] as const,
  async () => {
    stageResizeObserver?.disconnect()
    if (layoutStore.layout !== 'slides' || !hasSelection.value) {
      slidesEditTop.value = null
      return
    }
    await nextTick()
    measureSlidesEditTop()
    const row = editorMainEl.value?.querySelector<HTMLElement>('.editor__stage-row')
    if (row) stageResizeObserver?.observe(row)
    if (editorMainEl.value) stageResizeObserver?.observe(editorMainEl.value)
  },
  { flush: 'post', immediate: true },
)

/** Botão/link/item de menu focado: Enter/Espaço pertencem ao controle (ativação nativa), não ao atalho. */
function isActivatableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el || typeof el.closest !== 'function') return false
  return !!el.closest('button, a[href], [role="menuitem"], [role="menuitemradio"], summary')
}

function onEditorShortcutKeydown(event: KeyboardEvent): void {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  if (isTypingTarget(event.target)) return
  if ((event.code === 'Enter' || event.code === 'Space') && isActivatableTarget(event.target)) return
  // O ref só é atualizado por syncStanzaHighlight (timeupdate/rAF); teclas
  // podem chegar antes de qualquer tick — resolve o índice na hora.
  syncStanzaHighlight()
  switch (event.code) {
    case 'Space': {
      if (!audioSrc.value) return
      event.preventDefault()
      onTogglePlay()
      break
    }
    case 'Enter': {
      let index = activeStanzaIndex.value
      // Fim (Shift) grava na ÚLTIMA frase válida — após marcar início o
      // destaque avança e pode apontar além do fim da lista.
      if (index < 0 || !lyrics.value[index]) {
        if (event.shiftKey && lyrics.value.length) index = lyrics.value.length - 1
        else return
      }
      event.preventDefault()
      if (event.shiftKey) void onMarkStanzaEnd(index)
      else void onMarkStanzaTime(index)
      break
    }
    case 'ArrowDown': {
      if (!lyrics.value.length) return
      event.preventDefault()
      activeStanzaIndexOverride.value = Math.min(
        activeStanzaIndex.value + 1,
        lyrics.value.length - 1,
      )
      break
    }
    case 'ArrowUp': {
      if (!lyrics.value.length) return
      event.preventDefault()
      activeStanzaIndexOverride.value = Math.max(activeStanzaIndex.value - 1, 0)
      break
    }
    case 'ArrowRight': {
      event.preventDefault()
      seekByMs(event.shiftKey ? EDITOR_SEEK_FINE_MS : EDITOR_SEEK_COARSE_MS)
      break
    }
    case 'ArrowLeft': {
      event.preventDefault()
      seekByMs(event.shiftKey ? -EDITOR_SEEK_FINE_MS : -EDITOR_SEEK_COARSE_MS)
      break
    }
    case 'KeyK': {
      // Player flutuante só existe no Piano (Clássico/Slides: palco+player fixos).
      if (!audioSrc.value || layoutStore.layout !== 'piano') return
      event.preventDefault()
      if (playerIsFloating.value) restorePlayer()
      else playerManualFloat.value = true
      break
    }
    case 'KeyJ': {
      event.preventDefault()
      asideCollapsed.value = !asideCollapsed.value
      break
    }
    case 'Equal':
    case 'NumpadAdd': {
      // Volume +10% (clamp 1): tecla universal +, também no teclado numérico.
      if (!audioSrc.value) return
      event.preventDefault()
      playerVolume.value = Math.min(1, Math.round((playerVolume.value + 0.1) * 100) / 100)
      break
    }
    case 'Minus':
    case 'NumpadSubtract': {
      // Volume −10% (clamp 0).
      if (!audioSrc.value) return
      event.preventDefault()
      playerVolume.value = Math.max(0, Math.round((playerVolume.value - 0.1) * 100) / 100)
      break
    }
    case 'KeyM': {
      // Mudo (mnemônico universal de player): mesma lógica com memória do
      // clique no ícone — silencia e volta ao último volume não-zero.
      if (!audioSrc.value) return
      event.preventDefault()
      togglePlayerMute()
      break
    }
    case 'Backspace': {
      // Voltar (botão Back do header): metáfora universal do navegador;
      // guarda anti-digitação acima impede disparo dentro de campos.
      event.preventDefault()
      onBack()
      break
    }
    default:
      break
  }
}

/** Índice da estrofe ativa no tempo atual (última com time <= currentTime). */
const computedActiveIndex = computed(() => {
  let active = -1
  for (let i = 0; i < lyrics.value.length; i++) {
    if (timeToMs(lyrics.value[i]!.time) <= currentTimeMs.value) active = i
    else break
  }
  return active
})

function syncStanzaHighlight(): void {
  activeStanzaIndex.value =
    activeStanzaIndexOverride.value !== null
      ? activeStanzaIndexOverride.value
      : computedActiveIndex.value
}

/** Override manual: marcar estrofe no momento do play (botão "Marcar aqui") */
const activeStanzaIndexOverride = ref<number | null>(null)

/** MM:SS.mmm — precisão de milissegundos (paridade fmEditorSlides: TEMPO em bytes
 * BASS). Truncar p/ segundo chega a "roubar" ~1s por marca e acumula drift ao longo
 * da música. `parseSlideTimeToSeconds` já aceita "MM:SS.mmm". */
function timeLabelOf(ms: number): string {
  const total = Math.max(0, ms)
  const s = Math.floor(total / 1000)
  const milli = Math.floor(total % 1000)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}.${String(milli).padStart(3, '0')}`
}

function onAudioPlay(): void {
  isPlaying.value = true
  // Novo play: destaque volta a seguir o áudio (override era só pro fluxo de marcação).
  activeStanzaIndexOverride.value = null
  syncStanzaHighlight()
  startClockTick()
}

/** Duração total do áudio (ms) — lida no loadedmetadata pro relógio. */
const audioDurationMs = ref(0)

function onAudioLoadedMetadata(): void {
  const el = audioEl.value
  audioDurationMs.value = el && Number.isFinite(el.duration) ? el.duration * 1000 : 0
}

/** Play/pause do player próprio. */
function onTogglePlay(): void {
  const el = audioEl.value
  if (!el) return
  if (el.paused) void el.play()
  else el.pause()
}

/** Seek pelo slider do player próprio (ms). */
function onSeekInput(ev: Event): void {
  const el = audioEl.value
  if (!el) return
  const ms = Number((ev.target as HTMLInputElement).value)
  if (!Number.isFinite(ms)) return
  el.currentTime = ms / 1000
  currentTimeMs.value = ms
  syncStanzaHighlight()
}

/** `timeupdate` nativo dispara ~4x/s — insuficiente pra relógio com ms. Enquanto
 * toca, um rAF alimenta `currentTimeMs` a cada frame. */
let clockRaf = 0
function startClockTick(): void {
  cancelAnimationFrame(clockRaf)
  const tick = () => {
    const el = audioEl.value
    if (el && !el.paused) {
      currentTimeMs.value = el.currentTime * 1000
      syncStanzaHighlight()
      clockRaf = requestAnimationFrame(tick)
    }
  }
  clockRaf = requestAnimationFrame(tick)
}

function onAudioPause(): void {
  isPlaying.value = false
  cancelAnimationFrame(clockRaf)
  // Feedback Rafael 14/11: pause é SÓ controle de áudio (parar/tocar do começo
  // p/ conferir sincronia). Timing da estrofe é gravado EXCLUSIVAMENTE pelo
  // botão "Marcar" — auto-fill no pause causava marcas acidentais.
  // Lote de timings marcados durante o play é persistido AQUI (sem spinner
  // no meio da reprodução — paridade fmEditorSlides: grava ao vivo, salva depois).
  void saveMarkedTimingsBatch()
}

/** Estrofes marcadas no play atual, ainda não persistidas (save em lote). */
const dirtyMarkedIds = new Set<number>()

/** Ids das estrofes cujo timing foi gravado ao vivo e ainda não persistido. */
async function saveMarkedTimingsBatch(): Promise<void> {
  if (dirtyMarkedIds.size === 0) return
  const dirty = lyrics.value.filter((s) => s.id != null && dirtyMarkedIds.has(s.id))
  if (dirty.length === 0) {
    dirtyMarkedIds.clear()
    return
  }
  saving.value = true
  try {
    let failed = 0
    for (const stanza of dirty) {
      const ok = await updateCustomLyric(stanza.id as number, {
        lyric: stanza.lyric,
        time: stanza.time,
        time_end: stanza.timeEnd || null,
      })
      if (ok) dirtyMarkedIds.delete(stanza.id as number)
      else failed += 1
    }
    notify(failed === 0 ? 'Timings salvos' : `${failed} frase(s) falharam ao salvar`, failed > 0)
  } finally {
    saving.value = false
  }
}

function onAudioTimeUpdate(): void {
  const el = audioEl.value
  if (!el) return
  currentTimeMs.value = el.currentTime * 1000
  syncStanzaHighlight()
}

/** Marca o INÍCIO da frase atual com o instante do áudio e avança o destaque.
 * O fim da frase é fechado pelo botão "Fim" (ou automaticamente quando a
 * próxima frase recebe início via Marcar). Não salva no meio do play; o lote
 * é salvo em onAudioPause. */
async function onMarkStanzaTime(index: number): Promise<void> {
  const stanza = lyrics.value[index]
  if (!stanza) return
  const label = timeLabelOf(currentTimeMs.value)
  // Marcar na frase N fecha a N-1 automaticamente (início da N = fim da N-1).
  const prev = lyrics.value[index - 1]
  if (prev && prev.time && !prev.timeEnd) {
    prev.timeEnd = label
    if (prev.id != null) dirtyMarkedIds.add(prev.id)
  }
  stanza.time = label
  // Monotonicidade (slide i exibe até TEMPO[i+1]): tempos seguintes <= ao
  // recém-marcado são limpos — senão a projeção congela em slide repetido.
  for (let i = index + 1; i < lyrics.value.length; i += 1) {
    const later = lyrics.value[i]!
    if (later.time && timeToMs(later.time) <= timeToMs(label ?? '')) {
      later.time = ''
      if (later.id != null) dirtyMarkedIds.add(later.id)
    }
  }
  if (stanza.id != null) dirtyMarkedIds.add(stanza.id)
  activeStanzaIndexOverride.value = index + 1
  syncStanzaHighlight()
}

/** Regravar (btGravaR / Violin recordRetroactive): recua o tempo da estrofe
 * marcada em ~1s, faz seek e regrava a partir dali — permite ajustar quando a
 * estrofe começou antes do esperado. */
async function onRemarkStanzaTime(index: number): Promise<void> {
  const stanza = lyrics.value[index]
  const el = audioEl.value
  if (!stanza || !el) return
  const cur = timeToMs(stanza.time) || currentTimeMs.value
  const back = Math.max(0, (cur - 1000) / 1000)
  el.currentTime = back
  currentTimeMs.value = back * 1000
  // Regrava a MESMA estrofe (tempo do instante atual do áudio, sem avançar).
  stanza.time = timeLabelOf(currentTimeMs.value)
  if (stanza.id != null) dirtyMarkedIds.add(stanza.id)
  syncStanzaHighlight()
}

/** Marca o FIM da frase atual com o instante do áudio (a última frase, ou pra
 * fechar uma frase que não tem próxima marcada). Início + fim → duração exata. */
async function onMarkStanzaEnd(index: number): Promise<void> {
  const stanza = lyrics.value[index]
  if (!stanza) return
  stanza.timeEnd = timeLabelOf(currentTimeMs.value)
  if (stanza.id != null) dirtyMarkedIds.add(stanza.id)
  syncStanzaHighlight()
}

/** Salta o áudio pro instante da estrofe */
function onSeekToStanza(index: number): void {
  const el = audioEl.value
  const stanza = lyrics.value[index]
  if (!el || !stanza) return
  el.currentTime = timeToMs(stanza.time) / 1000
  activeStanzaIndexOverride.value = index
  syncStanzaHighlight()
}

/** Slide em exibição: estrofe ativa (override manual > timing do áudio > 1ª). */
const activeStanza = computed(() => {
  const idx =
    activeStanzaIndexOverride.value ??
    (activeStanzaIndex.value >= 0
      ? activeStanzaIndex.value
      : lyrics.value.length > 0
        ? 0
        : -1)
  return lyrics.value[idx] ?? null
})

/** EDITOR-LAYOUTS: índice da estrofe selecionada (mesma regra do activeStanza). */
const selectedStanzaIndex = computed(() => {
  const idx =
    activeStanzaIndexOverride.value ??
    (activeStanzaIndex.value >= 0 ? activeStanzaIndex.value : lyrics.value.length > 0 ? 0 : -1)
  return idx
})
/** Layouts com lista de miniaturas clicáveis (classic); piano = baseline. */
const isListLayout = computed(() => hasSelection.value && layoutStore.layout !== 'piano')
/** Clássico: só a estrofe selecionada mostra o formulário completo de edição. */
function stanzaCollapsed(index: number): boolean {
  return isListLayout.value && index !== selectedStanzaIndex.value
}
function onSelectStanza(index: number): void {
  if (!isListLayout.value) return
  if (audioEl.value) onSeekToStanza(index)
  else activeStanzaIndexOverride.value = index
}
function onStanzaListKeydown(event: KeyboardEvent): void {
  if (!isListLayout.value) return
  const n = lyrics.value.length
  if (n === 0) return
  const cur = Math.max(0, selectedStanzaIndex.value)
  let next = cur
  if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = Math.min(n - 1, cur + 1)
  else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = Math.max(0, cur - 1)
  else return
  event.preventDefault()
  onSelectStanza(next)
}

/** Carrega o áudio vinculado à música (audio_url da API ou local:<id>) */
async function loadAudioForMusic(audioPath: string | null): Promise<void> {
  if (audioPath?.startsWith('local:')) {
    const local = getLocalMusicById(Number(audioPath.slice('local:'.length)))
    if (local?.audioMediaId) {
      const blob = await getMedia(local.audioMediaId)
      audioSrc.value = blob ? URL.createObjectURL(blob) : null
    } else {
      audioSrc.value = local?.audioBase64
        ? audioDataUrlFromBase64(local.audioBase64)
        : null
    }
  } else {
    audioSrc.value = audioPath ? customFileUrl(audioPath) : null
  }
  audioUrl.value = audioPath
  currentTimeMs.value = 0
  activeStanzaIndex.value = -1
  activeStanzaIndexOverride.value = null
}

/* ---------- Upload/seleção de MP3 para a música selecionada ---------- */

const audioInputEl = ref<HTMLInputElement | null>(null)

function onPickAudio(): void {
  audioInputEl.value?.click()
}

/**
 * MP3 avulso na música: logado → upload pra API (id_file_audio);
 * deslogado → guarda base64 no store local (o player já lê data: URL).
 */
async function onAudioFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  const musicId = selectedMusicId.value
  if (!file || musicId == null) return
  saving.value = true
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())

    if (isLocalId(musicId)) {
      // slja-storage: áudio local agora é blob em IndexedDB (não base64 no
      // localStorage — quota). Id derivado da música p/ ficar estável.
      const mediaId = `local-music-${musicId}-audio`
      await putMedia(mediaId, bytes)
      updateLocalMusic(musicId, {
        audioMediaId: mediaId,
        audioBase64: null,
        audioName: file.name,
      })
      loadAudioForMusic(`local:${musicId}`)
      notify(t('media.editor.audioLinkedLocal', { name: file.name }))
      return
    }

    const uploaded = await uploadCustomFile(bytes, file.name, 'audio')
    if (!uploaded) {
      notify(t('media.editor.audioUploadFailed'), true)
      return
    }
    const ok = await updateCustomMusic(musicId, { id_file_audio: uploaded.idFile })
    if (!ok) {
      notify(t('media.editor.linkAudioFailed'), true)
      return
    }
    loadAudioForMusic(uploaded.url)
    notify(t('media.editor.audioLinked', { name: file.name }))
  } finally {
    saving.value = false
  }
}

/** Remover o áudio da música selecionada. */
async function onRemoveAudio(): Promise<void> {
  const musicId = selectedMusicId.value
  if (musicId == null) return
  saving.value = true
  try {
    if (isLocalId(musicId)) {
      updateLocalMusic(musicId, { audioBase64: null, audioName: null })
    } else {
      const ok = await updateCustomMusic(musicId, { id_file_audio: null })
      if (!ok) {
        notify(t('media.editor.audioRemoveFailed'), true)
        return
      }
    }
    loadAudioForMusic(null)
    notify(t('media.editor.audioRemoved'))
  } finally {
    saving.value = false
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

onMounted(async () => {
  if (typeof ResizeObserver !== 'undefined') {
    stageResizeObserver = new ResizeObserver(() => measureSlidesEditTop())
  }
  // Atalhos de produtividade (Espaço/Enter/setas/K/J/Backspace) — mapa no
  // bloco de onEditorShortcutKeydown; removidos no onUnmounted.
  window.addEventListener('keydown', onEditorShortcutKeydown)
  // Outbox: sincroniza operações offline pendentes (login/boot) e liga o loop.
  startOutboxLoop()
  // Query params vindos da Central de Mídia (?collection=ID&new=1|import=1)
  const collectionParam = route.query.collection
  if (collectionParam) {
    const id = Number(collectionParam)
    if (!Number.isNaN(id)) {
      selectedCollectionId.value = id
      // Carrega as músicas da coletânea pré-selecionada
      await onCollectionChange()
    }
  }
  await refreshCollections()
  // Se refreshCollections não trouxe a coletânea (id inválido), limpa
  if (
    selectedCollectionId.value != null &&
    !collections.value.some((c) => c.id === selectedCollectionId.value)
  ) {
    selectedCollectionId.value = null
    musics.value = []
  }
  if (route.query.editOfficial) {
    const id = Number(route.query.editOfficial)
    if (!Number.isNaN(id) && id > 0) await loadOfficialForSuggestion(id)
  }
  if (route.query.new === '1') {
    newMusicName.value = ''
    document.querySelector<HTMLInputElement>('[data-testid="new-music-input"]')?.focus()
  } else if (route.query.import === '1') {
    onImportSlja()
  }
})
</script>

<template>
  <section
    class="editor"
    :data-editor-layout="hasSelection ? layoutStore.layout : 'piano'"
  >
    <header class="editor__toolbar">
      <button
        type="button"
        class="editor__btn"
        :title="t('media.editor.back') + ' (Backspace)'"
        @click="onBack"
      >
        <i
          class="ti ti-arrow-left"
          aria-hidden="true"
        />
        {{ t('media.editor.back') }}
      </button>
      <h1 class="editor__title">
        {{ t('media.editor.editorTitle') }}
      </h1>
      <button
        v-if="selectedCollection && !isSinglesView"
        type="button"
        class="editor__btn"
        data-testid="editor-manage"
        :title="t('media.editor.manageTitle')"
        @click="openManage"
      >
        <i
          class="ti ti-settings"
          aria-hidden="true"
        />
        {{ t('media.editor.manageTitle') }}
      </button>
      <input
        ref="fileInputEl"
        type="file"
        accept=".slja,.zip"
        multiple
        class="editor__file-input"
        @change="onImportFile"
      >
      <button
        type="button"
        class="editor__btn"
        :title="t('media.editor.importSlja')"
        @click="onImportSlja"
      >
        <i
          class="ti ti-file-import"
          aria-hidden="true"
        />
        {{ t('media.editor.importSljaBtn') }}
      </button>
      <button
        type="button"
        class="editor__btn"
        :disabled="!hasSelection || lyrics.length === 0"
        :title="t('media.editor.exportSlja')"
        @click="onExportSlja"
      >
        <i
          class="ti ti-file-export"
          aria-hidden="true"
        />
        {{ t('media.editor.exportSljaBtn') }}
      </button>
      <EditorLayoutSwitch
        v-if="hasSelection"
        :model-value="layoutStore.layout"
        @update:model-value="layoutStore.setLayout"
      />
      <EditorHelpMenu
        ref="helpMenuRef"
        @tour="onStartTour"
        @shortcuts="onHelpShortcuts"
        @guide="showGuide = true"
      />
    </header>

    <EditorTourPopover
      v-if="tour.active.value && tour.current.value"
      :step="tour.current.value"
      :index="tour.index.value"
      :total="tour.total.value"
      :is-first="tour.isFirst.value"
      :is-last="tour.isLast.value"
      :empty="tour.empty.value"
      :return-focus="helpMenuRef?.btnEl ?? null"
      @next="tour.next"
      @back="tour.back"
      @skip="tour.skip"
    />

    <EditorGuideDialog
      :open="showGuide"
      @close="showGuide = false"
    />

    <EditorLayoutChooserDialog
      v-if="chooserVisible"
      v-model="chooserDraft"
      @continue="onChooserContinue"
      @skip="onChooserSkip"
    />

    <v-snackbar
      v-model="snackbarOpen"
      :timeout="2600"
      location="bottom center"
      variant="text"
      class="editor__snackbar"
      :content-class="'editor__snackbar-content'"
    >
      <div class="editor__toast">
        <i
          class="ti editor__toast-icon"
          :class="isErrorStatus ? 'ti-alert-circle' : 'ti-circle-check'"
          aria-hidden="true"
        />
        <span class="editor__toast-text">{{ statusMessage }}</span>
      </div>
    </v-snackbar>

    <div class="editor__body" :class="{ 'editor__body--aside-collapsed': asideCollapsed }">

      <ContentAside
        data-tour="content-aside"
        v-show="!asideCollapsed"
        :collections="realCollections"
        :singles="singleMusics"
        :collection-musics="collectionMusics"
        :selected-collection-id="selectedCollectionId"
        :selected-music-id="selectedMusicId"
        :loading="loading"
        @select-collection="onAsideSelectCollection"
        @select-music="onAsideSelectMusic"
      />
      <!-- Input de capa (hidden) acionado pela gestão no modal -->
      <input
        ref="coverInput"
        type="file"
        accept="image/*"
        class="editor__file-input"
        :aria-label="t('media.editor.changeCover')"
        @change="onCoverFile"
      >

      <div
        ref="editorMainEl"
        class="editor__main"
        :style="slidesEditTop != null ? { '--slides-edit-top': `${slidesEditTop}px` } : undefined"
      >
        <template v-if="hasSelection">
          <div class="editor__music-head">
            <h2 class="editor__section-title">
              {{ musicName || t('media.editor.musicTitle') }}
            </h2>
            <!-- v3.1: ações da MÚSICA no cabeçalho da edição — é aqui que o
                 usuário trabalha. Single tem excluir (realocado da coluna) e
                 capa própria; coletânea mantém os mesmos controles. -->
            <div class="editor__music-head-actions">
              <input
                ref="musicCoverInput"
                type="file"
                accept="image/*"
                class="editor__file-input"
                data-testid="music-cover-input"
                :aria-label="t('media.editor.musicCoverLabel')"
                @change="onMusicCoverFile"
              >
              <button
                v-if="selectedMusicId != null"
                type="button"
                class="editor__btn editor__btn--add"
                :disabled="saving"
                data-testid="add-stanza-btn"
                data-tour="add-stanza"
                :title="`${t('media.editor.addStanza')} (${formatCtrlShortcut(moduleShortcuts['community.newStanza'].key)})`"
                :data-shortcut="formatCtrlShortcut(moduleShortcuts['community.newStanza'].key)"
                :aria-keyshortcuts="ariaShortcut(moduleShortcuts['community.newStanza'].key)"
                @click="onAddStanza"
              >
                <i
                  class="ti ti-plus"
                  aria-hidden="true"
                />
                {{ t('media.editor.addStanza') }}
              </button>
              <button
                v-if="selectedMusicId != null"
                type="button"
                class="editor__btn editor__btn--paste"
                :disabled="saving"
                data-testid="paste-lyric-btn"
                data-tour="paste-lyric"
                :title="t('media.editor.pasteLyricTitle')"
                @click="onOpenPaste"
              >
                <i
                  class="ti ti-clipboard-text"
                  aria-hidden="true"
                />
                {{ t('media.editor.pasteLyric') }}
              </button>
              <button
                v-if="selectedMusicId != null"
                type="button"
                class="editor__btn editor__btn--icon"
                data-testid="music-cover-btn"
                :disabled="saving"
                :title="t('media.editor.musicCoverTitle')"
                @click="musicCoverInput?.click()"
              >
                <i
                  class="ti ti-photo"
                  aria-hidden="true"
                />
              </button>
              <!-- MP3 avulso: adicionar/remover (logado = API, deslogado = local).
                   Subiu do painel do player p/ as ações da música (Rafael 17/12). -->
              <input
                ref="audioInputEl"
                type="file"
                accept="audio/mpeg,audio/*"
                class="editor__file-input"
                @change="onAudioFile"
              >
              <button
                v-if="selectedMusicId != null && !audioSrc"
                type="button"
                class="editor__btn"
                :disabled="saving"
                data-testid="audio-add-btn"
                :title="t('media.editor.linkAudio')"
                @click="onPickAudio"
              >
                <i
                  class="ti ti-music"
                  aria-hidden="true"
                />
                {{ t('media.editor.addAudio') }}
              </button>
              <button
                v-else-if="selectedMusicId != null && audioSrc"
                type="button"
                class="editor__btn editor__btn--danger"
                :disabled="saving"
                data-testid="audio-remove-btn"
                :title="t('media.editor.removeAudio')"
                @click="onRemoveAudio"
              >
                <i
                  class="ti ti-music-off"
                  aria-hidden="true"
                />
                {{ t('media.editor.removeAudioBtn') }}
              </button>
              <!-- Publicar (draft) junto das ações da música (movido do
                   popover v3.2): quem trabalha vê sem abrir dropdown. -->
            <button
              v-if="isSignedIn && selectedMusicId != null && musicStatus === 'draft'"
              type="button"
              class="editor__btn editor__btn--publish"
              :disabled="saving"
              :title="t('media.editor.publishTitle')"
              @click="onPublishMusic"
            >
              <i
                class="ti ti-upload"
                aria-hidden="true"
              />
              {{ t('media.editor.publish') }}
            </button>
              <button
                v-if="selectedMusicId != null"
                type="button"
                class="editor__btn editor__btn--danger editor__btn--icon"
                data-testid="music-delete-btn"
                :disabled="saving"
                :title="t('media.editor.deleteMusic')"
                @click="requestDelete('music')"
              >
                <i
                  class="ti ti-trash"
                  aria-hidden="true"
                />
              </button>
            </div>
            <div
              v-if="canRenameMusic"
              class="editor__rename"
            >
              <input
                v-model="renameDraft"
                type="text"
                class="editor__rename-input"
                :placeholder="t('media.editor.renamePlaceholder')"
                :aria-label="t('media.editor.renamePlaceholder')"
                @keyup.enter="onRenameMusic"
              >
              <button
                type="button"
                class="editor__rename-save"
                :disabled="renameBusy"
                :title="t('media.editor.renameSave')"
                @click="onRenameMusic"
              >
                <i
                  :class="renameBusy ? 'ti ti-loader-2 ti-spin' : 'ti ti-device-floppy'"
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          <!-- Faixa superior: slide com player INTEGRADO (hover), mesmo tamanho da /media -->
          <div class="editor__stage-row">
            <div class="editor__stage-left">
              <!-- Preview WYSIWYG: MediaStageRenderer (o MESMO da projeção, escala por container) -->
              <div
                v-if="activeStanza"
                ref="previewEl"
                class="editor__preview editor__preview--with-player"
                :class="{
                  'is-playing': isPlaying,
                  'editor__preview--compact': !previewExpanded,
                  'editor__preview--hidden': playerManualFloat,
                }"
                data-testid="editor-preview"
                data-tour="editor-preview"
              >
                <!-- Preview WYSIWYG: MediaStageRenderer (o MESMO da projeção,
                     RF-2.1 — mesma árvore/estilos, só a escala do container) -->
                <MediaStageRenderer
                  variant="operator"
                  :lyric="activeStanza.lyric"
                  :aux-lyric="activeStanza.auxLyric || ''"
                  :title="musicName || ''"
                  :image-url="activeStanza.imageUrl ? customFileUrl(activeStanza.imageUrl) : null"
                  :is-cover="false"
                />
                <!-- UX 13/12: botão de expandir prévia REMOVIDO a pedido do
                     Rafael — a prévia nasce expandida; quem minimiza é o
                     player embutido (vira flutuante com mini-palco próprio). -->
                <!-- <audio> nativo: motor do player (oculto). -->
                <audio
                  v-if="audioSrc"
                  ref="audioEl"
                  class="editor__audio"
                  :src="audioSrc"
                  preload="metadata"
                  @play="onAudioPlay"
                  @pause="onAudioPause"
                  @timeupdate="onAudioTimeUpdate"
                  @loadedmetadata="onAudioLoadedMetadata"
                />
                <!-- Player próprio com MM:SS.mmm na barra (o nativo só mostra MM:SS).
                     <audio> fica oculto como motor; UI = play/pause + seek + tempo.
                     UX 13/12: embutido no painel; ao rolar para fora da vista,
                     teleporta para o body em modo flutuante (arrastável, padrão
                     media-chrome), com botão de restaurar. NUNCA fullscreen. -->
                <Teleport
                  to="body"
                  :disabled="!playerIsFloating"
                >
                  <div
                    v-if="audioSrc"
                    ref="playerRoot"
                    class="editor__player"
                    :class="{
                      'editor__player--floating': playerIsFloating,
                      'editor__player--dragging': playerDragging,
                    }"
                    :style="playerIsFloating ? playerDragStyle : undefined"
                    data-testid="editor-player"
                    data-tour="editor-player"
                    @pointerdown="playerIsFloating ? onPlayerPointerDown($event) : undefined"
                  >
                    <!-- MINI-PALCO (só no flutuante): bg + letra atual minificados,
                         mesma árvore do MediaStageRenderer (RF-2.1 — a escala vem
                         do container 16:9, estética idêntica à projeção). -->
                    <!-- ═══ FLOATING (UX 13/12 v3): card estilo YouTube-mini +
                         media-chrome — cabeçalho c/ alça + restaurar, palco
                         16:9 com seek sobreposto e tempos em overlay, linha
                         de controles (play redondo + volume c/ mute). ═══ -->
                    <template v-if="playerIsFloating">
                      <div class="editor__player__head">
                        <i
                          class="ti ti-grip-horizontal"
                          aria-hidden="true"
                        />
                        <span class="editor__player__head-label">Player</span>
                        <button
                          type="button"
                          class="editor__player-btn editor__player-restore"
                          data-testid="editor-player-restore"
                          title="Restaurar player no painel (duplo clique na alça também)"
                          aria-label="Restaurar player no painel"
                          @click="restorePlayer"
                          @dblclick.stop="restorePlayer"
                        >
                          <i
                            class="ti ti-arrows-minimize"
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                      <div
                        class="editor__player__stage"
                        data-testid="editor-player-stage"
                      >
                        <MediaStageRenderer
                          variant="operator"
                          :lyric="activeStanza.lyric"
                          :aux-lyric="activeStanza.auxLyric || ''"
                          :title="musicName || ''"
                          :image-url="activeStanza.imageUrl ? customFileUrl(activeStanza.imageUrl) : null"
                          :is-cover="false"
                        />
                        <!-- Seek sobre a borda inferior do palco (padrão YouTube mini) -->
                        <input
                          class="editor__player-seek editor__player-seek--overlay"
                          type="range"
                          min="0"
                          :max="audioDurationMs || 0"
                          step="1"
                          :value="Math.round(currentTimeMs)"
                          data-testid="editor-player-seek"
                          aria-label="Posição do áudio"
                          @input="onSeekInput"
                        >
                        <!-- Tempos em overlay, canto inferior direito -->
                        <span class="editor__player__overlay">
                          <span data-testid="editor-clock-current">{{ timeLabelOf(currentTimeMs) }}</span>
                          <span class="editor__player__overlay-sep">/</span>
                          <span data-testid="editor-clock-total">{{ audioDurationMs > 0 ? timeLabelOf(audioDurationMs) : '--:--.---' }}</span>
                        </span>
                      </div>
                      <div class="editor__player__row">
                        <button
                          type="button"
                          class="editor__player-btn editor__player-toggle"
                          data-testid="editor-player-toggle"
                          :title="isPlaying ? 'Pausar' : 'Tocar'"
                          @click="onTogglePlay"
                        >
                          <i
                            :class="isPlaying ? 'ti ti-player-pause' : 'ti ti-player-play'"
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          class="editor__player-btn editor__player-mute"
                          data-testid="editor-player-mute"
                          :title="playerVolume === 0 ? 'Desativar mudo' : 'Mudo'"
                          :aria-label="playerVolume === 0 ? 'Desativar mudo' : 'Mudo'"
                          @click="togglePlayerMute"
                        >
                          <i
                            class="ti"
                            :class="playerVolume === 0 ? 'ti-volume-off' : 'ti-volume'"
                            aria-hidden="true"
                          />
                        </button>
                        <input
                          class="editor__player-volume-range"
                          type="range"
                          min="0"
                          max="100"
                          step="1"
                          :value="Math.round(playerVolume * 100)"
                          data-testid="editor-player-volume-range"
                          aria-label="Volume"
                          @input="onPlayerVolumeInput"
                        >
                      </div>
                    </template>

                    <!-- ═══ INLINE (painel de prévia): controles clássicos. ═══ -->
                    <template v-else>
                      <button
                        v-if="layoutStore.layout === 'piano'"
                        type="button"
                        class="editor__player-btn editor__player-minimize"
                        data-testid="editor-player-minimize"
                        title="Ocultar player (deixar só o flutuante) · K"
                        aria-label="Ocultar player (deixar só o flutuante)"
                        @click="playerManualFloat = true"
                      >
                        <i
                          class="ti ti-picture-in-picture"
                          aria-hidden="true"
                        />
                      </button>
                      <button
                        type="button"
                        class="editor__player-btn"
                        data-testid="editor-player-toggle"
                        :title="isPlaying ? 'Pausar' : 'Tocar'"
                        @click="onTogglePlay"
                      >
                        <i
                          :class="isPlaying ? 'ti ti-player-pause' : 'ti ti-player-play'"
                          aria-hidden="true"
                        />
                      </button>
                      <span
                        class="editor__player-time"
                        data-testid="editor-clock-current"
                      >{{ timeLabelOf(currentTimeMs) }}</span>
                      <input
                        class="editor__player-seek"
                        type="range"
                        min="0"
                        :max="audioDurationMs || 0"
                        step="1"
                        :value="Math.round(currentTimeMs)"
                        data-testid="editor-player-seek"
                        aria-label="Posição do áudio"
                        @input="onSeekInput"
                      >
                      <span
                        class="editor__player-time editor__player-time--total"
                        data-testid="editor-clock-total"
                      >{{ audioDurationMs > 0 ? timeLabelOf(audioDurationMs) : '--:--.---' }}</span>
                      <!-- Volume (UX Rafael 13/12): ícone + slider, aplica no
                           <audio> e persiste entre sessões. -->
                      <div
                        class="editor__player-volume"
                        data-testid="editor-player-volume"
                      >
                        <button
                          type="button"
                          class="editor__player-btn editor__player-mute"
                          data-testid="editor-player-mute"
                          :title="playerVolume === 0 ? 'Desativar mudo' : 'Mudo'"
                          :aria-label="playerVolume === 0 ? 'Desativar mudo' : 'Mudo'"
                          @click="togglePlayerMute"
                        >
                          <i
                            class="ti"
                            :class="playerVolume === 0 ? 'ti-volume-off' : 'ti-volume'"
                            aria-hidden="true"
                          />
                        </button>
                        <input
                          class="editor__player-volume-range"
                          type="range"
                          min="0"
                          max="100"
                          step="1"
                          :value="Math.round(playerVolume * 100)"
                          data-testid="editor-player-volume-range"
                          aria-label="Volume"
                          @input="onPlayerVolumeInput"
                        >
                      </div>
                    </template>
                  </div>
                </Teleport>
              </div>
              <div
                v-else
                class="editor__preview editor__preview--empty"
                data-tour="editor-preview"
              >
                <i
                  class="ti ti-movie"
                  aria-hidden="true"
                />
                <span>{{ t('media.editor.emptyPreviewHint') }}</span>
              </div>

              <!-- Sem áudio não há player: o aviso (texto puro, inerte) ancora o passo do tour. -->
              <p
                v-if="selectedMusicId != null ? !audioSrc || !activeStanza : !audioSrc && activeStanza"
                class="editor__hint editor__hint--compact"
                data-tour="editor-player"
              >
                {{ audioSrc ? t('media.editor.tour.steps.player.title') : t('media.editor.noAudioHint') }}
              </p>

              <!-- Descobribilidade dos atalhos (UX Rafael 13/12): o usuário
                   leigo não descobre tecla invisível — uma linha discreta
                   sempre visível no rodapé do editor, i18n 15 locales. -->
              <p
                class="editor__shortcuts-hint"
                :class="{ 'editor__shortcuts-hint--active': shortcutsHighlight }"
                tabindex="-1"
                data-testid="editor-shortcuts-hint"
                data-tour="editor-shortcuts-hint"
                @blur="clearShortcutsHighlight"
              >
                <i
                  class="ti ti-keyboard"
                  aria-hidden="true"
                />
                {{ layoutStore.layout === 'piano' ? t('media.editor.shortcutsHint') : t('media.editor.shortcutsHintFixed') }}
              </p>

            </div>
          </div>

          <section
            v-if="editOfficialId != null"
            class="editor__official-suggestion"
            data-testid="edit-official-panel"
          >
            <h2>{{ t('media.editor.suggestTitle', { name: musicName }) }}</h2>
            <p>{{ t('media.editor.suggestHint') }}</p>
            <div
              v-for="(stanza, index) in lyrics"
              :key="`official-${stanza.id ?? index}`"
              class="editor__stanza"
            >
              <label>Timing <input v-model="stanza.time" type="text" placeholder="MM:SS.mmm" class="editor__input editor__input--time"></label>
              <textarea
                v-model="stanza.lyric"
                :data-testid="`edit-official-lyric-${index}`"
                class="editor__textarea"
                rows="4"
              />
            </div>
            <button
              type="button"
              class="editor__btn editor__btn--save"
              data-testid="edit-official-save"
              @click="onSaveOfficialSuggestion"
            >{{ t('media.editor.saveSuggestion') }}</button>
          </section>

          <!-- Estrofes na MESMA visão: tocar, marcar, adicionar — tudo junto -->
          <ul
            v-else
            class="editor__stanzas"
          >
            <!-- Música vazia: exemplo estático (sem dados, inerte) que ancora os passos tempo/fundo do
                 tour; some assim que existir a 1ª estrofe. Nunca grava nada. -->
            <li
              v-if="lyrics.length === 0 && selectedMusicId != null"
              class="editor__stanza editor__stanza--demo"
              data-testid="editor-stanza-demo"
              aria-hidden="true"
              inert
            >
              <div
                class="editor__stanza-head"
                data-tour="stanza-time"
              >
                <span class="editor__stanza-index">#1</span>
                <span class="editor__time-label">{{ t('media.editor.tour.demoTime') }}</span>
              </div>
              <div
                class="editor__stanza-media"
                data-tour="stanza-bg"
              >
                <span class="editor__time-label">{{ t('media.editor.tour.demoBg') }}</span>
              </div>
            </li>
            <li
              v-for="(stanza, index) in lyrics"
              :key="stanza.id ?? index"
              class="editor__stanza"
              :class="{
                'editor__stanza--active': index === activeStanzaIndex && isPlaying,
                'editor__stanza--selected': isListLayout && index === selectedStanzaIndex,
                'editor__stanza--collapsed': stanzaCollapsed(index),
              }"
              :data-stanza-index="isListLayout ? index : undefined"
              :aria-current="isListLayout && index === selectedStanzaIndex ? 'true' : undefined"
              @click="onSelectStanza(index)"
              @keydown="onStanzaListKeydown"
            >
              <!-- EDITOR-LAYOUTS: miniatura WYSIWYG (mesmo MediaStageRenderer da projeção,
                   escala por container). Só fora do Piano => DOM do baseline intacto. -->
              <button
                v-if="isListLayout"
                type="button"
                class="editor__stanza-mini"
                data-testid="stanza-mini"
                :aria-label="`${t('media.editor.layout.slideN', { n: index + 1 })}`"
                @click.stop="onSelectStanza(index)"
              >
                <span class="editor__stanza-mini-n">{{ index + 1 }}</span>
                <span class="editor__stanza-mini-stage">
                  <MediaStageRenderer
                    variant="operator"
                    :lyric="stanza.lyric"
                    :aux-lyric="stanza.auxLyric || ''"
                    :title="musicName || ''"
                    :image-url="stanza.imageUrl ? customFileUrl(stanza.imageUrl) : null"
                    :is-cover="false"
                  />
                </span>
              </button>
              <!-- Painel de edição da estrofe: wrapper ÚNICO p/ o Slides posicionar o formulário
                   inteiro na coluna da direita (display:contents nos demais layouts => DOM
                   visual do Piano/Clássico idêntico ao anterior). -->
              <div class="editor__stanza-edit">
                <div
                  class="editor__stanza-head"
                  data-tour="stanza-time"
                >
                  <span class="editor__stanza-index">#{{ index + 1 }}</span>
                  <label class="editor__time-label">
                    Início
                    <input
                      v-model="stanza.time"
                      type="text"
                      placeholder="MM:SS.mmm"
                      class="editor__input editor__input--time"
                    >
                  </label>
                  <label class="editor__time-label">
                    Fim
                    <input
                      v-model="stanza.timeEnd"
                      type="text"
                      placeholder="MM:SS.mmm"
                      class="editor__input editor__input--time"
                    >
                  </label>
                  <span
                    class="editor__duration"
                    :title="'Duração da frase (fim − início)'"
                  >{{ stanzaDurationMs(index) == null ? '—' : timeLabelOf(stanzaDurationMs(index) ?? 0) }}</span>
                  <button
                    v-if="audioSrc"
                    type="button"
                    class="editor__btn editor__btn--mark"
                    :disabled="saving || !isPlaying"
                    :title="t('media.editor.markTiming')"
                    @click="onMarkStanzaTime(index)"
                  >
                    <i
                      class="ti ti-point-filled"
                      aria-hidden="true"
                    />
                    {{ t('media.editor.markBtn') }}
                  </button>
                  <button
                    v-if="audioSrc"
                    type="button"
                    class="editor__btn editor__btn--icon"
                    :disabled="saving || !isPlaying"
                    title="Regravar: recua 1s do início marcado e regrava"
                    @click="onRemarkStanzaTime(index)"
                  >
                    <i
                      class="ti ti-arrow-back-up"
                      aria-hidden="true"
                    />
                  </button>
                  <button
                    v-if="audioSrc"
                    type="button"
                    class="editor__btn editor__btn--mark editor__btn--end"
                    :disabled="saving || !isPlaying"
                    title="Marcar o FIM desta frase com o instante atual do áudio"
                    @click="onMarkStanzaEnd(index)"
                  >
                    <i
                      class="ti ti-player-stop"
                      aria-hidden="true"
                    />
                    Fim
                  </button>
                  <button
                    type="button"
                    class="editor__btn editor__btn--save"
                    :disabled="saving"
                    @click="onSaveStanza(index)"
                  >
                    <i
                      class="ti ti-device-floppy"
                      aria-hidden="true"
                    />
                    {{ t('media.editor.saveBtn') }}
                  </button>
                  <button
                    type="button"
                    class="editor__btn editor__btn--danger editor__btn--icon"
                    :disabled="saving"
                    :title="t('media.editor.deleteStanza')"
                    @click="requestDelete('stanza', { stanzaIndex: index })"
                  >
                    <i
                      class="ti ti-trash"
                      aria-hidden="true"
                    />
                  </button>
                </div>
                <textarea
                  v-model="stanza.lyric"
                  class="editor__textarea"
                  rows="4"
                  :placeholder="t('media.editor.lyricPlaceholder')"
                  @dblclick="onSeekToStanza(index)"
                />
                <input
                  v-if="editOfficialId == null"
                  v-model="stanza.auxLyric"
                  type="text"
                  class="editor__voice-input"
                  data-testid="stanza-voice-input"
                  :placeholder="t('media.editor.voicePlaceholder')"
                  :aria-label="t('media.editor.voiceLabel')"
                  :title="t('media.editor.voiceHint')"
                >
                <div
                  class="editor__stanza-media"
                  data-tour="stanza-bg"
                >
                  <div
                    class="editor__stanza-thumb"
                    :style="
                      stanza.imageUrl
                        ? { backgroundImage: `url(${customFileUrl(stanza.imageUrl)})` }
                        : undefined
                    "
                    aria-hidden="true"
                  >
                    <i
                      v-if="!stanza.imageUrl"
                      class="ti ti-photo"
                    />
                  </div>
                  <label v-if="!isLocalStanzaBg(stanza.imageUrl)" class="editor__bg-label">
                    {{ t('media.editor.bgLabel') }}
                    <input
                      v-model="stanza.imageUrl"
                      type="url"
                      class="editor__input"
                      :placeholder="t('media.editor.bgPlaceholder')"
                    >
                  </label>
                  <span
                    v-else
                    class="editor__bg-local"
                    data-testid="stanza-bg-local-badge"
                  >{{ t('media.editor.bgLocal') }}</span>
                  <button
                    v-if="stanza.imageUrl"
                    type="button"
                    class="editor__btn editor__btn--icon"
                    data-testid="stanza-bg-remove"
                    :aria-label="t('media.editor.bgRemove')"
                    :title="t('media.editor.bgRemove')"
                    :disabled="saving"
                    @click="onStanzaBgRemove(index)"
                  >
                    <i
                      class="ti ti-trash"
                      aria-hidden="true"
                    />
                  </button>
                  <button
                    type="button"
                    class="editor__btn editor__btn--icon"
                    data-testid="stanza-bg-upload"
                    :aria-label="t('media.editor.bgUpload')"
                    :title="t('media.editor.bgUpload')"
                    :disabled="saving"
                    @click="stanzaBgTargetIndex = index; stanzaBgInput?.click()"
                  >
                    <i
                      class="ti ti-upload"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>
            </li>
          </ul>
          <!-- Clássico: contador "Estrofe n/N" no TOPO da coluna de slides (Rafael 17/12). -->
          <div
            v-if="hasSelection && layoutStore.layout === 'classic' && lyrics.length > 0"
            class="editor__classic-status"
            data-testid="editor-classic-status"
            aria-live="polite"
          >
            {{ t('media.editor.layout.statusStanza', { n: selectedStanzaIndex + 1, total: lyrics.length }) }}
          </div>
          <!-- Fundo é POR ESTROFE (Rafael 17/12): "usar em todas" e "várias imagens"
               saíram da UI. O input abaixo atende o upload individual da estrofe. -->
          <input
            ref="stanzaBgInput"
            type="file"
            accept="image/*"
            class="sr-only"
            data-testid="stanza-bg-input"
            @change="onStanzaBgFile"
          >
          <Teleport to="body">
            <div
              v-if="pasteOpen"
              class="paste-lyric__overlay"
            data-testid="paste-lyric-modal"
            @click.self="pasteOpen = false"
          >
            <div class="paste-lyric__dialog">
              <header class="paste-lyric__header">
                <h3>{{ t('media.editor.pasteLyricModalTitle') }}</h3>
                <button
                  type="button"
                  class="paste-lyric__close"
                  @click="pasteOpen = false"
                >
                  <i
                    class="ti ti-x"
                    aria-hidden="true"
                  />
                </button>
              </header>
              <p
                class="paste-lyric__hint"
                data-testid="paste-lyric-hint"
              >
                {{ t('media.editor.pasteLyricHint') }}
              </p>
              <textarea
                v-model="pasteText"
                class="paste-lyric__textarea"
                rows="12"
                data-testid="paste-lyric-textarea"
                placeholder="Pra celebrar Jesus que veio ao mundo.&#10;Pra se fazer a luz do amor brilhar.&#10;&#10;Hoje é um dia especial.&#10;É dia de louvor."
              />
              <p
                v-if="pastePreview.length > 0"
                class="paste-lyric__count"
                data-testid="paste-lyric-count"
              >
                {{ t('media.editor.pasteLyricCount', { n: pastePreview.length }) }}
              </p>
              <ul
                v-if="pastePreview.length > 0"
                class="paste-lyric__preview"
                data-testid="paste-lyric-preview"
              >
                <li
                  v-for="(phrase, i) in pastePreview.slice(0, 8)"
                  :key="i"
                >
                  <span class="paste-lyric__num">{{ i + 1 }}</span>
                  <span class="paste-lyric__text">{{ phrase.text }}</span>
                </li>
                <li
                  v-if="pastePreview.length > 8"
                  class="paste-lyric__more"
                >
                  … +{{ pastePreview.length - 8 }}
                </li>
              </ul>
              <footer class="paste-lyric__footer">
                <button
                  type="button"
                  class="editor__btn"
                  :disabled="saving || pastePreview.length === 0"
                  data-testid="paste-lyric-confirm"
                  @click="onConfirmPaste()"
                >
                  <i
                    class="ti ti-text-recognition"
                    aria-hidden="true"
                  />
                  {{ t('media.editor.pasteLyricConfirm', { n: pastePreview.length }) }}
                </button>
              </footer>
            </div>
          </div>
        </Teleport>
        </template>
        <div
        v-else
        class="editor__onboarding"
          data-testid="editor-onboarding"
          data-tour="editor-onboarding"
        >
          <h2 class="editor__onboarding-title">{{ t('media.editor.onboardingTitle') }}</h2>
          <p class="editor__onboarding-sub">
            {{ t('media.editor.onboardingSub') }}
          </p>
          <div class="editor__onboarding-actions">
            <button
              type="button"
              class="editor__btn editor__onboarding-cta"
              data-testid="onboarding-collection"
              @click="onAddMenuAction('collection')"
            >
              <i
                class="ti ti-disc"
                aria-hidden="true"
              />
              {{ t('media.editor.onboardingCollection') }}
            </button>
            <button
              type="button"
              class="editor__btn editor__onboarding-cta"
              data-testid="onboarding-single"
              @click="onAddMenuAction('single')"
            >
              <i
                class="ti ti-music"
                aria-hidden="true"
              />
              {{ t('media.editor.onboardingSingle') }}
            </button>
            <button
              type="button"
              class="editor__btn editor__onboarding-cta"
              data-testid="onboarding-import"
              @click="onImportSlja"
            >
              <i
                class="ti ti-file-import"
                aria-hidden="true"
              />
              {{ t('media.editor.onboardingImport') }}
            </button>
          </div>
        </div>
      </div>

      <!-- Painel "Letra" (estilo playlist da /media): a letra PRONTA, é ela que anda -->
      <aside
        v-if="hasSelection && lyricPaneOpen"
        class="editor__lyric-pane"
      >
        <div class="editor__lyric-pane-head">
          <h2 class="editor__lyric-pane-title">{{ t('media.editor.lyricPaneTitle') }}</h2>
          <div class="editor__shortcut editor__shortcut--pane-head">
            <button
              type="button"
              class="editor__lyric-pane-toggle"
              :title="`${t('media.editor.hideLyric')} (${formatCtrlShortcut(moduleShortcuts['community.showLyric'].key)})`"
              :aria-label="t('media.editor.hideLyric')"
              :aria-keyshortcuts="ariaShortcut(moduleShortcuts['community.showLyric'].key)"
              @click="lyricPaneOpen = false"
            >
              <i
                class="ti ti-chevron-right"
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
        <ul class="editor__lyric-list">
          <li
            v-for="(stanza, index) in lyrics"
            :key="`lp-${stanza.id ?? index}`"
          >
            <button
              type="button"
              class="editor__lyric-item"
              :class="{ 'editor__lyric-item--active': index === activeStanzaIndex && isPlaying }"
              :style="{ '--slide-progress': stanzaProgress(index) }"
              @click="onSeekToStanza(index)"
            >
              <span class="editor__lyric-index">{{ index + 1 }}</span>
              <span class="editor__lyric-text">{{ stanza.lyric }}</span>
            </button>
          </li>
        </ul>
      </aside>
      <div
        v-else-if="hasSelection"
        class="editor__shortcut editor__shortcut--floating"
      >
        <button
          type="button"
          class="editor__lyric-pane-toggle editor__lyric-pane-toggle--floating"
          data-testid="show-lyric-toggle"
          :title="`${t('media.editor.showLyric')} (${formatCtrlShortcut(moduleShortcuts['community.showLyric'].key)})`"
          :aria-label="t('media.editor.showLyric')"
          :aria-keyshortcuts="ariaShortcut(moduleShortcuts['community.showLyric'].key)"
          @click="lyricPaneOpen = true"
        >
          <i
            class="ti ti-chevron-left"
            aria-hidden="true"
          />
        </button>
      </div>
    </div>
    <AppConfirm
      :open="confirmOpen"
      :title="confirmTitle"
      :message="confirmMessage"
      :confirm-label="t('media.editor.delete')"
      :cancel-label="t('media.editor.cancel')"
      danger
      @confirm="onConfirmDelete"
      @cancel="confirmOpen = false"
    />

    <Teleport to="body">
      <div
        v-if="manageOpen"
        class="rules-dialog"
        role="dialog"
        aria-modal="true"
        data-testid="manage-dialog"
        :aria-label="t('media.editor.manageTitle')"
        @keydown.esc="manageOpen = false"
      >
        <div
          class="rules-dialog__backdrop"
          aria-hidden="true"
          @click="manageOpen = false"
        />
        <div class="rules-dialog__panel create-dialog">
          <h2 class="create-dialog__title">
            <i
              class="ti ti-folders"
              aria-hidden="true"
            />
            {{ t('media.editor.manageTitle') }}
          </h2>
          <template v-if="selectedCollection && !isSinglesView">
            <h3 class="manage-dialog__sub">
              {{ selectedCollection.name }}
            </h3>
            <button
              type="button"
              class="editor__btn manage-dialog__action"
              data-testid="manage-cover"
              @click="onManageAction('cover')"
            >
              <i
                class="ti ti-photo"
                aria-hidden="true"
              />{{ t('media.editor.editCover') }}
            </button>
            <div
              v-if="renamingId === selectedCollection.id"
              class="editor__row"
            >
              <input
                v-model="renameCollectionDraft"
                type="text"
                class="editor__input"
                data-testid="collection-rename-input"
                :placeholder="t('media.editor.renamePlaceholderNew')"
                @keyup.enter="onManageRename"
              >
              <button
                type="button"
                class="editor__btn"
                :disabled="saving || !renameCollectionDraft.trim()"
                :title="t('media.editor.saveName')"
                @click="onManageRename"
              >
                <i
                  class="ti ti-device-floppy"
                  aria-hidden="true"
                />
              </button>
            </div>
            <button
              v-else
              type="button"
              class="editor__btn manage-dialog__action"
              data-testid="manage-rename"
              @click="startManageRename"
            >
              <i
                class="ti ti-pencil"
                aria-hidden="true"
              />{{ t('media.editor.renameMenu') }}
            </button>
            <div class="editor__row">
              <input
                v-model="newMusicName"
                type="text"
                class="editor__input"
                data-testid="manage-new-music-input"
                :placeholder="t('media.editor.newMusic')"
                @keyup.enter="onManageCreateMusic"
              >
              <button
                type="button"
                class="editor__btn"
                :disabled="saving || !newMusicName.trim()"
                @click="onManageCreateMusic"
              >
                <i
                  class="ti ti-plus"
                  aria-hidden="true"
                />
              </button>
            </div>
            <div
              v-if="isSignedIn"
              class="editor__visibility"
              role="radiogroup"
              :aria-label="t('media.visibility.label')"
            >
              <button
                type="button"
                class="editor__visibility-btn"
                :class="{ 'editor__visibility-btn--active': (selectedCollection.visibility ?? 'public') === 'private' }"
                :aria-pressed="(selectedCollection.visibility ?? 'public') === 'private'"
                :disabled="saving || visibilityBusy"
                @click="onChangeVisibilityWithRules('private')"
              >
                <i
                  class="ti ti-lock"
                  aria-hidden="true"
                />{{ t('media.visibility.private') }}
              </button>
              <button
                type="button"
                class="editor__visibility-btn"
                :class="{ 'editor__visibility-btn--active': (selectedCollection.visibility ?? 'public') === 'public' }"
                :aria-pressed="(selectedCollection.visibility ?? 'public') === 'public'"
                :disabled="saving || visibilityBusy"
                @click="onChangeVisibilityWithRules('public')"
              >
                <i
                  class="ti ti-broadcast"
                  aria-hidden="true"
                />{{ t('media.visibility.public') }}
              </button>
            </div>
            <button
              type="button"
              class="editor__btn manage-dialog__action"
              data-testid="manage-delete"
              @click="onManageAction('delete')"
            >
              <i
                class="ti ti-trash"
                aria-hidden="true"
              />{{ t('media.editor.delete') }}
            </button>
          </template>
          <div
            v-if="selectedCollection && !isSinglesView"
            class="editor__add-official"
          >
            <input
              v-model="reuseSearch"
              type="text"
              class="editor__input"
              data-testid="manage-reuse-search"
              :placeholder="t('media.editor.reuseMusic')"
              @input="onReuseSearchInput"
            >
            <ul
              v-if="reuseResults.length > 0"
              class="editor__list editor__list--search"
            >
              <li
                v-for="music in reuseResults"
                :key="`reuse-${music.id}`"
              >
                <button
                  type="button"
                  class="editor__list-item editor__list-item--search"
                  :disabled="saving || music.isCurrent"
                  :title="music.isCurrent
                    ? t('media.editor.alreadyInCollection')
                    : t('media.editor.copyReuseTitle', { name: music.name })"
                  @click="onManageReuse(music)"
                >
                  <i
                    class="ti ti-copy"
                    aria-hidden="true"
                  />{{ music.name }}
                  <small
                    v-if="music.collectionName"
                    class="editor__list-item-sub"
                  >{{ t('media.editor.reuseIn', { name: music.collectionName }) }}</small>
                </button>
              </li>
            </ul>
          </div>
          <div
            v-if="selectedCollection && !isSinglesView"
            class="editor__add-official"
          >
            <div class="editor__row">
              <input
                v-model="officialSearch"
                type="text"
                class="editor__input"
                data-testid="official-search"
                :placeholder="t('media.editor.searchOfficialPlaceholder')"
                @input="onOfficialSearchInput"
              >
            </div>
            <ul
              v-if="officialSearchResults.length > 0"
              class="editor__list editor__list--search"
            >
              <li
                v-for="result in officialSearchResults"
                :key="result.musicId"
              >
                <button
                  type="button"
                  class="editor__list-item editor__list-item--search"
                  :disabled="saving"
                  :title="t('media.editor.addOfficialTitle', { name: result.name })"
                  @click="onManageAddOfficial(result.musicId, result.displayTitle || result.name)"
                >
                  <i
                    class="ti ti-plus"
                    aria-hidden="true"
                  />{{ result.name }}
                </button>
              </li>
            </ul>
          </div>
          <div class="create-dialog__actions">
            <button
              type="button"
              class="editor__btn"
              @click="manageOpen = false"
            >
              {{ t('media.editor.cancel') }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <CreateCollectionDialog
      :open="showCreateCollection"
      :singles="pickableSingles"
      :busy="createCollectionBusy"
      @close="showCreateCollection = false"
      @submit="onSubmitCreateCollection"
    />

    <Teleport to="body">
      <div
        v-if="showNewSingleModal"
        class="rules-dialog"
        role="dialog"
        aria-modal="true"
        data-testid="new-single-modal"
        :aria-label="t('media.editor.addMenuSingle')"
        @keydown.esc="showNewSingleModal = false"
      >
        <div
          class="rules-dialog__backdrop"
          aria-hidden="true"
          @click="showNewSingleModal = false"
        />
        <form
          class="rules-dialog__panel create-dialog"
          @submit.prevent="onSubmitNewSingle"
        >
          <h2 class="create-dialog__title">
            <i
              class="ti ti-music"
              aria-hidden="true"
            />
            {{ t('media.editor.addMenuSingle') }}
          </h2>
          <input
            ref="newSingleInputEl"
            v-model="newSingleName"
            type="text"
            class="editor__input"
            data-testid="modal-new-single-input"
            :placeholder="t('media.editor.singleNamePlaceholder')"
          >
          <div class="create-dialog__actions">
            <button
              type="button"
              class="editor__btn"
              @click="showNewSingleModal = false"
            >
              {{ t('media.editor.cancel') }}
            </button>
            <button
              type="submit"
              class="editor__btn editor__btn--save"
              data-testid="modal-new-single-submit"
              :disabled="saving || !newSingleName.trim()"
            >
              <i
                class="ti ti-music-plus"
                aria-hidden="true"
              />
              {{ t('media.editor.addMenuSingle') }}
            </button>
          </div>
        </form>
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="rulesOpen"
        class="rules-dialog"
        role="dialog"
        aria-modal="true"
        :aria-label="t('media.publishRules.title')"
      >
        <div
          class="rules-dialog__backdrop"
          aria-hidden="true"
          @click="onRulesModalClose"
        />
        <div class="rules-dialog__panel">
          <PublicationRulesCard />
          <button
            type="button"
            class="editor__btn editor__btn--save rules-dialog__ok"
            @click="onRulesModalClose"
          >
            <i
              class="ti ti-check"
              aria-hidden="true"
            />
            {{ t('media.publishRules.gotIt') }}
          </button>
        </div>
      </div>
    </Teleport>

    <!-- t_c68a47ac: capa local pendente → oferta de upload na autenticação -->
    <Teleport to="body">
      <div
        v-if="pendingCoverUpload"
        class="rules-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Enviar capa para a sua conta"
      >
        <div
          class="rules-dialog__backdrop"
          aria-hidden="true"
          @click="onDismissPendingCover"
        />
        <div class="rules-dialog__panel">
          <h2 class="cover-offer__title">
            Enviar a capa desta coletânea?
          </h2>
          <p class="cover-offer__text">
            A capa está salva só neste aparelho. Ao entrar com sua conta você
            pode enviá-la para a sua coletânea. Quem pode vê-la?
          </p>
          <div class="cover-offer__choices">
            <button
              type="button"
              class="editor__btn cover-offer__choice"
              :class="{ 'cover-offer__choice--active': pendingCoverPrivacy === 'private' }"
              data-testid="cover-offer-private"
              @click="pendingCoverPrivacy = 'private'"
            >
              <i
                class="ti ti-lock"
                aria-hidden="true"
              />
              Só eu
            </button>
            <button
              type="button"
              class="editor__btn cover-offer__choice"
              :class="{ 'cover-offer__choice--active': pendingCoverPrivacy === 'public' }"
              data-testid="cover-offer-public"
              @click="pendingCoverPrivacy = 'public'"
            >
              <i
                class="ti ti-world"
                aria-hidden="true"
              />
              Todos
            </button>
          </div>
          <div class="cover-offer__actions">
            <button
              type="button"
              class="editor__btn"
              @click="onDismissPendingCover"
            >
              Manter no aparelho
            </button>
            <button
              type="button"
              class="editor__btn editor__btn--save"
              data-testid="cover-offer-confirm"
              :disabled="saving"
              @click="onConfirmPendingCover(pendingCoverPrivacy)"
            >
              <i
                class="ti ti-upload"
                aria-hidden="true"
              />
              Enviar
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>

.editor__aside-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.editor__add-wrap {
  position: relative;
}

.editor__menu {
  position: absolute;
  top: calc(100% + 0.3rem);
  right: 0;
  z-index: 30;
  min-width: 172px;
  padding: 0.3rem;
  border-radius: 10px;
  background: var(--surface-2, #26262e);
  border: 1px solid var(--glass-border, rgba(255, 255, 255, 0.2));
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
  display: flex;
  flex-direction: column;
}

.editor__menu-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.45rem 0.6rem;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: inherit;
  font-size: 0.8rem;
  text-align: left;
  cursor: pointer;
}

.editor__menu-item:hover {
  background: rgba(255, 255, 255, 0.1);
}

.editor__kebab {
  opacity: 0.55;
}

.editor__list li {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.15rem;
}

.editor__list li .editor__kebab {
  flex: 0 0 auto;
}

.editor__list li .editor__menu {
  top: auto;
  bottom: calc(100% + 0.2rem);
}

.editor__onboarding {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
  text-align: center;
  padding: 2rem;
}

.editor__onboarding-title {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 700;
}

.editor__onboarding-sub {
  margin: 0;
  opacity: 0.7;
  font-size: 0.82rem;
  max-width: 340px;
}

.editor__onboarding-actions {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  margin-top: 0.4rem;
  min-width: 220px;
}

.editor__onboarding-cta {
  justify-content: center;
  padding: 0.6rem 1rem;
  font-size: 0.9rem;
}

.editor__visibility--menu {
  flex-direction: column;
  padding: 0.25rem 0.4rem;
  border-top: 1px solid var(--glass-border, rgba(255, 255, 255, 0.15));
}

.editor__visibility {
  display: flex;
  gap: 0.4rem;
  margin: 0.4rem 0;
}

.editor__visibility-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.35rem 0.7rem;
  border: 1px solid var(--glass-border, rgba(255, 255, 255, 0.25));
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font-size: 0.8rem;
  cursor: pointer;
  opacity: 0.75;
}

.editor__visibility-btn--active {
  background: rgba(255, 255, 255, 0.14);
  border-color: var(--glass-border-strong, rgba(255, 255, 255, 0.55));
  opacity: 1;
  font-weight: 600;
}

.editor__visibility-btn:disabled {
  opacity: 0.4;
  cursor: wait;
}

.editor__btn--rules {
  margin-top: 0.25rem;
}

.rules-dialog {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.5rem;
}

.rules-dialog__backdrop {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(2px);
}

.rules-dialog__panel {
  position: relative;
  max-width: 420px;
  width: 100%;
  max-height: 80vh;
  overflow: auto;
  border-radius: 14px;
  background: var(--surface-1, #1c1c24);
  border: 1px solid var(--glass-border, rgba(255, 255, 255, 0.2));
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.5);
}

.rules-dialog__panel .pub-rules {
  margin: 0;
  border: none;
  border-radius: 0;
  background: transparent;
}

/* t_c68a47ac: oferta de upload da capa local na autenticação */
.cover-offer__title {
  margin: 0 0 0.4rem;
  font-size: 1.1rem;
}

.cover-offer__text {
  margin: 0 0 1rem;
  color: var(--text-muted, rgba(255, 255, 255, 0.7));
  font-size: 0.9rem;
}

.cover-offer__choices {
  display: flex;
  gap: 0.5rem;
  margin-bottom: 1rem;
}

.cover-offer__choice {
  flex: 1;
  justify-content: center;
}

.cover-offer__choice--active {
  outline: 2px solid var(--primary, #4f7cff);
}

.cover-offer__actions {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
}

.rules-dialog__ok {
  margin: 0.75rem;
}
/*
 * Tokens do design system (docs/stitch/home/DESIGN.md · docs/prd/DESIGN_SYSTEM.md)
 * Vars injetadas pelo useThemeManager: --ds-color-*, --ds-radius-*, --ds-blur-*, --ds-motion-*.
 * Linguagem de marca: raios assimétricos (top-left/bottom-right arredondados),
 * superfícies de vidro (color-mix + blur) e primary #2196f3.
 */
.editor {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  /* Quase full-bleed: só um respiro mínimo nas laterais */
  padding: 0.45rem 0.2rem 0.5rem;
  gap: 0.45rem;
  font-size: 0.875rem;
}

.editor__toolbar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.editor__title {
  font-size: 1.05rem;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--ds-color-on-surface);
  margin: 0;
  flex: 1;
}

/* Toast do editor — linguagem de vidro do design system (docs/prd/DESIGN_SYSTEM.md) */
.editor__snackbar-content {
  /* mata o fundo/chpadding padrão do VSnackbar (variant=text) */
  background: transparent !important;
  box-shadow: none !important;
}

.editor__toast {
  display: flex;
  align-items: center;
  gap: var(--ds-spacing-3, 12px);
  max-width: 380px;
  padding: var(--ds-spacing-3, 12px) var(--ds-spacing-4, 16px);
  border-radius: var(--ds-radius-md, 12px 0 12px 0);
  border: 1px solid var(--ds-color-outline-strong);
  background: color-mix(in srgb, var(--ds-color-surface-elevated) 82%, transparent);
  backdrop-filter: blur(var(--ds-blur-default, 16px));
  -webkit-backdrop-filter: blur(var(--ds-blur-default, 16px));
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.35);
  color: var(--ds-color-on-surface);
  font-family: var(--ds-font-family);
  font-size: 0.85rem;
  line-height: 1.4;
}

.editor__toast-icon {
  flex-shrink: 0;
  font-size: 1.15rem;
  color: var(--ds-color-primary);
}

.editor__toast:has(.ti-alert-circle) .editor__toast-icon {
  color: #ef5350;
}

.editor__toast-text {
  min-width: 0;
}

/* Painel "Letra" — espelho da playlist da /media: é a LETRA que anda, estrofes fixas */
.editor__lyric-pane {
  width: 15rem;
  flex-shrink: 0;
  min-height: 0;
  overflow-y: auto;
  background: rgb(12 12 12 / 0.92);
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: var(--ds-radius-lg, 16px 0 16px 0);
  padding: 0.7rem 0.55rem;
}

.editor__lyric-pane-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.75rem;
}

.editor__lyric-pane-title {
  margin: 0;
  padding: 0 0.35rem;
  font-size: 0.65rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: rgb(255 255 255 / 0.55);
}

.editor__lyric-pane-toggle {
  width: 1.6rem;
  height: 1.6rem;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: rgb(255 255 255 / 0.45);
  cursor: pointer;

  &:hover {
    background: rgb(255 255 255 / 0.08);
    color: #fff;
  }
}

.editor__lyric-pane-toggle--floating {
  align-self: flex-start;
  width: 1.8rem;
  height: 2.4rem;
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: 10px 0 10px 0;
  background: color-mix(in srgb, var(--ds-color-surface-card) 60%, transparent);
}

/* Wrapper botão + bolinha de atalho (mesmo padrão da Central de Mídia). */
.editor__shortcut {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.editor__shortcut--pane-head {
  display: inline-flex;
}

.editor__shortcut--floating {
  align-self: flex-start;
}


.editor__lyric-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.editor__lyric-item {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  width: 100%;
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  border: none;
  border-radius: 0.65rem 0 0.65rem 0;
  padding: 0.55rem 0.5rem;
  background: transparent;
  color: #fff;
  text-align: left;
  cursor: pointer;

  /* Barra de progresso da estrofe ativa — igual playlist da /media */
  &::before {
    content: '';
    position: absolute;
    z-index: -1;
    inset: 0;
    border-radius: inherit;
    background: color-mix(
      in srgb,
      var(--ds-color-primary, #2196f3) 34%,
      transparent
    );
    transform: scaleX(var(--slide-progress, 0));
    transform-origin: left center;
    transition: transform 180ms linear;
    pointer-events: none;
  }

  &:hover {
    background: rgb(255 255 255 / 0.06);
  }

  &--active {
    background: rgb(255 255 255 / 0.055);
  }
}

.editor__lyric-index {
  flex-shrink: 0;
  width: 1.5rem;
  font-size: 0.75rem;
  opacity: 0.65;
  font-variant-numeric: tabular-nums;
}

.editor__lyric-text {
  font-size: 0.75rem;
  line-height: 1.35;
  white-space: pre-line;
  word-break: break-word;
}

.editor__file-input {
  display: none;
}

.editor__body {
  display: flex;
  gap: 0.4rem;
  flex: 1;
  min-height: 0;
}

/* Modal de criar single (reusa .rules-dialog) */
.create-dialog {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1.25rem;
}

.create-dialog__title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  font-size: 1.1rem;
  font-weight: 600;
}

.create-dialog__actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}

/* Toggle de colapso do aside (fina, lateral) */
.editor__aside-toggle {
  flex-shrink: 0;
  align-self: flex-start;
  width: 1.4rem;
  height: 3rem;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: 0 10px 10px 0;
  background: color-mix(in srgb, var(--ds-color-surface-card) 60%, transparent);
  color: var(--ds-color-on-surface-variant);
  cursor: pointer;
  opacity: 0.6;
  transition: opacity 150ms ease;

  &:hover {
    opacity: 1;
    color: var(--ds-color-primary);
  }
}

.editor__aside {
  width: 240px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  min-height: 0;
  overflow: hidden;
  padding: 0.7rem 0.75rem;
  border-radius: var(--ds-radius-lg, 16px 0 16px 0);
  background: color-mix(
    in srgb,
    var(--ds-color-surface-card) var(--ds-glass-fill, 72%),
    transparent
  );
  border: 1px solid var(--ds-color-outline-strong);
  backdrop-filter: blur(var(--ds-blur-active, 16px)) saturate(140%);
  -webkit-backdrop-filter: blur(var(--ds-blur-active, 16px)) saturate(140%);
}

.editor__aside--collections,
.editor__aside--musics {
  overflow-y: auto;
}

.editor__aside--musics {
  width: 260px;
}

.editor__aside .editor__section-title:first-child {
  margin-top: 0;
}

.editor__list--musics {
  flex: 1 1 auto;
  min-height: 0;
}

.editor__hint--column {
  margin: auto 0;
  text-align: center;
  padding: 0.75rem 0.4rem;
}

.editor__main {
  flex: 1;
  overflow-y: auto;
  min-width: 0;
  padding: 0.75rem 0.9rem;
  border-radius: var(--ds-radius-lg, 16px 0 16px 0);
  background: color-mix(
    in srgb,
    var(--ds-color-surface-card) var(--ds-glass-fill, 72%),
    transparent
  );
  border: 1px solid var(--ds-color-outline-strong);
  backdrop-filter: blur(var(--ds-blur-active, 16px)) saturate(140%);
  -webkit-backdrop-filter: blur(var(--ds-blur-active, 16px)) saturate(140%);
}

.editor__section-title {
  font-size: 0.68rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ds-color-on-surface-variant);
  margin: 0.55rem 0 0.3rem;
}

.editor__row {
  display: flex;
  gap: 0.375rem;
}

.manage-dialog__action {
  justify-content: flex-start;
  width: 100%;
}

.manage-dialog__sub {
  margin: 0.4rem 0 0;
  font-size: 0.8rem;
  color: var(--ds-color-on-surface-variant);
}

.editor__input {
  flex: 1;
  min-width: 0;
  padding: 0.38rem 0.5rem;
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: var(--ds-radius-sm, 8px 0 8px 0);
  background: color-mix(in srgb, var(--ds-color-surface) 55%, transparent);
  color: var(--ds-color-on-surface);
  font: inherit;
  font-size: 0.8rem;
  transition:
    border-color var(--ds-motion-duration, 200ms) var(--ds-motion-easing, ease),
    box-shadow var(--ds-motion-duration, 200ms) var(--ds-motion-easing, ease);
}

.editor__input:focus {
  outline: none;
  border-color: var(--ds-color-primary);
  box-shadow: 0 0 0 1px
    color-mix(in srgb, var(--ds-color-primary) 45%, transparent);
}

.editor__input--time {
  flex: 0 0 auto;
  width: 7.5rem;
}

.editor__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.38rem 0.65rem;
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: var(--ds-radius-sm, 8px 0 8px 0);
  background: color-mix(
    in srgb,
    var(--ds-color-surface-container-high) 40%,
    transparent
  );
  color: var(--ds-color-on-surface);
  cursor: pointer;
  font: inherit;
  font-size: 0.8rem;
  font-weight: 500;
  transition:
    background-color var(--ds-motion-duration, 200ms) var(--ds-motion-easing, ease),
    border-color var(--ds-motion-duration, 200ms) var(--ds-motion-easing, ease),
    color var(--ds-motion-duration, 200ms) var(--ds-motion-easing, ease);
}

.editor__btn:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--ds-color-primary) 55%, transparent);
  background: color-mix(in srgb, var(--ds-color-primary) 10%, transparent);
}

.editor__btn:focus-visible {
  outline: 2px solid var(--ds-color-primary);
  outline-offset: 2px;
}

.editor__btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.editor__btn--save {
  margin-left: auto;
}

.editor__btn--add {
  margin-top: 0.75rem;
}

.editor__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.editor__list-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 0.4rem 0.5rem;
  border: 1px solid transparent;
  border-radius: var(--ds-radius-sm, 8px 0 8px 0);
  background: transparent;
  color: var(--ds-color-on-surface);
  cursor: pointer;
  font: inherit;
  font-size: 0.8rem;
  text-align: left;
  transition:
    background-color var(--ds-motion-duration, 160ms) var(--ds-motion-easing, ease),
    border-color var(--ds-motion-duration, 160ms) var(--ds-motion-easing, ease);
}

.editor__list-item:hover {
  background: color-mix(in srgb, var(--ds-color-on-surface) 7%, transparent);
}

.editor__list-item--active {
  background: color-mix(in srgb, var(--ds-color-primary) 14%, transparent);
  border-color: color-mix(in srgb, var(--ds-color-primary) 45%, transparent);
  font-weight: 600;
}

.editor__count {
  font-size: 0.68rem;
  color: var(--ds-color-on-surface-variant);
}

.editor__hint,
.editor__empty {
  font-size: 0.8rem;
  color: var(--ds-color-on-surface-variant);
}

.editor__stanzas {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
}

.editor__stanza {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.875rem;
  background: color-mix(in srgb, var(--ds-color-surface) 45%, transparent);
  border: 1px solid var(--ds-color-outline);
  border-radius: var(--ds-radius-md, 12px 0 12px 0);
  transition:
    border-color var(--ds-motion-duration, 160ms) var(--ds-motion-easing, ease),
    background-color var(--ds-motion-duration, 160ms) var(--ds-motion-easing, ease),
    box-shadow var(--ds-motion-duration, 160ms) var(--ds-motion-easing, ease);
}

.editor__stanza--active {
  border-color: color-mix(in srgb, var(--ds-color-primary) 70%, transparent);
  background: color-mix(in srgb, var(--ds-color-primary) 9%, transparent);
  box-shadow: 0 0 0 1px
    color-mix(in srgb, var(--ds-color-primary) 55%, transparent);
}

.editor__stanza-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.editor__stanza-index {
  font-weight: 700;
  font-size: 0.8125rem;
  color: var(--ds-color-primary-soft);
  min-width: 2.5rem;
}

.editor__time-label,
.editor__bg-label {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.75rem;
  color: var(--ds-color-on-surface-variant);
}

/* Thumb do background ao lado da estrofe (editor) */
.editor__stanza-media {
  display: flex;
  gap: 0.75rem;
  align-items: flex-start;
}

.editor__stanza-thumb {
  flex: 0 0 96px;
  height: 54px;
  border-radius: var(--ds-radius-sm, 8px);
  background-size: cover;
  background-position: center;
  background-color: color-mix(in srgb, var(--ds-color-surface) 60%, transparent);
  border: 1px solid var(--ds-color-outline);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.5rem;
  color: var(--ds-color-on-surface-variant);
}

/* ───────── EDITOR-LAYOUTS F1 (SPEC v1.5.0: piano + classic; Slides adiado) ─────────
   UM template, N layouts: o atributo data-editor-layout em .editor escolhe as
   grid-areas dos filhos diretos de .editor__main. `piano` = baseline (sem CSS).
   Nada de mover DOM => o <audio> e a edição não remontam ao trocar (RF-2).
   INVARIANTE (player flutuante, RF-10): no PIANO `.editor__main` é o ÚNICO scroller
   (o IntersectionObserver usa-o como root). Em Clássico/Slides é o contrário
   (Rafael 17/12): palco+player fixos, só .editor__stanzas rola, sem player
   flutuante por scroll. Nunca pôr position:sticky no stage.
   Abaixo de 900 px nenhum layout alternativo se aplica (D6/RF-9): fica empilhado
   sem mexer na preferência. Só tokens --ds-*. */

/* Miniatura WYSIWYG só existe no Clássico (v-if no template); escondida por padrão. */
.editor__stanza-mini {
  display: none;
}

@media (min-width: 901px) {
  .editor[data-editor-layout='classic'] .editor__main {
    display: grid;
    align-content: start;
    gap: 0.6rem 0.9rem;
    grid-template-rows: auto auto 1fr;
    overflow-y: hidden;
  }

  .editor[data-editor-layout='classic'] .editor__music-head {
    grid-area: head;
  }

  .editor[data-editor-layout='classic'] .editor__stage-row {
    grid-area: stage;
    align-self: start;
  }

  .editor[data-editor-layout='classic'] .editor__stanzas {
    grid-area: stanzas;
    min-height: 0;
  }

  .editor[data-editor-layout='classic'] .editor__stanza-mini,
  .editor[data-editor-layout='slides'] .editor__stanza-mini {
    display: flex;
  }

  /* Miniatura: 16:9, escala pelo container (MediaStageRenderer usa container-type:size + cqw). */
  .editor__stanza-mini {
    position: relative;
    align-items: stretch;
    gap: 0.4rem;
    width: 100%;
    padding: 0;
    background: transparent;
    color: var(--ds-color-on-surface);
    border: 0;
    cursor: pointer;
    text-align: left;
  }

  .editor__stanza-mini-n {
    flex: none;
    min-width: 1.4rem;
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--ds-color-primary-soft);
  }

  .editor__stanza-mini-stage {
    position: relative;
    flex: 1;
    min-width: 0;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    border: 1px solid var(--ds-color-outline-strong);
    border-radius: var(--ds-radius-sm, 8px);
    pointer-events: none;
  }

  .editor__stanza-mini-stage :deep(> *) {
    position: absolute;
    inset: 0;
  }

  /* O renderizador usa padding em vw e gap em rem (valem p/ a TV cheia); numa
     miniatura de ~200px isso estoura o palco e CORTA a letra. Aqui tudo em cqw
     do próprio container, então o texto escala junto com o slide. */
  .editor__stanza-mini-stage :deep(.media-projection__content) {
    padding: 4cqw;
    gap: 1.2cqw;
  }

  .editor__stanza--selected .editor__stanza-mini-stage {
    border-color: var(--ds-color-primary);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--ds-color-primary) 55%, transparent);
  }

  /* ── Clássico (print do Rafael 16/12, tela "Apresentações" do LouvorJA Clássico):
        coluna ESQUERDA estreita (~18%) com a lista numerada de slides; palco grande à
        DIREITA (~82%); menus no TOPO (.editor__toolbar/.editor__music-head); status
        "Estrofe n/N" no RODAPÉ. Lista compacta: miniatura + nº; campos de edição só na
        estrofe selecionada (como o Delphi: lista + painel do slide atual). ── */
  .editor[data-editor-layout='classic'] .editor__main {
    grid-template-columns: minmax(10rem, 18%) minmax(0, 1fr);
    grid-template-areas:
      'head    head'
      'status  stage'
      'stanzas stage';
    grid-template-rows: auto auto minmax(0, 1fr);
    overflow-y: hidden;
  }

  /* Palco+player FIXOS à direita; só a lista de estrofes tem barra de rolagem
     (Rafael 17/12). Troca a antiga invariante \"main único scroller\": nesses
     layouts o player não flutua, então o observer não precisa dela. */
  .editor[data-editor-layout='classic'] .editor__stanzas {
    gap: 0.35rem;
    padding-right: 0.5rem;
    border-right: 1px solid var(--ds-color-outline-strong);
    overflow-y: auto;
    max-height: 100%;
  }

  .editor[data-editor-layout='classic'] .editor__stanza {
    padding: 0.3rem;
    gap: 0.3rem;
  }

  .editor[data-editor-layout='classic'] .editor__stanza--collapsed > :not(.editor__stanza-mini) {
    display: none;
  }

  /* Início e Fim ALINHADOS (Rafael 17/12): a coluna é estreita demais p/ o flex-wrap
     do Piano (Fim caía abaixo do Início, deslocado). Grade de 2 colunas iguais:
     Início | Fim na mesma linha e mesma largura; o resto (nº, duração, botões) ocupa
     a linha toda e quebra por conta própria. */
  .editor[data-editor-layout='classic'] .editor__stanza-head {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.4rem;
    align-items: end;
  }

  .editor[data-editor-layout='classic'] .editor__stanza-head > :not(.editor__time-label) {
    grid-column: 1 / -1;
  }

  .editor[data-editor-layout='classic'] .editor__time-label {
    flex-direction: column;
    align-items: stretch;
    gap: 0.15rem;
  }

  .editor[data-editor-layout='classic'] .editor__input--time {
    width: 100%;
    flex: none;
  }

  /* ── Slides (SPEC v1.6.0, ref. Holyrics): GRADE de miniaturas de 3 a 4 colunas na
        área principal; palco + player numa coluna própria à direita, com a edição da
        estrofe selecionada embaixo dele. A grade só seleciona. ── */
  .editor[data-editor-layout='slides'] .editor__main {
    position: relative;
    display: grid;
    align-content: start;
    gap: 0.6rem 0.9rem;
    grid-template-columns: minmax(0, 1fr) minmax(20rem, 26%);
    grid-template-areas:
      'head    head'
      'stanzas stage';
    grid-template-rows: auto minmax(0, 1fr);
    overflow-y: hidden;
  }

  .editor[data-editor-layout='slides'] .editor__stanzas {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.6rem;
    align-content: start;
    padding-right: 0.5rem;
    overflow-y: auto;
    max-height: 100%;
  }

  .editor[data-editor-layout='slides'] .editor__stanza {
    padding: 0.3rem;
    gap: 0.3rem;
    min-width: 0;
  }

  /* Célula = só a miniatura; o formulário da selecionada vai p/ a coluna da direita
     (sem mover DOM: o <audio> e a edição não remontam). */
  .editor[data-editor-layout='slides'] .editor__stanza--collapsed > :not(.editor__stanza-mini) {
    display: none;
  }

  .editor[data-editor-layout='slides'] .editor__stanza--selected > .editor__stanza-mini {
    padding: 0.3rem;
    border: 1px solid var(--ds-color-primary);
    border-radius: var(--ds-radius-md, 12px);
    background: color-mix(in srgb, var(--ds-color-primary) 9%, transparent);
  }

  /* Painel de edição da selecionada (Slides): coluna da direita, LOGO abaixo do palco
     inteiro (preview + player + legenda) até o rodapé. Topo MEDIDO (--slides-edit-top,
     ResizeObserver no palco): nunca cobre palco, player nem legenda. Sem mover DOM
     (o <audio> e a edição não remontam). */
  .editor[data-editor-layout='slides'] .editor__stanza--selected > .editor__stanza-edit {
    position: absolute;
    right: 0.9rem;
    top: var(--slides-edit-top, 21rem);
    bottom: 0.5rem;
    overflow-y: auto;
    width: min(26%, 30rem);
    min-width: 19rem;
    z-index: 1;
    padding: 0.4rem 0.5rem;
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    border: 1px solid var(--ds-color-outline-strong);
    border-radius: var(--ds-radius-md, 12px);
    background: color-mix(in srgb, var(--ds-color-surface-card) 92%, transparent);
  }

  /* Painel compacto (Rafael 17/12): a letra é o que se edita, então ela absorve a altura.
     Cabeçalho em grade de 2 colunas: [#n | duração] [Início | Fim] [Marcar | Regravar]
     [Fim | Salvar] [Excluir | -]. Cada par divide a MESMA linha, mesma largura. */
  .editor[data-editor-layout='slides'] .editor__stanza-edit .editor__stanza-head {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.3rem;
    align-items: end;
  }

  .editor[data-editor-layout='slides'] .editor__stanza-edit .editor__stanza-head > .editor__stanza-index {
    align-self: center;
  }

  .editor[data-editor-layout='slides'] .editor__stanza-edit .editor__stanza-head > .editor__duration {
    align-self: center;
    justify-self: end;
  }

  .editor[data-editor-layout='slides'] .editor__stanza-edit .editor__stanza-head > .editor__btn {
    grid-column: auto;
    min-height: 2rem;
    justify-content: center;
    white-space: nowrap;
  }

  .editor[data-editor-layout='slides'] .editor__stanza-edit .editor__btn--save {
    width: 100%;
    margin: 0;
  }

  .editor[data-editor-layout='slides'] .editor__stanza-edit .editor__stanza-head > .editor__btn--danger {
    grid-column: 1 / -1;
  }

  .editor[data-editor-layout='slides'] .editor__textarea {
    flex: 1 1 140px;
    min-height: 84px;
    max-height: none;
    resize: none;
  }

  .editor[data-editor-layout='slides'] .editor__stage-row {
    grid-area: stage;
    align-self: start;
    min-width: 0;
  }

  .editor[data-editor-layout='slides'] .editor__music-head {
    grid-area: head;
  }

  .editor[data-editor-layout='slides'] .editor__stanza-head {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.4rem;
    align-items: end;
  }

  .editor[data-editor-layout='slides'] .editor__stanza-head > :not(.editor__time-label) {
    grid-column: 1 / -1;
  }

  .editor[data-editor-layout='slides'] .editor__time-label {
    flex-direction: column;
    align-items: stretch;
    gap: 0.15rem;
  }

  .editor[data-editor-layout='slides'] .editor__input--time {
    width: 100%;
    flex: none;
  }

  /* Player embutido num palco ESTREITO (coluna da direita): 6 controles somam ~476px e
     vazavam do card de ~300px. Quebra em 2 linhas: play/tempos/volume em cima, a barra de
     seek na linha de baixo ocupando tudo. Não afeta o flutuante (tem layout próprio). */
  .editor[data-editor-layout='classic'] .editor__player:not(.editor__player--floating),
  .editor[data-editor-layout='slides'] .editor__player:not(.editor__player--floating) {
    flex-wrap: wrap;
    row-gap: 4px;
    column-gap: 8px;
    padding: 6px 8px;
    left: 0.5rem;
    right: 0.5rem;
    bottom: 0.5rem;
  }

  .editor[data-editor-layout='classic'] .editor__player:not(.editor__player--floating) .editor__player-seek,
  .editor[data-editor-layout='slides'] .editor__player:not(.editor__player--floating) .editor__player-seek {
    order: 3;
    flex: 1 1 100%;
    min-width: 0;
  }

  .editor[data-editor-layout='classic'] .editor__player:not(.editor__player--floating) .editor__player-time,
  .editor[data-editor-layout='slides'] .editor__player:not(.editor__player--floating) .editor__player-time {
    min-width: 0;
    font-size: 12px;
  }

  .editor[data-editor-layout='classic'] .editor__player:not(.editor__player--floating) .editor__player-volume-range,
  .editor[data-editor-layout='slides'] .editor__player:not(.editor__player--floating) .editor__player-volume-range {
    width: 48px;
  }

  .editor[data-editor-layout='classic'] .editor__classic-status {
    grid-area: status;
    align-self: start;
    padding: 0.25rem 0.5rem;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--ds-color-on-surface-variant);
    background: color-mix(in srgb, var(--ds-color-surface) 55%, transparent);
    border-bottom: 1px solid var(--ds-color-outline-strong);
  }
}

@media (min-width: 1400px) {
  .editor[data-editor-layout='slides'] .editor__stanzas {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

/* O rodapé do Clássico só existe no template quando classic; fora do grid (<900px) fica em fluxo normal. */
.editor__classic-status {
  font-size: 0.75rem;
  color: var(--ds-color-on-surface-variant);
}

@media (max-width: 900px) {
  .editor__stanza-media {
    flex-direction: column;
    align-items: stretch;
  }
  .editor__stanza-thumb {
    flex: none;
    height: 80px;
  }
}

.editor__bg-label {
  flex-direction: column;
  align-items: stretch;
}

.editor .sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.editor__stanza--demo {
  opacity: 0.85;
  border-style: dashed;
  pointer-events: none;
}

.editor__stanza-edit {
  display: contents;
}

.editor__textarea {
  width: 100%;
  min-height: 72px;
  padding: 0.45rem 0.55rem;
  /* RF-3 (SPEC editor-letras-bg-upload): altura limitada — o card de estrofe
   * não cresce na rolagem (≥20 estrofes continuam compactos e legíveis). */
  resize: none;
  max-height: 108px;
  overflow-y: auto;
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: var(--ds-radius-sm, 8px 0 8px 0);
  background: color-mix(in srgb, var(--ds-color-surface) 55%, transparent);
  color: var(--ds-color-on-surface);
  font-family: inherit;
  font-size: 0.82rem;
  line-height: 1.45;
  resize: vertical;
  transition:
    border-color var(--ds-motion-duration, 200ms) var(--ds-motion-easing, ease),
    box-shadow var(--ds-motion-duration, 200ms) var(--ds-motion-easing, ease);
}

.editor__voice-input {
  width: 100%;
  margin-top: 0.35rem;
  padding: 0.3rem 0.55rem;
  border: 1px dashed var(--ds-color-outline-strong);
  border-radius: var(--ds-radius-sm, 8px 0 8px 0);
  background: color-mix(in srgb, var(--ds-color-surface) 40%, transparent);
  color: var(--ds-color-on-surface);
  font-family: inherit;
  font-size: 0.78rem;
  line-height: 1.35;
}

.editor__voice-input:focus {
  outline: none;
  border-style: solid;
  border-color: var(--ds-color-primary);
}

.editor__textarea:focus {
  outline: none;
  border-color: var(--ds-color-primary);
  box-shadow: 0 0 0 1px
    color-mix(in srgb, var(--ds-color-primary) 45%, transparent);
}

@media (max-width: 1100px) {
  .editor__aside--collections,
  .editor__aside--musics {
    width: 200px;
  }
}

@media (max-width: 768px) {
  .editor__body {
    flex-direction: column;
  }

  .editor__aside,
  .editor__aside--collections,
  .editor__aside--musics {
    width: 100%;
    max-height: 40vh;
  }
}

.editor__music-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.editor__rename {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

/* v3.1: ações da música no cabeçalho (capa/excluir) */
.editor__music-head-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.375rem;
  flex-shrink: 0;
}

/* Botões do cabeçalho todos iguais (Rafael 17/12): mesma altura, sem a margem do
   `.editor__btn--add` (era p/ o botão solto no fim da lista; aqui desalinhava 12px)
   e sem quebrar o rótulo. */
.editor__music-head-actions .editor__btn {
  box-sizing: border-box;
  margin: 0;
  height: var(--ds-editor-head-btn-height, 2.25rem);
  padding-block: 0;
  white-space: nowrap;
  justify-content: center;
}

.editor__music-head-actions .editor__btn--icon {
  width: var(--ds-editor-head-btn-height, 2.25rem);
  padding-inline: 0;
}

/* Atalho como legenda do próprio botão (tooltip), no hover e no foco do
   teclado — substitui a bolinha solta no canto. Remapear: mapa de atalhos. */
.editor__btn[data-shortcut] {
  position: relative;
}

.editor__btn[data-shortcut]:hover::after,
.editor__btn[data-shortcut]:focus-visible::after {
  content: attr(data-shortcut);
  position: absolute;
  top: calc(100% + var(--ds-spacing-1, 4px));
  left: 50%;
  transform: translateX(-50%);
  z-index: 20;
  padding: var(--ds-spacing-1, 4px) var(--ds-spacing-2, 8px);
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: var(--ds-radius-sm, 8px 0 8px 0);
  background: var(--ds-color-surface-card);
  color: var(--ds-color-on-surface);
  font-size: 0.72rem;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  pointer-events: none;
}

.editor__file-input {
  display: none;
}

.editor__rename-input {
  max-width: 14rem;
  padding: 0.25rem 0.5rem;
  font-size: 0.85rem;
  border: 1px solid var(--ds-color-border, rgba(255, 255, 255, 0.2));
  border-radius: 6px;
  background: transparent;
  color: inherit;
}

.editor__rename-save {
  border: 1px solid var(--ds-color-border, rgba(255, 255, 255, 0.2));
  border-radius: 6px;
  background: transparent;
  color: inherit;
  padding: 0.25rem 0.5rem;
  cursor: pointer;
}

.editor__rename-save:disabled {
  opacity: 0.6;
  cursor: default;
}


.editor__audio {
  /* flex-basis 0 colapsa <audio> (replaced element sem largura intrínseca
     nessa cadeia de grid) — fix: sem flex-grow, largura 100% do player */
  flex: 0 0 auto;
  width: 100%;
  height: 36px;
}

.editor__btn--active {
  background: var(--ds-color-primary);
  color: var(--ds-color-on-primary);
  border-color: var(--ds-color-primary);
  font-weight: 600;
}

/* Duração da frase (fim − início), somente leitura */
.editor__duration {
  min-width: 96px;
  padding: 2px 8px;
  border-radius: 6px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  background: color-mix(in srgb, var(--ds-color-primary) 12%, transparent);
  color: var(--ds-color-primary);
}

.editor__btn--end {
  margin-left: 2px;
}

/* Letra opcional na criação de música (textarea abaixo do nome) */
.editor__input--newlyric {
  width: 100%;
  resize: vertical;
  min-height: 72px;
}

/* ── Modal "Colar letra" ─────────────────────────────────────────────── */
.paste-lyric__overlay {
  position: fixed;
  inset: 0;
  z-index: 1100;
  display: grid;
  place-items: center;
  background: rgb(0 0 0 / 50%);
}

.paste-lyric__dialog {
  width: min(640px, 92vw);
  max-height: 88vh;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  border-radius: 12px;
  background: var(--ds-color-surface, #fff);
  color: var(--ds-color-on-surface, inherit);
  box-shadow: 0 18px 50px rgb(0 0 0 / 30%);
}

.paste-lyric__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.paste-lyric__header h3 {
  margin: 0;
  font-size: 17px;
}

.paste-lyric__close {
  border: 0;
  background: none;
  cursor: pointer;
  font-size: 18px;
  color: inherit;
}

.paste-lyric__hint {
  margin: 0;
  font-size: 13px;
  opacity: 0.75;
}

.paste-lyric__hint code {
  font-family: ui-monospace, Menlo, Consolas, monospace;
}

.paste-lyric__textarea {
  width: 100%;
  resize: vertical;
  font: inherit;
  padding: 10px;
  border-radius: 8px;
  border: 1px solid var(--ds-color-outline, #ccc);
  background: transparent;
  color: inherit;
}

.paste-lyric__count {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
}

.paste-lyric__preview {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 13px;
}

.paste-lyric__preview li {
  display: flex;
  gap: 8px;
  align-items: baseline;
}

.paste-lyric__num {
  min-width: 22px;
  text-align: right;
  opacity: 0.5;
  font-variant-numeric: tabular-nums;
}

.paste-lyric__stanza {
  margin-left: auto;
  font-size: 11px;
  opacity: 0.5;
}

.paste-lyric__more {
  opacity: 0.5;
}

.paste-lyric__footer {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

.editor__btn--danger {
  background: color-mix(in srgb, #ef4444 14%, transparent);
  color: #f87171;
  border-color: color-mix(in srgb, #ef4444 35%, transparent);
}
.editor__btn--danger:hover:not(:disabled) {
  background: color-mix(in srgb, #ef4444 24%, transparent);
  border-color: color-mix(in srgb, #ef4444 55%, transparent);
}

.editor__btn--mark {
  background: color-mix(in srgb, var(--ds-color-primary) 13%, transparent);
  color: var(--ds-color-primary-soft);
  border-color: color-mix(in srgb, var(--ds-color-primary) 35%, transparent);
}
.editor__btn--mark:hover:not(:disabled) {
  background: color-mix(in srgb, var(--ds-color-primary) 24%, transparent);
  border-color: color-mix(in srgb, var(--ds-color-primary) 55%, transparent);
}
.editor__btn--mark:disabled {
  opacity: 0.4;
}

.editor__btn--icon {
  padding: 0.35rem 0.5rem;
  line-height: 1;
}

.editor__bg-label input {
  padding: 0.4rem 0.55rem;
  background: color-mix(in srgb, var(--ds-color-surface) 55%, transparent);
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: var(--ds-radius-sm, 8px 0 8px 0);
  color: var(--ds-color-on-surface);
  font-size: 0.8rem;
  transition:
    border-color var(--ds-motion-duration, 200ms) var(--ds-motion-easing, ease),
    box-shadow var(--ds-motion-duration, 200ms) var(--ds-motion-easing, ease);
}

.editor__bg-label input:focus {
  outline: none;
  border-color: var(--ds-color-primary);
  box-shadow: 0 0 0 1px
    color-mix(in srgb, var(--ds-color-primary) 45%, transparent);
}

/* Badge no lugar do campo URL quando o bg é interno (blob:/data:) */
.editor__bg-local {
  flex: 1;
  min-width: 0;
  padding: 0.4rem 0.55rem;
  border: 1px dashed var(--ds-color-outline, rgb(255 255 255 / 0.25));
  border-radius: var(--ds-radius-sm, 8px 0 8px 0);
  background: color-mix(in srgb, var(--ds-color-surface) 55%, transparent);
  color: var(--ds-color-on-surface-variant, rgb(255 255 255 / 0.6));
  font-size: 0.8rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.editor__preview {
  position: relative;
  /* 16:9 como a /media — o slide é vídeo, não estica com o container */
  aspect-ratio: 16 / 9;
  width: 100%;
  border-radius: var(--ds-radius-lg, 16px 0 16px 0);
  border: 1px solid var(--ds-color-outline-strong);
  overflow: hidden;
}

/* Descobribilidade dos atalhos: linha discreta sempre visível, sem roubar
   espaço (1 linha, texto pequeno e opacidade baixa; ícone ti-keyboard). */
.editor__shortcuts-hint {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0.5rem 0 0;
  font-size: 0.72rem;
  opacity: 0.55;
  line-height: 1.35;
  color: inherit;
}

.editor__shortcuts-hint i {
  font-size: 0.85rem;
  flex: none;
}

/* Ajuda → Atalhos: destaque temporário (opacidade total, contorno e fundo por tokens).
   Sem animação: vale igual com prefers-reduced-motion. */
.editor__shortcuts-hint:focus:not(.editor__shortcuts-hint--active) {
  /* foco programático sem destaque (após o prazo): volta a ficar discreta, sem anel do navegador */
  outline: none;
}

.editor__shortcuts-hint--active {
  opacity: 1;
  padding: 0.35rem 0.5rem;
  border-radius: var(--ds-radius-md, 8px);
  outline: 2px solid var(--ds-color-primary);
  outline-offset: 1px;
  background: var(--ds-color-surface-elevated);
  color: var(--ds-color-on-surface, inherit);
}

/* Faixa topo: slide + player embutido em coluna (como /media) */
.editor__hint--compact {
  font-size: 0.8rem;
  opacity: 0.75;
  margin: 0;
  line-height: 1.4;
}

.editor__stage-row {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  min-width: 0;
  /* UX 13/12: a faixa NÃO é mais sticky — a página rola livre e, quando o
     preview sai da vista, o PLAYER vira flutuante (editor__player--floating,
     teleporte para o body). Sticky devorava altura útil do editor. */
}

.editor__stage-left {
  min-width: 0;
}

.editor__preview--empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  background: rgb(255 255 255 / 0.03);
  color: var(--ds-color-on-surface-variant, rgb(255 255 255 / 0.55));
  font-size: 0.8rem;

  > i {
    font-size: 1.65rem;
    opacity: 0.5;
  }
}

.editor__preview--with-player > .editor__audio {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

/* Player próprio (MM:SS.mmm na barra). O <audio> nativo é só o motor oculto. */
.editor__player {
  position: absolute;
  left: 0.75rem;
  right: 0.75rem;
  bottom: 0.75rem;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 10px;
  border-radius: 12px;
  background: rgb(0 0 0 / 62%);
  backdrop-filter: blur(6px);
}

/* UX 13/12 — modo flutuante (teleportado para o body): mini player estilo
   media-chrome: fixo no canto, arrastável, posição persistida; restaurável. */
/* Distribuição do flutuante (13/12 v3, feedback Rafael): CARD em coluna —
   cabeçalho c/ alça + restaurar, palco 16:9 com seek sobreposto e tempos
   em overlay, linha de controles (play redondo + mute + volume). */
.editor__player--floating {
  position: fixed;
  right: 2rem;
  bottom: calc(var(--ds-dock-height, 5.5rem) + 1.25rem);
  left: auto;
  z-index: 111;
  width: min(360px, calc(100vw - 3rem));
  border-radius: 16px;
  padding: 8px 10px 10px;
  box-shadow: 0 10px 32px rgb(0 0 0 / 45%);
  border: 1px solid color-mix(in srgb, #fff 16%, transparent);
  cursor: grab;
  touch-action: none;
  user-select: none;
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
}

/* Cabeçalho do card: alça de arraste + rótulo + restaurar (media-chrome). */
.editor__player__head {
  display: flex;
  align-items: center;
  gap: 6px;
  color: rgb(255 255 255 / 55%);
  font-size: 12px;
  padding: 0 2px;
}

.editor__player__head-label {
  letter-spacing: 0.04em;
  text-transform: uppercase;
  font-weight: 600;
  font-size: 10px;
}

.editor__player__head .editor__player-restore {
  margin-left: auto;
  width: 26px;
  height: 26px;
  font-size: 13px;
  border-radius: 8px;
}

/* MINI-PALCO do flutuante: bg + letra atual minificados (mesma árvore do
   MediaStageRenderer — escala do container, estética da projeção). */
.editor__player__stage {
  position: relative;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border-radius: 10px;
  background: #000;
  flex: none;
}

.editor__player__stage :deep(.media-slide-stage) {
  width: 100%;
  height: 100%;
}

/* Seek sobre a borda inferior do palco (padrão YouTube mini). */
.editor__player__seek--overlay {
  position: absolute;
  bottom: 4px;
  left: 8px;
  width: calc(100% - 16px);
  height: 4px;
  margin: 0;
  z-index: 2;
}

/* Tempos em overlay (canto inferior direito do palco). */
.editor__player__overlay {
  position: absolute;
  bottom: 10px;
  right: 10px;
  z-index: 2;
  display: flex;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 6px;
  background: rgb(0 0 0 / 55%);
  backdrop-filter: blur(4px);
  color: rgb(255 255 255 / 92%);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

/* Linha de controles: play redondo laranja em destaque + mute + volume. */
.editor__player__row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 2px;
}

.editor__player--floating .editor__player-toggle {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: var(--ds-color-primary, #f59e0b);
  color: rgb(20 20 20 / 92%);
  font-size: 20px;
  border: none;
  flex: none;
}

.editor__player--floating .editor__player-mute {
  width: 30px;
  height: 30px;
  font-size: 16px;
  flex: none;
}

.editor__player--floating .editor__player-volume-range {
  flex: 1 1 auto;
  min-width: 0;
}

/* (seek do flutuante é o overlay absoluto sobre o palco — sem regra flex) */

.editor__player--dragging,
.editor__player--dragging * {
  cursor: grabbing;
}

.editor__player--floating .editor__player-seek {
  flex: 1 1 90px;
  min-width: 0;
}

/* Volume (UX 13/12): ícone + slider compactos, no embutido e no flutuante. */
.editor__player-volume {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
  color: rgb(255 255 255 / 0.85);
  font-size: 15px;
}

.editor__player-volume-range {
  width: 64px;
  accent-color: var(--ds-color-primary, #f59e0b);
  cursor: pointer;
}

.editor__player-btn {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: none;
  border: 0;
  border-radius: 50%;
  background: var(--ds-color-primary, #f59e0b);
  color: #111;
  font-size: 16px;
  cursor: pointer;
}

.editor__player-btn:hover {
  filter: brightness(1.1);
}

.editor__player-time {
  flex: none;
  min-width: 92px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: #fff;
}

.editor__player-time--total {
  text-align: right;
  opacity: 0.65;
}

.editor__player-seek {
  flex: 1;
  min-width: 60px;
  height: 6px;
  margin: 0;
  accent-color: var(--ds-color-primary, #f59e0b);
  cursor: pointer;
}

/* MediaStageRenderer preenche o container do preview (estética idêntica à projeção) */
.editor__preview :deep(.media-slide-stage) {
  width: 100%;
  height: 100%;
}

/* Botão expandir/minimizar (canto superior direito da prévia) */
.editor__preview-expand {
  position: absolute;
  top: 0.45rem;
  right: 0.45rem;
  z-index: 3;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 1px solid var(--ds-color-outline-strong, rgb(255 255 255 / 0.35));
  border-radius: 8px;
  background: rgb(0 0 0 / 55%);
  backdrop-filter: blur(6px);
  color: rgb(255 255 255 / 0.85);
  font-size: 15px;
  cursor: pointer;
}

.editor__preview-expand:hover {
  background: rgb(0 0 0 / 75%);
  color: #fff;
}

/* MINIATURA (default): prévia compacta em linha — palco pequeno + player na base.
   O usuário sincroniza frases; a prévia não pode comer a tela. */
.editor__preview--compact {
  aspect-ratio: auto;
  width: 100%;
  height: auto;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.4rem 0.5rem;
  background: rgb(255 255 255 / 0.03);
}

.editor__preview--compact :deep(.media-slide-stage) {
  width: 168px;
  height: auto;
  aspect-ratio: 16 / 9;
  flex: none;
  border-radius: var(--ds-radius-sm, 8px 0 8px 0);
}

/* Na miniatura o player sai de cima do palco e vira linha própria ao lado */
.editor__preview--compact .editor__player {
  position: static;
  flex: 1;
  min-width: 0;
  left: auto;
  right: auto;
  bottom: auto;
  padding: 8px 12px;
}

.editor__preview--compact .editor__preview-expand {
  position: absolute;
}

/* Minimização manual (UX 13/12): painel de prévia se recolhe por completo e
   libera o espaço na view para as frases — o <audio> segue tocando
   (display:none não pausa mídia); só o flutuante permanece. No flutuante
   por SCROLL o painel fica visível (o usuário volta a vê-lo ao subir). */
.editor__preview--hidden {
  display: none;
}

/* Busca de hino oficial */
.editor__cover {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.editor__cover-thumb {
  width: 72px;
  height: 72px;
  flex-shrink: 0;
  border: 1px dashed var(--ds-color-outline, rgb(255 255 255 / 0.25));
  border-radius: var(--ds-radius-md, 10px 0 10px 0);
  background-size: cover;
  background-position: center;
  background-color: rgb(255 255 255 / 0.04);
  color: rgb(255 255 255 / 0.55);
  font-size: 1.4rem;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: border-color 150ms ease, opacity 150ms ease;

  &:hover {
    border-color: var(--ds-color-primary, #2196f3);
    opacity: 0.9;
  }
}

.editor__cover-thumb--empty {
  border-style: dashed;
}

.editor__add-official {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.editor__list--search {
  max-height: 220px;
  overflow-y: auto;
  border: 1px solid var(--ds-color-outline, rgb(255 255 255 / 0.12));
  border-radius: var(--ds-radius-md, 10px 0 10px 0);
  padding: 0.25rem;
}

.editor__list-item--search {
  justify-content: flex-start;
  text-align: left;
  gap: 0.4rem;
  font-size: 0.82rem;
}

.editor__list-item-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.25;
}

.editor__list-item-sub {
  opacity: 0.55;
  font-size: 0.72rem;
}

.editor__list-search-num {
  flex-shrink: 0;
  min-width: 1.6rem;
  text-align: right;
  opacity: 0.55;
  font-variant-numeric: tabular-nums;
  font-size: 0.75rem;
}

.editor__official-badge {
  flex-shrink: 0;
  margin-right: 0.3rem;
  color: var(--ds-color-primary, #2196f3);
  opacity: 0.85;
}

/* Badge "Rascunho" (SPEC t_deed74b5) — trabalho em andamento, só local. */
.editor__draft-badge {
  flex-shrink: 0;
  margin-left: 0.35rem;
  padding: 0.05rem 0.35rem;
  border: 1px solid var(--ds-color-border, rgba(255, 255, 255, 0.2));
  border-radius: 999px;
  font-size: 0.62rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  opacity: 0.8;
}

/* Botão Publicar (SPEC t_deed74b5) — draft → published. */
.editor__btn--publish {
  border-color: var(--ds-color-primary, #2196f3);
  color: var(--ds-color-primary, #2196f3);
}
</style>

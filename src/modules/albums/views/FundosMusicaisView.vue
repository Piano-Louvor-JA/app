<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { getDesktopBridge } from '@shared/services/desktop-bridge'
import { appConfirm } from '@shared/composables/useAppConfirm'
import { useMinimizablePage } from '@shared/composables/useMinimizablePage'
import { resolveMediaUrl } from '@shared/services/workspace-api'
import PageBackStack from '@shared/components/PageBackStack.vue'
import { useDragReorder } from '@modules/youtube/composables/useDragReorder'
import { FUNDOS_MUSICAIS_DEFAULTS } from '../services/fundos-musicais-manifest'
import {
  defaultLabelFromFileName,
  loadFundosLabels,
  resolveFundoLabel,
  saveFundoLabel,
  type FundosMusicaisLabels,
} from '../services/fundos-musicais-labels'

type ListedFile = { fileName: string; bytes: number; modifiedAt: number }

const router = useRouter()
const loading = ref(false)
const busyId = ref<string | null>(null)
const youtubeUrl = ref('')
const message = ref('')
const systemFiles = ref<ListedFile[]>([])
const userFiles = ref<ListedFile[]>([])
const labels = ref<FundosMusicaisLabels>({})
const durations = ref<Record<string, number>>({})
const renamingKey = ref<string | null>(null)
const renameDraft = ref('')
const ORDER_RECORD = 'fundos-musicais-order'
const systemOrder = ref<string[]>(FUNDOS_MUSICAIS_DEFAULTS.map((item) => item.fileName))
const userOrder = ref<string[]>([])

type FundosSnapshot = { youtubeUrl: string }

const { minimize, prepare, takeRestoredState } = useMinimizablePage<FundosSnapshot>({
  describe: () => ({
    title: 'Fundos Musicais',
    icon: 'ti-music',
    summary: 'Defaults e fundos do usuário',
  }),
  capture: () => ({ youtubeUrl: youtubeUrl.value }),
  fallbackRoute: { name: 'albums' },
})

const systemSet = computed(() => new Set(systemFiles.value.map((f) => f.fileName)))
const pendingDefaults = computed(() =>
  FUNDOS_MUSICAIS_DEFAULTS.filter((item) => !systemSet.value.has(item.fileName)),
)
const youtubeDownloading = computed(() => busyId.value === 'import-youtube')

type FundoScope = 'system' | 'user'
type PreviewEntry = { scope: FundoScope; fileName: string }

const playingKey = ref<string | null>(null)
const playing = ref(false)
const playlistScope = ref<FundoScope | null>(null)
const playlistShuffled = ref(false)
const loopKey = ref<string | null>(null)
const currentTime = ref(0)
const duration = ref(0)
const volume = ref(0.85)
const muted = ref(false)
const seeking = ref(false)
let previewAudio: HTMLAudioElement | null = null
let playlist: PreviewEntry[] = []
let playlistIndex = -1

function previewKey(scope: FundoScope, fileName: string): string {
  return `${scope}:${fileName}`
}

function relativePathFor(scope: FundoScope, fileName: string): string {
  return scope === 'system'
    ? `modulos/fundos-musicais/${fileName}`
    : `modulos/fundos-musicais/usuario/${fileName}`
}

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

function durationOf(scope: FundoScope, fileName: string): number | null {
  const value = durations.value[previewKey(scope, fileName)]
  return Number.isFinite(value) && value! > 0 ? value! : null
}

function probeDuration(scope: FundoScope, fileName: string): Promise<void> {
  const key = previewKey(scope, fileName)
  if (durations.value[key] && durations.value[key]! > 0) return Promise.resolve()
  return new Promise((resolve) => {
    const audio = new Audio()
    audio.preload = 'metadata'
    const finish = () => {
      audio.removeAttribute('src')
      audio.load()
      resolve()
    }
    audio.addEventListener(
      'loadedmetadata',
      () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          durations.value = { ...durations.value, [key]: audio.duration }
        }
        finish()
      },
      { once: true },
    )
    audio.addEventListener('error', finish, { once: true })
    audio.src = resolveMediaUrl(relativePathFor(scope, fileName))
  })
}

async function refreshDurations() {
  const jobs: Promise<void>[] = []
  for (const file of systemFiles.value) {
    jobs.push(probeDuration('system', file.fileName))
  }
  for (const file of userFiles.value) {
    jobs.push(probeDuration('user', file.fileName))
  }
  await Promise.all(jobs)
}

function clearAudioElement() {
  if (previewAudio) {
    previewAudio.pause()
    previewAudio.src = ''
    previewAudio = null
  }
}

function resetTransport() {
  currentTime.value = 0
  duration.value = 0
  seeking.value = false
}

function stopPreview() {
  playlist = []
  playlistIndex = -1
  playlistScope.value = null
  playlistShuffled.value = false
  clearAudioElement()
  playingKey.value = null
  playing.value = false
  resetTransport()
}

function shuffleEntries<T>(items: T[]): T[] {
  const next = [...items]
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = next[i]!
    next[i] = next[j]!
    next[j] = tmp
  }
  return next
}

function toggleLoop(scope: FundoScope, fileName: string) {
  const key = previewKey(scope, fileName)
  loopKey.value = loopKey.value === key ? null : key
}

function isLooping(scope: FundoScope, fileName: string): boolean {
  return loopKey.value === previewKey(scope, fileName)
}

function applyVolumeToAudio() {
  if (!previewAudio) return
  previewAudio.volume = muted.value ? 0 : volume.value
}

function attachTransportListeners(audio: HTMLAudioElement, key: string) {
  applyVolumeToAudio()
  audio.addEventListener('timeupdate', () => {
    if (playingKey.value !== key || seeking.value) return
    currentTime.value = audio.currentTime || 0
  })
  const syncDuration = () => {
    if (playingKey.value !== key) return
    duration.value = Number.isFinite(audio.duration) ? audio.duration : 0
  }
  audio.addEventListener('loadedmetadata', syncDuration)
  audio.addEventListener('durationchange', syncDuration)
}

async function playEntry(entry: PreviewEntry, advanceOnEnd: boolean) {
  const key = previewKey(entry.scope, entry.fileName)
  clearAudioElement()
  resetTransport()
  const audio = new Audio(resolveMediaUrl(relativePathFor(entry.scope, entry.fileName)))
  audio.preload = 'auto'
  attachTransportListeners(audio, key)
  audio.addEventListener('ended', () => {
    if (playingKey.value !== key) return
    if (loopKey.value === key) {
      audio.currentTime = 0
      currentTime.value = 0
      void audio.play().then(() => {
        playing.value = true
      }).catch(() => {
        message.value = 'Não foi possível repetir este fundo.'
        stopPreview()
      })
      return
    }
    if (advanceOnEnd) {
      void playNextInPlaylist()
      return
    }
    playing.value = false
    playingKey.value = null
    previewAudio = null
    resetTransport()
  })
  audio.addEventListener('error', () => {
    if (playingKey.value !== key) return
    if (advanceOnEnd) {
      void playNextInPlaylist()
      return
    }
    message.value = 'Não foi possível tocar este fundo.'
    stopPreview()
  })
  previewAudio = audio
  playingKey.value = key
  try {
    await audio.play()
    playing.value = true
  } catch {
    if (advanceOnEnd) {
      void playNextInPlaylist()
      return
    }
    message.value = 'Não foi possível tocar este fundo.'
    stopPreview()
  }
}

async function playNextInPlaylist() {
  playlistIndex += 1
  const next = playlist[playlistIndex]
  if (!next) {
    stopPreview()
    return
  }
  await playEntry(next, true)
}

async function togglePlayerPause() {
  if (!previewAudio || !playingKey.value) return
  if (playing.value) {
    previewAudio.pause()
    playing.value = false
    return
  }
  try {
    await previewAudio.play()
    playing.value = true
  } catch {
    message.value = 'Não foi possível retomar a reprodução.'
  }
}

async function togglePreview(scope: FundoScope, fileName: string) {
  const key = previewKey(scope, fileName)
  if (playingKey.value === key && previewAudio) {
    await togglePlayerPause()
    return
  }

  playlist = []
  playlistIndex = -1
  playlistScope.value = null
  await playEntry({ scope, fileName }, false)
}

function onSeekInput(event: Event) {
  if (!previewAudio) return
  seeking.value = true
  const value = Number((event.target as HTMLInputElement).value)
  if (!Number.isFinite(value)) return
  currentTime.value = value
}

function onSeekCommit(event: Event) {
  if (!previewAudio) return
  const value = Number((event.target as HTMLInputElement).value)
  if (!Number.isFinite(value)) {
    seeking.value = false
    return
  }
  previewAudio.currentTime = value
  currentTime.value = value
  seeking.value = false
}

function onVolumeInput(event: Event) {
  const raw = Number((event.target as HTMLInputElement).value)
  if (!Number.isFinite(raw)) return
  const next = Math.min(1, Math.max(0, raw / 100))
  volume.value = next
  if (next > 0) muted.value = false
  applyVolumeToAudio()
}

function toggleMute() {
  muted.value = !muted.value
  applyVolumeToAudio()
}

function labelOf(fileName: string): string {
  return resolveFundoLabel(fileName, labels.value)
}

const playerVisible = computed(() => Boolean(playingKey.value))
const playingTitle = computed(() => {
  if (!playingKey.value) return ''
  const fileName = playingKey.value.slice(playingKey.value.indexOf(':') + 1)
  return labelOf(fileName)
})
const volumePercent = computed(() => Math.round(volume.value * 100))
const progressMax = computed(() => (duration.value > 0 ? duration.value : 0))

function applyOrder(ids: string[], order: string[]): string[] {
  const set = new Set(ids)
  const ordered = order.filter((id) => set.has(id))
  const rest = ids.filter((id) => !ordered.includes(id))
  return [...ordered, ...rest]
}

function moveId(order: string[], fromId: string, toId: string): string[] {
  const next = [...order]
  const from = next.indexOf(fromId)
  const to = next.indexOf(toId)
  if (from < 0 || to < 0 || from === to) return order
  next.splice(from, 1)
  next.splice(to, 0, fromId)
  return next
}

const orderedSystemDefaults = computed(() => {
  const byFile = new Map(FUNDOS_MUSICAIS_DEFAULTS.map((item) => [item.fileName, item]))
  const ids = applyOrder(
    FUNDOS_MUSICAIS_DEFAULTS.map((item) => item.fileName),
    systemOrder.value,
  )
  return ids.map((id) => byFile.get(id)).filter((item): item is NonNullable<typeof item> => Boolean(item))
})

const orderedUserFiles = computed(() => {
  const byFile = new Map(userFiles.value.map((file) => [file.fileName, file]))
  const ids = applyOrder(
    userFiles.value.map((file) => file.fileName),
    userOrder.value,
  )
  return ids.map((id) => byFile.get(id)).filter((file): file is ListedFile => Boolean(file))
})

async function persistOrder() {
  const bridge = getDesktopBridge()
  await bridge?.workspace?.saveRecord(ORDER_RECORD, {
    systemOrder: systemOrder.value,
    userOrder: userOrder.value,
  })
}

async function loadOrderPrefs() {
  const bridge = getDesktopBridge()
  const data = await bridge?.workspace?.getRecord<{ systemOrder?: string[]; userOrder?: string[] }>(ORDER_RECORD)
  if (Array.isArray(data?.systemOrder)) {
    systemOrder.value = data.systemOrder.filter((id): id is string => typeof id === 'string')
  }
  if (Array.isArray(data?.userOrder)) {
    userOrder.value = data.userOrder.filter((id): id is string => typeof id === 'string')
  }
}

const systemDrag = useDragReorder('fundos-system', (fromId, toId) => {
  systemOrder.value = moveId(
    applyOrder(
      FUNDOS_MUSICAIS_DEFAULTS.map((item) => item.fileName),
      systemOrder.value,
    ),
    fromId,
    toId,
  )
  void persistOrder()
})

const userDrag = useDragReorder('fundos-user', (fromId, toId) => {
  userOrder.value = moveId(
    applyOrder(
      userFiles.value.map((file) => file.fileName),
      userOrder.value,
    ),
    fromId,
    toId,
  )
  void persistOrder()
})

async function playAll(scope: FundoScope, shuffled = false) {
  let entries: PreviewEntry[] =
    scope === 'system'
      ? orderedSystemDefaults.value
          .filter((item) => systemSet.value.has(item.fileName))
          .map((item) => ({ scope, fileName: item.fileName }))
      : orderedUserFiles.value.map((file) => ({ scope, fileName: file.fileName }))

  if (entries.length === 0) {
    message.value =
      scope === 'system'
        ? 'Baixe ao menos um fundo padrão para tocar todos.'
        : 'Adicione um fundo do usuário para tocar todos.'
    return
  }

  if (shuffled) entries = shuffleEntries(entries)

  playlist = entries
  playlistIndex = 0
  playlistScope.value = scope
  playlistShuffled.value = shuffled
  message.value = shuffled
    ? `Tocando aleatório (${entries.length})`
    : `Tocando todos (${entries.length})`
  await playEntry(entries[0]!, true)
}

function isPreviewPlaying(scope: FundoScope, fileName: string): boolean {
  return playing.value && playingKey.value === previewKey(scope, fileName)
}

const systemPlayableCount = computed(
  () => FUNDOS_MUSICAIS_DEFAULTS.filter((item) => systemSet.value.has(item.fileName)).length,
)
const hasActivePlaylist = computed(() => Boolean(playingKey.value && playlistScope.value))
const isPlayingAllSystem = computed(
  () => hasActivePlaylist.value && playlistScope.value === 'system' && !playlistShuffled.value,
)
const isPlayingAllUser = computed(
  () => hasActivePlaylist.value && playlistScope.value === 'user' && !playlistShuffled.value,
)
const isPlayingShuffleSystem = computed(
  () => hasActivePlaylist.value && playlistScope.value === 'system' && playlistShuffled.value,
)
const isPlayingShuffleUser = computed(
  () => hasActivePlaylist.value && playlistScope.value === 'user' && playlistShuffled.value,
)

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0 B'
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / (1024 * 1024)).toFixed(1)} MB`
}

function apiOrWarn() {
  const api = getDesktopBridge()?.fundosMusicais
  if (
    !api?.list ||
    !api.downloadSystem ||
    !api.importUserFile ||
    !api.importUserYoutube ||
    !api.deleteUser ||
    !api.deleteSystem
  ) {
    message.value = 'Reinicie o app desktop para ativar os Fundos Musicais (preload desatualizado).'
    return null
  }
  return api
}

async function ensureLabel(fileName: string, preferred?: string | null) {
  if (!fileName || labels.value[fileName]?.trim()) return
  const seed = preferred?.trim() || defaultLabelFromFileName(fileName)
  labels.value = await saveFundoLabel(fileName, seed)
}

async function reload() {
  const api = apiOrWarn()
  if (!api) return
  loading.value = true
  try {
    labels.value = await loadFundosLabels()
    await loadOrderPrefs()
    const result = await api.list()
    if (result?.ok) {
      systemFiles.value = result.systemFiles ?? []
      userFiles.value = result.userFiles ?? []
    }
    systemOrder.value = applyOrder(
      FUNDOS_MUSICAIS_DEFAULTS.map((item) => item.fileName),
      systemOrder.value,
    )
    userOrder.value = applyOrder(
      userFiles.value.map((file) => file.fileName),
      userOrder.value,
    )
    void refreshDurations()
  } finally {
    loading.value = false
  }
}

async function downloadOne(fileName: string, remotePath: string, title?: string) {
  const api = apiOrWarn()
  if (!api) return
  busyId.value = fileName
  message.value = ''
  try {
    const result = await api.downloadSystem(remotePath, fileName)
    if (result?.ok) await ensureLabel(fileName, title)
    message.value = result?.ok
      ? (result.skipped ? `Já existia: ${labelOf(fileName)}` : `Baixado: ${title || labelOf(fileName)}`)
      : `Falha ao baixar ${title || fileName}${result?.reason ? ` (${result.reason})` : ''}`
    await reload()
  } finally {
    busyId.value = null
  }
}

async function downloadAll() {
  const api = apiOrWarn()
  if (!api) return
  busyId.value = 'all'
  message.value = ''
  try {
    for (const item of pendingDefaults.value) {
      const result = await api.downloadSystem(item.remotePath, item.fileName)
      if (!result?.ok) {
        message.value = `Falhou em: ${item.title}${result?.reason ? ` (${result.reason})` : ''}`
        break
      }
      await ensureLabel(item.fileName, item.title)
    }
    if (!message.value) message.value = 'Download concluído.'
    await reload()
  } finally {
    busyId.value = null
  }
}

async function importUserFile() {
  const api = apiOrWarn()
  if (!api) return
  busyId.value = 'import-file'
  message.value = ''
  try {
    const result = await api.importUserFile()
    if (!result?.ok) {
      if (result?.reason === 'cancelled') return
      message.value = `Falha ao importar arquivo${result?.reason ? ` (${result.reason})` : ''}.`
      return
    }
    if (result.fileName) await ensureLabel(result.fileName, result.title || defaultLabelFromFileName(result.fileName))
    message.value = result.fileName
      ? `Importado: ${resolveFundoLabel(result.fileName, labels.value)}`
      : 'Arquivo importado.'
    await reload()
  } finally {
    busyId.value = null
  }
}

async function importYoutube() {
  const api = apiOrWarn()
  if (!api) return
  const value = youtubeUrl.value.trim()
  if (!value) {
    message.value = 'Cole uma URL do YouTube.'
    return
  }
  busyId.value = 'import-youtube'
  message.value = 'Baixando do YouTube (mesmo fluxo do módulo YouTube)...'
  try {
    const result = await api.importUserYoutube(value)
    if (!result?.ok) {
      const detail = result?.details ? `: ${result.details}` : ''
      message.value = `Falha ao importar YouTube (${result?.reason ?? 'erro'})${detail}`
      return
    }
    if (result.fileName) await ensureLabel(result.fileName, result.title || defaultLabelFromFileName(result.fileName))
    youtubeUrl.value = ''
    message.value = result.fileName
      ? `Adicionado aos fundos do usuário: ${resolveFundoLabel(result.fileName, labels.value)}`
      : 'Adicionado aos fundos do usuário.'
    await reload()
  } finally {
    busyId.value = null
  }
}

async function startRename(fileName: string) {
  renamingKey.value = fileName
  renameDraft.value = labelOf(fileName)
  await nextTick()
  const el = document.querySelector<HTMLInputElement>('.fundos-view__rename input')
  el?.focus()
  el?.select()
}

async function commitRename() {
  const key = renamingKey.value
  if (!key) return
  const next = renameDraft.value.trim()
  if (!next) {
    renamingKey.value = null
    return
  }
  labels.value = await saveFundoLabel(key, next)
  renamingKey.value = null
  message.value = `Nome atualizado: ${next}`
}

function cancelRename() {
  renamingKey.value = null
}

async function deleteUserFile(fileName: string) {
  const api = apiOrWarn()
  if (!api) return
  const name = labelOf(fileName)
  const confirmed = await appConfirm({
    title: 'Excluir fundo',
    message: `Deseja excluir “${name}”? O arquivo será removido dos fundos do usuário.`,
    confirmLabel: 'Excluir',
    cancelLabel: 'Cancelar',
    danger: true,
  })
  if (!confirmed) return
  busyId.value = `delete-${fileName}`
  message.value = ''
  try {
    const result = await api.deleteUser(fileName)
    if (!result?.ok) {
      message.value = `Falha ao excluir${result?.reason ? ` (${result.reason})` : ''}.`
      return
    }
    if (playingKey.value === previewKey('user', fileName)) stopPreview()
    labels.value = await saveFundoLabel(fileName, '')
    message.value = `Excluído: ${name}`
    await reload()
  } finally {
    busyId.value = null
  }
}

async function deleteSystemLocal(fileName: string) {
  const api = apiOrWarn()
  if (!api) return
  const name = labelOf(fileName)
  const confirmed = await appConfirm({
    title: 'Remover download local',
    message: `Deseja remover “${name}” deste computador? O arquivo remoto na API não será apagado.`,
    confirmLabel: 'Remover local',
    cancelLabel: 'Cancelar',
    danger: true,
  })
  if (!confirmed) return
  busyId.value = `delete-system-${fileName}`
  message.value = ''
  try {
    const result = await api.deleteSystem(fileName)
    if (!result?.ok) {
      message.value = `Falha ao remover local${result?.reason ? ` (${result.reason})` : ''}.`
      return
    }
    if (playingKey.value === previewKey('system', fileName)) stopPreview()
    message.value = `Removido localmente: ${name}`
    await reload()
  } finally {
    busyId.value = null
  }
}

const restored = takeRestoredState()
if (restored?.youtubeUrl) youtubeUrl.value = restored.youtubeUrl

onMounted(() => {
  void reload()
})

onUnmounted(() => {
  stopPreview()
})
</script>

<template>
  <section class="fundos-view">
    <header class="fundos-view__header">
      <PageBackStack @minimize="minimize" @prepare="prepare">
        <button type="button" class="fundos-view__back" @click="router.push({ name: 'albums' })">
          <i class="ti ti-arrow-left" aria-hidden="true" />
        </button>
      </PageBackStack>
      <div>
        <h1 class="fundos-view__title">Fundos Musicais</h1>
        <p class="fundos-view__subtitle">Defaults do sistema e fundos personalizados do usuário.</p>
      </div>
    </header>

    <p v-if="message" class="fundos-view__message">{{ message }}</p>
    <p v-if="loading" class="fundos-view__loading">Atualizando lista...</p>

    <div v-if="playerVisible" class="fundos-view__player" role="region" aria-label="Controles do fundo musical">
      <div class="fundos-view__player-main">
        <strong class="fundos-view__player-title">{{ playingTitle }}</strong>
        <div class="fundos-view__player-transport">
          <button
            type="button"
            class="fundos-view__icon-btn"
            :class="{ 'fundos-view__icon-btn--active': playing }"
            :title="playing ? 'Pausar' : 'Tocar'"
            :aria-label="playing ? 'Pausar' : 'Tocar'"
            @click="togglePlayerPause"
          >
            <i class="ti" :class="playing ? 'ti-player-pause' : 'ti-player-play'" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="fundos-view__icon-btn"
            title="Parar"
            aria-label="Parar"
            @click="stopPreview"
          >
            <i class="ti ti-player-stop" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="fundos-view__icon-btn"
            :title="muted || volume === 0 ? 'Ativar som' : 'Mudo'"
            :aria-label="muted || volume === 0 ? 'Ativar som' : 'Mudo'"
            @click="toggleMute"
          >
            <i
              class="ti"
              :class="muted || volume === 0 ? 'ti-volume-off' : 'ti-volume'"
              aria-hidden="true"
            />
          </button>
          <label class="fundos-view__volume">
            <span class="fundos-view__sr-only">Volume</span>
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              :value="volumePercent"
              :aria-valuetext="`${volumePercent}%`"
              @input="onVolumeInput"
            >
          </label>
        </div>
      </div>
      <div class="fundos-view__progress">
        <span class="fundos-view__time">{{ formatClock(currentTime) }}</span>
        <input
          type="range"
          class="fundos-view__seek"
          min="0"
          :max="progressMax || 0"
          step="0.1"
          :value="currentTime"
          :disabled="progressMax <= 0"
          :aria-valuetext="`${formatClock(currentTime)} de ${formatClock(duration)}`"
          @input="onSeekInput"
          @change="onSeekCommit"
        >
        <span class="fundos-view__time">{{ formatClock(duration) }}</span>
      </div>
    </div>

    <div class="fundos-view__grid">
      <article class="fundos-view__card">
        <div class="fundos-view__card-head">
          <h2 class="fundos-view__card-title">
            <span class="fundos-view__card-title-icon" aria-hidden="true">
              <i class="ti ti-building-broadcast-tower" />
            </span>
            <span class="fundos-view__card-title-text">
              <span class="fundos-view__card-title-main">Fundos padrões</span>
              <span class="fundos-view__card-title-tag">sistema</span>
            </span>
          </h2>
          <div class="fundos-view__card-actions">
            <button
              type="button"
              class="fundos-view__btn"
              :disabled="busyId !== null || pendingDefaults.length === 0"
              @click="downloadAll"
            >
              <i class="ti ti-cloud-download" aria-hidden="true" />
              Baixar todos os defaults
            </button>
            <button
              type="button"
              class="fundos-view__btn"
              :class="{ 'fundos-view__btn--mode-on': isPlayingAllSystem }"
              :disabled="busyId !== null || systemPlayableCount === 0"
              :aria-pressed="isPlayingAllSystem"
              @click="playAll('system', false)"
            >
              <i class="ti ti-player-play" aria-hidden="true" />
              Tocar todos
            </button>
            <button
              type="button"
              class="fundos-view__btn"
              :class="{ 'fundos-view__btn--mode-on': isPlayingShuffleSystem }"
              :disabled="busyId !== null || systemPlayableCount === 0"
              title="Tocar em ordem aleatória"
              :aria-pressed="isPlayingShuffleSystem"
              @click="playAll('system', true)"
            >
              <i class="ti ti-arrows-shuffle" aria-hidden="true" />
              Aleatório
            </button>
          </div>
        </div>
        <ul class="fundos-view__list">
          <li
            v-for="(item, index) in orderedSystemDefaults"
            :key="item.id"
            class="fundos-view__row"
            :class="systemDrag.classes(item.fileName)"
            tabindex="0"
            v-bind="systemDrag.bind(
              item.fileName,
              orderedSystemDefaults[index - 1]?.fileName,
              orderedSystemDefaults[index + 1]?.fileName,
              index,
            )"
          >
            <span class="fundos-view__grip" title="Arrastar para reordenar" aria-hidden="true">
              <i class="ti ti-grip-vertical" />
            </span>
            <div class="fundos-view__meta">
              <strong>{{ labelOf(item.fileName) }}</strong>
              <small v-if="systemSet.has(item.fileName) && durationOf('system', item.fileName)">
                {{ formatClock(durationOf('system', item.fileName)!) }}
              </small>
            </div>
            <div class="fundos-view__row-actions">
              <template v-if="systemSet.has(item.fileName)">
                <button
                  type="button"
                  class="fundos-view__icon-btn"
                  :class="{ 'fundos-view__icon-btn--active': isLooping('system', item.fileName) }"
                  :disabled="busyId !== null"
                  :title="isLooping('system', item.fileName) ? 'Desligar repetição' : 'Repetir'"
                  :aria-label="isLooping('system', item.fileName) ? 'Desligar repetição' : 'Repetir'"
                  :aria-pressed="isLooping('system', item.fileName)"
                  @click.stop="toggleLoop('system', item.fileName)"
                >
                  <i class="ti ti-repeat" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  class="fundos-view__icon-btn"
                  :class="{ 'fundos-view__icon-btn--active': isPreviewPlaying('system', item.fileName) }"
                  :disabled="busyId !== null"
                  :title="isPreviewPlaying('system', item.fileName) ? 'Pausar' : 'Tocar'"
                  :aria-label="isPreviewPlaying('system', item.fileName) ? 'Pausar' : 'Tocar'"
                  @click="togglePreview('system', item.fileName)"
                >
                  <i
                    class="ti"
                    :class="isPreviewPlaying('system', item.fileName) ? 'ti-player-pause' : 'ti-player-play'"
                    aria-hidden="true"
                  />
                </button>
                <button
                  type="button"
                  class="fundos-view__icon-btn"
                  title="Parar"
                  aria-label="Parar"
                  :disabled="busyId !== null || playingKey !== previewKey('system', item.fileName)"
                  @click="stopPreview"
                >
                  <i class="ti ti-player-stop" aria-hidden="true" />
                </button>
                <span
                  class="fundos-view__ready"
                  title="Baixado neste computador"
                  aria-label="Baixado neste computador"
                >
                  <i class="ti ti-check" aria-hidden="true" />
                </span>
                <button
                  type="button"
                  class="fundos-view__icon-btn fundos-view__icon-btn--danger"
                  title="Remover download local"
                  aria-label="Remover download local"
                  :disabled="busyId !== null"
                  @click="deleteSystemLocal(item.fileName)"
                >
                  <i class="ti ti-trash" aria-hidden="true" />
                </button>
              </template>
              <button
                v-else
                type="button"
                class="fundos-view__mini-btn"
                :disabled="busyId !== null"
                title="Baixar"
                @click="downloadOne(item.fileName, item.remotePath, item.title)"
              >
                <i class="ti ti-cloud-download" aria-hidden="true" />
                Baixar
              </button>
            </div>
          </li>
        </ul>
      </article>

      <article class="fundos-view__card">
        <div class="fundos-view__card-head">
          <h2 class="fundos-view__card-title">
            <span class="fundos-view__card-title-icon" aria-hidden="true">
              <i class="ti ti-user-heart" />
            </span>
            <span class="fundos-view__card-title-text">
              <span class="fundos-view__card-title-main">Fundos do usuário</span>
              <span class="fundos-view__card-title-tag">personalizados</span>
            </span>
          </h2>
          <div class="fundos-view__card-actions">
            <button
              type="button"
              class="fundos-view__btn"
              :class="{ 'fundos-view__btn--mode-on': isPlayingAllUser }"
              :disabled="busyId !== null || userFiles.length === 0"
              :aria-pressed="isPlayingAllUser"
              @click="playAll('user', false)"
            >
              <i class="ti ti-player-play" aria-hidden="true" />
              Tocar todos
            </button>
            <button
              type="button"
              class="fundos-view__btn"
              :class="{ 'fundos-view__btn--mode-on': isPlayingShuffleUser }"
              :disabled="busyId !== null || userFiles.length === 0"
              title="Tocar em ordem aleatória"
              :aria-pressed="isPlayingShuffleUser"
              @click="playAll('user', true)"
            >
              <i class="ti ti-arrows-shuffle" aria-hidden="true" />
              Aleatório
            </button>
          </div>
        </div>
        <div class="fundos-view__user-actions">
          <button type="button" class="fundos-view__btn" :disabled="busyId !== null" @click="importUserFile">
            <i class="ti ti-file-import" aria-hidden="true" />
            Adicionar arquivo do computador
          </button>
          <div class="fundos-view__youtube">
            <input
              v-model="youtubeUrl"
              type="url"
              placeholder="https://www.youtube.com/watch?v=..."
              :disabled="busyId !== null"
            >
            <button type="button" class="fundos-view__btn" :disabled="busyId !== null" @click="importYoutube">
              <i class="ti ti-brand-youtube" aria-hidden="true" />
              {{ youtubeDownloading ? 'Baixando...' : 'Adicionar do YouTube' }}
            </button>
          </div>
          <div
            v-if="youtubeDownloading"
            class="fundos-view__preload"
            role="status"
            aria-live="polite"
            aria-busy="true"
          >
            <div
              class="fundos-view__preload-bar"
              role="progressbar"
              aria-valuetext="Baixando do YouTube"
            >
              <span class="fundos-view__preload-fill" />
            </div>
            <p class="fundos-view__preload-label">Baixando e convertendo do YouTube...</p>
          </div>
        </div>
        <ul class="fundos-view__list">
          <li
            v-for="(file, index) in orderedUserFiles"
            :key="file.fileName"
            class="fundos-view__row"
            :class="userDrag.classes(file.fileName)"
            tabindex="0"
            v-bind="userDrag.bind(
              file.fileName,
              orderedUserFiles[index - 1]?.fileName,
              orderedUserFiles[index + 1]?.fileName,
              index,
            )"
          >
            <span class="fundos-view__grip" title="Arrastar para reordenar" aria-hidden="true">
              <i class="ti ti-grip-vertical" />
            </span>
            <div class="fundos-view__meta">
              <form v-if="renamingKey === file.fileName" class="fundos-view__rename" @submit.prevent="commitRename">
                <input
                  v-model="renameDraft"
                  maxlength="120"
                  aria-label="Nome do fundo"
                  @keydown.esc.stop="cancelRename"
                >
                <button type="submit" class="fundos-view__mini-btn">Salvar</button>
                <button type="button" class="fundos-view__mini-btn" @click="cancelRename">Cancelar</button>
              </form>
              <template v-else>
                <strong>{{ labelOf(file.fileName) }}</strong>
                <small>{{ formatBytes(file.bytes) }}</small>
              </template>
            </div>
            <div v-if="renamingKey !== file.fileName" class="fundos-view__row-actions">
              <button
                type="button"
                class="fundos-view__icon-btn"
                :class="{ 'fundos-view__icon-btn--active': isLooping('user', file.fileName) }"
                :disabled="busyId !== null"
                :title="isLooping('user', file.fileName) ? 'Desligar repetição' : 'Repetir'"
                :aria-label="isLooping('user', file.fileName) ? 'Desligar repetição' : 'Repetir'"
                :aria-pressed="isLooping('user', file.fileName)"
                @click.stop="toggleLoop('user', file.fileName)"
              >
                <i class="ti ti-repeat" aria-hidden="true" />
              </button>
              <button
                type="button"
                class="fundos-view__icon-btn"
                :class="{ 'fundos-view__icon-btn--active': isPreviewPlaying('user', file.fileName) }"
                :disabled="busyId !== null"
                :title="isPreviewPlaying('user', file.fileName) ? 'Pausar' : 'Tocar'"
                :aria-label="isPreviewPlaying('user', file.fileName) ? 'Pausar' : 'Tocar'"
                @click="togglePreview('user', file.fileName)"
              >
                <i
                  class="ti"
                  :class="isPreviewPlaying('user', file.fileName) ? 'ti-player-pause' : 'ti-player-play'"
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                class="fundos-view__icon-btn"
                title="Parar"
                aria-label="Parar"
                :disabled="busyId !== null || playingKey !== previewKey('user', file.fileName)"
                @click="stopPreview"
              >
                <i class="ti ti-player-stop" aria-hidden="true" />
              </button>
              <button
                type="button"
                class="fundos-view__icon-btn"
                title="Renomear"
                aria-label="Renomear"
                :disabled="busyId !== null"
                @click="startRename(file.fileName)"
              >
                <i class="ti ti-pencil" aria-hidden="true" />
              </button>
              <button
                type="button"
                class="fundos-view__icon-btn fundos-view__icon-btn--danger"
                title="Excluir"
                aria-label="Excluir"
                :disabled="busyId !== null"
                @click="deleteUserFile(file.fileName)"
              >
                <i class="ti ti-trash" aria-hidden="true" />
              </button>
            </div>
          </li>
          <li v-if="userFiles.length === 0">
            <small>Nenhum fundo personalizado ainda.</small>
          </li>
        </ul>
      </article>
    </div>
  </section>
</template>

<style scoped>
.fundos-view {
  box-sizing: border-box;
  height: 100%;
  min-height: 0;
  padding: 0.75rem var(--ds-spacing-page, 2rem) 1rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  overflow: hidden;
}

.fundos-view__header {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.fundos-view__title {
  margin: 0;
  font-size: 1.45rem;
  font-weight: 700;
  color: var(--ds-color-on-surface, #e8e4df);
}

.fundos-view__subtitle {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--ds-color-primary);
}

.fundos-view__card-head {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  flex-wrap: wrap;
  margin-bottom: 0.85rem;
  padding-bottom: 0.7rem;
  border-bottom: 1px solid color-mix(in srgb, var(--ds-color-primary) 28%, transparent);
}

.fundos-view__card-title {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.65rem;
  min-width: 0;
}

.fundos-view__card-title-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.15rem;
  height: 2.15rem;
  flex-shrink: 0;
  border-radius: 0.7rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-primary) 45%, transparent);
  background: color-mix(in srgb, var(--ds-color-primary) 16%, transparent);
  color: var(--ds-color-primary);
  font-size: 1.1rem;
}

.fundos-view__card-title-text {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}

.fundos-view__card-title-main {
  font-size: 1.05rem;
  font-weight: 700;
  letter-spacing: 0.01em;
  color: var(--ds-color-on-surface, #e8e4df);
  line-height: 1.2;
}

.fundos-view__card-title-tag {
  width: fit-content;
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--ds-color-primary);
  background: color-mix(in srgb, var(--ds-color-primary) 14%, transparent);
  border: 1px solid color-mix(in srgb, var(--ds-color-primary) 35%, transparent);
}

.fundos-view__card-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
  margin-left: auto;
  justify-content: flex-end;
  align-items: center;
}

.fundos-view__user-actions {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  margin-bottom: 0.75rem;
}

.fundos-view__youtube {
  display: flex;
  gap: 0.55rem;
  flex-wrap: wrap;
}

.fundos-view__youtube input {
  min-width: 0;
  flex: 1 1 12rem;
  padding: 0.55rem 0.9rem;
  border-radius: var(--ds-radius-lg, 12px);
  border: 1px solid var(--ds-color-outline-strong, rgba(255, 255, 255, 0.12));
  background: color-mix(in srgb, var(--ds-color-surface-card, #201f1f) 82%, transparent);
  color: var(--ds-color-on-surface, #e8e4df);
}

.fundos-view__youtube input::placeholder {
  color: var(--ds-color-on-surface-variant, rgba(232, 228, 223, 0.55));
}

.fundos-view__youtube input:disabled {
  opacity: 0.65;
}

.fundos-view__preload {
  display: grid;
  gap: 0.4rem;
}

.fundos-view__preload-bar {
  position: relative;
  height: 6px;
  overflow: hidden;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ds-color-primary) 16%, transparent);
}

.fundos-view__preload-fill {
  position: absolute;
  inset: 0 auto 0 0;
  width: 35%;
  height: 100%;
  border-radius: inherit;
  background: var(--ds-color-primary);
  animation: fundos-view-preload 1.2s ease-in-out infinite;
}

.fundos-view__preload-label {
  margin: 0;
  font-size: 0.85rem;
  color: var(--ds-color-primary);
}

@keyframes fundos-view-preload {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(300%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .fundos-view__preload-fill {
    animation: none;
    width: 100%;
    opacity: 0.55;
  }
}

.fundos-view__btn,
.fundos-view__mini-btn,
.fundos-view__back,
.fundos-view__icon-btn {
  border: 1px solid var(--ds-color-outline, rgba(255, 255, 255, 0.08));
  background: color-mix(in srgb, var(--ds-color-surface-card, #201f1f) 70%, transparent);
  color: var(--ds-color-on-surface, #e8e4df);
  border-radius: 0.7rem;
  padding: 0.55rem 0.9rem;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
}

.fundos-view__icon-btn {
  padding: 0.4rem 0.55rem;
}

.fundos-view__icon-btn--danger:hover:not(:disabled) {
  background: color-mix(in srgb, #e35d5d 18%, transparent);
  border-color: color-mix(in srgb, #e35d5d 45%, transparent);
  color: #ffb4b0;
}

.fundos-view__icon-btn--active {
  background: color-mix(in srgb, var(--ds-color-primary) 22%, transparent);
  border-color: color-mix(in srgb, var(--ds-color-primary) 55%, transparent);
  color: var(--ds-color-primary);
}

.fundos-view__ready {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.05rem;
  height: 2.05rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, #4caf50 45%, transparent);
  background: color-mix(in srgb, #4caf50 18%, transparent);
  color: #7ddea0;
  font-size: 1.05rem;
}

.fundos-view__btn:hover:not(:disabled),
.fundos-view__mini-btn:hover:not(:disabled),
.fundos-view__icon-btn:hover:not(:disabled),
.fundos-view__back:hover {
  background: color-mix(in srgb, var(--ds-color-primary) 16%, transparent);
  border-color: color-mix(in srgb, var(--ds-color-primary) 45%, transparent);
}

.fundos-view__btn.fundos-view__btn--mode-on,
.fundos-view__btn.fundos-view__btn--active {
  background: color-mix(in srgb, var(--ds-color-primary) 34%, #2a211c);
  border-color: color-mix(in srgb, var(--ds-color-primary) 70%, transparent);
  color: var(--ds-color-primary);
  box-shadow:
    inset 0 0 0 1px color-mix(in srgb, var(--ds-color-primary) 25%, transparent),
    0 0 18px color-mix(in srgb, var(--ds-color-primary) 18%, transparent);
}

.fundos-view__btn.fundos-view__btn--mode-on:hover:not(:disabled),
.fundos-view__btn.fundos-view__btn--active:hover:not(:disabled) {
  background: color-mix(in srgb, var(--ds-color-primary) 42%, #2a211c);
  border-color: color-mix(in srgb, var(--ds-color-primary) 80%, transparent);
}

.fundos-view__btn:disabled,
.fundos-view__mini-btn:disabled,
.fundos-view__icon-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.fundos-view__message,
.fundos-view__loading {
  flex-shrink: 0;
  margin: 0;
}

.fundos-view__player {
  flex-shrink: 0;
  display: grid;
  gap: 0.55rem;
  padding: 0.75rem 0.9rem;
  border: 1px solid var(--ds-color-outline, rgba(255, 255, 255, 0.08));
  border-radius: 0.9rem;
  background: color-mix(in srgb, var(--ds-color-surface-card, #201f1f) 88%, transparent);
}

.fundos-view__player-main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
}

.fundos-view__player-title {
  min-width: 0;
  font-size: 0.95rem;
  color: var(--ds-color-on-surface, #e8e4df);
}

.fundos-view__player-transport {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.fundos-view__volume {
  display: inline-flex;
  align-items: center;
  min-width: 7rem;
}

.fundos-view__volume input,
.fundos-view__seek {
  width: 100%;
  accent-color: var(--ds-color-primary);
  cursor: pointer;
}

.fundos-view__progress {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 0.55rem;
}

.fundos-view__time {
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
  color: var(--ds-color-on-surface-variant, rgba(232, 228, 223, 0.7));
}

.fundos-view__sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.fundos-view__message {
  color: var(--ds-color-primary);
}

.fundos-view__loading {
  color: var(--ds-color-on-surface-variant, rgba(232, 228, 223, 0.7));
}

.fundos-view__grid {
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
  gap: 0.85rem;
  overflow: hidden;
}

.fundos-view__card {
  min-height: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--ds-color-outline, rgba(255, 255, 255, 0.08));
  border-radius: 0.9rem;
  padding: 0.9rem 1rem;
  background: color-mix(in srgb, var(--ds-color-surface-card, #201f1f) 82%, transparent);
  color: var(--ds-color-on-surface, #e8e4df);
  overflow: hidden;
}

.fundos-view__card h2 {
  font-size: 1rem;
  color: var(--ds-color-on-surface, #e8e4df);
}

.fundos-view__list {
  margin: 0;
  padding: 0 0.15rem 0.25rem 0;
  list-style: none;
  display: grid;
  gap: 0.55rem;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.fundos-view__list li,
.fundos-view__row {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.fundos-view__grip {
  flex-shrink: 0;
  color: var(--ds-color-on-surface-variant, rgba(232, 228, 223, 0.55));
  cursor: grab;
}

.fundos-view__row:active .fundos-view__grip {
  cursor: grabbing;
}

.fundos-view__row.is-drop-before::after,
.fundos-view__row.is-drop-after::after {
  content: '';
  position: absolute;
  right: 0;
  left: 0;
  border-top: 3px dashed var(--ds-color-primary);
  pointer-events: none;
}

.fundos-view__row.is-drop-before::after {
  top: calc(-0.25rem - 2px);
}

.fundos-view__row.is-drop-after::after {
  bottom: calc(-0.25rem - 2px);
}

.fundos-view__row.is-drag-ghost {
  border-color: var(--ds-color-primary);
  background: color-mix(in srgb, var(--ds-color-primary) 22%, transparent);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--ds-color-primary) 45%, transparent);
}

.fundos-view__meta {
  min-width: 0;
  flex: 1 1 auto;
}

.fundos-view__list strong {
  display: block;
}

.fundos-view__list small {
  color: var(--ds-color-on-surface-variant, rgba(232, 228, 223, 0.7));
}

.fundos-view__row-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  flex-shrink: 0;
}

.fundos-view__rename {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  align-items: center;
}

.fundos-view__rename input {
  min-width: 10rem;
  flex: 1 1 10rem;
  padding: 0.4rem 0.6rem;
  border-radius: 0.55rem;
  border: 1px solid var(--ds-color-outline-strong, rgba(255, 255, 255, 0.12));
  background: color-mix(in srgb, var(--ds-color-surface-card, #201f1f) 70%, transparent);
  color: var(--ds-color-on-surface, #e8e4df);
}

.fundos-view__done {
  font-size: 0.8rem;
  color: var(--ds-color-primary);
}
</style>

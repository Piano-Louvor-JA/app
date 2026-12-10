<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { usePrimaryProjectionControls } from '@shared/composables/usePrimaryProjectionControls'

import MediaCloseDialog from '../components/MediaCloseDialog.vue'
import StagePaletteButton from '../../settings/components/StagePaletteButton.vue'
import MediaPlayerPill from '../components/MediaPlayerPill.vue'
import MediaStageRenderer from '../components/MediaStageRenderer.vue'
import { useMediaPlayer } from '../composables/useMediaPlayer'
import { revealItemInAside } from '../services/media-aside-scroll'
import { isLibrasEnabled } from '@modules/libras/services/libras-preferences'
import { stripHtmlBreaks } from '../services/media-slides'
import type { MediaPlaybackMode } from '../types/media'

const { t } = useI18n()
const router = useRouter()
const route = useRoute()
const stageRoot = ref<HTMLElement | null>(null)
const playerFullscreen = ref(false)
function syncPlayerFullscreen() {
  playerFullscreen.value = Boolean(stageRoot.value && document.fullscreenElement === stageRoot.value)
}
const { primaryOnly, minimizeVisible, controlsVisible } = usePrimaryProjectionControls('media')

const {
  session,
  hasSession,
  lastErrorKey,
  isPlaying,
  hasAudio,
  hasInstrumental,
  playbackMode,
  isProjecting,
  showPlaylist,
  closeConfirmOpen,
  slideIndex,
  slideCount,
  currentSlide,
  resolvedSlideImageUrl,
  ondemandDownloadPercent,
  preplayDownloadMusicId,
  ondemandNoticeVisible,
  ondemandDownloadDone,
  currentTimeLabel,
  durationLabel,
  progressRatio,
  slideProgressRatio,
  queue,
  queueIndex,
  queueShuffled,
  jumpToQueue,
  playQueueInOrder,
  moveQueueItem,
  volume,
  maximize,
  minimize,
  togglePlay,
  previousSlide,
  nextSlide,
  goToSlide,
  seekRatio,
  setVolume,
  switchMode,
  toggleProjection,
  audioOnTv,
  onToggleAudioOnTv,
  togglePlaylist,
  setPlaylistOpen,
  requestClose,
  cancelClose,
  close,
  clearError,
  syncProjectionFlag,
} = useMediaPlayer()

const selectedQueueIndex = ref(Math.max(0, queueIndex.value))
watch(queueIndex, index => { selectedQueueIndex.value = Math.max(0, index) })
watch(() => queue.value.length, length => {
  selectedQueueIndex.value = Math.max(0, Math.min(selectedQueueIndex.value, length - 1))
})
function activateSelectedQueue(index: number) {
  selectedQueueIndex.value = index
  if (index === queueIndex.value) return
  jumpToQueue(index)
}
async function navigateQueue(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  if (!showPlaylist.value || queue.value.length < 2 || closeConfirmOpen.value || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return false
  if (target?.closest?.('input, textarea, select, [contenteditable="true"], .media-window__queue-grip')) return false
  if (target?.closest?.('button') && !target.closest('.media-window__playlist-item')) return false
  if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return false
  event.preventDefault()
  event.stopImmediatePropagation()
  if (event.key === 'Enter') {
    if (!event.repeat) activateSelectedQueue(selectedQueueIndex.value)
  } else {
    selectedQueueIndex.value = Math.max(0, Math.min(queue.value.length - 1,
      selectedQueueIndex.value + (event.key === 'ArrowDown' ? 1 : -1)))
    await nextTick()
    const aside = playlistAsideEl.value
    const selected = aside?.querySelector<HTMLElement>('.media-window__queue-row--selected')
    if (aside && selected) revealItemInAside(aside, selected)
  }
  return true
}

const queueModeNotice = ref<string | null>(null)
let queueModeNoticeTimer: ReturnType<typeof setTimeout> | null = null
function clearQueueModeNotice() {
  if (queueModeNoticeTimer !== null) clearTimeout(queueModeNoticeTimer)
  queueModeNoticeTimer = null
  queueModeNotice.value = null
}
function selectQueueMode(shuffled: boolean) {
  playQueueInOrder(shuffled)
  clearQueueModeNotice()
  queueModeNotice.value = shuffled ? 'media.shuffleQueueApplied' : 'media.sequentialQueueApplied'
  queueModeNoticeTimer = setTimeout(clearQueueModeNotice, 3200)
}
watch(() => session.value?.musicId, clearQueueModeNotice)
onBeforeUnmount(clearQueueModeNotice)

const draggedQueueIndex = ref<number | null>(null)
const queueDropTarget = ref<number | null>(null)
function endQueueDrag() {
  draggedQueueIndex.value = null
  queueDropTarget.value = null
}
function startQueueDrag(event: DragEvent, index: number) {
  draggedQueueIndex.value = index
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(index))
    const row = (event.currentTarget as HTMLElement).closest('li')
    if (row) {
      const ghost = row.cloneNode(true) as HTMLElement
      ghost.style.cssText = `position:fixed;top:-10000px;left:0;width:${row.getBoundingClientRect().width}px;display:flex;align-items:center;gap:0.5rem;padding:0.6rem;background:#c46b38;color:#fff;border:2px solid #ffc18e;border-radius:8px;list-style:none;`
      document.body.appendChild(ghost)
      event.dataTransfer.setDragImage(ghost, 20, 20)
      setTimeout(() => ghost.remove(), 0)
    }
  }
}
function dropQueueItem(index: number) {
  const from = draggedQueueIndex.value
  endQueueDrag()
  if (from !== null) moveQueueItem(from, index)
}
function queueItemKey(index: number) {
  const item = queue.value[index]!
  const occurrence = queue.value.slice(0, index).filter((entry) =>
    entry.musicId === item.musicId && entry.albumId === item.albumId).length
  return `${item.musicId}-${item.albumId}-${occurrence}`
}

const playlistAsideEl = ref<HTMLElement | null>(null)
const librasEnabled = isLibrasEnabled()
let autoFullscreenAttempted = false

// Mesmo critério da projeção interna: estendidos conectados mas desmarcados
// permitem usar a tela principal inteira. Reabrir o player monta uma nova view.
watch([primaryOnly, hasSession], async ([primary, active]) => {
  if (!primary || !active || autoFullscreenAttempted) return
  autoFullscreenAttempted = true
  await nextTick()
  const el = stageRoot.value
  if (!el || document.fullscreenElement === el) return
  try { await el.requestFullscreen?.() } catch { /* Fullscreen indisponível no sistema. */ }
}, { flush: 'post' })

async function leavePlayerFullscreen() {
  if (!stageRoot.value || document.fullscreenElement !== stageRoot.value) return
  try { await document.exitFullscreen?.() } catch { /* Já saiu de fullscreen. */ }
}

onBeforeUnmount(() => { void leavePlayerFullscreen() })

/** Slide/faixa em reprodução visível no painel lateral (auto-scroll). */
const activeListIndex = computed(() =>
  queue.value.length > 1 ? queueIndex.value : slideIndex.value,
)

watch(activeListIndex, async (index) => {
  if (index < 0) return
  await nextTick()
  const aside = playlistAsideEl.value
  const active = aside?.querySelector<HTMLElement>('.media-window__playlist-item--active')
  if (aside && active) revealItemInAside(aside, active)
})

const stageLyric = computed(() => currentSlide.value?.lyric ?? '')
const stageTitle = computed(() => session.value?.title ?? '')
const stageImage = computed(() => {
  if (resolvedSlideImageUrl.value) return resolvedSlideImageUrl.value
  // data:/blob: (slja local) podem ir crus; HTTPS/path de catálogo só após
  // resolve local — senão o preview puxa CDN com a mídia já no disco.
  const raw = currentSlide.value?.imageUrl
  if (raw && /^(data|blob):/i.test(raw)) return raw
  return null
})
const isCover = computed(() => Boolean(currentSlide.value?.isCover))
const showOndemandNotice = computed(() => ondemandNoticeVisible.value)
const ondemandProgressRatio = computed(() =>
  Math.min(1, Math.max(0, (ondemandDownloadPercent.value ?? 0) / 100)),
)

const playlist = computed(() =>
  (session.value?.slides ?? []).map((slide, index) => ({
    index,
    label: slide.isCover
      ? slide.lyric || t('media.coverSlide')
      : stripHtmlBreaks(slide.lyric).replace(/\s+/g, ' ').slice(0, 90) ||
        t('media.slideOf', { current: index + 1, total: slideCount.value }),
    isCover: slide.isCover,
  })),
)

onMounted(() => {
  document.addEventListener('fullscreenchange', syncPlayerFullscreen)
  syncPlayerFullscreen()
  document.documentElement.classList.add('media-player-open')
  maximize()
  setPlaylistOpen(true)
  syncProjectionFlag()
  window.addEventListener('keydown', onGlobalKeydown, true)
})

onUnmounted(() => {
  document.removeEventListener('fullscreenchange', syncPlayerFullscreen)
  document.documentElement.classList.remove('media-player-open')
  window.removeEventListener('keydown', onGlobalKeydown, true)
  // Dock / back / qualquer saída da rota: mesmo efeito do botão minimizar
  if (hasSession.value) {
    minimize()
  }
})

/** ESC fecha o player (←/→ ficam em useMediaPlayerHotkeys no App). */
function onGlobalKeydown(event: KeyboardEvent) {
  if (showPlaylist.value && queue.value.length > 1 && ['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) {
    void navigateQueue(event)
    return
  }
  if (event.key !== 'Escape') return
  const target = event.target as HTMLElement | null
  if (target?.isContentEditable || target?.tagName === 'TEXTAREA') return
  if (target?.tagName === 'INPUT') {
    const type = ((target as HTMLInputElement).type || 'text').toLowerCase()
    if (
      !['button', 'checkbox', 'radio', 'range', 'file', 'reset', 'submit', 'color', 'hidden'].includes(
        type,
      )
    ) {
      return
    }
  }
  if (closeConfirmOpen.value) return
  event.preventDefault()
  requestClose()
}

/** Volta para a rota de origem (Liturgia, Álbuns, etc.), sem forçar Álbuns. */
function leaveMediaRoute() {
  if (window.history.length > 1) {
    void router.back()
    return
  }
  void router.replace({ name: 'albums' })
}

watch(hasSession, (active) => {
  if (!active) {
    // Fim natural da música: não expulsa se o usuário já navegou p/ outro
    // lugar (ex: editor de letras) — só redireciona quem está em /media.
    if (route.name === 'media') {
      leaveMediaRoute()
    }
  }
})

async function onMinimize() {
  await leavePlayerFullscreen()
  minimize()
  leaveMediaRoute()
}

function onConfirmClose() {
  close()
}

async function onMode(mode: MediaPlaybackMode) {
  await switchMode(mode)
}

async function onToggleFullscreen() {
  const el = stageRoot.value
  /* v8 ignore next 3 -- stageRoot sempre renderizado; guard defensivo */
  if (!el) return
  if (document.fullscreenElement) {
    await document.exitFullscreen()
    return
  }
  await el.requestFullscreen()
}
</script>

<template>
  <div class="media-page">
    <section
      ref="stageRoot"
      class="media-window"
      tabindex="-1"
    >
    <header v-show="controlsVisible" class="media-window__toolbar">
      <button
        type="button"
        class="media-window__tool-btn"
        :aria-label="t('media.close')"
        :title="t('media.close')"
        @click="requestClose"
      >
        <i
          class="ti ti-x"
          aria-hidden="true"
        />
      </button>
      <button
        v-if="!primaryOnly || minimizeVisible"
        type="button"
        class="media-window__tool-btn"
        :aria-label="t('media.minimize')"
        :title="t('media.minimize')"
        @click="onMinimize"
      >
        <i
          class="ti ti-minus"
          aria-hidden="true"
        />
      </button>
      <button
        v-if="playerFullscreen"
        type="button"
        class="media-window__tool-btn"
        data-testid="exit-player-fullscreen"
        :aria-label="t('media.exitFullscreen')"
        :title="t('media.exitFullscreen')"
        @click="leavePlayerFullscreen"
      >
        <i class="ti ti-square" aria-hidden="true" />
      </button>
    </header>

    <div
      v-if="lastErrorKey"
      class="media-window__alert"
      role="alert"
    >
      <p>{{ t(lastErrorKey) }}</p>
      <button
        type="button"
        @click="clearError"
      >
        {{ t('media.dismiss') }}
      </button>
    </div>

    <div
      v-else-if="!hasSession"
      class="media-window__empty"
    >
      {{ t('media.empty') }}
    </div>

    <div
      v-else
      class="media-window__body"
      :class="{ 'media-window__body--playlist': showPlaylist }"
    >
      <div class="media-window__stage">
        <div v-show="controlsVisible" class="media-window__stage-palette">
          <p class="media-window__hotkey-hint">
            {{ t('media.projectionHotkeyHint') }}
          </p>
          <StagePaletteButton scope="hymns" />
        </div>
        <div v-show="controlsVisible" class="media-window__queue-actions">
          <p v-if="queueModeNotice" class="media-window__queue-mode-notice" role="status" aria-live="polite">
            {{ t(queueModeNotice) }}
          </p>
          <button type="button" :disabled="queue.length < 2"
            :class="{ 'media-window__queue-action--active': queue.length > 1 && queueShuffled }"
            :aria-pressed="queue.length > 1 && !!queueShuffled"
            :aria-label="t('media.shuffleQueue')" :title="t('media.shuffleQueue')"
            @click="selectQueueMode(true)">
            <i class="ti ti-arrows-shuffle" aria-hidden="true" />
          </button>
          <button type="button" :disabled="queue.length < 2"
            :class="{ 'media-window__queue-action--active': queue.length > 1 && !queueShuffled }"
            :aria-pressed="queue.length > 1 && !queueShuffled"
            :aria-label="t('media.playQueueSequential')" :title="t('media.playQueueSequential')"
            @click="selectQueueMode(false)">
            <i class="ti ti-player-play" aria-hidden="true" />
          </button>
        </div>
        <MediaStageRenderer
          variant="operator"
          :lyric="stageLyric"
          :title="stageTitle"
          :subtitle="session?.subtitle || ''"
          :image-url="stageImage"
          :is-cover="isCover"
          :hymn-number="session?.hymnNumber ?? null"
          :aux-lyric="currentSlide?.auxLyric ?? ''"
          :is-pause="currentSlide?.isPause ?? false"
          :is-repeated="currentSlide?.isRepeated ?? false"
          :frame-data-url="currentSlide?.frameDataUrl ?? null"
        />

        <div v-show="controlsVisible" class="media-window__pill-wrap">
          <div class="media-window__pill-stack">
            <MediaPlayerPill
              :title="session?.title || t('media.title')"
              :subtitle="session?.subtitle || ''"
              :is-playing="isPlaying"
              :has-audio="hasAudio"
              :has-instrumental="hasInstrumental"
              :mode="playbackMode"
              :current-time-label="currentTimeLabel"
              :duration-label="durationLabel"
              :progress-ratio="progressRatio"
              :volume="volume"
              :projecting="isProjecting"
              :audio-on-tv="audioOnTv"
              :playlist-open="showPlaylist"
              @toggle-play="togglePlay"
              @previous-slide="previousSlide"
              @next-slide="nextSlide"
              @seek-ratio="seekRatio"
              @update:volume="setVolume"
              @update:mode="onMode"
              @toggle-projection="toggleProjection"
              @toggle-audio-on-tv="onToggleAudioOnTv"
              @toggle-playlist="togglePlaylist"
              @toggle-fullscreen="onToggleFullscreen"
            />
            <div
              v-if="showOndemandNotice"
              class="media-window__ondemand"
              :class="{ 'media-window__ondemand--done': ondemandDownloadDone }"
              aria-live="polite"
            >
              <div
                class="media-window__ondemand-track"
                role="progressbar"
                :aria-valuenow="ondemandDownloadPercent ?? 100"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-label="
                  ondemandDownloadDone
                    ? t('media.ondemandDownloadSuccess')
                    : t('media.ondemandDownload')
                "
              >
                <div
                  class="media-window__ondemand-fill"
                  :style="{ transform: `scaleX(${ondemandProgressRatio})` }"
                />
              </div>
              <p
                class="media-window__ondemand-label"
                :class="{
                  'media-window__ondemand-label--done': ondemandDownloadDone,
                }"
              >
                {{
                  preplayDownloadMusicId && !ondemandDownloadDone
                    ? t('media.ondemandPreplay')
                    : ondemandDownloadDone
                    ? t('media.ondemandDownloadSuccess')
                    : t('media.ondemandDownload')
                }}
              </p>
            </div>
          </div>
        </div>
      </div>

      <aside
        v-if="showPlaylist"
        ref="playlistAsideEl"
        class="media-window__playlist"
      >
        <template v-if="queue.length > 1">
          <h2 class="media-window__playlist-title">{{ t('media.queueTitle') }}</h2>
          <TransitionGroup name="queue-reorder" tag="ul" class="media-window__playlist-list">
            <li v-for="(item, index) in queue" :key="queueItemKey(index)" class="media-window__queue-row"
              :class="{
                'media-window__queue-row--selected': selectedQueueIndex === index,
                'media-window__queue-row--dragging': draggedQueueIndex === index,
                'media-window__queue-row--before': queueDropTarget === index && draggedQueueIndex !== null && draggedQueueIndex > index,
                'media-window__queue-row--after': queueDropTarget === index && draggedQueueIndex !== null && draggedQueueIndex < index,
              }"
              @dragover.prevent="draggedQueueIndex !== null && (queueDropTarget = index)"
              @drop.prevent="dropQueueItem(index)">
              <button type="button" class="media-window__queue-grip" draggable="true"
                :aria-label="t('media.reorderQueue')" :title="t('media.reorderQueue')"
                @dragstart="startQueueDrag($event, index)" @dragend="endQueueDrag"
                @keydown.up.prevent="moveQueueItem(index, index - 1)"
                @keydown.down.prevent="moveQueueItem(index, index + 1)">
                <i class="ti ti-grip-vertical" aria-hidden="true" />
              </button>
              <button
                type="button"
                class="media-window__playlist-item"
                :class="{ 'media-window__playlist-item--active': index === queueIndex }"
                @focus="selectedQueueIndex = index"
                @click="activateSelectedQueue(index)"
              >
                <span class="media-window__playlist-index">{{ index + 1 }}</span>
                <span class="media-window__playlist-label">{{ item.title }}</span>
              </button>
            </li>
          </TransitionGroup>
        </template>
        <template v-else>
          <h2 class="media-window__playlist-title">
            {{ t('media.playlist') }}
          </h2>
          <ul class="media-window__playlist-list">
            <li
              v-for="item in playlist"
              :key="item.index"
            >
              <button
                type="button"
                class="media-window__playlist-item"
                :class="{
                  'media-window__playlist-item--active': item.index === slideIndex,
                }"
                :style="
                  item.index === slideIndex
                    ? { '--slide-progress': slideProgressRatio }
                    : undefined
                "
                @click="goToSlide(item.index)"
              >
                <span class="media-window__playlist-index">{{ item.index + 1 }}</span>
                <span class="media-window__playlist-label">{{ item.label }}</span>
              </button>
            </li>
          </ul>
        </template>
      </aside>
    </div>

    <!-- Intérprete de sinais v2.1 (avatar 3D keyframes) — visível quando Libras ativo -->
    <!-- F-B.2: demo Libras removido da tela de mídia (era painel de validação;
         intérprete vive na projeção, config em Geral → Libras). -->

    <MediaCloseDialog
      :open="closeConfirmOpen"
      @cancel="cancelClose"
      @confirm="onConfirmClose"
    />
    </section>
  </div>
</template>

<style scoped lang="scss">
.media-window__queue-row {
  position: relative;
  display: flex;
  align-items: center;
  border-radius: 0.5rem;
  .media-window__playlist-item { flex: 1; min-width: 0; }
}
.media-window__queue-grip {
  flex-shrink: 0;
  width: 1.5rem;
  height: 1.8rem;
  border: 1px solid rgb(255 255 255 / 15%);
  border-radius: 0.35rem;
  color: var(--ds-color-primary);
  background: transparent;
  cursor: grab;
  &:hover { background: color-mix(in srgb, var(--ds-color-primary) 30%, transparent); }
  &:active { cursor: grabbing; }
}
.media-window__queue-row--selected {
  outline: 1px solid var(--ds-color-primary);
  outline-offset: -1px;
  border-radius: .4rem;
  background: color-mix(in srgb, var(--ds-color-primary) 12%, transparent);
}
.media-window__queue-row--dragging {
  opacity: 0.55;
  background: color-mix(in srgb, var(--ds-color-primary) 30%, transparent);
  box-shadow: inset 0 0 0 2px var(--ds-color-primary);
}
.media-window__queue-row--before,
.media-window__queue-row--after { background: color-mix(in srgb, var(--ds-color-primary) 18%, transparent); }
.media-window__queue-row--before::before,
.media-window__queue-row--after::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  height: 3px;
  background: var(--ds-color-primary);
  box-shadow: 0 0 10px var(--ds-color-primary);
  pointer-events: none;
}
.media-window__queue-row--before::before { top: -2px; }
.media-window__queue-row--after::after { bottom: -2px; }
.queue-reorder-move { transition: transform 240ms ease; }
@media (prefers-reduced-motion: reduce) { .queue-reorder-move { transition: none; } }

.media-window__queue-mode-notice {
  margin: 0;
  max-width: 22rem;
  padding: 0.55rem 0.8rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-primary) 55%, transparent);
  border-radius: 0.65rem;
  background: rgb(0 0 0 / 80%);
  color: var(--ds-color-primary);
  font-size: 0.8rem;
  font-weight: 600;
  line-height: 1.4;
}

.media-window__queue-actions {
  position: absolute;
  top: 3.75rem;
  right: 0.75rem;
  z-index: 5;
  display: flex;
  gap: 0.5rem;
  align-items: center;
  max-width: calc(100% - 1.5rem);

  button {
    flex-shrink: 0;
    width: 2.5rem;
    height: 2.5rem;
    border: 1px solid var(--ds-color-primary);
    border-radius: 999px;
    background: rgb(0 0 0 / 70%);
    color: var(--ds-color-primary);
    font-size: 1.15rem;
    cursor: pointer;
    &:hover:not(:disabled) { background: var(--ds-color-primary); color: #111; }
    &.media-window__queue-action--active {
      background: var(--ds-color-primary);
      color: #111;
      border-color: #ffd0ac;
      box-shadow: 0 0 0 2px rgb(255 255 255 / 20%), 0 0 18px color-mix(in srgb, var(--ds-color-primary) 65%, transparent);
    }
    &:disabled { opacity: 0.35; cursor: not-allowed; }
  }
}

.media-page {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  min-height: 0;
  margin: 0.75rem var(--ds-spacing-page, 2rem) 1rem;
  overflow: hidden;
}

.media-window {
  position: relative;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  flex: 1;
  outline: none;
  min-height: 0;
  border-radius: var(--ds-radius-lg, 1rem 0 1rem 0);
  overflow: hidden;
  background: #000;
  border: 1px solid rgb(255 255 255 / 0.08);
}

:global(html.media-player-open),
:global(html.media-player-open body) {
  overflow: hidden;
}

.media-window__toolbar {
  position: absolute;
  top: 0.75rem;
  left: 0.75rem;
  z-index: 30;
  display: inline-flex;
  gap: 0.35rem;
  padding: 0.25rem;
  border-radius: var(--ds-radius-lg, 16px 0 16px 0);
  background: rgb(30 30 30 / 0.75);
  border: 1px solid rgb(255 255 255 / 0.12);
}

.media-window__tool-btn {
  width: 1.85rem;
  height: 1.85rem;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: #fff;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;

  &:hover {
    background: rgb(255 255 255 / 0.12);
  }
}

.media-window__body {
  flex: 1;
  min-height: 0;
  position: relative;
  display: grid;
  grid-template-columns: 1fr;
}

.media-window__body--playlist {
  grid-template-columns: minmax(0, 1fr) 18rem;
}

.media-window__stage {
  min-width: 0;
  min-height: 0;
  height: 100%;
}

.media-window__stage {
  position: relative;
}

.media-window__stage-palette {
  position: absolute;
  top: 0.75rem;
  right: 0.75rem;
  z-index: 30;
  display: flex;
  align-items: center;
  gap: 0.65rem;
  max-width: calc(100% - 5.5rem);
}

.media-window__hotkey-hint {
  margin: 0;
  padding: 0.45rem 0.8rem;
  border-radius: 10px;
  background: rgb(10 14 26 / 0.72);
  box-shadow: 0 6px 20px rgb(0 0 0 / 0.35);
  color: #fff;
  font-size: 0.72rem;
  font-weight: 500;
  line-height: 1.35;
  letter-spacing: 0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
}

.media-window__playlist {
  min-height: 0;
  overflow: auto;
  background: rgb(12 12 12 / 0.92);
  border-left: 1px solid rgb(255 255 255 / 0.08);
  padding: 1rem 0.75rem;
}

.media-window__playlist-title {
  margin: 0 0 0.75rem;
  padding: 0 0.4rem;
  font-size: 0.72rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: rgb(255 255 255 / 0.55);
}

.media-window__playlist-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.media-window__playlist-item {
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

.media-window__playlist-index {
  flex-shrink: 0;
  width: 1.5rem;
  font-size: 0.75rem;
  opacity: 0.65;
  font-variant-numeric: tabular-nums;
}

.media-window__playlist-label {
  font-size: 0.82rem;
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.media-window__stage {
  position: relative;
}

.media-window__pill-wrap {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 1.75rem;
  z-index: 25;
  display: flex;
  justify-content: center;
  pointer-events: none;

  > * {
    pointer-events: auto;
  }
}

.media-window__pill-stack {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.45rem;
  width: min(920px, calc(100% - 2rem));
  min-width: 0;
}

.media-window__ondemand {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  padding: 0 0.75rem;
}

.media-window__ondemand-track {
  width: 100%;
  height: 0.2rem;
  border-radius: 999px;
  overflow: hidden;
  background: rgb(255 255 255 / 0.18);
}

.media-window__ondemand-fill {
  width: 100%;
  height: 100%;
  transform-origin: left center;
  transform: scaleX(0);
  background: linear-gradient(90deg, #f5c542 0%, #f59e0b 100%);
  transition: transform 0.2s ease-out;
}

.media-window__ondemand-label {
  margin: 0;
  font-size: 0.72rem;
  letter-spacing: 0.02em;
  color: rgb(255 255 255 / 0.72);
  text-align: center;
  transition:
    color 0.25s ease,
    text-shadow 0.25s ease,
    font-weight 0.25s ease;
}

.media-window__ondemand-label--done {
  font-size: 0.78rem;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: #f5c542;
  text-shadow: 0 0 12px rgb(245 197 66 / 0.45);
}

.media-window__ondemand--done .media-window__ondemand-fill {
  background: linear-gradient(90deg, #f5c542 0%, #ffe08a 50%, #f59e0b 100%);
}

.media-window__empty,
.media-window__alert {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 1rem;
  color: rgb(255 255 255 / 0.7);
  padding: 1.5rem;
}

.media-window__alert button {
  border: 1px solid rgb(255 255 255 / 0.2);
  border-radius: 999px;
  padding: 0.35rem 0.85rem;
  background: transparent;
  color: #fff;
  cursor: pointer;
}

@media (max-width: 900px) {
  .media-window__body--playlist {
    grid-template-columns: 1fr;
    grid-template-rows: minmax(0, 1fr) 12rem;
  }

  .media-window__playlist {
    border-left: none;
    border-top: 1px solid rgb(255 255 255 / 0.08);
  }
}

@media (max-width: 1280px) {
  .media-page {
    margin: 0.5rem 1rem 0.65rem;
  }

  .media-window__body--playlist {
    grid-template-columns: minmax(0, 1fr) 14rem;
  }

  .media-window__empty,
  .media-window__alert {
    padding: 1rem;
  }

  .media-window__pill-wrap {
    bottom: 1rem;
  }
}
</style>

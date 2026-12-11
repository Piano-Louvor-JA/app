<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

import { DEFAULT_FONT_FAMILY } from '@modules/settings/data/font-catalog'
import { loadLocalFont } from '@shared/services/font-loader'
import { resolveMediaUrl } from '@shared/services/workspace-api'

import { formatOverlayClock } from '../services/overlay-clock'
import {
  DEFAULT_OVERLAY_RUNTIME,
  OVERLAY_RUNTIME_CHANNEL,
  OVERLAY_RUNTIME_STORAGE_KEY,
  readOverlayRuntime,
  type OverlayRuntime,
} from '../services/overlay-runtime'
import {
  OVERLAY_MEDIA_MAX_HEIGHT,
  OVERLAY_MEDIA_MAX_WIDTH,
  overlayFontPx,
} from '../services/overlay-stage-layout'

const runtime = ref<OverlayRuntime>({ ...DEFAULT_OVERLAY_RUNTIME })
const stageEl = ref<HTMLElement | null>(null)
const stageWidth = ref(1920)
const resolvedFontFamily = ref(DEFAULT_OVERLAY_RUNTIME.fontFamily)
const resolvedClockFontFamily = ref(DEFAULT_OVERLAY_RUNTIME.clockFontFamily)
const clockNow = ref(Date.now())
let channel: BroadcastChannel | null = null
let resizeObserver: ResizeObserver | null = null
let fontLoadGen = 0
let clockFontLoadGen = 0
let clockTimer: ReturnType<typeof setInterval> | null = null

function applyRuntime(next: OverlayRuntime) {
  runtime.value = next
}

function onStorage(event: StorageEvent) {
  if (event.key !== OVERLAY_RUNTIME_STORAGE_KEY) return
  applyRuntime(readOverlayRuntime())
}

function measureStage() {
  const width = stageEl.value?.clientWidth ?? 0
  if (width > 0) stageWidth.value = width
}

function syncClockTimer(enabled: boolean) {
  if (enabled) {
    clockNow.value = Date.now()
    if (!clockTimer) {
      clockTimer = setInterval(() => {
        clockNow.value = Date.now()
      }, 1000)
    }
    return
  }
  if (clockTimer) {
    clearInterval(clockTimer)
    clockTimer = null
  }
}

onMounted(() => {
  applyRuntime(readOverlayRuntime())
  measureStage()
  syncClockTimer(runtime.value.clockEnabled)
  if (typeof ResizeObserver !== 'undefined' && stageEl.value) {
    resizeObserver = new ResizeObserver(() => measureStage())
    resizeObserver.observe(stageEl.value)
  }
  window.addEventListener('resize', measureStage)
  try {
    channel = new BroadcastChannel(OVERLAY_RUNTIME_CHANNEL)
    channel.onmessage = (event) => {
      if (event.data && typeof event.data === 'object') {
        applyRuntime(event.data as OverlayRuntime)
      }
    }
  } catch {
    /* ignore */
  }
  window.addEventListener('storage', onStorage)
})

onUnmounted(() => {
  window.removeEventListener('storage', onStorage)
  window.removeEventListener('resize', measureStage)
  syncClockTimer(false)
  resizeObserver?.disconnect()
  resizeObserver = null
  try {
    channel?.close()
  } catch {
    /* ignore */
  }
  channel = null
})

const imageUrl = computed(() =>
  runtime.value.imageRelativePath ? resolveMediaUrl(runtime.value.imageRelativePath) : '',
)
const videoUrl = computed(() =>
  runtime.value.videoRelativePath ? resolveMediaUrl(runtime.value.videoRelativePath) : '',
)

watch(
  () => runtime.value.clockEnabled,
  (enabled) => syncClockTimer(enabled === true),
)

watch(
  () => [runtime.value.fontId, runtime.value.fontFamily] as const,
  async ([fontId, fontFamily]) => {
    const gen = ++fontLoadGen
    if (!fontId) {
      resolvedFontFamily.value = fontFamily || DEFAULT_FONT_FAMILY
      return
    }
    try {
      const family = await loadLocalFont(fontId)
      if (gen === fontLoadGen) resolvedFontFamily.value = family
    } catch {
      if (gen === fontLoadGen) {
        resolvedFontFamily.value = fontFamily || DEFAULT_FONT_FAMILY
      }
    }
  },
  { immediate: true },
)

watch(
  () => [runtime.value.clockFontId, runtime.value.clockFontFamily] as const,
  async ([fontId, fontFamily]) => {
    const gen = ++clockFontLoadGen
    if (!fontId) {
      resolvedClockFontFamily.value = fontFamily || DEFAULT_FONT_FAMILY
      return
    }
    try {
      const family = await loadLocalFont(fontId)
      if (gen === clockFontLoadGen) resolvedClockFontFamily.value = family
    } catch {
      if (gen === clockFontLoadGen) {
        resolvedClockFontFamily.value = fontFamily || DEFAULT_FONT_FAMILY
      }
    }
  },
  { immediate: true },
)

const clockLabel = computed(() =>
  formatOverlayClock(
    {
      showSeconds: runtime.value.clockShowSeconds,
      format24h: runtime.value.clockFormat24h,
    },
    clockNow.value,
  ),
)

const textStyle = computed(() => ({
  left: `${runtime.value.textX * 100}%`,
  top: `${runtime.value.textY * 100}%`,
  transform: 'translate(-50%, -50%)',
  color: runtime.value.textColor || '#ffffff',
  fontSize: `${overlayFontPx(runtime.value.fontSize || 72, stageWidth.value)}px`,
  fontFamily: resolvedFontFamily.value,
  fontSynthesis: 'none' as const,
}))

const clockStyle = computed(() => ({
  left: `${runtime.value.clockX * 100}%`,
  top: `${runtime.value.clockY * 100}%`,
  transform: 'translate(-50%, -50%)',
  color: runtime.value.clockColor || '#ffffff',
  fontSize: `${overlayFontPx(runtime.value.clockFontSize || 64, stageWidth.value)}px`,
  fontFamily: resolvedClockFontFamily.value,
  fontWeight: runtime.value.clockBold !== false ? 700 : 400,
  fontSynthesis: 'none' as const,
}))

const imageStyle = computed(() => ({
  left: `${runtime.value.imageX * 100}%`,
  top: `${runtime.value.imageY * 100}%`,
  transform: `translate(-50%, -50%) scale(${runtime.value.imageScale})`,
  maxWidth: `${OVERLAY_MEDIA_MAX_WIDTH * 100}%`,
  maxHeight: `${OVERLAY_MEDIA_MAX_HEIGHT * 100}%`,
}))

const videoStyle = computed(() => ({
  left: `${runtime.value.videoX * 100}%`,
  top: `${runtime.value.videoY * 100}%`,
  transform: `translate(-50%, -50%) scale(${runtime.value.videoScale})`,
  maxWidth: `${OVERLAY_MEDIA_MAX_WIDTH * 100}%`,
  maxHeight: `${OVERLAY_MEDIA_MAX_HEIGHT * 100}%`,
}))
</script>

<template>
  <div
    class="announcements-overlay"
    aria-label="Fundo transparente"
  >
    <div
      ref="stageEl"
      class="announcements-overlay__stage"
    >
      <template v-if="runtime.active">
        <video
          v-if="videoUrl"
          class="announcements-overlay__content announcements-overlay__media"
          :src="videoUrl"
          autoplay
          muted
          playsinline
          preload="auto"
          :loop="runtime.loopVideo"
          :style="videoStyle"
        />
        <img
          v-if="imageUrl"
          class="announcements-overlay__content announcements-overlay__media"
          :src="imageUrl"
          alt=""
          :style="imageStyle"
        >
        <div
          v-if="runtime.clockEnabled"
          class="announcements-overlay__content announcements-overlay__text"
          :style="clockStyle"
        >
          {{ clockLabel }}
        </div>
        <div
          v-if="runtime.text"
          class="announcements-overlay__content announcements-overlay__text"
          :style="textStyle"
        >
          {{ runtime.text }}
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped lang="scss">
:global(html.is-popup),
:global(html.is-popup body),
:global(html.is-popup #app) {
  background: transparent !important;
}

.announcements-overlay {
  position: relative;
  width: 100vw;
  height: 100vh;
  margin: 0;
  background: transparent;
  overflow: hidden;
  pointer-events: none;
}

.announcements-overlay__stage {
  position: absolute;
  left: 50%;
  top: 50%;
  width: min(100vw, calc(100vh * 16 / 9));
  aspect-ratio: 16 / 9;
  max-height: 100vh;
  transform: translate(-50%, -50%);
  overflow: hidden;
}

.announcements-overlay__content {
  position: absolute;
  max-width: 90%;
  max-height: 90%;
  pointer-events: none;
}

.announcements-overlay__text {
  margin: 0;
  text-align: center;
  font-weight: 700;
  line-height: 1.2;
  white-space: pre-wrap;
  text-shadow: 0 2px 10px rgb(0 0 0 / 0.55);
}

.announcements-overlay__media {
  width: auto;
  height: auto;
  object-fit: contain;
}
</style>

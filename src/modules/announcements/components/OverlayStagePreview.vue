<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { resolveMediaUrl } from '@shared/services/workspace-api'

import { formatOverlayClock } from '../services/overlay-clock'
import {
  OVERLAY_MEDIA_MAX_HEIGHT,
  OVERLAY_MEDIA_MAX_WIDTH,
  overlayFontPx,
} from '../services/overlay-stage-layout'
import type { OverlayAnnouncement } from '../types/announcements'

export type OverlayLayer = 'text' | 'image' | 'video' | 'clock'
type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
type DragState =
  | { mode: 'move'; layer: OverlayLayer; startX: number; startY: number; origX: number; origY: number }
  | {
      mode: 'resize'
      layer: OverlayLayer
      startDist: number
      origScale: number
      origFontSize: number
      centerX: number
      centerY: number
    }

const HANDLE_KEYS: ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const SCALE_MIN = 0.2
const SCALE_MAX = 3
const FONT_MIN = 24
const FONT_MAX = 180

const props = defineProps<{
  item: OverlayAnnouncement
}>()

const emit = defineEmits<{
  'update:textX': [value: number]
  'update:textY': [value: number]
  'update:fontSize': [value: number]
  'update:imageX': [value: number]
  'update:imageY': [value: number]
  'update:imageScale': [value: number]
  'update:videoX': [value: number]
  'update:videoY': [value: number]
  'update:videoScale': [value: number]
  'update:clockX': [value: number]
  'update:clockY': [value: number]
  'update:clockFontSize': [value: number]
}>()

const stageEl = ref<HTMLElement | null>(null)
const textEl = ref<HTMLElement | null>(null)
const imageEl = ref<HTMLElement | null>(null)
const videoEl = ref<HTMLElement | null>(null)
const clockEl = ref<HTMLElement | null>(null)
const selected = ref<OverlayLayer | null>(null)
const bounds = ref<{ left: number; top: number; width: number; height: number } | null>(null)
const drag = ref<DragState | null>(null)
const stageWidth = ref(1920)
const clockNow = ref(Date.now())
let resizeObserver: ResizeObserver | null = null
let clockTimer: ReturnType<typeof setInterval> | null = null

const imageUrl = computed(() =>
  props.item.imageFile?.relativePath ? resolveMediaUrl(props.item.imageFile.relativePath) : '',
)
const videoUrl = computed(() =>
  props.item.videoFile?.relativePath ? resolveMediaUrl(props.item.videoFile.relativePath) : '',
)

const hasText = computed(() => Boolean(props.item.text.trim()))
const hasImage = computed(() => Boolean(imageUrl.value))
const hasVideo = computed(() => Boolean(videoUrl.value))
const hasClock = computed(() => props.item.clockEnabled === true)
const hasAny = computed(() => hasText.value || hasImage.value || hasVideo.value || hasClock.value)

const clockLabel = computed(() =>
  formatOverlayClock(
    { showSeconds: props.item.clockShowSeconds, format24h: props.item.clockFormat24h },
    clockNow.value,
  ),
)

const textStyle = computed(() => ({
  left: `${props.item.textX * 100}%`,
  top: `${props.item.textY * 100}%`,
  transform: 'translate(-50%, -50%)',
  color: props.item.textColor || '#ffffff',
  fontSize: `${overlayFontPx(props.item.fontSize, stageWidth.value)}px`,
  fontFamily: props.item.fontFamily || undefined,
  fontSynthesis: 'none' as const,
}))

const clockStyle = computed(() => ({
  left: `${props.item.clockX * 100}%`,
  top: `${props.item.clockY * 100}%`,
  transform: 'translate(-50%, -50%)',
  color: props.item.clockColor || '#ffffff',
  fontSize: `${overlayFontPx(props.item.clockFontSize, stageWidth.value)}px`,
  fontFamily: props.item.clockFontFamily || undefined,
  fontWeight: props.item.clockBold !== false ? 700 : 400,
  fontSynthesis: 'none' as const,
}))

const imageStyle = computed(() => ({
  left: `${props.item.imageX * 100}%`,
  top: `${props.item.imageY * 100}%`,
  transform: `translate(-50%, -50%) scale(${props.item.imageScale})`,
  maxWidth: `${OVERLAY_MEDIA_MAX_WIDTH * 100}%`,
  maxHeight: `${OVERLAY_MEDIA_MAX_HEIGHT * 100}%`,
}))

const videoStyle = computed(() => ({
  left: `${props.item.videoX * 100}%`,
  top: `${props.item.videoY * 100}%`,
  transform: `translate(-50%, -50%) scale(${props.item.videoScale})`,
  maxWidth: `${OVERLAY_MEDIA_MAX_WIDTH * 100}%`,
  maxHeight: `${OVERLAY_MEDIA_MAX_HEIGHT * 100}%`,
}))

const selectionStyle = computed(() => {
  if (!bounds.value) return null
  return {
    left: `${bounds.value.left * 100}%`,
    top: `${bounds.value.top * 100}%`,
    width: `${bounds.value.width * 100}%`,
    height: `${bounds.value.height * 100}%`,
  }
})

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

function layerCenter(layer: OverlayLayer) {
  if (layer === 'text') return { x: props.item.textX, y: props.item.textY }
  if (layer === 'clock') return { x: props.item.clockX, y: props.item.clockY }
  if (layer === 'image') return { x: props.item.imageX, y: props.item.imageY }
  return { x: props.item.videoX, y: props.item.videoY }
}

function layerEl(layer: OverlayLayer) {
  if (layer === 'text') return textEl.value
  if (layer === 'clock') return clockEl.value
  if (layer === 'image') return imageEl.value
  return videoEl.value
}

function availableLayers(): OverlayLayer[] {
  const layers: OverlayLayer[] = []
  if (hasVideo.value) layers.push('video')
  if (hasImage.value) layers.push('image')
  if (hasClock.value) layers.push('clock')
  if (hasText.value) layers.push('text')
  return layers
}

function ensureSelection() {
  const layers = availableLayers()
  if (layers.length === 0) {
    selected.value = null
    return
  }
  if (!selected.value || !layers.includes(selected.value)) {
    selected.value = layers[layers.length - 1]!
  }
}

function clientToNorm(event: PointerEvent) {
  const stage = stageEl.value
  if (!stage) return null
  const rect = stage.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return null
  return {
    x: (event.clientX - rect.left) / rect.width,
    y: (event.clientY - rect.top) / rect.height,
    rect,
  }
}

function measureStageWidth() {
  const width = stageEl.value?.clientWidth ?? 0
  if (width > 0) stageWidth.value = width
}

function measureBounds() {
  measureStageWidth()
  const stage = stageEl.value
  const layer = selected.value
  const content = layer ? layerEl(layer) : null
  if (!stage || !content || !layer) {
    bounds.value = null
    return
  }
  const stageRect = stage.getBoundingClientRect()
  const contentRect = content.getBoundingClientRect()
  if (stageRect.width <= 0 || stageRect.height <= 0) {
    bounds.value = null
    return
  }
  const left = (contentRect.left - stageRect.left) / stageRect.width
  const top = (contentRect.top - stageRect.top) / stageRect.height
  const width = contentRect.width / stageRect.width
  const height = contentRect.height / stageRect.height
  bounds.value = {
    left: clamp(left, -0.2, 1.2),
    top: clamp(top, -0.2, 1.2),
    width: Math.max(width, 0.04),
    height: Math.max(height, 0.04),
  }
}

function hitHandle(x: number, y: number, b: NonNullable<typeof bounds.value>): ResizeHandle | null {
  const stage = stageEl.value
  if (!stage) return null
  const rect = stage.getBoundingClientRect()
  const tolX = 14 / rect.width
  const tolY = 14 / rect.height
  const points: Record<ResizeHandle, { x: number; y: number }> = {
    nw: { x: b.left, y: b.top },
    n: { x: b.left + b.width / 2, y: b.top },
    ne: { x: b.left + b.width, y: b.top },
    e: { x: b.left + b.width, y: b.top + b.height / 2 },
    se: { x: b.left + b.width, y: b.top + b.height },
    s: { x: b.left + b.width / 2, y: b.top + b.height },
    sw: { x: b.left, y: b.top + b.height },
    w: { x: b.left, y: b.top + b.height / 2 },
  }
  for (const key of HANDLE_KEYS) {
    const p = points[key]
    if (Math.abs(x - p.x) <= tolX && Math.abs(y - p.y) <= tolY) return key
  }
  return null
}

function pointInBounds(x: number, y: number, b: { left: number; top: number; width: number; height: number }) {
  return x >= b.left && x <= b.left + b.width && y >= b.top && y <= b.top + b.height
}

function layerHit(layer: OverlayLayer, x: number, y: number) {
  const stage = stageEl.value
  const content = layerEl(layer)
  if (!stage || !content) return false
  const stageRect = stage.getBoundingClientRect()
  const contentRect = content.getBoundingClientRect()
  if (stageRect.width <= 0 || stageRect.height <= 0) return false
  return pointInBounds(x, y, {
    left: (contentRect.left - stageRect.left) / stageRect.width,
    top: (contentRect.top - stageRect.top) / stageRect.height,
    width: contentRect.width / stageRect.width,
    height: contentRect.height / stageRect.height,
  })
}

function distFromCenter(x: number, y: number, cx: number, cy: number, rect: DOMRect) {
  return Math.max(Math.hypot((x - cx) * rect.width, (y - cy) * rect.height), 1)
}

function emitMove(layer: OverlayLayer, x: number, y: number) {
  if (layer === 'text') {
    emit('update:textX', x)
    emit('update:textY', y)
  } else if (layer === 'clock') {
    emit('update:clockX', x)
    emit('update:clockY', y)
  } else if (layer === 'image') {
    emit('update:imageX', x)
    emit('update:imageY', y)
  } else {
    emit('update:videoX', x)
    emit('update:videoY', y)
  }
}

function emitScale(layer: OverlayLayer, scale: number) {
  if (layer === 'image') emit('update:imageScale', scale)
  else if (layer === 'video') emit('update:videoScale', scale)
}

function onPointerMove(event: PointerEvent) {
  const state = drag.value
  if (!state) return
  const norm = clientToNorm(event)
  if (!norm) return

  if (state.mode === 'move') {
    emitMove(
      state.layer,
      clamp(state.origX + (norm.x - state.startX), 0.02, 0.98),
      clamp(state.origY + (norm.y - state.startY), 0.02, 0.98),
    )
  } else {
    const dist = distFromCenter(norm.x, norm.y, state.centerX, state.centerY, norm.rect)
    const ratio = dist / state.startDist
    if (state.layer === 'text') {
      emit('update:fontSize', clamp(Math.round(state.origFontSize * ratio), FONT_MIN, FONT_MAX))
    } else if (state.layer === 'clock') {
      emit('update:clockFontSize', clamp(Math.round(state.origFontSize * ratio), FONT_MIN, FONT_MAX))
    } else {
      emitScale(state.layer, clamp(state.origScale * ratio, SCALE_MIN, SCALE_MAX))
    }
  }
}

function endDrag() {
  if (!drag.value) return
  drag.value = null
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', endDrag)
  window.removeEventListener('pointercancel', endDrag)
  void nextTick(() => measureBounds())
}

function beginDrag(state: DragState, event: PointerEvent) {
  endDrag()
  drag.value = state
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', endDrag)
  window.addEventListener('pointercancel', endDrag)
  event.preventDefault()
}

function onStagePointerDown(event: PointerEvent) {
  if (event.button !== 0) return
  const norm = clientToNorm(event)
  if (!norm) return
  ensureSelection()
  measureBounds()

  const b = bounds.value
  if (b && selected.value) {
    const handle = hitHandle(norm.x, norm.y, b)
    if (handle) {
      const center = layerCenter(selected.value)
      beginDrag(
        {
          mode: 'resize',
          layer: selected.value,
          startDist: distFromCenter(norm.x, norm.y, center.x, center.y, norm.rect),
          origScale:
            selected.value === 'image'
              ? props.item.imageScale
              : selected.value === 'video'
                ? props.item.videoScale
                : 1,
          origFontSize:
            selected.value === 'clock' ? props.item.clockFontSize : props.item.fontSize,
          centerX: center.x,
          centerY: center.y,
        },
        event,
      )
      return
    }
  }

  // Prioridade: topo (texto/relógio) → imagem → vídeo.
  const hitOrder: OverlayLayer[] = ['text', 'clock', 'image', 'video']
  for (const layer of hitOrder) {
    if (!availableLayers().includes(layer)) continue
    if (!layerHit(layer, norm.x, norm.y)) continue
    selected.value = layer
    const center = layerCenter(layer)
    beginDrag(
      {
        mode: 'move',
        layer,
        startX: norm.x,
        startY: norm.y,
        origX: center.x,
        origY: center.y,
      },
      event,
    )
    void nextTick(() => measureBounds())
    return
  }
}

watch(
  () => [
    props.item.text,
    props.item.textColor,
    props.item.fontId,
    props.item.fontFamily,
    props.item.fontSize,
    props.item.textX,
    props.item.textY,
    props.item.imageFile?.relativePath,
    props.item.imageX,
    props.item.imageY,
    props.item.imageScale,
    props.item.videoFile?.relativePath,
    props.item.videoX,
    props.item.videoY,
    props.item.videoScale,
    props.item.clockEnabled,
    props.item.clockShowSeconds,
    props.item.clockFormat24h,
    props.item.clockFontId,
    props.item.clockFontFamily,
    props.item.clockFontSize,
    props.item.clockColor,
    props.item.clockBold,
    props.item.clockX,
    props.item.clockY,
  ],
  async () => {
    ensureSelection()
    await nextTick()
    requestAnimationFrame(() => measureBounds())
  },
  { immediate: true },
)

watch(
  () => props.item.clockEnabled === true,
  (enabled) => {
    if (enabled) {
      clockNow.value = Date.now()
      if (!clockTimer) {
        clockTimer = setInterval(() => {
          clockNow.value = Date.now()
          void nextTick(() => measureBounds())
        }, 1000)
      }
      return
    }
    if (clockTimer) {
      clearInterval(clockTimer)
      clockTimer = null
    }
  },
  { immediate: true },
)

onMounted(() => {
  ensureSelection()
  void nextTick(() => measureBounds())
  if (typeof ResizeObserver !== 'undefined' && stageEl.value) {
    resizeObserver = new ResizeObserver(() => measureBounds())
    resizeObserver.observe(stageEl.value)
  }
  window.addEventListener('resize', measureBounds)
})

onBeforeUnmount(() => {
  endDrag()
  if (clockTimer) {
    clearInterval(clockTimer)
    clockTimer = null
  }
  resizeObserver?.disconnect()
  resizeObserver = null
  window.removeEventListener('resize', measureBounds)
})
</script>

<template>
  <div class="overlay-stage">
    <p class="overlay-stage__hint">
      Clique na camada · arraste para mover · alças para redimensionar
    </p>
    <div
      ref="stageEl"
      class="overlay-stage__canvas"
      data-test="overlay-stage"
      @pointerdown="onStagePointerDown"
    >
      <video
        v-if="hasVideo"
        ref="videoEl"
        class="overlay-stage__content overlay-stage__media"
        :class="{ 'overlay-stage__content--active': selected === 'video' }"
        :src="videoUrl"
        muted
        playsinline
        autoplay
        preload="auto"
        :loop="item.loopVideo"
        :style="videoStyle"
        @loadeddata="measureBounds"
        @loadedmetadata="measureBounds"
        @error="measureBounds"
      />
      <img
        v-if="hasImage"
        ref="imageEl"
        class="overlay-stage__content overlay-stage__media"
        :class="{ 'overlay-stage__content--active': selected === 'image' }"
        :src="imageUrl"
        alt=""
        :style="imageStyle"
        @load="measureBounds"
      >
      <div
        v-if="hasClock"
        ref="clockEl"
        class="overlay-stage__content overlay-stage__text"
        :class="{ 'overlay-stage__content--active': selected === 'clock' }"
        :style="clockStyle"
      >
        {{ clockLabel }}
      </div>
      <div
        v-if="hasText"
        ref="textEl"
        class="overlay-stage__content overlay-stage__text"
        :class="{ 'overlay-stage__content--active': selected === 'text' }"
        :style="textStyle"
      >
        {{ item.text }}
      </div>
      <div
        v-if="!hasAny"
        class="overlay-stage__placeholder"
      >
        Adicione texto, horário, imagem ou vídeo para pré-visualizar
      </div>

      <div
        v-if="selectionStyle"
        class="overlay-stage__sel"
        :style="selectionStyle"
      >
        <span
          v-for="handle in HANDLE_KEYS"
          :key="handle"
          class="overlay-stage__handle"
          :class="`overlay-stage__handle--${handle}`"
        />
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.overlay-stage {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.overlay-stage__hint {
  margin: 0;
  font-size: 0.75rem;
  opacity: 0.75;
}

.overlay-stage__canvas {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 0.65rem;
  overflow: hidden;
  touch-action: none;
  user-select: none;
  cursor: default;
  background:
    linear-gradient(45deg, #1a1a1a 25%, transparent 25%) 0 0 / 1rem 1rem,
    linear-gradient(-45deg, #1a1a1a 25%, transparent 25%) 0 0.5rem / 1rem 1rem,
    linear-gradient(45deg, transparent 75%, #1a1a1a 75%) 0.5rem -0.5rem / 1rem 1rem,
    linear-gradient(-45deg, transparent 75%, #1a1a1a 75%) -0.5rem 0 / 1rem 1rem,
    #111;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 14%, transparent);
}

.overlay-stage__placeholder {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 1rem;
  text-align: center;
  font-size: 0.85rem;
  opacity: 0.55;
  pointer-events: none;
}

.overlay-stage__content {
  position: absolute;
  max-width: 90%;
  max-height: 90%;
  pointer-events: none;
}

.overlay-stage__text {
  margin: 0;
  text-align: center;
  font-weight: 700;
  line-height: 1.2;
  white-space: pre-wrap;
  text-shadow: 0 2px 8px rgb(0 0 0 / 0.55);
}

.overlay-stage__media {
  width: auto;
  height: auto;
  background: rgb(0 0 0 / 35%);
  object-fit: contain;
}

.overlay-stage__sel {
  position: absolute;
  box-sizing: border-box;
  border: 2px solid #4caf50;
  pointer-events: none;
  z-index: 2;
}

.overlay-stage__handle {
  position: absolute;
  width: 0.7rem;
  height: 0.7rem;
  border-radius: 0.15rem;
  background: #4caf50;
  border: 1px solid #fff;
  pointer-events: none;

  &--nw { left: 0; top: 0; transform: translate(-50%, -50%); cursor: nwse-resize; }
  &--n { left: 50%; top: 0; transform: translate(-50%, -50%); cursor: ns-resize; }
  &--ne { left: 100%; top: 0; transform: translate(-50%, -50%); cursor: nesw-resize; }
  &--e { left: 100%; top: 50%; transform: translate(-50%, -50%); cursor: ew-resize; }
  &--se { left: 100%; top: 100%; transform: translate(-50%, -50%); cursor: nwse-resize; }
  &--s { left: 50%; top: 100%; transform: translate(-50%, -50%); cursor: ns-resize; }
  &--sw { left: 0; top: 100%; transform: translate(-50%, -50%); cursor: nesw-resize; }
  &--w { left: 0; top: 50%; transform: translate(-50%, -50%); cursor: ew-resize; }
}
</style>

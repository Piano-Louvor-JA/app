<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

import { getDesktopBridge } from '@shared/services/desktop-bridge'
import { resolveMediaUrl } from '@shared/services/workspace-api'
import { loadLocalFont } from '@shared/services/font-loader'
import { DEFAULT_FONT_FAMILY } from '../data/font-catalog'
import {
  FUNDOS_VIDEO_RUNTIME_RECORD,
  fundosVideoCycle,
  fundosVideoRuntimeSignature,
  normalizeFundosVideoRuntime,
  type FundosVideoRuntime,
} from '@modules/albums/services/fundos-video-runtime'
import {
  wallpaperGradientToCss,
  type WallpaperGradient,
} from '../services/wallpaper-gradient'

type DesignLayer = {
  id: string
  kind: 'text' | 'logo' | 'clock'
  text?: string
  fontFamily?: string
  fontId?: string | null
  fontSize?: number
  bold?: boolean
  color?: string
  logoRelativePath?: string
  x?: number
  y?: number
  scale?: number
  showSeconds?: boolean
  format24h?: boolean
}

type WallpaperDesign = {
  bgRelativePath?: string | null
  gradient?: WallpaperGradient | null
  layers?: DesignLayer[]
}

const PREFS_RECORD = 'papel-de-parede-prefs'
const imageUrl = ref('')
const title = ref('Papel de parede')
const design = ref<WallpaperDesign | null>(null)
const fontFamilies = ref<Record<string, string>>({})
const now = ref(Date.now())
/** Vídeo de fundo dos Fundos Musicais (mudo, em loop) por cima do papel de parede. */
const fundoVideoPath = ref<string | null>(null)
/** Reprodução contínua: segue a fila (sem loop). Desligada: loop no mesmo vídeo. */
const fundoVideoLoop = ref(true)
let fundoRuntime: FundosVideoRuntime | null = null
let fundoSignature = ''
let fundoCycle = 0
let fundoIndex = 0

function playFundoAt(cycle: number, index: number) {
  if (!fundoRuntime) return
  let order = fundosVideoCycle(fundoRuntime, cycle)
  if (index >= order.length) {
    cycle += 1
    index = 0
    order = fundosVideoCycle(fundoRuntime, cycle)
  }
  fundoCycle = cycle
  fundoIndex = index
  fundoVideoPath.value = order[index] ?? null
}

function onFundoVideoEnded() {
  if (fundoVideoLoop.value) return
  playFundoAt(fundoCycle, fundoIndex + 1)
}
const fundoVideoUrl = computed(() => (fundoVideoPath.value ? resolveMediaUrl(fundoVideoPath.value) : ''))
let pollTimer: ReturnType<typeof setInterval> | null = null
let clockTimer: ReturnType<typeof setInterval> | null = null

const isComposed = computed(() => Boolean(design.value))
const bgUrl = computed(() => {
  const bg = design.value?.bgRelativePath?.trim()
  if (bg) return resolveMediaUrl(bg)
  return imageUrl.value
})
const usesGradient = computed(() => Boolean(design.value) && !design.value?.bgRelativePath?.trim())
const stageGradientStyle = computed(() => {
  if (!usesGradient.value) return undefined
  return { background: wallpaperGradientToCss(design.value?.gradient) }
})
const logoLayers = computed(() => design.value?.layers?.filter((l) => l.kind === 'logo') ?? [])
const textLayers = computed(() => design.value?.layers?.filter((l) => l.kind === 'text') ?? [])
const clockLayers = computed(() => design.value?.layers?.filter((l) => l.kind === 'clock') ?? [])

function formatClockLabel(layer: DesignLayer, at = now.value) {
  const showSeconds = layer.showSeconds === true
  const hour12 = layer.format24h === false
  return new Date(at).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: showSeconds ? '2-digit' : undefined,
    hour12,
  })
}

function composedFileName(relativePath: string) {
  if (!relativePath.includes('/composed/')) return null
  return relativePath.split('/').pop() || null
}

function layerStyle(layer: DesignLayer) {
  const family = fontFamilies.value[layer.id] || layer.fontFamily || DEFAULT_FONT_FAMILY
  return {
    left: `${(layer.x ?? 0.5) * 100}%`,
    top: `${(layer.y ?? 0.5) * 100}%`,
    color: layer.color || '#f5ebe0',
    fontSize: `calc(${layer.fontSize || 48} * 100vw / 1920)`,
    fontFamily: family,
    fontWeight: layer.bold ? 700 : 400,
    fontSynthesis: 'none' as const,
  }
}

function logoStyle(layer: DesignLayer) {
  const widthPct = 22 * (layer.scale || 1)
  return {
    left: `${(layer.x ?? 0.5) * 100}%`,
    top: `${(layer.y ?? 0.4) * 100}%`,
    width: `${widthPct}vw`,
  }
}

async function resolveLayerFonts(layers: DesignLayer[]) {
  const next: Record<string, string> = { ...fontFamilies.value }
  for (const layer of layers) {
    if (layer.kind !== 'text' && layer.kind !== 'clock') continue
    if (!layer.fontId) {
      next[layer.id] = layer.fontFamily || DEFAULT_FONT_FAMILY
      continue
    }
    try {
      next[layer.id] = await loadLocalFont(layer.fontId)
    } catch {
      next[layer.id] = layer.fontFamily || DEFAULT_FONT_FAMILY
    }
  }
  fontFamilies.value = next
}

async function loadComposedDesign(relativePath: string) {
  const fileName = composedFileName(relativePath)
  if (!fileName) {
    design.value = null
    return
  }
  const api = getDesktopBridge()?.papelDeParede
  const result = await api?.readComposedDesign?.(fileName)
  if (!result?.ok || !result.design || typeof result.design !== 'object') {
    design.value = null
    return
  }
  const next = result.design as WallpaperDesign
  design.value = next
  await resolveLayerFonts(Array.isArray(next.layers) ? next.layers : [])
}

async function refreshFundoVideo() {
  try {
    const data = await getDesktopBridge()?.workspace?.getRecord(FUNDOS_VIDEO_RUNTIME_RECORD)
    const runtime = normalizeFundosVideoRuntime(data)
    const signature = fundosVideoRuntimeSignature(runtime)
    if (signature === fundoSignature) return
    fundoSignature = signature
    if (!runtime.active) {
      fundoRuntime = null
      fundoVideoPath.value = null
      return
    }
    fundoRuntime = runtime
    fundoVideoLoop.value = runtime.playlist == null
    playFundoAt(0, 0)
  } catch {
    /* mantém o que está tocando */
  }
}

async function refresh() {
  void refreshFundoVideo()
  const bridge = getDesktopBridge()
  const prefs = await bridge?.workspace?.getRecord<{
    selectedRelativePath?: string | null
  }>(PREFS_RECORD)
  const relative = prefs?.selectedRelativePath?.trim()
  if (!relative) {
    imageUrl.value = ''
    design.value = null
    return
  }
  imageUrl.value = resolveMediaUrl(relative)
  const name = relative.split('/').pop() ?? ''
  title.value = name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ')
  await loadComposedDesign(relative)
}

function syncClockTimer() {
  if (clockLayers.value.length && !clockTimer) {
    now.value = Date.now()
    clockTimer = setInterval(() => {
      now.value = Date.now()
    }, 1000)
    return
  }
  if (!clockLayers.value.length && clockTimer) {
    clearInterval(clockTimer)
    clockTimer = null
  }
}

watch(clockLayers, () => {
  syncClockTimer()
})

onMounted(() => {
  void refresh()
  pollTimer = setInterval(() => {
    void refresh()
  }, 1500)
})

onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer)
  if (clockTimer) clearInterval(clockTimer)
})
</script>

<template>
  <div class="wallpaper-projection" aria-label="Papel de parede de projeção">
    <template v-if="isComposed">
      <div
        class="wallpaper-projection__stage"
        :class="{ 'wallpaper-projection__stage--gradient': usesGradient }"
        :style="stageGradientStyle"
      >
        <img
          v-if="bgUrl && design?.bgRelativePath"
          class="wallpaper-projection__img"
          :src="bgUrl"
          alt=""
        >
        <img
          v-for="layer in logoLayers"
          :key="layer.id"
          class="wallpaper-projection__logo"
          :src="layer.logoRelativePath ? resolveMediaUrl(layer.logoRelativePath) : ''"
          alt=""
          :style="logoStyle(layer)"
        >
        <div
          v-for="layer in textLayers"
          :key="layer.id"
          class="wallpaper-projection__text"
          :style="layerStyle(layer)"
        >
          {{ layer.text || '' }}
        </div>
        <div
          v-for="layer in clockLayers"
          :key="layer.id"
          class="wallpaper-projection__text"
          :style="layerStyle(layer)"
        >
          {{ formatClockLabel(layer) }}
        </div>
      </div>
    </template>

    <img
      v-else-if="imageUrl"
      class="wallpaper-projection__img"
      :src="imageUrl"
      :alt="title"
    >
    <div
      v-else-if="!fundoVideoUrl"
      class="wallpaper-projection__empty"
    >
      Sem papel de parede selecionado
    </div>

    <Transition name="wallpaper-fundo-video">
      <video
        v-if="fundoVideoUrl"
        :key="fundoVideoUrl"
        class="wallpaper-projection__video"
        :src="fundoVideoUrl"
        autoplay
        :loop="fundoVideoLoop"
        muted
        playsinline
        disablepictureinpicture
        data-testid="fundo-video"
        @ended="onFundoVideoEnded"
      />
    </Transition>
  </div>
</template>

<style scoped lang="scss">
.wallpaper-projection {
  position: relative;
  width: 100vw;
  height: 100vh;
  margin: 0;
  background: #000;
  overflow: hidden;
}

.wallpaper-projection__stage {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
}

.wallpaper-projection__stage--gradient {
  background: linear-gradient(180deg, #2a1f1a 0%, #5c3d2e 100%);
}

.wallpaper-projection__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.wallpaper-projection__logo {
  position: absolute;
  transform: translate(-50%, -50%);
  height: auto;
  object-fit: contain;
  pointer-events: none;
}

.wallpaper-projection__text {
  position: absolute;
  transform: translate(-50%, -50%);
  text-align: center;
  line-height: 1.15;
  letter-spacing: 0.02em;
  text-shadow: 0 2px 12px rgb(0 0 0 / 0.45);
  pointer-events: none;
  white-space: pre-wrap;
  max-width: 90vw;
}

.wallpaper-projection__video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  background: #000;
  pointer-events: none;
}

.wallpaper-fundo-video-enter-active,
.wallpaper-fundo-video-leave-active {
  transition: opacity 1.2s ease;
}

.wallpaper-fundo-video-enter-from,
.wallpaper-fundo-video-leave-to {
  opacity: 0;
}

.wallpaper-projection__empty {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  color: #bbb;
  font-family: Georgia, 'Times New Roman', serif;
  font-size: clamp(1rem, 2.4vw, 1.6rem);
}
</style>

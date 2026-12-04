<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue'
import {
  getLibrasAvatar,
  isLibrasSubtitleEnabled,
  getLibrasSpeed,
  DEFAULT_LIBRAS_APPEARANCE,
  librasSizeCss,
  librasCornerCss,
  librasBackdropCss,
  type LibrasAvatar,
  type LibrasSize,
  type LibrasCorner,
  type LibrasBackdrop,
} from '../services/libras-preferences'
import { prepareGlossForPlayback } from '../services/libras-trie'

/** Cache-bust: index.html/playerweb.json mudam sem hash no Vite public/. */
const VLIBRAS_UNITY_URL = '/vlibras/index.html?v=transparent-3'
const props = defineProps<{
  compact?: boolean
  avatar?: LibrasAvatar
  visible?: boolean
  subtitle?: boolean
  speed?: number
  size?: LibrasSize
  corner?: LibrasCorner
  backdrop?: LibrasBackdrop
}>()
const ready = ref(false)
const iframeEl = ref<HTMLIFrameElement | null>(null)
const fingerspellingCaption = ref('')
let pendingGloss = ''
let settingsApplied = false
let playSequence = 0
let playingGloss = ''

const avatar = (): LibrasAvatar => props.avatar ?? getLibrasAvatar()
const subtitle = (): boolean => props.subtitle ?? isLibrasSubtitleEnabled()
const speed = (): number => props.speed ?? getLibrasSpeed()
const effectiveBackdrop = computed(
  () => props.backdrop ?? DEFAULT_LIBRAS_APPEARANCE.backdrop,
)

const compactStyle = computed(() => {
  if (!props.compact) return undefined
  const size = props.size ?? DEFAULT_LIBRAS_APPEARANCE.size
  const corner = props.corner ?? DEFAULT_LIBRAS_APPEARANCE.corner
  return {
    ...librasSizeCss(size),
    ...librasCornerCss(corner),
    background: librasBackdropCss(effectiveBackdrop.value),
  }
})

/**
 * O build WebGL do VLibras limpa a câmera em branco opaco mesmo com
 * alpha:true no JSON. `darken` faz o branco sumir e revela o fundo da
 * projeção (ou a placa soft/solid atrás do iframe).
 */
const punchWhite = computed(() => Boolean(props.compact))

function sendToUnity(object: string, method: string, param: string | number = '') {
  iframeEl.value?.contentWindow?.postMessage({ type: 'unity', object, method, params: param }, '*')
}

/**
 * O Unity não tem `toggleSubtitle`: no player oficial isso é JS que guarda o
 * estado e manda `setSubtitlesState` com 0/1. Enviar o estado absoluto.
 */
function applySubtitle(enabled: boolean) {
  sendToUnity('PlayerManager', 'setSubtitlesState', enabled ? 1 : 0)
}

/** Único ponto de envio: idempotente por glosa (nunca reenvia a mesma em execução). */
function playPreparedGloss(gloss: string) {
  if (gloss === playingGloss && (ready.value || pendingGloss === gloss)) return
  if (!ready.value) pendingGloss = gloss
  else {
    playingGloss = gloss
    sendToUnity('PlayerManager', 'playNow', gloss)
  }
}

async function prepareAndPlay(gloss: string) {
  const sequence = ++playSequence
  try {
    const playback = await prepareGlossForPlayback(gloss)
    if (sequence !== playSequence) return
    if (!playback) {
      // glosa vazia: nenhum playNow com payload vazio (REWORK 2)
      fingerspellingCaption.value = ''
      return
    }
    fingerspellingCaption.value = playback.fingerspelled.map((token) => `soletrando: ${token}`).join(' · ')
    playPreparedGloss(playback.gloss)
  } catch {
    if (sequence !== playSequence) return
    fingerspellingCaption.value = ''
    // falha no prepare: NÃO toca glosa crua — fica em silêncio (SPEC AC-1: lookup antes de playNow).
  }
}

function onUnityMessage(event: MessageEvent) {
  if (event.source !== iframeEl.value?.contentWindow || event.data?.type !== 'unity_event') return
  if (event.data.event === 'on_load_player') {
    ready.value = true
    sendToUnity('PlayerManager', 'setBaseUrl', 'https://dicionario2.vlibras.gov.br/2018.3.1/WEBGL/BR/')
    sendToUnity('PlayerManager', 'Change', avatar())
    applySubtitle(subtitle())
    if (pendingGloss) {
      const gloss = pendingGloss
      pendingGloss = ''
      playPreparedGloss(gloss)
    }
  }
  if (event.data.event === 'on_playing_state_change') {
    const data = event.data.data as string[] | undefined
    if (data?.[0] === 'True' && !settingsApplied) {
      settingsApplied = true
      sendToUnity('PlayerManager', 'setSlider', speed())
      // Unity reaplica ajustes no 1º play (mesmo motivo do setSlider aqui).
      applySubtitle(subtitle())
    }
  }
}

watch(() => props.avatar, (next) => { if (next && ready.value) sendToUnity('PlayerManager', 'Change', next) })
watch(() => props.speed, (next) => { if (next !== undefined && ready.value) sendToUnity('PlayerManager', 'setSlider', Number(next)) })
watch(() => props.subtitle, (next) => { if (next !== undefined && ready.value) applySubtitle(next) })

function playGloss(gloss: string) {
  void prepareAndPlay(gloss)
}
function stop() { if (ready.value) sendToUnity('PlayerManager', 'stopAll') }

onMounted(() => window.addEventListener('message', onUnityMessage))
onUnmounted(() => {
  stop()
  window.removeEventListener('message', onUnityMessage)
})

defineExpose({ ready, playGloss, stop })
</script>

<template>
  <div
    class="vlibras-unity"
    :class="{
      'vlibras-unity--compact': props.compact,
      'vlibras-unity--hidden': props.visible === false,
      'vlibras-unity--punch-white': punchWhite,
    }"
    :style="compactStyle"
    data-testid="vlibras-unity-player"
  >
    <iframe
      ref="iframeEl"
      :src="VLIBRAS_UNITY_URL"
      sandbox="allow-scripts allow-same-origin allow-pointer-lock"
      allow="autoplay"
      allowtransparency="true"
      title="Intérprete VLibras (Ícaro)"
      class="vlibras-unity-iframe"
    />
    <span v-if="fingerspellingCaption" class="sr-only" aria-live="polite">{{ fingerspellingCaption }}</span>
  </div>
</template>

<style scoped>
.vlibras-unity { position: relative; width: 100%; aspect-ratio: 4 / 3; background: transparent; border-radius: 8px; overflow: hidden; }
.vlibras-unity--compact {
  position: absolute;
  right: 1.2vmin;
  bottom: 1.2vmin;
  width: 14vmin;
  height: 18vmin;
  min-width: 160px;
  min-height: 200px;
  aspect-ratio: auto;
  border-radius: clamp(12px, 1.6vmin, 20px);
  z-index: 5;
  pointer-events: none;
}
.vlibras-unity--hidden { visibility: hidden; opacity: 0; }
.vlibras-unity-iframe {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  background: transparent !important;
  background-color: transparent !important;
  color-scheme: only light;
}
/* Build Unity do gov pinta branco opaco; darken descarta o branco. */
.vlibras-unity--punch-white .vlibras-unity-iframe {
  mix-blend-mode: darken;
}
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; }
</style>

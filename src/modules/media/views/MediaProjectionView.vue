<script setup lang="ts">
import {
  MEDIA_RUNTIME_CHANNEL,
  MEDIA_RUNTIME_STORAGE_KEY,
  normalizeMediaRuntime,
  readMediaRuntimeFromStorage,
  shouldApplyMediaRuntime,
} from '../services/media-runtime'
import { stripHtmlBreaks } from '../services/media-slides'
import '@styles/screen-transitions.css'
import type { MediaProjectionRuntime } from '../types/media'
import { DEFAULT_MEDIA_PROJECTION } from '../types/media'
import VLibrasUnityPlayer from '../../libras/components/VLibrasUnityPlayer.vue'
import { useLibrasLive } from '../../libras/composables/useLibrasLive'
import {
  isLibrasEnabled,
  getLibrasAvatar,
  isLibrasSubtitleEnabled,
  getLibrasSpeed,
  getLibrasSize,
  getLibrasCorner,
} from '../../libras/services/libras-preferences'
import { BROWSER_STORAGE_KEYS } from '@shared/constants/storage-keys'
import MediaStageRenderer from '../components/MediaStageRenderer.vue'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

const runtime = ref<MediaProjectionRuntime>({ ...DEFAULT_MEDIA_PROJECTION })

// F-B.2: intérprete Ícaro no canto — tradução ao vivo do slide (Libras ON).
// HOTFIX: libras.enabled ignorado — :visible era só runtime.active; avatar
// aparecia na projeção mesmo com Libras desativada. Agora reativo via storage
// (prefs userPreferences mudam de outra janela e a projeção reavalia).
const librasEnabled = ref(isLibrasEnabled())
const librasAvatar = ref(getLibrasAvatar())
const librasSubtitle = ref(isLibrasSubtitleEnabled())
const librasSpeed = ref(getLibrasSpeed())
const librasSize = ref(getLibrasSize())
const librasCorner = ref(getLibrasCorner())
function refreshLibrasPrefs(): void {
  librasEnabled.value = isLibrasEnabled()
  librasAvatar.value = getLibrasAvatar()
  librasSubtitle.value = isLibrasSubtitleEnabled()
  librasSpeed.value = getLibrasSpeed()
  librasSize.value = getLibrasSize()
  librasCorner.value = getLibrasCorner()
  if (!librasEnabled.value) unityPlayer.value?.stop()
}
const unityPlayer = ref<InstanceType<typeof VLibrasUnityPlayer> | null>(null)
const lyric = computed(() => stripHtmlBreaks(runtime.value.lyric))
const liveLyric = computed(() => (runtime.value.active && !runtime.value.isCover ? lyric.value : ''))
// HOTFIX: disabled => sem gloss (e o watch do gloss já chama stop())
const librasLive = useLibrasLive(liveLyric, computed(() => runtime.value.active && librasEnabled.value))
watch(librasLive.gloss, (gloss) => {
  if (gloss) unityPlayer.value?.playGloss(gloss)
  else unityPlayer.value?.stop()
})

function applyRuntime(raw: unknown) {
  const next = normalizeMediaRuntime(raw)
  if (!shouldApplyMediaRuntime(runtime.value, next)) return
  runtime.value = next
}

function onStorage(event: StorageEvent) {
  if (event.key === BROWSER_STORAGE_KEYS.userPreferences) refreshLibrasPrefs()
  if (event.key !== MEDIA_RUNTIME_STORAGE_KEY || !event.newValue) return
  try {
    applyRuntime(JSON.parse(event.newValue) as unknown)
  } catch {
    // ignore
  }
}

let channel: BroadcastChannel | null = null

onMounted(() => {
  applyRuntime(readMediaRuntimeFromStorage())

  try {
    channel = new BroadcastChannel(MEDIA_RUNTIME_CHANNEL)
    channel.onmessage = (event) => {
      applyRuntime(event.data)
    }
  } catch {
    // BroadcastChannel indisponível
  }

  window.addEventListener('storage', onStorage)
})

onUnmounted(() => {
  window.removeEventListener('storage', onStorage)
  channel?.close()
  channel = null
})

// Host (SPEC vozes-editor-preview-wysiwyg v1.0.0, RF-2.2): o visual inteiro
// vive no MediaStageRenderer — MESMA árvore/classes/estilos do operador.
// Inativa: só o fundo (como antes — conteúdo e frame não renderizam).
const stageProps = computed(() => {
  const r = runtime.value
  if (!r.active) {
    return {
      title: '',
      subtitle: '',
      lyric: '',
      auxLyric: '',
      isCover: false,
      isRepeated: false,
      hymnNumber: null as number | null,
      imageUrl: r.imageUrl,
      frameDataUrl: null as string | null,
    }
  }
  return {
    title: r.title,
    subtitle: r.subtitle,
    lyric: r.lyric,
    auxLyric: r.auxLyric,
    isCover: r.isCover,
    isRepeated: r.isRepeated,
    hymnNumber: r.hymnNumber,
    imageUrl: r.imageUrl,
    frameDataUrl: r.frameDataUrl,
  }
})
</script>

<template>
  <div class="media-projection media-projection--host">
    <MediaStageRenderer
      variant="projection"
      v-bind="stageProps"
    />
  </div>
  <!-- F-B.2: intérprete Ícaro compacto — MONTADO sempre (prewarm: Unity
       carrega fora do timing da música), VISÍVEL só com faixa ativa -->
  <VLibrasUnityPlayer
    ref="unityPlayer"
    compact
    :visible="runtime.active && librasEnabled"
    :avatar="librasAvatar"
    :subtitle="librasSubtitle"
    :speed="librasSpeed"
    :size="librasSize"
    :corner="librasCorner"
  />
</template>

<style scoped lang="scss">
/* Host da projeção: ocupa a viewport inteira; o renderer preenche 100% e
   traz todo o visual (bg, conteúdo, frame) e o container-type p/ cqw. */
.media-projection--host {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
}
</style>

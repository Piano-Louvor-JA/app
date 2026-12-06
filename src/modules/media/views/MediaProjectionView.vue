<script setup lang="ts">
import { useProjectionFont } from '@modules/settings/composables/useProjectionFont'
import { computed, onMounted, onUnmounted, ref, watch, nextTick } from 'vue'

import {
  MEDIA_RUNTIME_CHANNEL,
  MEDIA_RUNTIME_STORAGE_KEY,
  normalizeMediaRuntime,
  readMediaRuntimeFromStorage,
  shouldApplyMediaRuntime,
} from '../services/media-runtime'
import { stripHtmlBreaks } from '../services/media-slides'
import { coverTitleTextShadow } from '../services/media-cover-style'
import { readEffectiveStageSettings, subscribeStageSettings } from '../../settings/services/stage-settings-runtime'
import type { StageSettings } from '../../settings/types/stage-settings'
import { bibleTransitionMs, effectiveLyricTransition, resolveBackgroundImage, stageFlexAlign,
  stageBgCss } from '../../settings/types/stage-settings'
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

const runtime = ref<MediaProjectionRuntime>({ ...DEFAULT_MEDIA_PROJECTION })

// Personalização do Palco (escopo hymns)
const stage = ref<StageSettings>(readEffectiveStageSettings('hymns'))
let unsubStage: (() => void) | null = null

let channel: BroadcastChannel | null = null

const lyric = computed(() => stripHtmlBreaks(runtime.value.lyric))
// SOLUÇÃO EZEQUIAS (web, 3dc37df): SEM fit JS. white-space:pre-line no CSS
// faz as quebras \n virarem linhas E o texto fluir até a max-width antes
// de quebrar — quebra natural do browser, largura sempre aproveitada.
// Título grande SÓ no slide de capa (cover) — slide de letra vazio não deve
// renderizar o nome da música no meio do hino (slides de solfejo/pausa são
// filtrados no buildMediaSlides, mas qualquer slide vazio residual não vira título).
const showTitle = computed(() => runtime.value.isCover)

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

onMounted(() => {
  applyRuntime(readMediaRuntimeFromStorage())

  unsubStage = subscribeStageSettings(() => {
    stage.value = readEffectiveStageSettings('hymns')
  })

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
  unsubStage?.()
  channel?.close()
  channel = null
})

const stageStyle = computed(() => ({
  backgroundColor: stageBgCss(stage.value.backgroundColor),
  '--scr-transition-ms': `${bibleTransitionMs(stage.value.lyricTransitionSpeed)}ms`,
}))

const transitionName = computed(() => `scr-${effectiveLyricTransition(stage.value)}`)
// noFx: removido do :css do <Transition> (deadlock out-in quando css=false —
// mesmo fix do c563f834 no MediaSlideStage). scr-none resolve via CSS.

// BG custom do Palco tem prioridade sobre a capa do álbum (como o APK).
const bgImage = computed(
  () => resolveBackgroundImage(stage.value.backgroundImage) ?? runtime.value.imageUrl,
)

const contentStyle = computed(() => stageFlexAlign(stage.value))

const textStyle = computed(() => ({
  color: stage.value.textColor ?? undefined,
  fontSize: `${(stage.value.fontSize / 1920) * 100}cqw`,
  fontWeight: String(stage.value.fontWeight),
  textAlign: stage.value.textAlign,
  textShadow: stage.value.textShadow
    ? `0 0 ${(stage.value.shadowBlur / 108) * 100}cqw rgba(0,0,0,${stage.value.shadowIntensity})`
    : 'none',
}))

// Título (capa) com personalização própria; fallback = estilo geral.
// Cor/box: SEM default inline — a classe --cover (amarelo, sem caixa) só
// vale quando o usuário NÃO personalizou; personalização vence (14/10).
const titleColor = computed(
  () => stage.value.titleTextColor ?? stage.value.textColor ?? '#f6c32a',
)

const coverSubtitle = computed(() => {
  const subtitle = runtime.value.subtitle.trim()
  const title = runtime.value.title.trim()
  if (!subtitle || subtitle.localeCompare(title, undefined, { sensitivity: 'accent' }) === 0) {
    return ''
  }
  return subtitle
})

const titleStyle = computed(() => {
  const st = stage.value
  return {
    ...textStyle.value,
    fontSize: `${((st.titleFontSize ?? st.fontSize) / 1920) * 100}cqw`,
    fontWeight: String(st.titleFontWeight ?? st.fontWeight),
    color: st.titleTextColor ?? st.textColor ?? undefined,
    textShadow: coverTitleTextShadow(Boolean(st.titleTextShadow ?? st.textShadow), titleColor.value),
    textTransform: st.titleUpperCase ? 'uppercase' : 'none',
  }
})
// Hinário: nome do hinário acima do número (Personalização → nome do hinário).
const hymnalNameStyle = computed(() => ({
  fontSize: `${+(((stage.value.hymnalNameSize ?? 28) / 1920) * 100).toFixed(4)}cqw`,
  ...(stage.value.hymnalNameColor ? { color: stage.value.hymnalNameColor } : {}),
}))

// Hinário: número do hino grande acima do título (Personalização → número do hino).
const showHymnNumber = computed(
  () => runtime.value.hymnNumber != null && stage.value.hymnNumberShow !== false,
)
const hymnNumberStyle = computed(() => ({
  fontSize: `${+(((stage.value.hymnNumberSize ?? 200) / 1920) * 100).toFixed(4)}cqw`,
  fontWeight: String(stage.value.titleFontWeight ?? 800),
  textShadow: titleStyle.value.textShadow,
}))

// Caixa no título: default = SEM caixa (padrão capa amarela 14/10 Rafael);
// só aparece quando o usuário liga 'titleTextBox'.
const titleBoxStyle = computed(() =>
  stage.value.titleTextBox
    ? {
        ...boxStyle.value,
        padding: '1.6vmin 1.8vmin',
      }
    : {},
)

// Estrofes com personalização própria; fallback = estilo geral.
const lyricStyle = computed(() => {
  const st = stage.value
  return {
    ...textStyle.value,
    fontSize: `${((st.lyricFontSize ?? st.fontSize) / 1920) * 100}cqw`,
    fontWeight: String(st.lyricFontWeight ?? st.fontWeight),
    color: st.lyricTextColor ?? st.textColor ?? undefined,
    textShadow: (st.lyricTextShadow ?? st.textShadow)
      ? `0 0 ${(st.shadowBlur / 108) * 100}cqw rgba(0,0,0,${st.shadowIntensity})`
      : 'none',
    textTransform: st.lyricUpperCase ? 'uppercase' : 'none',
  }
})
const boxStyle = computed(() =>
  stage.value.textBox
    ? {
        backgroundColor: `rgba(24,24,24,${stage.value.boxOpacity})`,
        border: stage.value.boxBorder ? 'clamp(2px, 0.2vmin, 4px) solid rgba(255,255,255,0.85)' : 'none',
        // Padrão folha característico do design
        borderRadius: 'clamp(14px, 2.4vmin, 32px) 0 clamp(14px, 2.4vmin, 32px) 0',
        backdropFilter: 'blur(16px)',
        '-webkit-backdrop-filter': 'blur(16px)',
      }
    : {},
)

const projectionFontStyle = useProjectionFont('hymns')
</script>

<template>
  <div
    class="media-projection"
    :style="[stageStyle, projectionFontStyle]"
  >
    <div
      v-if="bgImage"
      class="media-projection__bg"
      :style="{ backgroundImage: `url(${bgImage})` }"
      aria-hidden="true"
    />

    <div
      v-if="runtime.active"
      class="media-projection__content"
      :style="contentStyle"
    >
      <Transition
        :name="transitionName"
        mode="out-in"
      >
        <div
          v-if="showTitle"
          :key="`title|${runtime.title}`"
          class="media-projection__titlecard"
          :class="{ 'media-projection__titlecard--boxed': stage.titleTextBox }"
          :style="{ color: titleColor }"
        >
          <span
            class="media-projection__titlemark media-projection__titlemark--tl"
            aria-hidden="true"
          />
          <span
            class="media-projection__titlemark media-projection__titlemark--br"
            aria-hidden="true"
          />
          <p
            v-if="coverSubtitle && stage.hymnalNameShow !== false"
            class="media-projection__kicker"
            :style="hymnalNameStyle"
          >{{ coverSubtitle }}</p>
          <p
            v-if="showHymnNumber"
            class="media-projection__hymn-number"
            :style="hymnNumberStyle"
          >{{ runtime.hymnNumber }}</p>
          <p
            class="media-projection__title media-projection__title--cover"
            :style="[titleStyle, titleBoxStyle]"
          >
            {{ runtime.title }}
          </p>
        </div>
      </Transition>
      <Transition
        :name="transitionName"
        mode="out-in"
      >
        <div
          v-if="lyric && !runtime.isCover"
          :key="`lyric|${lyric}`"
          class="media-projection__lyric-wrap"
        >
          <p
            class="media-projection__lyric"
            :class="{ 'media-projection__lyric--repeated': runtime.isRepeated }"
            :style="[lyricStyle, boxStyle]"
          >{{ lyric }}</p>
          <p
            v-if="runtime.auxLyric"
            class="media-projection__lyric-aux"
          >{{ runtime.auxLyric }}</p>
        </div>
      </Transition>
    </div>
  </div>
  <div
    v-if="runtime.active && runtime.frameDataUrl"
    class="media-projection__frame"
    :style="{
      backgroundImage: `url(${runtime.frameDataUrl})`,
      filter: 'brightness(1) saturate(1) contrast(1) blur(0px)',
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    }"
    aria-hidden="true"
  />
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
.media-projection__hymn-number {
  margin: 0;
  line-height: 1;
  letter-spacing: 0.02em;
  font-variant-numeric: tabular-nums;
}

.media-projection {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  background: #000;
  color: #fff;
  /* container p/ unidades cqw do stage-settings */
  container-type: size;
}

.media-projection__bg {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
}

.media-projection__content {
  position: relative;
  z-index: 1;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1.25rem;
  /* Margem lateral da letra: 4vw de cada lado (igual às TVs). */
  padding: 4vw;
  text-align: center;
}

/* Reflexo das personalizações (05/10 Rafael): fonte/cor/sombra/caixa vêm
   das settings via :style (lyricStyle/titleStyle/boxStyle) — o CSS aqui só
   dá o esqueleto. NADA fixo de cor/borda/fundo que compita com o :style. */
.media-projection__lyric-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.2vmin;
  max-width: 100%;
}

.media-projection__title,
.media-projection__lyric {
  margin: 0;
  width: fit-content;
  /* Sem teto em px: fonte grande usa toda a largura (menos a margem). */
  max-width: 100%;
  padding: 1.6vmin 1.8vmin;
  border-radius: clamp(14px, 2.4vmin, 32px) 0
    clamp(14px, 2.4vmin, 32px) 0;
  line-height: 1.4;
  letter-spacing: 0.03em;
  text-align: center;
  /* Ezequias/web: quebras \n viram linhas; o resto flui até a max-width */
  white-space: pre-line;
}

/* RF-1 (SPEC rep-pausas-vozes v1.0.0): estrofe repetida — cor "texto
   repetido" do Delphi ($000b4ef ~ azul menos saturado). :style de settings
   vence se definir cor. */
.media-projection__lyric--repeated {
  color: rgb(79 132 235) !important;
  opacity: 0.72;
}

/* RF-3: linha auxiliar de vozes (HOMENS:/MULHERES:/TODOS:) — abaixo da
   letra, ~55% do corpo, cor repetido (paridade Delphi LETRA_AUX). */
.media-projection__lyric-aux {
  margin: 0;
  max-width: 100%;
  color: rgb(79 132 235);
  font-size: 55%;
  font-weight: 700;
  letter-spacing: 0.06em;
  line-height: 1.2;
  text-align: center;
  text-transform: uppercase;
  white-space: pre-line;
}


.media-projection__title--cover {
  border: none;
  background: transparent;
  box-shadow: none;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  color: #f6c32a;
  font-weight: 900;
  line-height: 1.15;
  letter-spacing: 0.04em;
}

.media-projection__titlecard {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.8cqw;
  max-width: 100%;
  padding: 3.6cqw 5cqw 3.8cqw;
  text-align: center;
  animation: media-titlecard-in 780ms cubic-bezier(0.22, 1, 0.36, 1) both;

  &::before {
    content: '';
    position: absolute;
    z-index: -1;
    left: 50%;
    top: 52%;
    width: 96cqw;
    height: 42cqw;
    transform: translate(-50%, -50%);
    background: radial-gradient(
      ellipse at center,
      rgb(0 0 0 / 0.34) 0%,
      rgb(0 0 0 / 0.14) 46%,
      rgb(0 0 0 / 0.05) 72%,
      transparent 100%
    );
    filter: blur(1.4cqw);
    pointer-events: none;
  }

  &--boxed {
    padding: 0;

    &::before,
    .media-projection__titlemark {
      display: none;
    }
  }
}

.media-projection__titlemark {
  position: absolute;
  width: 3.6cqw;
  height: 3.6cqw;
  pointer-events: none;

  &--tl {
    top: 0.2cqw;
    left: 0.2cqw;
    border-top: 0.28cqw solid currentColor;
    border-left: 0.28cqw solid currentColor;
    border-top-left-radius: 2cqw;
  }

  &--br {
    right: 0.2cqw;
    bottom: 0.2cqw;
    border-right: 0.28cqw solid currentColor;
    border-bottom: 0.28cqw solid currentColor;
    border-bottom-right-radius: 2cqw;
  }
}

.media-projection__kicker {
  margin: 0;
  max-width: 100%;
  padding-left: 0.34em;
  color: #fff;
  font-size: 1.45cqw;
  font-weight: 700;
  letter-spacing: 0.34em;
  line-height: 1.2;
  text-transform: uppercase;
  text-shadow: 0 0.08em 0.22em rgb(0 0 0 / 0.85);
}

@keyframes media-titlecard-in {
  from {
    opacity: 0;
    transform: translateY(1.2cqw);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .media-projection__titlecard {
    animation: none;
  }
}
</style>

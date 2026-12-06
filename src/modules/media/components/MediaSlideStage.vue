<script setup lang="ts">
import { useProjectionFont } from '@modules/settings/composables/useProjectionFont'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { stripHtmlBreaks } from '../services/media-slides'
import { coverTitleTextShadow } from '../services/media-cover-style'
import { readEffectiveStageSettings, subscribeStageSettings } from '../../settings/services/stage-settings-runtime'
import '@styles/screen-transitions.css'
import {
  bibleTransitionMs,
  effectiveLyricTransition,
  resolveBackgroundImage,
  stageBgCss,
  stageFlexAlign,
  type StageSettings,
} from '../../settings/types/stage-settings'

const props = defineProps<{
  lyric: string
  title: string
  imageUrl: string | null
  subtitle?: string
  isCover?: boolean
  /** Vozes: label auxiliar (ex.: "Mulheres:") — paridade com a projeção. */
  auxLyric?: string
  /** Hinário: número do hino (capa). */
  hymnNumber?: number | null
}>()

const { t } = useI18n()

// Paridade: palco do operador é a superfície de REFERÊNCIA — lê as mesmas
// StageSettings do scope 'hymns' que a projeção e os receivers aplicam.
const stage = ref<StageSettings>(readEffectiveStageSettings('hymns'))
let unsubStage: (() => void) | null = null
onMounted(() => {
  unsubStage = subscribeStageSettings(() => {
    stage.value = readEffectiveStageSettings('hymns')
  })
})
onUnmounted(() => unsubStage?.())

const plainLyric = computed(() => stripHtmlBreaks(props.lyric))
const showTitleAsLyric = computed(
  () => Boolean(props.isCover) || (!plainLyric.value && Boolean(props.title)),
)
// Título (capa) com personalização própria; fallback = estilo geral.
const titleColor = computed(
  () => stage.value.titleTextColor ?? stage.value.textColor ?? '#f6c32a',
)

const coverSubtitle = computed(() => {
  const subtitle = (props.subtitle ?? '').trim()
  const title = (props.title ?? '').trim()
  if (!subtitle || subtitle.localeCompare(title, undefined, { sensitivity: 'accent' }) === 0) {
    return ''
  }
  return subtitle
})

const titleStyle = computed(() => {
  const s = stage.value
  return {
    color: titleColor.value,
    fontSize: `${((s.titleFontSize ?? s.fontSize) / 1920) * 100}cqw`,
    fontWeight: String(s.titleFontWeight ?? s.fontWeight),
    textAlign: s.textAlign,
    textTransform: s.titleUpperCase ? 'uppercase' : 'none',
    textShadow: coverTitleTextShadow(Boolean(s.titleTextShadow ?? s.textShadow), titleColor.value),
    ...(s.titleTextBox
      ? {
          backgroundColor: `rgba(24,24,24,${s.boxOpacity})`,
          border: s.boxBorder
            ? 'clamp(2px, 0.2vmin, 4px) solid rgba(255,255,255,0.85)'
            : 'none',
          borderRadius: 'clamp(14px, 2.4vmin, 32px) 0 clamp(14px, 2.4vmin, 32px) 0',
          backdropFilter: 'blur(16px)',
          '-webkit-backdrop-filter': 'blur(16px)',
        }
      : {}),
    padding: '1.6vmin 1.8vmin',
  } as Record<string, string>
})

// Hinário: número do hino grande acima do título (mesma regra da projeção).
const showHymnNumber = computed(
  () => Boolean(props.isCover) && props.hymnNumber != null && stage.value.hymnNumberShow !== false,
)
const hymnNumberStyle = computed(() => ({
  fontSize: `${+(((stage.value.hymnNumberSize ?? 200) / 1920) * 100).toFixed(4)}cqw`,
  fontWeight: String(stage.value.titleFontWeight ?? 800),
  color: titleStyle.value.color,
  textShadow: titleStyle.value.textShadow,
}))

// Hinário: nome do hinário acima do número (Personalização → nome do hinário).
const hymnalNameStyle = computed(() => ({
  fontSize: `${+(((stage.value.hymnalNameSize ?? 28) / 1920) * 100).toFixed(4)}cqw`,
  ...(stage.value.hymnalNameColor ? { color: stage.value.hymnalNameColor } : {}),
}))

const displayText = computed(() => {
  if (showTitleAsLyric.value) return props.title || t('media.title')
  return plainLyric.value
})

// BG: custom do usuário VENCE a imagem da música (paridade com a projeção:
// resolveBackgroundImage(bg) ?? imageUrl). Cor de fundo quando não há imagem.
const bgImage = computed(
  () => resolveBackgroundImage(stage.value.backgroundImage) ?? props.imageUrl,
)
const rootStyle = computed(() => ({
  backgroundColor: stageBgCss(stage.value.backgroundColor),
  '--scr-transition-ms': `${bibleTransitionMs(stage.value.lyricTransitionSpeed)}ms`,
}))

const transitionName = computed(() => `scr-${effectiveLyricTransition(stage.value)}`)
const noFx = computed(() => transitionName.value === 'scr-none')
const contentStyle = computed(() => stageFlexAlign(stage.value))

// Estilo da letra = personalização do usuário; caixa só quando textBox on.
const lyricStyle = computed(() => {
  const s = stage.value
  return {
    color: s.textColor ?? '#fff',
    fontSize: `${(s.fontSize / 1920) * 100}cqw`,
    fontWeight: String(s.fontWeight),
    textAlign: s.textAlign,
    textTransform: s.lyricUpperCase ? 'uppercase' : 'none',
    textShadow: s.textShadow
      ? `0 0 ${(s.shadowBlur / 108) * 100}cqw rgba(0,0,0,${s.shadowIntensity})`
      : 'none',
    padding: '0.75em 1.25em',
    ...(s.textBox
      ? {
          backgroundColor: `rgba(24,24,24,${s.boxOpacity})`,
          border: s.boxBorder
            ? 'clamp(2px, 0.2vmin, 4px) solid rgba(255,255,255,0.85)'
            : 'none',
          borderRadius: 'clamp(14px, 2.4vmin, 32px) 0 clamp(14px, 2.4vmin, 32px) 0',
          backdropFilter: 'blur(16px)',
          '-webkit-backdrop-filter': 'blur(16px)',
        }
      : {}),
  } as Record<string, string>
})

const projectionFontStyle = useProjectionFont('hymns')
</script>

<template>
  <div class="media-slide-stage" :style="[rootStyle, projectionFontStyle]">
    <div
      v-if="bgImage"
      class="media-slide-stage__bg"
      :style="{ backgroundImage: `url(${bgImage})` }"
      aria-hidden="true"
    />
    <div
      class="media-slide-stage__content"
      :class="{ 'media-slide-stage__content--cover': isCover }"
      :style="isCover ? undefined : contentStyle"
    >
      <!-- FIX (06/12/2026): :css="!noFx" com mode="out-in" e SEM hooks JS
           deixava o leave pendente (done() nunca chamado) → próximo slide
           nunca entra e a view congela vazia. Com css=true, nome sem regras
           CSS (scr-none) resolve instantaneamente — swap imediato, mesmo
           efeito visual, sem deadlock. -->
      <Transition
        :name="transitionName"
        mode="out-in"
      >
        <div
          v-if="isCover"
          :key="`cover|${displayText}`"
          class="media-slide-stage__titlecard"
          :class="{ 'media-slide-stage__titlecard--boxed': stage.titleTextBox }"
          :style="{ color: titleColor }"
        >
          <span
            class="media-slide-stage__titlemark media-slide-stage__titlemark--tl"
            aria-hidden="true"
          />
          <span
            class="media-slide-stage__titlemark media-slide-stage__titlemark--br"
            aria-hidden="true"
          />
          <p
            v-if="coverSubtitle && stage.hymnalNameShow !== false"
            class="media-slide-stage__kicker"
            :style="hymnalNameStyle"
          >{{ coverSubtitle }}</p>
          <p
            v-if="showHymnNumber"
            class="media-slide-stage__hymn-number"
            :style="hymnNumberStyle"
          >{{ hymnNumber }}</p>
          <p
            class="media-slide-stage__lyric media-slide-stage__lyric--cover"
            :style="titleStyle"
          >
            {{ displayText }}
          </p>
        </div>
        <!-- FIX crash Vue (parentNode null, 06/12/2026): Transition mode="out-in"
             com troca de TAG entre branches (div titlecard ↔ p lyric) quebra o
             render ao desmontar durante leave (css=false + troca rápida de
             slide). Mesma tag nas duas branches + keys distintas = padrão
             estável. Sintoma: view /media congela no slide de título. -->
        <div
          v-else
          :key="`lyric|${auxLyric ?? ''}|${displayText}`"
          class="media-slide-stage__lyric"
          :style="lyricStyle"
        >
          <p
            v-if="auxLyric"
            class="media-slide-stage__aux"
          >{{ auxLyric }}</p>
          {{ displayText }}
        </div>
      </Transition>
    </div>
  </div>
</template>

<style scoped lang="scss">
.media-slide-stage__hymn-number {
  margin: 0;
  line-height: 1;
  letter-spacing: 0.02em;
  font-variant-numeric: tabular-nums;
}

.media-slide-stage {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #000;
  /* cqw = % da LARGURA deste painel (não da janela). Paridade de tamanho
     com a projeção: 5cqw = 5% da superfície em ambas — o palco do operador
     mostra o texto na MESMA proporção, adaptado ao painel sem estourar
     (14/10 Rafael). */
  container-type: size;
}

.media-slide-stage__bg {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  filter: brightness(0.42);
}

.media-slide-stage__content {
  position: relative;
  z-index: 1;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  /* Mesma margem lateral da projeção (4% da largura de cada lado). */
  padding: 8cqh 4cqw;
  text-align: center;

  &--cover {
    padding: 8cqh 4cqw;
  }
}

.media-slide-stage__lyric {
  margin: 0;
  max-width: 100%;

  & .media-slide-stage__aux {
    /* Vozes (ex.: "Mulheres:") — mesma cara da projeção (paridade). */
    margin: 0 0 0.4em;
    color: rgb(79 132 235);
    font-size: 55%;
    font-weight: 700;
    letter-spacing: 0.06em;
    line-height: 1.2;
    text-align: center;
  }

  /* Caixa/typo/uppercase vêm do lyricStyle (StageSettings do scope) —
     paridade total com projeção/receiver. Nada hardcoded aqui. */
  line-height: 1.4;
  white-space: pre-line;

  &--cover {
    border: none;
    background: transparent;
    box-shadow: none;
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
    color: #f6c32a;
    font-size: clamp(1.8rem, 5.2vw, 3.8rem);
    font-weight: 900;
    line-height: 1.15;
    letter-spacing: 0.04em;
  }
}

.media-slide-stage__titlecard {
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
    .media-slide-stage__titlemark {
      display: none;
    }
  }
}

.media-slide-stage__titlemark {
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

.media-slide-stage__kicker {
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
  .media-slide-stage__titlecard {
    animation: none;
  }
}
</style>

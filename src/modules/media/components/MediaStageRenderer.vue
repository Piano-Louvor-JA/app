<script setup lang="ts">
import { useProjectionFont } from '@modules/settings/composables/useProjectionFont'
import { computed, onMounted, onUnmounted, ref } from 'vue'

import { stripHtmlBreaks } from '../services/media-slides'
import { coverTitleTextShadow } from '../services/media-cover-style'
import { readEffectiveStageSettings, subscribeStageSettings } from '../../settings/services/stage-settings-runtime'
import { effectiveLyricTransition, resolveBackgroundImage, stageFlexAlign,
  stageBgCss } from '../../settings/types/stage-settings'
import { lyricTransitionDuration, lyricTransitionMs } from '../services/lyric-transition'
import type { StageSettings } from '../../settings/types/stage-settings'
import '@styles/screen-transitions.css'

/**
 * SPEC-vozes-editor-preview-wysiwyg-v1.0.0 (RF-2.1): renderizador ÚNICO do
 * palco — extraído da MediaProjectionView (fonte da verdade visual). O
 * operador (variant="operator") e a projeção (variant="projection") partilham
 * a MESMA árvore DOM, computeds de estilo, classes CSS e Transition; a escala
 * vem do CONTAINER (container-type: size + unidades cqw), então proporções
 * são idênticas por construção. Libras fica FORA (ADR-3); frame DENTRO.
 */
const props = withDefaults(
  defineProps<{
    variant?: 'operator' | 'projection'
    title?: string
    subtitle?: string
    lyric?: string
    /** Voz/label auxiliar (ex.: "Homens:") — renderizada ABAIXO da letra. */
    auxLyric?: string
    isCover?: boolean
    isPause?: boolean
    isRepeated?: boolean
    hymnNumber?: number | null
    imageUrl?: string | null
    frameDataUrl?: string | null
  }>(),
  {
    variant: 'operator',
    title: '',
    subtitle: '',
    lyric: '',
    auxLyric: '',
    isCover: false,
    isPause: false,
    isRepeated: false,
    hymnNumber: null,
    imageUrl: null,
    frameDataUrl: null,
  },
)

// Personalização do Palco (escopo hymns) — mesma fonte da projeção.
const stage = ref<StageSettings>(readEffectiveStageSettings('hymns'))
let unsubStage: (() => void) | null = null
onMounted(() => {
  unsubStage = subscribeStageSettings(() => {
    stage.value = readEffectiveStageSettings('hymns')
  })
})
onUnmounted(() => unsubStage?.())

const plainLyric = computed(() => stripHtmlBreaks(props.lyric))
// Título grande SÓ no slide de capa (cover) — slide vazio/pausa NÃO vira
// título (divergência D6 extinta: paridade com a projeção).
const showTitle = computed(() => props.isCover)

const stageStyle = computed(() => ({
  backgroundColor: stageBgCss(stage.value.backgroundColor),
  '--scr-transition-ms': `${lyricTransitionMs(stage.value.lyricTransitionSpeed)}ms`,
}))

const transitionName = computed(() => `scr-${effectiveLyricTransition(stage.value)}`)
// Tempo explícito: a troca segue o relógio, não o fim da animação CSS.
const transitionDuration = computed(() =>
  lyricTransitionDuration(effectiveLyricTransition(stage.value), stage.value.lyricTransitionSpeed),
)
// Padrão estável (c563f834/d5a16cbb): Transition SEM :css=false — nome sem
// regras CSS (scr-none) resolve instantaneamente, sem deadlock out-in.

// BG custom do Palco tem prioridade sobre a capa do álbum (como o APK).
const bgImage = computed(
  () => resolveBackgroundImage(stage.value.backgroundImage) ?? props.imageUrl,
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
const titleColor = computed(
  () => stage.value.titleTextColor ?? stage.value.textColor ?? '#f6c32a',
)

const coverSubtitle = computed(() => {
  const subtitle = props.subtitle.trim()
  const title = props.title.trim()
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
  () => props.hymnNumber != null && stage.value.hymnNumberShow !== false,
)
const hymnNumberStyle = computed(() => ({
  fontSize: `${+(((stage.value.hymnNumberSize ?? 200) / 1920) * 100).toFixed(4)}cqw`,
  fontWeight: String(stage.value.titleFontWeight ?? 800),
  textShadow: titleStyle.value.textShadow,
}))

// Caixa no título: default = SEM caixa; só quando o usuário liga 'titleTextBox'.
const titleBoxStyle = computed(() =>
  stage.value.titleTextBox
    ? {
        ...boxStyle.value,
        padding: '1.6vmin 1.8vmin',
      }
    : {},
)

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

// Estrofe repetida: cor própria; padrão = a mesma cor do título da capa.
const repeatedColor = computed(() => stage.value.repeatedTextColor ?? titleColor.value)

// Estrofes com personalização própria; fallback = estilo geral.
const lyricStyle = computed(() => {
  const st = stage.value
  return {
    ...textStyle.value,
    fontSize: `${((st.lyricFontSize ?? st.fontSize) / 1920) * 100}cqw`,
    fontWeight: String(st.lyricFontWeight ?? st.fontWeight),
    color: props.isRepeated ? repeatedColor.value : (st.lyricTextColor ?? st.textColor ?? undefined),
    textShadow: (st.lyricTextShadow ?? st.textShadow)
      ? `0 0 ${(st.shadowBlur / 108) * 100}cqw rgba(0,0,0,${st.shadowIntensity})`
      : 'none',
    textTransform: st.lyricUpperCase ? 'uppercase' : 'none',
  }
})

// Label de voz (aux) — SPEC-voz-label-personalizavel v1.0.0: vSize é %
// RELATIVO à fonte da letra (escala junto — RF-2). CSS % resolveria contra o
// root (16px), invisível; calculamos em cqw a partir da fonte efetiva da letra.
const auxStyle = computed(() => {
  const st = stage.value
  const lyricPx = st.lyricFontSize ?? st.fontSize
  const pct = st.voiceScalePercent ?? 55
  return {
    fontSize: `${+(((lyricPx * pct) / 100 / 1920) * 100).toFixed(4)}cqw`,
    fontWeight: String(st.voiceWeight ?? 700),
    // Padrão: mesma cor do título da capa (antes era um azul fixo).
    color: st.voiceTextColor || titleColor.value,
  }
})

const projectionFontStyle = useProjectionFont('hymns')
</script>

<template>
  <div
    class="media-projection"
    :class="`media-projection--${variant}`"
    :style="[stageStyle, projectionFontStyle]"
  >
    <div
      v-if="bgImage"
      class="media-projection__bg"
      :style="{ backgroundImage: `url(${bgImage})` }"
      aria-hidden="true"
    />

    <div
      class="media-projection__content"
      :style="contentStyle"
    >
      <Transition
        :name="transitionName"
        :duration="transitionDuration"
        mode="out-in"
      >
        <div
          v-if="showTitle"
          :key="`title|${title}`"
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
          >{{ hymnNumber }}</p>
          <p
            class="media-projection__title media-projection__title--cover"
            :style="[titleStyle, titleBoxStyle]"
          >
            {{ title }}
          </p>
        </div>
        <!-- Título e estrofe são ramos da MESMA Transition out-in: a estrofe
             só entra depois que o título saiu. Com duas Transitions irmãs
             (06/12/2026) os dois ficavam empilhados na troca (hinário 234).
             Mesma tag (div) nos ramos + keys distintas: padrão estável contra
             o crash de out-in com troca de tag (b0d9f3d0). -->
        <div
          v-else-if="lyric"
          :key="`lyric|${lyric}`"
          class="media-projection__lyric-wrap"
        >
          <p
            class="media-projection__lyric"
            :class="{ 'media-projection__lyric--repeated': isRepeated }"
            :style="[lyricStyle, boxStyle]"
          >{{ plainLyric }}</p>
          <p
            v-if="auxLyric"
            class="media-projection__lyric-aux"
            :class="{ 'media-projection__lyric-aux--above': stage.voiceAbove }"
            :style="auxStyle"
          >{{ auxLyric }}</p>
        </div>
      </Transition>
    </div>

    <div
      v-if="frameDataUrl"
      class="media-projection__frame"
      :style="{
        backgroundImage: `url(${frameDataUrl})`,
        filter: 'brightness(1) saturate(1) contrast(1) blur(0px)',
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }"
      aria-hidden="true"
    />
  </div>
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
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #000;
  color: #fff;
  /* container p/ unidades cqw do stage-settings — a escala vem do CONTAINER:
     operador pequeno, projeção fullscreen, proporções idênticas. */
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

/* Reflexo das personalizações: fonte/cor/sombra/caixa vêm das settings via
   :style (lyricStyle/titleStyle/boxStyle) — o CSS aqui só dá o esqueleto. */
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
  /* quebras \n viram linhas; o resto flui até a max-width */
  white-space: pre-line;
}

/* Estrofe repetida: a cor vem do lyricStyle (repeatedTextColor; padrão =
   cor do título). A classe fica só como marcador. */

/* Vozes (HOMENS:/MULHERES:/TODOS:) — ABAIXO da letra, ~55% do corpo. A cor
   vem do auxStyle (voiceTextColor; padrão = cor do título). */
.media-projection__lyric-aux {
  margin: 0;
  max-width: 100%;
  /* Fallback inline (auxStyle): 55% da fonte da letra — o auxStyle calcula
     em cqw a partir da fonte efetiva; este valor só cobre pré-hidratação. */
  font-size: 2.75cqw;
  font-weight: 700;
  letter-spacing: 0.06em;
  line-height: 1.2;
  text-align: center;
  text-transform: uppercase;
  white-space: pre-line;
}

/* Voz ACIMA da letra (SPEC-voz-label-personalizavel v1.0.0 RF-1): o wrap é
   flex column — order:-1 coloca o aux antes da letra. */
.media-projection__lyric-aux--above {
  order: -1;
}

.media-projection__frame {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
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
  animation: media-projection-titlecard-in 780ms cubic-bezier(0.22, 1, 0.36, 1) both;

  /* Na saída a animação de entrada (780 ms) não pode segurar o título na
     tela: quem manda é a transição escolhida pelo usuário. */
  &[class*='-leave-active'] {
    animation: none;
  }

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

@keyframes media-projection-titlecard-in {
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

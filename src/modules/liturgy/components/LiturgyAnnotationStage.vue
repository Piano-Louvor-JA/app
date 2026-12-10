<script setup lang="ts">
import { useProjectionFont } from '@modules/settings/composables/useProjectionFont'
import { computed, nextTick, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'

import { ProjectionBackground } from '@design-system/index'
import { isIndependentProjectionLocation } from '@shared/services/projection-window-location'
import {
  readPopupShareLayout,
  shareLayoutClearsStageBackground,
} from '@shared/services/share-layout'

import { readEffectiveStageSettings, subscribeStageSettings } from '../../settings/services/stage-settings-runtime'
import type { StageSettings, StageTransition } from '../../settings/types/stage-settings'
import {
  bibleTransitionMs,
  effectiveTextTransition,
  resolveBackgroundImage,
  stageFlexAlign,
} from '../../settings/types/stage-settings'
import '@styles/screen-transitions.css'
import {
  annotationChannelName,
  annotationStorageKey,
  normalizeAnnotationRuntime,
  readAnnotationRuntime,
  type AnnotationProjectionRuntime,
} from '../services/annotation-projection-runtime'
import { notesHtmlToPlainText, sanitizeNotesHtml } from '../services/rich-notes'
import '../styles/rich-notes.css'

const props = withDefaults(
  defineProps<{
    /** Prévia dentro do app (não usa 100vw/100vh da popup). */
    embedded?: boolean
    /**
     * Animação imposta por quem embute a tela (carrossel de Avisos). Sem ela,
     * vale a escolhida no Palco da Liturgia.
     */
    transition?: StageTransition
    transitionMs?: number
  }>(),
  { embedded: false, transition: undefined, transitionMs: undefined },
)

const independent = isIndependentProjectionLocation()
const runtime = ref<AnnotationProjectionRuntime>(readAnnotationRuntime(independent))
const stage = ref<StageSettings>(readEffectiveStageSettings('liturgy'))
/** Título sem cor própria usa a cor da referência da Bíblia. */
const BIBLE_REFERENCE_COLOR = '#fb8c00'
const bibleReferenceColor = ref(readBibleReferenceColor())
const stageEl = useTemplateRef<HTMLElement>('stage')
const contentEl = useTemplateRef<HTMLElement>('content')
/** Escala extra quando o texto ainda não cabe após min(cqw,cqh). */
const fitScale = ref(1)
let channel: BroadcastChannel | null = null
let unsubStage: (() => void) | null = null
let resizeObserver: ResizeObserver | null = null

function readBibleReferenceColor(): string {
  return readEffectiveStageSettings('bible').footerRefColor ?? BIBLE_REFERENCE_COLOR
}

function onStorage(event: StorageEvent) {
  if (event.key === annotationStorageKey(independent)) runtime.value = readAnnotationRuntime(independent)
}

function onMessage(event: MessageEvent<unknown>) {
  runtime.value = normalizeAnnotationRuntime(event.data)
}

function contentFits(content: HTMLElement, availW: number, availH: number): boolean {
  return content.scrollWidth <= availW + 1 && content.scrollHeight <= availH + 1
}

/** Maior escala que ainda cabe: cresce se sobrar espaço, encolhe se passar. */
function measureFit() {
  const host = stageEl.value
  const content = contentEl.value
  if (!host || !content || !showContent.value) {
    fitScale.value = 1
    return
  }
  const availW = host.clientWidth
  const availH = host.clientHeight
  if (availW <= 0 || availH <= 0) {
    fitScale.value = 1
    return
  }
  content.style.overflow = 'visible'
  let lo = 0.35
  let hi = 1.45
  let best = 0.35
  for (let i = 0; i < 14; i += 1) {
    const mid = (lo + hi) / 2
    content.style.setProperty('--ann-fit-scale', String(mid))
    void content.offsetHeight
    if (contentFits(content, availW, availH)) {
      best = mid
      lo = mid
    } else {
      hi = mid
    }
  }
  fitScale.value = Math.round(best * 1000) / 1000
  content.style.setProperty('--ann-fit-scale', String(fitScale.value))
  content.style.overflow = ''
}

async function scheduleFit() {
  await nextTick()
  measureFit()
}

onMounted(() => {
  window.addEventListener('storage', onStorage)
  unsubStage = subscribeStageSettings(() => {
    stage.value = readEffectiveStageSettings('liturgy')
    bibleReferenceColor.value = readBibleReferenceColor()
    void scheduleFit()
  })
  try {
    channel = new BroadcastChannel(annotationChannelName(independent))
    channel.addEventListener('message', onMessage)
  } catch {
    channel = null
  }
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      void scheduleFit()
    })
    if (stageEl.value) resizeObserver.observe(stageEl.value)
  }
  void scheduleFit()
})

onUnmounted(() => {
  window.removeEventListener('storage', onStorage)
  unsubStage?.()
  resizeObserver?.disconnect()
  resizeObserver = null
  channel?.removeEventListener('message', onMessage)
  channel?.close()
  channel = null
})

const html = computed(() => sanitizeNotesHtml(runtime.value.html))
const title = computed(() => runtime.value.title.trim())
const showContent = computed(() => runtime.value.active && Boolean(html.value || title.value))
const contentKey = computed(() => `${title.value}|${html.value}`)

const clearStageBackground = computed(() => {
  const layout = readPopupShareLayout()
  return layout != null && shareLayoutClearsStageBackground(layout)
})

const stageStyle = computed(() => {
  const transitionMs = `${props.transitionMs ?? bibleTransitionMs(stage.value.textTransitionSpeed)}ms`
  if (clearStageBackground.value) {
    return {
      backgroundColor: 'transparent',
      backgroundImage: 'none',
      '--scr-transition-ms': transitionMs,
    }
  }
  const background = resolveBackgroundImage(stage.value.backgroundImage)
  return {
    backgroundColor: stage.value.backgroundColor ?? '#000000',
    backgroundImage: background ? `url(${background})` : undefined,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    '--scr-transition-ms': transitionMs,
  }
})

const transitionName = computed(
  () => `scr-${props.transition ?? effectiveTextTransition(stage.value)}`,
)

const stageAlign = computed(() => stageFlexAlign(stage.value, 'column'))

function cqUnit(px: number, base: number, scale = 1): string {
  const value = Math.round(((px / base) * 100 * scale + Number.EPSILON) * 1000) / 1000
  return String(value)
}

/**
 * Tamanho preferido pela largura (como no Palco), com teto suave pela altura
 * do slot para não estourar faixa/canto. O `--ann-fit-scale` afina depois.
 */
function cqSize(px: number, scale = 1, maxCqh = 36): string {
  return `calc(min(${cqUnit(px, 1920, scale)}cqw, ${maxCqh}cqh) * var(--ann-fit-scale, 1))`
}

function shadowOf(enabled: boolean): string {
  if (!enabled) return 'none'
  const blur = cqUnit(stage.value.shadowBlur, 108)
  return `0 0 calc(${blur}cqw * var(--ann-fit-scale, 1)) rgba(0,0,0,${stage.value.shadowIntensity})`
}

/** Anotação longa cede tamanho para caber na tela. */
const textScale = computed(() => {
  const length = notesHtmlToPlainText(html.value).replace(/\s+/g, ' ').length
  if (length > 600) return 0.5
  if (length > 360) return 0.6
  if (length > 200) return 0.7
  return 0.8
})

watch([contentKey, showContent, textScale], () => {
  void scheduleFit()
})

const titleStyle = computed(() => ({
  color: runtime.value.titleColor || stage.value.titleTextColor || bibleReferenceColor.value,
  fontSize: cqSize(stage.value.titleFontSize ?? stage.value.fontSize, 1, 42),
  fontWeight: String(stage.value.titleFontWeight ?? stage.value.fontWeight),
  textAlign: stage.value.textAlign,
  textTransform: stage.value.titleUpperCase ? ('uppercase' as const) : ('none' as const),
  textShadow: shadowOf(stage.value.titleTextShadow ?? stage.value.textShadow),
}))

const textStyle = computed(() => ({
  color: stage.value.textColor ?? undefined,
  fontSize: cqSize(stage.value.fontSize, textScale.value, 28),
  fontWeight: String(stage.value.fontWeight),
  textAlign: stage.value.textAlign,
  textShadow: shadowOf(stage.value.textShadow),
}))

const boxStyle = computed(() => {
  if (clearStageBackground.value || !stage.value.textBox) return {}
  return {
    backgroundColor: `rgba(24,24,24,${stage.value.boxOpacity})`,
    border: stage.value.boxBorder ? 'clamp(2px, 0.2vmin, 4px) solid rgba(255,255,255,0.85)' : 'none',
    borderRadius: 'clamp(14px, 2.4vmin, 32px) 0 clamp(14px, 2.4vmin, 32px) 0',
    backdropFilter: 'blur(16px)',
    padding: '0.5em 0.9em',
  }
})

const projectionFontStyle = useProjectionFont('liturgy')
</script>

<template>
  <ProjectionBackground
    class="annotation-projection"
    :class="{ 'annotation-projection--embedded': embedded }"
    :clear="clearStageBackground"
    :style="[stageStyle, projectionFontStyle]"
  >
    <div
      ref="stage"
      class="annotation-projection__stage"
      :style="stageAlign"
    >
      <Transition
        :name="transitionName"
        mode="out-in"
      >
        <div
          v-if="showContent"
          :key="contentKey"
          ref="content"
          class="annotation-projection__content"
          data-testid="annotation-projection-content"
          :style="{ '--ann-fit-scale': String(fitScale) }"
        >
          <h1
            v-if="title"
            class="annotation-projection__title"
            :style="titleStyle"
          >
            {{ title }}
          </h1>
          <!-- eslint-disable-next-line vue/no-v-html -- HTML passa por sanitizeNotesHtml -->
          <div
            v-if="html"
            class="annotation-projection__text rich-notes"
            data-testid="annotation-projection-text"
            :style="[textStyle, boxStyle]"
            v-html="html"
          />
        </div>
        <div
          v-else
          key="empty"
          class="annotation-projection__empty"
        />
      </Transition>
    </div>
  </ProjectionBackground>
</template>

<style scoped lang="scss">
.annotation-projection {
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  container-type: size;

  &--embedded {
    width: 100%;
    height: 100%;
  }
}

.annotation-projection__stage {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: clamp(0.35rem, 3vmin, 3rem) clamp(0.5rem, 4vmin, 4rem);
  overflow: hidden;
}

.annotation-projection__content {
  display: flex;
  flex-direction: column;
  gap: 0.35em;
  width: 100%;
  max-width: 100%;
  max-height: 100%;
  min-height: 0;
  overflow: hidden;
  --ann-fit-scale: 1;
}

.annotation-projection__title {
  margin: 0;
  color: #fff;
  line-height: 1.15;
  max-width: 100%;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.annotation-projection__text {
  box-sizing: border-box;
  color: #fff;
  line-height: 1.35;
  max-width: 100%;
  min-height: 0;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.annotation-projection__empty {
  width: 100%;
  height: 100%;
}

</style>

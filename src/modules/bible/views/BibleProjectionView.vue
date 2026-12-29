<script setup lang="ts">
import { useProjectionFont } from '@modules/settings/composables/useProjectionFont'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'

import { ProjectionBackground } from '@design-system/index'

import {
  BIBLE_RUNTIME_CHANNEL,
  BIBLE_RUNTIME_STORAGE_KEY,
  DEFAULT_BIBLE_RUNTIME,
  normalizeBibleRuntime,
  readBibleRuntimeFromStorage,
  type BibleProjectionRuntime,
} from '../services/bible-runtime'
import {
  BIBLE_INDEPENDENT_CHANNEL,
  BIBLE_INDEPENDENT_STORAGE_KEY,
  readBibleIndependentFromStorage,
} from '../services/bible-independent-runtime'
import { isIndependentProjectionLocation } from '@shared/services/projection-window-location'
import { readPopupShareLayout, shareLayoutClearsStageBackground } from '@shared/services/share-layout'
import { readEffectiveStageSettings, subscribeStageSettings } from '../../settings/services/stage-settings-runtime'
import type { StageSettings } from '../../settings/types/stage-settings'
import { bibleTransitionMs, effectiveBibleTransition, resolveBackgroundImage, stageFlexAlign } from '../../settings/types/stage-settings'
import '@styles/screen-transitions.css'

const props = withDefaults(
  defineProps<{
    /** Preview embutido no app (não usa 100vw/100vh da popup). */
    embedded?: boolean
  }>(),
  { embedded: false },
)

const runtime = ref<BibleProjectionRuntime>({ ...DEFAULT_BIBLE_RUNTIME })
/** Projeção independente lê canal próprio (imune ao takeover da principal). */
const independent = isIndependentProjectionLocation()
const runtimeKey = independent ? BIBLE_INDEPENDENT_STORAGE_KEY : BIBLE_RUNTIME_STORAGE_KEY
const runtimeChannelName = independent ? BIBLE_INDEPENDENT_CHANNEL : BIBLE_RUNTIME_CHANNEL
let runtimeChannel: BroadcastChannel | null = null

/**
 * Compartilhar em faixa/canto: sem fundo do palco (o versículo fica sobre o
 * que já está projetado) e o texto encolhe até caber no espaço da faixa.
 */
const shareLayout = props.embedded ? null : readPopupShareLayout()
const shareSlot = shareLayout != null && shareLayoutClearsStageBackground(shareLayout)
const stageEl = ref<HTMLElement | null>(null)
/** Fator extra só da faixa/canto (1 = tamanho do Palco). */
const fitScale = ref(1)
const FIT_MIN_SCALE = 0.2
const FIT_STEP = 0.9
let fitRun = 0
let resizeObserver: ResizeObserver | null = null

function contentOverflows(): boolean {
  const stageNode = stageEl.value
  const content = stageNode?.querySelector<HTMLElement>('.bible-projection__content')
  if (!stageNode || !content) return false
  const styles = getComputedStyle(stageNode)
  const innerHeight =
    stageNode.clientHeight - parseFloat(styles.paddingTop || '0') - parseFloat(styles.paddingBottom || '0')
  const innerWidth =
    stageNode.clientWidth - parseFloat(styles.paddingLeft || '0') - parseFloat(styles.paddingRight || '0')
  return content.scrollHeight > innerHeight + 1 || content.scrollWidth > innerWidth + 1
}

/** Reduz o texto em passos até caber na faixa/canto. */
async function fitToSlot() {
  if (!shareSlot) return
  const run = ++fitRun
  fitScale.value = 1
  await nextTick()
  while (run === fitRun && fitScale.value > FIT_MIN_SCALE && contentOverflows()) {
    fitScale.value = Math.max(FIT_MIN_SCALE, fitScale.value * FIT_STEP)
    await nextTick()
  }
}

// Personalização do Palco (escopo bible)
const stage = ref<StageSettings>(readEffectiveStageSettings('bible'))
let unsubStage: (() => void) | null = null

function refreshRuntime() {
  runtime.value = independent ? readBibleIndependentFromStorage() : readBibleRuntimeFromStorage()
}

function onStorage(event: StorageEvent) {
  if (event.key === runtimeKey) {
    refreshRuntime()
  }
}

function onRuntimeMessage(event: MessageEvent<unknown>) {
  runtime.value = normalizeBibleRuntime(event.data)
}

onMounted(() => {
  refreshRuntime()
  window.addEventListener('storage', onStorage)

  unsubStage = subscribeStageSettings(() => {
    stage.value = readEffectiveStageSettings('bible')
  })

  if (shareSlot) {
    void fitToSlot()
    if (typeof ResizeObserver !== 'undefined' && stageEl.value) {
      resizeObserver = new ResizeObserver(() => { void fitToSlot() })
      resizeObserver.observe(stageEl.value)
    }
  }

  try {
    runtimeChannel = new BroadcastChannel(runtimeChannelName)
    runtimeChannel.addEventListener('message', onRuntimeMessage)
  } catch {
    runtimeChannel = null
  }
})

onUnmounted(() => {
  window.removeEventListener('storage', onStorage)
  unsubStage?.()
  resizeObserver?.disconnect()
  resizeObserver = null
  fitRun += 1
  runtimeChannel?.removeEventListener('message', onRuntimeMessage)
  runtimeChannel?.close()
  runtimeChannel = null
})

const showContent = computed(
  () => runtime.value.active && Boolean(runtime.value.text || runtime.value.reference),
)

const contentKey = computed(
  () => `${runtime.value.text}|${runtime.value.reference}`,
)

const stageStyle = computed(() => ({
  backgroundColor: shareSlot ? 'transparent' : (stage.value.backgroundColor ?? '#000000'),
  backgroundImage: !shareSlot && resolveBackgroundImage(stage.value.backgroundImage)
    ? `url(${resolveBackgroundImage(stage.value.backgroundImage)})`
    : undefined,
  backgroundSize: 'cover',
  backgroundPosition: 'center',
  '--scr-transition-ms': `${bibleTransitionMs(stage.value.bibleTransitionSpeed)}ms`,
}))

const transitionName = computed(() => `scr-${effectiveBibleTransition(stage.value)}`)

const stageAlign = computed(() => stageFlexAlign(stage.value, 'row'))

/**
 * Texto bíblico longo cede um pouco de tamanho para caber na área.
 * O slider (bibleFontSize) é a base — sem teto artificial em rem que
 * anulava a personalização do Palco.
 */
const adaptiveBibleFontScale = computed(() => {
  const length = runtime.value.text.replace(/\s+/g, ' ').trim().length
  if (length > 360) return 0.66
  if (length > 260) return 0.76
  if (length > 170) return 0.86
  return 1
})

const verseStyle = computed(() => {
  const cqw =
    (stage.value.bibleFontSize / 1920) * 100 * adaptiveBibleFontScale.value * fitScale.value
  return {
    color: stage.value.bibleTextColor ?? undefined,
    fontSize: `${cqw}cqw`,
    fontWeight: String(stage.value.bibleFontWeight),
    textAlign: stage.value.textAlign,
    // Paridade web: capitalização do versículo configurável no Palco.
    textTransform:
      stage.value.bibleTextTransform === 'none' ? 'none' : stage.value.bibleTextTransform,
    textShadow: stage.value.textShadow
      ? `0 0 ${(stage.value.shadowBlur / 108) * 100}cqw rgba(0,0,0,${stage.value.shadowIntensity})`
      : 'none',
  }
})

/** Referência sem o sufixo " (versão)" quando o toggle do Palco está off. */
const displayReference = computed(() => {
  const ref = runtime.value.reference.trim()
  if (!ref) return ''
  if (stage.value.showBibleVersion) return ref
  return ref.replace(/\s*\([^)]*\)\s*$/, '').trim()
})

const verseBoxStyle = computed(() => {
  if (!stage.value.textBox) return {}
  return {
    backgroundColor: `rgba(24,24,24,${stage.value.boxOpacity})`,
    border: stage.value.boxBorder ? 'clamp(2px, 0.2vmin, 4px) solid rgba(255,255,255,0.85)' : 'none',
    // Padrão folha característico do design (como o media-projection)
    borderRadius: 'clamp(14px, 2.4vmin, 32px) 0 clamp(14px, 2.4vmin, 32px) 0',
    backdropFilter: 'blur(16px)',
    // caixinha só no versículo: padding para respirar dentro da caixa
    padding: '0.35em 0.75em',
    // Bíblia: caixa horizontal aproveita a projeção e reduz quebras de verso.
    width: '100%',
    boxSizing: 'border-box' as const,
    margin: '0 auto',
  }
})

const referenceCorner = computed(() => stage.value.bibleRefPosition === 'corner')

const referenceStyle = computed(() => {
  const position = stage.value.bibleRefPosition ?? 'below-right'
  return {
    color: stage.value.footerRefColor ?? undefined,
    fontSize: `${((stage.value.refFontSize ?? Math.round(stage.value.bibleFontSize * 0.4)) / 1920) * 100 * fitScale.value}cqw`,
    fontWeight: String(stage.value.footerRefWeight),
    textTransform: stage.value.refTextTransform,
    ...(referenceCorner.value ? {} : { textAlign: position.replace('below-', '') as 'left' | 'center' | 'right' }),
  }
})

const projectionFontStyle = useProjectionFont('bible')

if (shareSlot) {
  watch([contentKey, showContent, stage, displayReference], () => { void fitToSlot() }, { deep: true })
}
</script>

<template>
  <ProjectionBackground
    class="bible-projection"
    :class="{ 'bible-projection--embedded': embedded }"
    :clear="shareSlot"
    :style="[stageStyle, projectionFontStyle]"
  >
    <div
      ref="stageEl"
      class="bible-projection__stage"
      :style="stageAlign"
    >
      <Transition
        :name="transitionName"
        mode="out-in"
        @enter="fitToSlot"
      >
        <div
          v-if="showContent"
          :key="contentKey"
          class="bible-projection__content"
        >
          <p
            v-if="runtime.text"
            class="bible-projection__text"
            :style="[verseStyle, verseBoxStyle]"
          >
            {{ runtime.text }}
          </p>
          <p
            v-if="displayReference && !referenceCorner"
            class="bible-projection__reference"
            :style="referenceStyle"
          >
            {{ displayReference }}
          </p>
        </div>
        <div
          v-else
          key="empty"
          class="bible-projection__empty"
        />
      </Transition>
      <!-- Fora do conteúdo: o transform da transição moveria o canto junto. -->
      <Transition
        :name="transitionName"
        mode="out-in"
      >
        <p
          v-if="showContent && displayReference && referenceCorner"
          :key="contentKey"
          class="bible-projection__reference bible-projection__reference--corner"
          :style="referenceStyle"
        >
          {{ displayReference }}
        </p>
      </Transition>
    </div>
  </ProjectionBackground>
</template>

<style scoped lang="scss">
.bible-projection {
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  /* container p/ unidades cqw do stage-settings (font-size proporcional) */
  container-type: size;

  &--embedded {
    width: 100%;
    height: 100%;
  }
}

.bible-projection__stage {
  position: relative;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  /* Margens mínimas — o versículo usa quase toda a projeção. */
  padding: clamp(0.75rem, 2.5vmin, 1.75rem) clamp(0.5rem, 1.5vmin, 1rem);
}

.bible-projection__content {
  display: flex;
  flex-direction: column;
  gap: 0.6em;
  width: 100%;
  max-width: 100%;
}

.bible-projection__text {
  margin: 0;
  color: #fff;
  /* tamanho/peso/cor vêm do Palco via verseStyle (inline) */
  line-height: 1.4;
  text-align: center;
  text-shadow: 0 1px 4px rgb(0 0 0 / 0.7);
  white-space: pre-wrap;
}

.bible-projection__reference {
  margin: 0;
  color: #fb8c00;
  font-size: clamp(1rem, 2.8vmin, 1.85rem);
  font-weight: 600;
  letter-spacing: 0.02em;
  text-align: right;
  text-transform: uppercase;
}

.bible-projection__reference--corner {
  position: absolute;
  right: clamp(1rem, 3vmin, 2.5rem);
  bottom: clamp(0.75rem, 2.5vmin, 1.75rem);
}

.bible-projection__empty {
  width: 100%;
  height: 100%;
}

/* Transições: src/styles/screen-transitions.css (classes scr-*). */
</style>

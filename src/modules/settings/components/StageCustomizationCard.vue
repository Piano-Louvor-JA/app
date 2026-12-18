<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { GlassCard } from '@design-system/index'

import { useStageSettings } from '../composables/useStageSettings'
import {
  COUNTDOWN_TIME_FORMAT_OPTIONS,
  DEFAULT_CLOCK_MODULE_SETTINGS,
  DEFAULT_COUNTDOWN_MODULE_SETTINGS,
  DEFAULT_RANDOM_MODULE_SETTINGS,
  DEFAULT_TIMER_MODULE_SETTINGS,
  OFFICIAL_BG_PREFIX,
  RANDOM_ANIMATION_SPEED_OPTIONS,
  RANDOM_TEXT_TRANSFORM_OPTIONS,
  STAGE_BG_PRESETS,
  STAGE_FG_PRESETS,
  STAGE_MODULE_SCOPES,
  STAGE_OFFICIAL_BACKGROUNDS,
  STAGE_REF_PRESETS,
  TIMER_TIME_FORMAT_OPTIONS,
  bibleTransitionMs,
  officialBgUrl,
  resolveReturnScreen,
  RETURN_FONT_SIZE_MAX,
  STAGE_FONT_SIZE_MAX,
  STAGE_FONT_SIZE_MAX_TEXT,
  STAGE_TIMER_SCOPES,
  RETURN_FONT_SIZE_MIN,
  RETURN_NEXT_FONT_SIZE_MIN,
  returnNextFontSize,
  type ReturnScreenSettings,
  resolveBackgroundImage,
  type StageFontWeight,
  type StageModuleScope,
  type StageSettings,
} from '../types/stage-settings'

import SettingsToggle from './SettingsToggle.vue'
import ScreenTransitionPicker from './ScreenTransitionPicker.vue'
import FontSelector from './FontSelector.vue'
import StagePreview from './StagePreview.vue'

const { t } = useI18n()

const props = defineProps<{
  titleKey?: string
  /** Escopo inicial selecionado (atalho contextual: paleta do módulo abre na sua tab). */
  initialScope?: string
  /** Quando definido, mostra APENAS este escopo (paleta do módulo personaliza só ele). */
  onlyScope?: string
}>()

const {
  settings,
  activeScope,
  isInheritingGlobal,
  setActiveScope,
  patch,
  setBackgroundImage,
  resetScope,
} = useStageSettings()

/** Temporizadores aceitam fonte bem maior (o número ocupa a tela). */
const fontSizeMax = computed(() =>
  STAGE_TIMER_SCOPES.includes(activeScope.value) ? STAGE_FONT_SIZE_MAX : STAGE_FONT_SIZE_MAX_TEXT,
)

// Atalho contextual: ao montar com escopo definido, seleciona a tab daquele módulo.
if (props.initialScope) {
  const valid = ['global', ...STAGE_MODULE_SCOPES].includes(props.initialScope)
  if (valid) setActiveScope(props.initialScope as Parameters<typeof setActiveScope>[0])
}
if (props.onlyScope) {
  const valid = ['global', ...STAGE_MODULE_SCOPES].includes(props.onlyScope)
  if (valid) setActiveScope(props.onlyScope as Parameters<typeof setActiveScope>[0])
}

const fileInput = ref<HTMLInputElement | null>(null)

const scopeTabs = [
  { id: 'global' as const, labelKey: 'settings.stage.scopeGlobal' },
  ...STAGE_MODULE_SCOPES.map((id) => ({
    id: id as StageModuleScope,
    labelKey: `settings.stage.scope.${id}`,
  })),
]

// No modo onlyScope as tabs somem (só o módulo sendo personalizado).
const visibleScopeTabs = props.onlyScope
  ? scopeTabs.filter((tab) => tab.id === props.onlyScope)
  : scopeTabs

const weightOptions: { value: StageFontWeight; label: string }[] = [
  { value: 400, label: t('settings.stage.weightNormal') },
  { value: 600, label: t('settings.stage.weightMedium') },
  { value: 800, label: t('settings.stage.weightStrong') },
]

// --- Características próprias por módulo (aditivas) ---

const clockStyleOptions = [
  { value: 'digital' as const, label: t('clock.digital') },
  { value: 'analog' as const, label: t('clock.analog') },
]

const timerFormatOptions = TIMER_TIME_FORMAT_OPTIONS.map((value) => ({
  value,
  label: value,
}))

const countdownFormatOptions = COUNTDOWN_TIME_FORMAT_OPTIONS.map((value) => ({
  value,
  label: value,
}))

function patchClock(partial: Partial<NonNullable<StageSettings['clock']>>) {
  const current = settings.value.clock ?? DEFAULT_CLOCK_MODULE_SETTINGS
  patch({ clock: { ...current, ...partial } })
}

function patchModuleTimeFormat(value: string) {
  /* v8 ignore next 2 -- remap V8 do else-if: ambos os escopos exercidos pelos testes timer/countdown */
  if (activeScope.value === 'timer') {
    const current = settings.value.timer ?? DEFAULT_TIMER_MODULE_SETTINGS
    patch({ timer: { ...current, timeFormat: value as NonNullable<StageSettings['timer']>['timeFormat'] } })
  } else if (activeScope.value === 'countdown') {
    const current = settings.value.countdown ?? DEFAULT_COUNTDOWN_MODULE_SETTINGS
    /* v8 ignore next 1 -- store normaliza countdown ⇒ ?? nunca cai no default */
    patch({ countdown: { ...current, timeFormat: value as NonNullable<StageSettings['countdown']>['timeFormat'] } })
  }
}

const clockSettings = computed(() => settings.value.clock ?? DEFAULT_CLOCK_MODULE_SETTINGS)
const randomSettings = computed(() => settings.value.random ?? DEFAULT_RANDOM_MODULE_SETTINGS)
/* v8 ignore next 1 -- resolveBackgroundImage retorna string|null; undefined nunca ocorre */
const previewBackground = computed(() => resolveBackgroundImage(settings.value.backgroundImage) ?? undefined)

const moduleTimeFormat = computed(() => {
  /* v8 ignore start -- remap V8 do else-if + return null: template só renderiza em timer/countdown */
  if (activeScope.value === 'timer') {
    return settings.value.timer?.timeFormat ?? DEFAULT_TIMER_MODULE_SETTINGS.timeFormat
  }
  if (activeScope.value === 'countdown') {
    return settings.value.countdown?.timeFormat ?? DEFAULT_COUNTDOWN_MODULE_SETTINGS.timeFormat
  }
  return null
  /* v8 ignore stop */
})

const randomTransformOptions = [
  { value: 'none' as const, label: t('settings.stage.transformNone') },
  { value: 'uppercase' as const, label: 'AA' },
  { value: 'lowercase' as const, label: 'aa' },
]

const randomSpeedOptions = [
  { value: 'slow' as const, label: t('settings.stage.speedSlow') },
  { value: 'normal' as const, label: t('settings.stage.speedNormal') },
  { value: 'fast' as const, label: t('settings.stage.speedFast') },
]

function patchRandom(partial: Partial<NonNullable<StageSettings['random']>>) {
  const current = settings.value.random ?? DEFAULT_RANDOM_MODULE_SETTINGS
  patch({ random: { ...current, ...partial } })
}

const titleWeightOptions: { value: NonNullable<StageSettings['titleFontWeight']>; label: string }[] = [
  { value: 400, label: t('settings.stage.weightNormal') },
  { value: 600, label: t('settings.stage.weightLightPlus') },
  { value: 800, label: t('settings.stage.weightStrong') },
]

function clearTitleOverrides() {
  patch({ titleFontSize: null, titleFontWeight: null, titleTextColor: null, titleTextShadow: null, titleUpperCase: false, titleTextBox: false })
}

/** Liga/desliga as animações dos slides; ao ligar sem transição, usa Esmaecer. */
function setLyricTransitionEnabled(enabled: boolean) {
  patch(
    enabled && settings.value.lyricTransition === 'none'
      ? { lyricTransitionEnabled: true, lyricTransition: 'fade' }
      : { lyricTransitionEnabled: enabled },
  )
}

/** Liga/desliga as animações da anotação; ao ligar sem transição, usa Esmaecer. */
function setTextTransitionEnabled(enabled: boolean) {
  patch(
    enabled && settings.value.textTransition === 'none'
      ? { textTransitionEnabled: true, textTransition: 'fade' }
      : { textTransitionEnabled: enabled },
  )
}

/** O conta-gotas devolve hex minúsculo; as cores prontas estão em maiúsculas. */
function sameColor(value: string | null | undefined, color: string): boolean {
  return typeof value === 'string' && value.toLowerCase() === color.toLowerCase()
}

/** Cor escolhida no conta-gotas (fora das prontas): mostrada como bolinha ativa. */
function isCustomColor(
  value: string | null | undefined,
  presets: readonly { color: string }[],
): value is string {
  if (typeof value !== 'string' || value === '') return false
  const lower = value.toLowerCase()
  return !presets.some((preset) => preset.color.toLowerCase() === lower)
}

function clearLyricOverrides() {
  patch({ lyricFontSize: null, lyricFontWeight: null, lyricTextColor: null, lyricTextShadow: null, lyricUpperCase: false, repeatedTextColor: null })
}

const lyricWeightOptions: { value: StageFontWeight | null; label: string }[] = [
  { value: null, label: t('settings.stage.weightNormal') },
  { value: 400, label: t('settings.stage.weightLightPlus') },
  { value: 600, label: t('settings.stage.weightMedium') },
]
const voiceWeightOptions: { value: StageSettings['voiceWeight']; label: string }[] = [
  { value: 400, label: t('settings.stage.weightNormal') },
  { value: 600, label: t('settings.stage.weightMedium') },
  { value: 700, label: t('settings.stage.weightStrong') },
]
const bibleWeightOptions: { value: StageSettings['bibleFontWeight']; label: string }[] = [
  { value: 400, label: t('settings.stage.weightNormal') },
  { value: 500, label: t('settings.stage.weightLightPlus') },
  { value: 700, label: t('settings.stage.weightStrong') },
]

const bibleTransformOptions: { value: StageSettings['bibleTextTransform']; label: string }[] = [
  { value: 'none', label: t('settings.stage.bibleTransformNone') },
  { value: 'uppercase', label: t('settings.stage.bibleTransformUppercase') },
  { value: 'capitalize', label: t('settings.stage.bibleTransformCapitalize') },
]

const bibleRefPositionOptions: { value: StageSettings['bibleRefPosition']; label: string; hint: string }[] = [
  { value: 'below-left', label: t('settings.stage.refPositionLeft'), hint: t('settings.stage.refPositionLeftHint') },
  { value: 'below-center', label: t('settings.stage.refPositionCenter'), hint: t('settings.stage.refPositionCenterHint') },
  { value: 'below-right', label: t('settings.stage.refPositionRight'), hint: t('settings.stage.refPositionRightHint') },
  { value: 'corner', label: t('settings.stage.refPositionCorner'), hint: t('settings.stage.refPositionCornerHint') },
]

/** Liga/desliga as animações; ao ligar sem transição escolhida, usa Esmaecer. */
function setBibleTransitionEnabled(enabled: boolean) {
  patch(
    enabled && settings.value.bibleTransition === 'none'
      ? { bibleTransitionEnabled: true, bibleTransition: 'fade' }
      : { bibleTransitionEnabled: enabled },
  )
}

const bibleTransitionSpeedOptions: { value: StageSettings['bibleTransitionSpeed']; label: string }[] = [
  { value: 'fast', label: t('settings.stage.transitionFast') },
  { value: 'normal', label: t('settings.stage.transitionNormal') },
  { value: 'slow', label: t('settings.stage.transitionSlow') },
]

const alignOptions = [
  { value: 'left', label: t('settings.stage.alignLeft') },
  { value: 'center', label: t('settings.stage.alignCenter') },
  { value: 'right', label: t('settings.stage.alignRight') },
] as const

const vAlignOptions = [
  { value: 'top', label: t('settings.stage.alignTop') },
  { value: 'middle', label: t('settings.stage.alignMiddle') },
  { value: 'bottom', label: t('settings.stage.alignBottom') },
] as const

/* Tela de retorno (monitor dos músicos): campo vazio = igual aos slides. */
const returnSettings = computed(() => resolveReturnScreen(settings.value))
const returnFileInput = ref<HTMLInputElement | null>(null)
/** Bloco recolhível como o de Fontes. */
const returnOpen = ref(false)

function patchReturn(partial: Partial<ReturnScreenSettings>) {
  patch({ returnScreen: { ...returnSettings.value, ...partial } })
}

function resetReturn() {
  patch({ returnScreen: undefined })
}

function onReturnFileSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    if (typeof reader.result === 'string') patchReturn({ bgMode: 'image', bgImage: reader.result })
  }
  reader.readAsDataURL(file)
  input.value = ''
}

const returnWeightOptions = [
  { value: null, label: t('settings.stage.returnSameAsSlides') },
  { value: 400, label: t('settings.stage.weightNormal') },
  { value: 600, label: t('settings.stage.weightMedium') },
  { value: 800, label: t('settings.stage.weightStrong') },
] as const

const returnUpperOptions = [
  { value: null, label: t('settings.stage.returnSameAsSlides') },
  { value: true, label: t('settings.stage.returnUpperOn') },
  { value: false, label: t('settings.stage.returnUpperOff') },
] as const

const returnBgOptions = [
  { value: 'slides', label: t('settings.stage.returnSameAsSlides') },
  { value: 'color', label: t('settings.stage.returnBgColor') },
  { value: 'image', label: t('settings.stage.returnBgImage') },
] as const

function onFileSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    /* v8 ignore next 1 -- readAsDataURL sempre produz string */
    if (typeof reader.result === 'string') setBackgroundImage(reader.result)
  }
  reader.readAsDataURL(file)
  input.value = ''
}

const confirmReset = ref(false)
</script>

<template>
  <GlassCard class="stage-custom">
    <div class="stage-custom__header">
      <i class="ti ti-palette stage-custom__icon" aria-hidden="true" />
      <h3 class="stage-custom__title">{{ t(titleKey ?? 'settings.stage.title') }}</h3>
    </div>

    <!-- Escopos: global (padrão herdado) + um por módulo -->
    <div
      v-if="visibleScopeTabs.length > 1"
      class="stage-custom__scopes"
      role="tablist"
    >
      <button
        v-for="tab in visibleScopeTabs"
        :key="tab.id"
        type="button"
        role="tab"
        :aria-selected="activeScope === tab.id"
        class="stage-custom__scope-btn"
        :class="{ 'stage-custom__scope-btn--active': activeScope === tab.id }"
        @click="setActiveScope(tab.id)"
      >
        {{ t(tab.labelKey) }}
      </button>
    </div>
    <p
      v-if="isInheritingGlobal"
      class="stage-custom__hint"
    >
      {{ t('settings.stage.inheritingHint') }}
    </p>

    <div class="stage-custom__body">
      <!-- Preview FIXO à direita (DENTRO do body = coluna 2 do grid):
           reflete ao vivo toda personalização aplicada à esquerda
           (05/10 Rafael). Compacto — não precisa ser enorme. -->
      <div class="stage-custom__preview-pane">
        <StagePreview
          class="stage-custom__preview"
          :settings="settings"
          :font-scope="activeScope"
          :module="activeScope === 'global' ? 'hymns' : activeScope"
        />
      </div><!-- /preview-pane -->

      <div class="stage-custom__controls">
      <div class="stage-custom__controls-inner">
        <FontSelector :scope="activeScope" compact />

        <!-- Fundo (cor + imagem) num card próprio, separado do resto. -->
        <div class="stage-custom__section stage-custom__section--boxed" data-testid="stage-background-group">
        <div class="stage-custom__section">
          <p class="stage-custom__label">{{ t('settings.stage.backgroundColor') }}</p>
      <div class="stage-custom__swatches">
        <!-- Auto (default): sem cor setada → a IMAGEM da projeção vence.
             Clicar de volta aqui limpa a escolha (05/10 Rafael). -->
        <button
          type="button"
          class="stage-custom__swatch stage-custom__swatch--auto"
          :class="{ 'stage-custom__swatch--active': settings.backgroundColor == null }"
          :aria-label="t('settings.stage.autoBg')"
          :title="t('settings.stage.autoBg')"
          @click="patch({ backgroundColor: null })"
        >
          <i class="ti ti-photo" aria-hidden="true" />
        </button>
        <button
          v-for="preset in STAGE_BG_PRESETS"
          :key="preset.color"
          type="button"
          class="stage-custom__swatch"
          :class="{ 'stage-custom__swatch--active': sameColor(settings.backgroundColor, preset.color) }"
          :style="{ '--swatch': preset.color }"
          :aria-label="preset.label"
          @click="patch({ backgroundColor: preset.color })"
        />
        <label class="stage-custom__picker">
          <i class="ti ti-color-picker" aria-hidden="true" />
          <input
            type="color"
            :value="settings.backgroundColor ?? '#000000'"
            :aria-label="t('settings.stage.backgroundColor')"
            @input="patch({ backgroundColor: ($event.target as HTMLInputElement).value })"
          >
        </label>
        <span
          v-if="isCustomColor(settings.backgroundColor, STAGE_BG_PRESETS)"
          class="stage-custom__swatch stage-custom__swatch--active stage-custom__swatch--custom"
          :style="{ '--swatch': settings.backgroundColor }"
          :title="settings.backgroundColor"
          :aria-label="t('settings.stage.customColor')"
          data-testid="custom-color-backgroundColor"
        />
      </div>
    </div>

    <div class="stage-custom__section">
      <p class="stage-custom__label">
        {{ t('settings.stage.backgroundImage') }}
      </p>
      <div
        v-if="settings.backgroundImage"
        class="stage-custom__bg-preview"
      >
        <img
          :src="previewBackground"
          alt=""
          class="stage-custom__bg-img"
        >
        <div class="stage-custom__bg-actions">
          <button
            type="button"
            class="stage-custom__bg-btn stage-custom__bg-btn--danger"
            :aria-label="t('settings.stage.removeImage')"
            @click="setBackgroundImage(null)"
          >
            <i class="ti ti-trash" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="stage-custom__bg-btn"
            :aria-label="t('settings.stage.changeImage')"
            @click="fileInput?.click()"
          >
            <i class="ti ti-pencil" aria-hidden="true" />
          </button>
        </div>
      </div>
      <button
        v-else
        type="button"
        class="stage-custom__dropzone"
        @click="fileInput?.click()"
      >
        <i class="ti ti-cloud-upload" aria-hidden="true" />
        <span>{{ t('settings.stage.selectImage') }}</span>
      </button>
      <input
        ref="fileInput"
        type="file"
        accept="image/*"
        class="sr-only"
        :aria-label="t('settings.stage.selectImage')"
        @change="onFileSelected"
      >
      <!-- Galeria de backgrounds oficiais (mesmos do casting DLNA do APK) -->
      <div class="stage-custom__official-grid">
        <button
          v-for="bgId in STAGE_OFFICIAL_BACKGROUNDS"
          :key="bgId"
          type="button"
          class="stage-custom__official-tile"
          :class="{ 'stage-custom__official-tile--active':
            settings.backgroundImage === `${OFFICIAL_BG_PREFIX}${bgId}` }"
          :aria-label="`${t('settings.stage.officialBackground')} ${bgId}`"
          @click="setBackgroundImage(settings.backgroundImage === `${OFFICIAL_BG_PREFIX}${bgId}` ? null : `${OFFICIAL_BG_PREFIX}${bgId}`)"
        >
          <img
            :src="officialBgUrl(bgId)"
            alt=""
            loading="lazy"
          >
          <i
            v-if="settings.backgroundImage === `${OFFICIAL_BG_PREFIX}${bgId}`"
            class="ti ti-check stage-custom__official-check"
            aria-hidden="true"
          />
        </button>
      </div>
    </div>
        </div><!-- /stage-background-group -->

    <!-- Tipografia geral não vale na Bíblia (usa aparência própria abaixo). -->
    <!-- Músicas: transições ao trocar slide -->
    <template v-if="activeScope === 'hymns'">
      <div class="stage-custom__section stage-custom__section--boxed" data-testid="stage-transitions-group">
        <p class="stage-custom__label">{{ t('settings.stage.transitionsSection') }}</p>
        <div class="stage-custom__toggle-row">
          <button
            type="button"
            class="stage-custom__toggle-label"
            @click="setLyricTransitionEnabled(!settings.lyricTransitionEnabled)"
          >
            {{ t('settings.stage.transitionsEnabled') }}
          </button>
          <SettingsToggle
            :model-value="settings.lyricTransitionEnabled"
            :label="t('settings.stage.transitionsEnabled')"
            data-testid="lyric-transition-enabled"
            @update:model-value="setLyricTransitionEnabled($event)"
          />
        </div>

        <template v-if="settings.lyricTransitionEnabled">
          <p class="stage-custom__label stage-custom__label--sub">
            {{ t('settings.stage.lyricTransition') }}
          </p>
          <ScreenTransitionPicker
            :model-value="settings.lyricTransition"
            :duration-ms="bibleTransitionMs(settings.lyricTransitionSpeed)"
            :label="t('settings.stage.lyricTransition')"
            test-id="lyric-transition"
            @update:model-value="patch({ lyricTransition: $event })"
          />

          <p class="stage-custom__label stage-custom__label--sub">
            {{ t('settings.stage.bibleTransitionSpeed') }}
          </p>
          <div
            class="stage-custom__segment"
            role="radiogroup"
            data-testid="lyric-transition-speed"
            :aria-label="t('settings.stage.bibleTransitionSpeed')"
          >
            <button
              v-for="opt in bibleTransitionSpeedOptions"
              :key="opt.value"
              type="button"
              role="radio"
              :aria-checked="settings.lyricTransitionSpeed === opt.value"
              class="stage-custom__segment-btn"
              :class="{ 'stage-custom__segment-btn--active': settings.lyricTransitionSpeed === opt.value }"
              @click="patch({ lyricTransitionSpeed: opt.value })"
            >
              {{ opt.label }}
            </button>
          </div>
        </template>
      </div>
    </template>

    <!-- Liturgia: transições ao trocar a anotação -->
    <template v-if="activeScope === 'liturgy'">
      <div class="stage-custom__section stage-custom__section--boxed">
        <p class="stage-custom__label">{{ t('settings.stage.transitionsSection') }}</p>
        <div class="stage-custom__toggle-row">
          <button
            type="button"
            class="stage-custom__toggle-label"
            @click="setTextTransitionEnabled(!settings.textTransitionEnabled)"
          >
            {{ t('settings.stage.transitionsEnabled') }}
          </button>
          <SettingsToggle
            :model-value="settings.textTransitionEnabled"
            :label="t('settings.stage.transitionsEnabled')"
            data-testid="text-transition-enabled"
            @update:model-value="setTextTransitionEnabled($event)"
          />
        </div>

        <template v-if="settings.textTransitionEnabled">
          <p class="stage-custom__label stage-custom__label--sub">
            {{ t('settings.stage.textTransition') }}
          </p>
          <ScreenTransitionPicker
            :model-value="settings.textTransition"
            :duration-ms="bibleTransitionMs(settings.textTransitionSpeed)"
            :label="t('settings.stage.textTransition')"
            test-id="text-transition"
            @update:model-value="patch({ textTransition: $event })"
          />

          <p class="stage-custom__label stage-custom__label--sub">
            {{ t('settings.stage.bibleTransitionSpeed') }}
          </p>
          <div
            class="stage-custom__segment"
            role="radiogroup"
            data-testid="text-transition-speed"
            :aria-label="t('settings.stage.bibleTransitionSpeed')"
          >
            <button
              v-for="opt in bibleTransitionSpeedOptions"
              :key="opt.value"
              type="button"
              role="radio"
              :aria-checked="settings.textTransitionSpeed === opt.value"
              class="stage-custom__segment-btn"
              :class="{ 'stage-custom__segment-btn--active': settings.textTransitionSpeed === opt.value }"
              @click="patch({ textTransitionSpeed: opt.value })"
            >
              {{ opt.label }}
            </button>
          </div>
        </template>
      </div>
    </template>

    <template v-if="activeScope !== 'bible'">
      <div class="stage-custom__section">
        <p class="stage-custom__label">{{ t('settings.stage.textColor') }}</p>
        <div class="stage-custom__swatches">
          <!-- Auto (default null): sem cor setada → render usa o padrão dele.
               Clicar aqui limpa a escolha (13/10 Rafael). -->
          <button
            type="button"
            class="stage-custom__swatch stage-custom__swatch--auto"
            :class="{ 'stage-custom__swatch--active': settings.textColor == null }"
            :aria-label="t('settings.stage.autoText')"
            :title="t('settings.stage.autoText')"
            @click="patch({ textColor: null })"
          >
            <i class="ti ti-eraser" aria-hidden="true" />
          </button>
          <button
            v-for="preset in STAGE_FG_PRESETS"
            :key="preset.color"
            type="button"
            class="stage-custom__swatch"
            :class="{ 'stage-custom__swatch--active': sameColor(settings.textColor, preset.color) }"
            :style="{ '--swatch': preset.color }"
            :aria-label="preset.label"
            @click="patch({ textColor: preset.color })"
          />
          <label class="stage-custom__picker">
            <i class="ti ti-color-picker" aria-hidden="true" />
            <input
              type="color"
              :value="settings.textColor ?? '#FFFFFF'"
              :aria-label="t('settings.stage.textColor')"
              @input="patch({ textColor: ($event.target as HTMLInputElement).value })"
            >
          </label>
          <span
            v-if="isCustomColor(settings.textColor, STAGE_FG_PRESETS)"
            class="stage-custom__swatch stage-custom__swatch--active stage-custom__swatch--custom"
            :style="{ '--swatch': settings.textColor }"
            :title="settings.textColor"
            :aria-label="t('settings.stage.customColor')"
            data-testid="custom-color-textColor"
          />
        </div>
      </div>

      <div class="stage-custom__section">
        <div class="stage-custom__row-head">
          <span>{{ t('settings.stage.fontSize') }}</span>
          <span class="stage-custom__chip">{{ Math.round(settings.fontSize) }}px</span>
        </div>
        <input
          type="range"
          min="60"
          :max="fontSizeMax"
          step="2"
          :value="settings.fontSize"
          :aria-label="t('settings.stage.fontSize')"
          @input="patch({ fontSize: Number(($event.target as HTMLInputElement).value) })"
        >
      </div>

      <div class="stage-custom__section">
        <p class="stage-custom__label">{{ t('settings.stage.fontWeight') }}</p>
        <div class="stage-custom__segment" role="radiogroup">
          <button
            v-for="opt in weightOptions"
            :key="opt.value"
            type="button"
            role="radio"
            :aria-checked="settings.fontWeight === opt.value"
            class="stage-custom__segment-btn"
            :class="{ 'stage-custom__segment-btn--active': settings.fontWeight === opt.value }"
            @click="patch({ fontWeight: opt.value })"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>
    </template>

    <!-- Hinos: título (1º slide/capa) com tipografia própria -->
    <template v-if="activeScope === 'hymns'">
      <div class="stage-custom__section stage-custom__section--bible">
        <p class="stage-custom__label">{{ t('settings.stage.titleAppearance') }}</p>

        <div class="stage-custom__toggle-row">
          <button
            type="button"
            class="stage-custom__toggle-label"
            @click="clearTitleOverrides"
          >
            {{ t('settings.stage.titleReset') }}
          </button>
        </div>

        <p class="stage-custom__label stage-custom__label--sub">
          {{ t('settings.stage.titleTextColor') }}
        </p>
        <div class="stage-custom__swatches">
          <button
            type="button"
            class="stage-custom__swatch stage-custom__swatch--auto"
            :class="{ 'stage-custom__swatch--active': settings.titleTextColor == null }"
            :aria-label="t('settings.stage.autoText')"
            :title="t('settings.stage.autoText')"
            @click="patch({ titleTextColor: null })"
          >
            <i class="ti ti-eraser" aria-hidden="true" />
          </button>
          <button
            v-for="preset in STAGE_FG_PRESETS"
            :key="preset.color"
            type="button"
            class="stage-custom__swatch"
            :class="{ 'stage-custom__swatch--active': sameColor(settings.titleTextColor, preset.color) }"
            :style="{ '--swatch': preset.color }"
            :aria-label="preset.label"
            @click="patch({ titleTextColor: preset.color })"
          />
          <label class="stage-custom__picker">
            <i class="ti ti-color-picker" aria-hidden="true" />
            <input
              type="color"
              :value="settings.titleTextColor ?? settings.textColor ?? '#FFFFFF'"
              :aria-label="t('settings.stage.titleTextColor')"
              @input="patch({ titleTextColor: ($event.target as HTMLInputElement).value })"
            >
          </label>
          <span
            v-if="isCustomColor(settings.titleTextColor, STAGE_FG_PRESETS)"
            class="stage-custom__swatch stage-custom__swatch--active stage-custom__swatch--custom"
            :style="{ '--swatch': settings.titleTextColor }"
            :title="settings.titleTextColor"
            :aria-label="t('settings.stage.customColor')"
            data-testid="custom-color-titleTextColor"
          />
        </div>

        <div class="stage-custom__row-head">
          <span>{{ t('settings.stage.titleFontSize') }}</span>
          <span class="stage-custom__chip">{{ Math.round(settings.titleFontSize ?? settings.fontSize) }}px</span>
        </div>
        <input
          type="range"
          min="60"
          max="160"
          step="2"
          :value="settings.titleFontSize ?? settings.fontSize"
          :aria-label="t('settings.stage.titleFontSize')"
          @input="patch({ titleFontSize: Number(($event.target as HTMLInputElement).value) })"
        >

        <p class="stage-custom__label stage-custom__label--sub">
          {{ t('settings.stage.titleFontWeight') }}
        </p>
        <div class="stage-custom__segment" role="radiogroup">
          <button
            v-for="opt in titleWeightOptions"
            :key="opt.value"
            type="button"
            role="radio"
            :aria-checked="settings.titleFontWeight === opt.value"
            class="stage-custom__segment-btn"
            :class="{ 'stage-custom__segment-btn--active': settings.titleFontWeight === opt.value }"
            @click="patch({ titleFontWeight: settings.titleFontWeight === opt.value ? null : opt.value })"
          >
            {{ opt.label }}
          </button>
        </div>

        <div class="stage-custom__toggle-row">
          <button
            type="button"
            class="stage-custom__toggle-label"
            @click="patch({ titleUpperCase: !settings.titleUpperCase })"
          >
            {{ t('settings.stage.titleUpperCase') }}
          </button>
          <input
            type="checkbox"
            class="stage-custom__toggle"
            :checked="settings.titleUpperCase"
            :aria-label="t('settings.stage.titleUpperCase')"
            @change="patch({ titleUpperCase: ($event.target as HTMLInputElement).checked })"
          >
        </div>

        <div class="stage-custom__toggle-row">
          <button
            type="button"
            class="stage-custom__toggle-label"
            @click="patch({ titleTextShadow: settings.titleTextShadow === null ? !settings.textShadow : !settings.titleTextShadow })"
          >
            {{ t('settings.stage.titleTextShadow') }}
          </button>
          <input
            type="checkbox"
            class="stage-custom__toggle"
            :checked="settings.titleTextShadow ?? settings.textShadow"
            :aria-label="t('settings.stage.titleTextShadow')"
            @change="patch({ titleTextShadow: ($event.target as HTMLInputElement).checked })"
          >
        </div>

        <div class="stage-custom__toggle-row">
          <button
            type="button"
            class="stage-custom__toggle-label"
            @click="patch({ titleTextBox: !settings.titleTextBox })"
          >
            {{ t('settings.stage.titleTextBox') }}
          </button>
          <input
            type="checkbox"
            class="stage-custom__toggle"
            :checked="settings.titleTextBox"
            :aria-label="t('settings.stage.titleTextBox')"
            @change="patch({ titleTextBox: ($event.target as HTMLInputElement).checked })"
          >
        </div>

        <!-- Hinário: número do hino grande acima do título na capa. -->
        <div class="stage-custom__toggle-row">
          <button
            type="button"
            class="stage-custom__toggle-label"
            @click="patch({ hymnNumberShow: !settings.hymnNumberShow })"
          >
            {{ t('settings.stage.hymnNumberShow') }}
          </button>
          <input
            type="checkbox"
            class="stage-custom__toggle"
            :checked="settings.hymnNumberShow"
            :aria-label="t('settings.stage.hymnNumberShow')"
            @change="patch({ hymnNumberShow: ($event.target as HTMLInputElement).checked })"
          >
        </div>
        <template v-if="settings.hymnNumberShow">
          <div class="stage-custom__row-head">
            <span>{{ t('settings.stage.hymnNumberSize') }}</span>
            <span class="stage-custom__chip">{{ Math.round(settings.hymnNumberSize) }}px</span>
          </div>
          <input
            type="range"
            min="80"
            max="400"
            step="4"
            :value="settings.hymnNumberSize"
            :aria-label="t('settings.stage.hymnNumberSize')"
            @input="patch({ hymnNumberSize: Number(($event.target as HTMLInputElement).value) })"
          >
        </template>

        <!-- Capa: nome do hinário/álbum (ex.: HINÁRIO ADVENTISTA) acima do número. -->
        <div class="stage-custom__toggle-row">
          <button
            type="button"
            class="stage-custom__toggle-label"
            @click="patch({ hymnalNameShow: !settings.hymnalNameShow })"
          >
            {{ t('settings.stage.hymnalNameShow') }}
          </button>
          <input
            type="checkbox"
            class="stage-custom__toggle"
            :checked="settings.hymnalNameShow"
            :aria-label="t('settings.stage.hymnalNameShow')"
            @change="patch({ hymnalNameShow: ($event.target as HTMLInputElement).checked })"
          >
        </div>
        <template v-if="settings.hymnalNameShow">
          <div class="stage-custom__row-head">
            <span>{{ t('settings.stage.hymnalNameSize') }}</span>
            <span class="stage-custom__chip">{{ Math.round(settings.hymnalNameSize) }}px</span>
          </div>
          <input
            type="range"
            min="16"
            max="80"
            step="2"
            :value="settings.hymnalNameSize"
            :aria-label="t('settings.stage.hymnalNameSize')"
            @input="patch({ hymnalNameSize: Number(($event.target as HTMLInputElement).value) })"
          >
          <p class="stage-custom__label stage-custom__label--sub">
            {{ t('settings.stage.hymnalNameColor') }}
          </p>
          <div class="stage-custom__swatches">
            <button
              type="button"
              class="stage-custom__swatch stage-custom__swatch--auto"
              :class="{ 'stage-custom__swatch--active': settings.hymnalNameColor == null }"
              :aria-label="t('settings.stage.hymnalNameColorDefault')"
              :title="t('settings.stage.hymnalNameColorDefault')"
              data-testid="hymnal-name-color-default"
              @click="patch({ hymnalNameColor: null })"
            >
              <i class="ti ti-eraser" aria-hidden="true" />
            </button>
            <button
              v-for="preset in STAGE_FG_PRESETS"
              :key="preset.color"
              type="button"
              class="stage-custom__swatch"
              :class="{ 'stage-custom__swatch--active': sameColor(settings.hymnalNameColor, preset.color) }"
              :style="{ '--swatch': preset.color }"
              :aria-label="preset.label"
              @click="patch({ hymnalNameColor: preset.color })"
            />
            <label class="stage-custom__picker">
              <i class="ti ti-color-picker" aria-hidden="true" />
              <input
                type="color"
                :value="settings.hymnalNameColor ?? '#FFFFFF'"
                :aria-label="t('settings.stage.hymnalNameColor')"
                @input="patch({ hymnalNameColor: ($event.target as HTMLInputElement).value })"
              >
            </label>
            <span
              v-if="isCustomColor(settings.hymnalNameColor, STAGE_FG_PRESETS)"
              class="stage-custom__swatch stage-custom__swatch--active stage-custom__swatch--custom"
              :style="{ '--swatch': settings.hymnalNameColor }"
              :title="settings.hymnalNameColor"
              :aria-label="t('settings.stage.customColor')"
              data-testid="custom-color-hymnalNameColor"
            />
          </div>
        </template>
      </div>
    </template>

    <!-- Hinos: estrofes com tipografia própria (espelha o título) -->
    <template v-if="activeScope === 'hymns'">
      <div class="stage-custom__section stage-custom__section--bible">
        <p class="stage-custom__label">{{ t('settings.stage.lyricAppearance') }}</p>

        <div class="stage-custom__toggle-row">
          <button
            type="button"
            class="stage-custom__toggle-label"
            @click="clearLyricOverrides"
          >
            {{ t('settings.stage.lyricReset') }}
          </button>
        </div>

        <p class="stage-custom__label stage-custom__label--sub">
          {{ t('settings.stage.lyricTextColor') }}
        </p>
        <div class="stage-custom__swatches">
          <button
            type="button"
            class="stage-custom__swatch stage-custom__swatch--auto"
            :class="{ 'stage-custom__swatch--active': settings.lyricTextColor == null }"
            :aria-label="t('settings.stage.autoText')"
            :title="t('settings.stage.autoText')"
            @click="patch({ lyricTextColor: null })"
          >
            <i class="ti ti-eraser" aria-hidden="true" />
          </button>
          <button
            v-for="preset in STAGE_FG_PRESETS"
            :key="preset.color"
            type="button"
            class="stage-custom__swatch"
            :class="{ 'stage-custom__swatch--active': sameColor(settings.lyricTextColor, preset.color) }"
            :style="{ '--swatch': preset.color }"
            :aria-label="preset.label"
            @click="patch({ lyricTextColor: preset.color })"
          />
          <label class="stage-custom__picker">
            <i class="ti ti-color-picker" aria-hidden="true" />
            <input
              type="color"
              :value="settings.lyricTextColor ?? settings.textColor ?? '#FFFFFF'"
              :aria-label="t('settings.stage.lyricTextColor')"
              @input="patch({ lyricTextColor: ($event.target as HTMLInputElement).value })"
            >
          </label>
          <span
            v-if="isCustomColor(settings.lyricTextColor, STAGE_FG_PRESETS)"
            class="stage-custom__swatch stage-custom__swatch--active stage-custom__swatch--custom"
            :style="{ '--swatch': settings.lyricTextColor }"
            :title="settings.lyricTextColor"
            :aria-label="t('settings.stage.customColor')"
            data-testid="custom-color-lyricTextColor"
          />
        </div>

        <!-- Estrofe que se repete: padrão = mesma cor do título da capa. -->
        <p class="stage-custom__label stage-custom__label--sub">
          {{ t('settings.stage.repeatedTextColor') }}
        </p>
        <div class="stage-custom__swatches" data-testid="repeated-color-swatches">
          <button
            type="button"
            class="stage-custom__swatch stage-custom__swatch--auto"
            :class="{ 'stage-custom__swatch--active': settings.repeatedTextColor == null }"
            :aria-label="t('settings.stage.repeatedTextColorAuto')"
            :title="t('settings.stage.repeatedTextColorAuto')"
            data-testid="repeated-color-auto"
            @click="patch({ repeatedTextColor: null })"
          >
            <i class="ti ti-eraser" aria-hidden="true" />
          </button>
          <button
            v-for="preset in STAGE_FG_PRESETS"
            :key="preset.color"
            type="button"
            class="stage-custom__swatch"
            :class="{ 'stage-custom__swatch--active': sameColor(settings.repeatedTextColor, preset.color) }"
            :style="{ '--swatch': preset.color }"
            :aria-label="preset.label"
            @click="patch({ repeatedTextColor: preset.color })"
          />
          <label class="stage-custom__picker">
            <i class="ti ti-color-picker" aria-hidden="true" />
            <input
              type="color"
              :value="settings.repeatedTextColor ?? settings.titleTextColor ?? settings.textColor ?? '#F6C32A'"
              :aria-label="t('settings.stage.repeatedTextColor')"
              data-testid="repeated-color-picker"
              @input="patch({ repeatedTextColor: ($event.target as HTMLInputElement).value })"
            >
          </label>
          <span
            v-if="isCustomColor(settings.repeatedTextColor, STAGE_FG_PRESETS)"
            class="stage-custom__swatch stage-custom__swatch--active stage-custom__swatch--custom"
            :style="{ '--swatch': settings.repeatedTextColor }"
            :title="settings.repeatedTextColor"
            :aria-label="t('settings.stage.customColor')"
            data-testid="custom-color-repeatedTextColor"
          />
        </div>
        <p class="stage-custom__hint">{{ t('settings.stage.repeatedTextColorHint') }}</p>

        <div class="stage-custom__row-head">
          <span>{{ t('settings.stage.lyricFontSize') }}</span>
          <span class="stage-custom__chip">{{ Math.round(settings.lyricFontSize ?? settings.fontSize) }}px</span>
        </div>
        <input
          type="range"
          min="60"
          max="160"
          step="2"
          :value="settings.lyricFontSize ?? settings.fontSize"
          :aria-label="t('settings.stage.lyricFontSize')"
          @input="patch({ lyricFontSize: Number(($event.target as HTMLInputElement).value) })"
        >

        <p class="stage-custom__label stage-custom__label--sub">
          {{ t('settings.stage.lyricFontWeight') }}
        </p>
        <div class="stage-custom__segment" role="radiogroup">
          <button
            v-for="opt in lyricWeightOptions"
            :key="String(opt.value)"
            type="button"
            role="radio"
            :aria-checked="(settings.lyricFontWeight ?? null) === opt.value"
            class="stage-custom__segment-btn"
            :class="{ 'stage-custom__segment-btn--active': (settings.lyricFontWeight ?? null) === opt.value }"
            @click="patch({ lyricFontWeight: (settings.lyricFontWeight ?? null) === opt.value ? null : opt.value })"
          >
            {{ opt.label }}
          </button>
        </div>

        <div class="stage-custom__toggle-row">
          <button
            type="button"
            class="stage-custom__toggle-label"
            @click="patch({ lyricUpperCase: !settings.lyricUpperCase })"
          >
            {{ t('settings.stage.lyricUpperCase') }}
          </button>
          <input
            type="checkbox"
            class="stage-custom__toggle"
            :checked="settings.lyricUpperCase"
            :aria-label="t('settings.stage.lyricUpperCase')"
            @change="patch({ lyricUpperCase: ($event.target as HTMLInputElement).checked })"
          >
        </div>

        <div class="stage-custom__toggle-row">
          <button
            type="button"
            class="stage-custom__toggle-label"
            @click="patch({ lyricTextShadow: settings.lyricTextShadow === null ? !settings.textShadow : !settings.lyricTextShadow })"
          >
            {{ t('settings.stage.lyricTextShadow') }}
          </button>
          <input
            type="checkbox"
            class="stage-custom__toggle"
            :checked="settings.lyricTextShadow ?? settings.textShadow"
            :aria-label="t('settings.stage.lyricTextShadow')"
            @change="patch({ lyricTextShadow: ($event.target as HTMLInputElement).checked })"
          >
        </div>

        <!-- Vozes (label de voz) — SPEC-voz-label-personalizavel v1.0.0 -->
        <div class="stage-custom__section stage-custom__section--voice">
          <p class="stage-custom__label">{{ t('settings.stage.voice.title') }}</p>
          <p class="stage-custom__hint">{{ t('settings.stage.voice.hint') }}</p>

          <div class="stage-custom__toggle-row">
            <button
              type="button"
              class="stage-custom__toggle-label"
              @click="patch({ voiceAbove: !settings.voiceAbove })"
            >
              {{ t('settings.stage.voice.above') }}
            </button>
            <input
              type="checkbox"
              class="stage-custom__toggle"
              :checked="settings.voiceAbove"
              :aria-label="t('settings.stage.voice.above')"
              @change="patch({ voiceAbove: ($event.target as HTMLInputElement).checked })"
            >
          </div>

          <div class="stage-custom__row-head">
            <span>{{ t('settings.stage.voice.size') }}</span>
            <span class="stage-custom__chip">{{ Math.round(settings.voiceScalePercent) }}%</span>
          </div>
          <input
            type="range"
            min="30"
            max="100"
            step="5"
            :value="settings.voiceScalePercent"
            :aria-label="t('settings.stage.voice.size')"
            @input="patch({ voiceScalePercent: Number(($event.target as HTMLInputElement).value) })"
          >

          <p class="stage-custom__label stage-custom__label--sub">{{ t('settings.stage.voice.color') }}</p>
          <div class="stage-custom__swatches">
            <button
              type="button"
              class="stage-custom__swatch stage-custom__swatch--auto"
              :class="{ 'stage-custom__swatch--active': settings.voiceTextColor == null }"
              :aria-label="t('settings.stage.repeatedTextColorAuto')"
              :title="t('settings.stage.repeatedTextColorAuto')"
              @click="patch({ voiceTextColor: null })"
            >
              <i class="ti ti-eraser" aria-hidden="true" />
            </button>
            <button
              v-for="preset in STAGE_FG_PRESETS"
              :key="preset.color"
              type="button"
              class="stage-custom__swatch"
              :class="{ 'stage-custom__swatch--active': sameColor(settings.voiceTextColor, preset.color) }"
              :style="{ '--swatch': preset.color }"
              :aria-label="preset.label"
              @click="patch({ voiceTextColor: preset.color })"
            />
            <label class="stage-custom__picker">
              <i class="ti ti-color-picker" aria-hidden="true" />
              <input
                type="color"
                :value="settings.voiceTextColor ?? settings.titleTextColor ?? settings.textColor ?? '#F6C32A'"
                :aria-label="t('settings.stage.voice.color')"
                @input="patch({ voiceTextColor: ($event.target as HTMLInputElement).value })"
              >
            </label>
            <span
              v-if="isCustomColor(settings.voiceTextColor, STAGE_FG_PRESETS)"
              class="stage-custom__swatch stage-custom__swatch--active stage-custom__swatch--custom"
              :style="{ '--swatch': settings.voiceTextColor }"
              :title="settings.voiceTextColor"
              :aria-label="t('settings.stage.customColor')"
              data-testid="custom-color-voiceTextColor"
            />
          </div>

          <p class="stage-custom__label stage-custom__label--sub">{{ t('settings.stage.voice.weight') }}</p>
          <div class="stage-custom__segment" role="radiogroup">
            <button
              v-for="opt in voiceWeightOptions"
              :key="String(opt.value)"
              type="button"
              role="radio"
              :aria-checked="settings.voiceWeight === opt.value"
              class="stage-custom__segment-btn"
              :class="{ 'stage-custom__segment-btn--active': settings.voiceWeight === opt.value }"
              @click="patch({ voiceWeight: opt.value })"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>
      </div>
    </template>

    <!-- Bíblia: tipografia própria (F3.3o) -->
    <template v-if="activeScope === 'bible'">
      <div class="stage-custom__section stage-custom__section--bible">
        <p class="stage-custom__label">{{ t('settings.stage.bibleAppearance') }}</p>

        <p class="stage-custom__label stage-custom__label--sub">
          {{ t('settings.stage.bibleTextColor') }}
        </p>
        <div class="stage-custom__swatches">
          <button
            type="button"
            class="stage-custom__swatch stage-custom__swatch--auto"
            :class="{ 'stage-custom__swatch--active': settings.bibleTextColor == null }"
            :aria-label="t('settings.stage.autoText')"
            :title="t('settings.stage.autoText')"
            @click="patch({ bibleTextColor: null })"
          >
            <i class="ti ti-eraser" aria-hidden="true" />
          </button>
          <button
            v-for="preset in STAGE_FG_PRESETS"
            :key="preset.color"
            type="button"
            class="stage-custom__swatch"
            :class="{ 'stage-custom__swatch--active': sameColor(settings.bibleTextColor, preset.color) }"
            :style="{ '--swatch': preset.color }"
            :aria-label="preset.label"
            @click="patch({ bibleTextColor: preset.color })"
          />
          <label class="stage-custom__picker">
            <i class="ti ti-color-picker" aria-hidden="true" />
            <input
              type="color"
              :value="settings.bibleTextColor ?? '#FFFFFF'"
              :aria-label="t('settings.stage.bibleTextColor')"
              @input="patch({ bibleTextColor: ($event.target as HTMLInputElement).value })"
            >
          </label>
          <span
            v-if="isCustomColor(settings.bibleTextColor, STAGE_FG_PRESETS)"
            class="stage-custom__swatch stage-custom__swatch--active stage-custom__swatch--custom"
            :style="{ '--swatch': settings.bibleTextColor }"
            :title="settings.bibleTextColor"
            :aria-label="t('settings.stage.customColor')"
            data-testid="custom-color-bibleTextColor"
          />
        </div>

        <div class="stage-custom__row-head">
          <span>{{ t('settings.stage.bibleFontSize') }}</span>
          <span class="stage-custom__chip">{{ Math.round(settings.bibleFontSize) }}px</span>
        </div>
        <input
          type="range"
          min="50"
          max="140"
          step="2"
          :value="settings.bibleFontSize"
          :aria-label="t('settings.stage.bibleFontSize')"
          @input="patch({ bibleFontSize: Number(($event.target as HTMLInputElement).value) })"
        >

        <p class="stage-custom__label stage-custom__label--sub">
          {{ t('settings.stage.bibleFontWeight') }}
        </p>
        <div class="stage-custom__segment" role="radiogroup">
          <button
            v-for="opt in bibleWeightOptions"
            :key="opt.value"
            type="button"
            role="radio"
            :aria-checked="settings.bibleFontWeight === opt.value"
            class="stage-custom__segment-btn"
            :class="{ 'stage-custom__segment-btn--active': settings.bibleFontWeight === opt.value }"
            @click="patch({ bibleFontWeight: opt.value })"
          >
            {{ opt.label }}
          </button>
        </div>

        <p class="stage-custom__label stage-custom__label--sub">
          {{ t('settings.stage.bibleTextTransform') }}
        </p>
        <div class="stage-custom__segment" role="radiogroup">
          <button
            v-for="opt in bibleTransformOptions"
            :key="opt.value"
            type="button"
            role="radio"
            :aria-checked="settings.bibleTextTransform === opt.value"
            class="stage-custom__segment-btn"
            :class="{ 'stage-custom__segment-btn--active': settings.bibleTextTransform === opt.value }"
            @click="patch({ bibleTextTransform: opt.value })"
          >
            {{ opt.label }}
          </button>
        </div>

        <div class="stage-custom__row-head">
          <span>{{ t('settings.stage.refFontSize') }}</span>
          <span class="stage-custom__chip">{{ settings.refFontSize == null ? t('settings.stage.autoText') : `${Math.round(settings.refFontSize)}px` }}</span>
        </div>
        <input
          type="range"
          min="50"
          max="140"
          step="2"
          :value="settings.refFontSize ?? Math.round(settings.bibleFontSize * 0.4)"
          :aria-label="t('settings.stage.refFontSize')"
          @input="patch({ refFontSize: Number(($event.target as HTMLInputElement).value) })"
        >

        <p class="stage-custom__label stage-custom__label--sub">
          {{ t('settings.stage.refTextTransform') }}
        </p>
        <div class="stage-custom__segment" role="radiogroup">
          <button
            v-for="opt in bibleTransformOptions"
            :key="opt.value"
            type="button"
            role="radio"
            :aria-checked="settings.refTextTransform === opt.value"
            class="stage-custom__segment-btn"
            :class="{ 'stage-custom__segment-btn--active': settings.refTextTransform === opt.value }"
            @click="patch({ refTextTransform: opt.value })"
          >
            {{ opt.label }}
          </button>
        </div>

        <div class="stage-custom__toggle-row">
          <button
            type="button"
            class="stage-custom__toggle-label"
            @click="setBibleTransitionEnabled(!settings.bibleTransitionEnabled)"
          >
            {{ t('settings.stage.transitionsEnabled') }}
          </button>
          <SettingsToggle
            :model-value="settings.bibleTransitionEnabled"
            :label="t('settings.stage.transitionsEnabled')"
            data-testid="bible-transition-enabled"
            @update:model-value="setBibleTransitionEnabled($event)"
          />
        </div>

        <template v-if="settings.bibleTransitionEnabled">
          <p class="stage-custom__label stage-custom__label--sub">
            {{ t('settings.stage.bibleTransition') }}
          </p>
          <ScreenTransitionPicker
            :model-value="settings.bibleTransition"
            :duration-ms="bibleTransitionMs(settings.bibleTransitionSpeed)"
            :label="t('settings.stage.bibleTransition')"
            test-id="bible-transition"
            @update:model-value="patch({ bibleTransition: $event })"
          />
        </template>

        <template v-if="settings.bibleTransitionEnabled && settings.bibleTransition !== 'none'">
          <p class="stage-custom__label stage-custom__label--sub">
            {{ t('settings.stage.bibleTransitionSpeed') }}
          </p>
          <div
            class="stage-custom__segment"
            role="radiogroup"
            data-testid="bible-transition-speed"
            :aria-label="t('settings.stage.bibleTransitionSpeed')"
          >
            <button
              v-for="opt in bibleTransitionSpeedOptions"
              :key="opt.value"
              type="button"
              role="radio"
              :aria-checked="settings.bibleTransitionSpeed === opt.value"
              class="stage-custom__segment-btn"
              :class="{ 'stage-custom__segment-btn--active': settings.bibleTransitionSpeed === opt.value }"
              @click="patch({ bibleTransitionSpeed: opt.value })"
            >
              {{ opt.label }}
            </button>
          </div>
        </template>

        <div class="stage-custom__toggle-row">
          <button
            type="button"
            class="stage-custom__toggle-label"
            @click="patch({ showBibleVersion: !settings.showBibleVersion })"
          >
            {{ t('settings.stage.showBibleVersion') }}
          </button>
          <SettingsToggle
            :model-value="settings.showBibleVersion"
            :label="t('settings.stage.showBibleVersion')"
            @update:model-value="patch({ showBibleVersion: $event })"
          />
        </div>

        <p class="stage-custom__label stage-custom__label--sub">
          {{ t('settings.stage.refPosition') }}
        </p>
        <div
          class="stage-custom__segment"
          role="radiogroup"
          data-testid="bible-ref-position"
          :aria-label="t('settings.stage.refPosition')"
        >
          <button
            v-for="opt in bibleRefPositionOptions"
            :key="opt.value"
            type="button"
            role="radio"
            :aria-checked="settings.bibleRefPosition === opt.value"
            :title="opt.hint"
            class="stage-custom__segment-btn"
            :class="{ 'stage-custom__segment-btn--active': settings.bibleRefPosition === opt.value }"
            @click="patch({ bibleRefPosition: opt.value })"
          >
            {{ opt.label }}
          </button>
        </div>

        <p class="stage-custom__label stage-custom__label--sub">
          {{ t('settings.stage.footerRefColor') }}
        </p>
        <div class="stage-custom__swatches">
          <button
            type="button"
            class="stage-custom__swatch stage-custom__swatch--auto"
            :class="{ 'stage-custom__swatch--active': settings.footerRefColor == null }"
            :aria-label="t('settings.stage.autoText')"
            :title="t('settings.stage.autoText')"
            @click="patch({ footerRefColor: null })"
          >
            <i class="ti ti-eraser" aria-hidden="true" />
          </button>
          <button
            v-for="preset in STAGE_REF_PRESETS"
            :key="preset.color"
            type="button"
            class="stage-custom__swatch"
            :class="{ 'stage-custom__swatch--active': sameColor(settings.footerRefColor, preset.color) }"
            :style="{ '--swatch': preset.color }"
            :aria-label="preset.label"
            @click="patch({ footerRefColor: preset.color })"
          />
          <label class="stage-custom__picker">
            <i class="ti ti-color-picker" aria-hidden="true" />
            <input
              type="color"
              :value="settings.footerRefColor ?? '#FCCE02'"
              :aria-label="t('settings.stage.footerRefColor')"
              @input="patch({ footerRefColor: ($event.target as HTMLInputElement).value })"
            >
          </label>
          <span
            v-if="isCustomColor(settings.footerRefColor, STAGE_REF_PRESETS)"
            class="stage-custom__swatch stage-custom__swatch--active stage-custom__swatch--custom"
            :style="{ '--swatch': settings.footerRefColor }"
            :title="settings.footerRefColor"
            :aria-label="t('settings.stage.customColor')"
            data-testid="custom-color-footerRefColor"
          />
        </div>
      </div>
    </template>

    <!-- Características PRÓPRIAS do módulo (clock/timer/countdown) — aditivas -->
    <template v-if="activeScope === 'clock'">
      <div class="stage-custom__section stage-custom__section--module">
        <p class="stage-custom__label">{{ t('settings.stage.moduleFeatures') }}</p>

        <p class="stage-custom__label stage-custom__label--sub">
          {{ t('settings.stage.clockStyle') }}
        </p>
        <div class="stage-custom__segment" role="radiogroup">
          <button
            v-for="opt in clockStyleOptions"
            :key="opt.value"
            type="button"
            role="radio"
            :aria-checked="(settings.clock ?? DEFAULT_CLOCK_MODULE_SETTINGS).style === opt.value"
            class="stage-custom__segment-btn"
            :class="{ 'stage-custom__segment-btn--active': (settings.clock ?? DEFAULT_CLOCK_MODULE_SETTINGS).style === opt.value }"
            @click="patchClock({ style: opt.value })"
          >
            {{ opt.label }}
          </button>
        </div>

        <div class="stage-custom__toggle-row">
          <button
            type="button"
            class="stage-custom__toggle-label"
            @click="patchClock({ showSeconds: !clockSettings.showSeconds })"
          >
            {{ t('settings.stage.clockShowSeconds') }}
          </button>
          <button
            type="button"
            role="switch"
            :aria-checked="clockSettings.showSeconds"
            class="stage-custom__switch"
            :class="{ 'stage-custom__switch--on': clockSettings.showSeconds }"
            :aria-label="t('settings.stage.clockShowSeconds')"
            @click="patchClock({ showSeconds: !clockSettings.showSeconds })"
          />
        </div>

        <div class="stage-custom__toggle-row">
          <button
            type="button"
            class="stage-custom__toggle-label"
            @click="patchClock({ format24h: !clockSettings.format24h })"
          >
            {{ t('settings.stage.clockFormat24h') }}
          </button>
          <button
            type="button"
            role="switch"
            :aria-checked="clockSettings.format24h"
            class="stage-custom__switch"
            :class="{ 'stage-custom__switch--on': clockSettings.format24h }"
            :aria-label="t('settings.stage.clockFormat24h')"
            @click="patchClock({ format24h: !clockSettings.format24h })"
          />
        </div>
      </div>
    </template>

    <template v-else-if="activeScope === 'timer' || activeScope === 'countdown'">
      <div class="stage-custom__section stage-custom__section--module">
        <p class="stage-custom__label">{{ t('settings.stage.moduleFeatures') }}</p>

        <p class="stage-custom__label stage-custom__label--sub">
          {{ t('settings.stage.timeFormat') }}
        </p>
        <div class="stage-custom__segment" role="radiogroup">
          <button
            v-for="opt in activeScope === 'timer' ? timerFormatOptions : countdownFormatOptions"
            :key="opt.value"
            type="button"
            role="radio"
            :aria-checked="moduleTimeFormat === opt.value"
            class="stage-custom__segment-btn"
            :class="{ 'stage-custom__segment-btn--active': moduleTimeFormat === opt.value }"
            @click="patchModuleTimeFormat(opt.value)"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>
    </template>

    <template v-else-if="activeScope === 'random'">
      <div class="stage-custom__section stage-custom__section--module">
        <p class="stage-custom__label">{{ t('settings.stage.moduleFeatures') }}</p>

        <div class="stage-custom__row-head">
          <span>{{ t('settings.stage.randomFontSize') }}</span>
          <span class="stage-custom__chip">{{ Math.round(randomSettings.fontSizePc) }}%</span>
        </div>
        <input
          type="range"
          min="4"
          max="14"
          step="1"
          :value="(settings.random ?? DEFAULT_RANDOM_MODULE_SETTINGS).fontSizePc"
          :aria-label="t('settings.stage.randomFontSize')"
          @input="patchRandom({ fontSizePc: Number(($event.target as HTMLInputElement).value) })"
        >

        <p class="stage-custom__label stage-custom__label--sub">
          {{ t('settings.stage.randomTextTransform') }}
        </p>
        <div class="stage-custom__segment" role="radiogroup">
          <button
            v-for="opt in randomTransformOptions"
            :key="opt.value"
            type="button"
            role="radio"
            :aria-checked="(settings.random ?? DEFAULT_RANDOM_MODULE_SETTINGS).textTransform === opt.value"
            class="stage-custom__segment-btn"
            :class="{ 'stage-custom__segment-btn--active': (settings.random ?? DEFAULT_RANDOM_MODULE_SETTINGS).textTransform === opt.value }"
            @click="patchRandom({ textTransform: opt.value })"
          >
            {{ opt.label }}
          </button>
        </div>

        <p class="stage-custom__label stage-custom__label--sub">
          {{ t('settings.stage.randomAnimationSpeed') }}
        </p>
        <div class="stage-custom__segment" role="radiogroup">
          <button
            v-for="opt in randomSpeedOptions"
            :key="opt.value"
            type="button"
            role="radio"
            :aria-checked="(settings.random ?? DEFAULT_RANDOM_MODULE_SETTINGS).animationSpeed === opt.value"
            class="stage-custom__segment-btn"
            :class="{ 'stage-custom__segment-btn--active': (settings.random ?? DEFAULT_RANDOM_MODULE_SETTINGS).animationSpeed === opt.value }"
              @click="patchRandom({ animationSpeed: opt.value })"
            >
              {{ opt.label }}
            </button>
            </div>
            </div>
            </template>

            <template v-else-if="activeScope === 'hymns'">
            <div class="stage-custom__section stage-custom__section--module">
            <p class="stage-custom__label">{{ t('settings.stage.musicBg') }}</p>
            <button
            type="button"
            role="switch"
            :aria-checked="settings.hymns?.overrideBg === true"
            class="stage-custom__switch"
            :class="{ 'stage-custom__switch--on': settings.hymns?.overrideBg === true }"
            :aria-label="t('settings.stage.musicBgOverride')"
            @click="patch({ hymns: { overrideBg: settings.hymns?.overrideBg !== true } })"
            />
            <p class="stage-custom__hint">{{ t('settings.stage.musicBgHint') }}</p>
            </div>
            </template>

    <!-- Sombra e caixinha (F3.3m) -->
    <div class="stage-custom__section">
      <p class="stage-custom__label">{{ t('settings.stage.shadowAndBox') }}</p>
      <div class="stage-custom__toggle-row">
        <button
          type="button"
          class="stage-custom__toggle-label"
          @click="patch({ textShadow: !settings.textShadow })"
        >
          {{ t('settings.stage.textShadow') }}
        </button>
        <SettingsToggle
          :model-value="settings.textShadow"
          :label="t('settings.stage.textShadow')"
          @update:model-value="patch({ textShadow: $event })"
        />
      </div>
      <template v-if="settings.textShadow">
        <div class="stage-custom__row-head">
          <span>{{ t('settings.stage.shadowIntensity') }}</span>
          <span class="stage-custom__chip">{{ Math.round(settings.shadowIntensity * 100) }}%</span>
        </div>
        <input
          type="range"
          min="0.2"
          max="1"
          step="0.05"
          :value="settings.shadowIntensity"
          :aria-label="t('settings.stage.shadowIntensity')"
          @input="patch({ shadowIntensity: Number(($event.target as HTMLInputElement).value) })"
        >
        <div class="stage-custom__row-head">
          <span>{{ t('settings.stage.shadowBlur') }}</span>
          <span class="stage-custom__chip">{{ settings.shadowBlur.toFixed(1) }}</span>
        </div>
        <input
          type="range"
          min="0.5"
          max="5"
          step="0.1"
          :value="settings.shadowBlur"
          :aria-label="t('settings.stage.shadowBlur')"
          @input="patch({ shadowBlur: Number(($event.target as HTMLInputElement).value) })"
        >
      </template>
      <div class="stage-custom__toggle-row">
        <button
          type="button"
          class="stage-custom__toggle-label"
          @click="patch({ textBox: !settings.textBox })"
        >
          {{ t('settings.stage.textBox') }}
        </button>
        <SettingsToggle
          :model-value="settings.textBox"
          :label="t('settings.stage.textBox')"
          @update:model-value="patch({ textBox: $event })"
        />
      </div>
      <template v-if="settings.textBox">
        <div class="stage-custom__row-head">
          <span>{{ t('settings.stage.boxOpacity') }}</span>
          <span class="stage-custom__chip">{{ Math.round(settings.boxOpacity * 100) }}%</span>
        </div>
        <input
          type="range"
          min="0.1"
          max="0.9"
          step="0.05"
          :value="settings.boxOpacity"
          :aria-label="t('settings.stage.boxOpacity')"
          @input="patch({ boxOpacity: Number(($event.target as HTMLInputElement).value) })"
        >
        <div class="stage-custom__toggle-row">
          <button
            type="button"
            class="stage-custom__toggle-label"
            @click="patch({ boxBorder: !settings.boxBorder })"
          >
            {{ t('settings.stage.boxBorder') }}
          </button>
          <SettingsToggle
            :model-value="settings.boxBorder"
            :label="t('settings.stage.boxBorder')"
            @update:model-value="patch({ boxBorder: $event })"
          />
        </div>
      </template>
    </div>

    <!-- Alinhamentos -->
    <div class="stage-custom__section">
      <p class="stage-custom__label">{{ t('settings.stage.alignment') }}</p>
      <p class="stage-custom__label stage-custom__label--sub">
        {{ t('settings.stage.horizontal') }}
      </p>
      <div class="stage-custom__segment" role="radiogroup">
        <button
          v-for="opt in alignOptions"
          :key="opt.value"
          type="button"
          role="radio"
          :aria-checked="settings.textAlign === opt.value"
          class="stage-custom__segment-btn"
          :class="{ 'stage-custom__segment-btn--active': settings.textAlign === opt.value }"
          @click="patch({ textAlign: opt.value })"
        >
          {{ opt.label }}
        </button>
      </div>
      <p class="stage-custom__label stage-custom__label--sub">
        {{ t('settings.stage.vertical') }}
      </p>
      <div class="stage-custom__segment" role="radiogroup">
        <button
          v-for="opt in vAlignOptions"
          :key="opt.value"
          type="button"
          role="radio"
          :aria-checked="settings.textVerticalAlign === opt.value"
          class="stage-custom__segment-btn"
          :class="{ 'stage-custom__segment-btn--active': settings.textVerticalAlign === opt.value }"
          @click="patch({ textVerticalAlign: opt.value })"
        >
          {{ opt.label }}
        </button>
      </div>
    </div>

    <!-- Redefinir -->
    <div class="stage-custom__footer">
      <button
        v-if="!confirmReset"
        type="button"
        class="stage-custom__reset"
        @click="confirmReset = true"
      >
        <i class="ti ti-rotate" aria-hidden="true" />
        {{ t('settings.stage.reset') }}
      </button>
      <template v-else>
        <span class="stage-custom__reset-msg">
          {{ t('settings.stage.resetConfirm') }}
        </span>
        <button
          type="button"
          class="stage-custom__reset stage-custom__reset--cancel"
          @click="confirmReset = false"
        >
          {{ t('common.cancel') }}
        </button>
        <button
          type="button"
          class="stage-custom__reset stage-custom__reset--confirm"
          @click="confirmReset = false; resetScope()"
        >
          {{ t('settings.stage.reset') }}
        </button>
      </template>
      </div><!-- /controls-inner -->
        <!-- Músicas: tela de retorno (monitor dos músicos) -->
        <GlassCard
          v-if="activeScope === 'hymns'"
          class="stage-custom__accordion"
          :padding="false"
          data-testid="return-screen-section"
        >
          <button
            type="button"
            class="stage-custom__accordion-head"
            :aria-expanded="returnOpen"
            @click="returnOpen = !returnOpen"
          >
            <span class="stage-custom__accordion-icon"><i class="ti ti-device-desktop" aria-hidden="true" /></span>
            <span class="stage-custom__accordion-title">{{ t('settings.stage.returnTitle') }}</span>
            <i
              class="ti ti-chevron-down stage-custom__accordion-chevron"
              :class="{ 'stage-custom__accordion-chevron--open': returnOpen }"
              aria-hidden="true"
            />
          </button>
          <div
            v-if="returnOpen"
            class="stage-custom__accordion-body"
          >
            <p class="stage-custom__hint">{{ t('settings.stage.returnHint') }}</p>

            <!-- Frase atual -->
            <p class="stage-custom__label stage-custom__label--sub">{{ t('settings.stage.returnCurrent') }}</p>
            <div class="stage-custom__row-head">
              <span>{{ t('settings.stage.returnCurrentSize') }}</span>
              <span class="stage-custom__chip">
                {{ returnSettings.fontSize == null
                  ? t('settings.stage.returnSameAsSlides')
                  : `${Math.round(returnSettings.fontSize)}px` }}
              </span>
            </div>
            <input
              type="range"
              :min="RETURN_FONT_SIZE_MIN"
              :max="RETURN_FONT_SIZE_MAX"
              step="2"
              :value="returnSettings.fontSize ?? settings.lyricFontSize ?? settings.fontSize"
              :aria-label="t('settings.stage.fontSize')"
              @input="patchReturn({ fontSize: Number(($event.target as HTMLInputElement).value) })"
            >
            <button
              v-if="returnSettings.fontSize != null"
              type="button"
              class="stage-custom__toggle-label"
              @click="patchReturn({ fontSize: null })"
            >
              {{ t('settings.stage.returnUseSlides') }}
            </button>

            <div class="stage-custom__swatches">
              <button
                type="button"
                class="stage-custom__swatch stage-custom__swatch--auto"
                :class="{ 'stage-custom__swatch--active': returnSettings.textColor == null }"
                :aria-label="t('settings.stage.returnSameAsSlides')"
                :title="t('settings.stage.returnSameAsSlides')"
                @click="patchReturn({ textColor: null })"
              >
                <i class="ti ti-link" aria-hidden="true" />
              </button>
              <button
                v-for="preset in STAGE_FG_PRESETS"
                :key="preset.color"
                type="button"
                class="stage-custom__swatch"
                :class="{ 'stage-custom__swatch--active': sameColor(returnSettings.textColor, preset.color) }"
                :style="{ '--swatch': preset.color }"
                :aria-label="preset.label"
                @click="patchReturn({ textColor: preset.color })"
              />
              <label
                class="stage-custom__swatch stage-custom__swatch--auto"
                :title="t('settings.stage.customColor')"
              >
                <i class="ti ti-color-picker" aria-hidden="true" />
                <input
                  type="color"
                  class="sr-only"
                  :value="returnSettings.textColor ?? '#ffffff'"
                  :aria-label="t('settings.stage.customColor')"
                  @input="patchReturn({ textColor: ($event.target as HTMLInputElement).value })"
                >
              </label>
              <span
                v-if="isCustomColor(returnSettings.textColor, STAGE_FG_PRESETS)"
                class="stage-custom__swatch stage-custom__swatch--active stage-custom__swatch--custom"
                :style="{ '--swatch': returnSettings.textColor }"
                :title="returnSettings.textColor"
                :aria-label="t('settings.stage.customColor')"
                data-testid="custom-color-textColor"
              />
            </div>

            <div
              class="stage-custom__segment"
              role="radiogroup"
              :aria-label="t('settings.stage.fontWeight')"
            >
              <button
                v-for="opt in returnWeightOptions"
                :key="String(opt.value)"
                type="button"
                role="radio"
                :aria-checked="returnSettings.fontWeight === opt.value"
                class="stage-custom__segment-btn"
                :class="{ 'stage-custom__segment-btn--active': returnSettings.fontWeight === opt.value }"
                @click="patchReturn({ fontWeight: opt.value })"
              >
                {{ opt.label }}
              </button>
            </div>

            <p class="stage-custom__label stage-custom__label--sub">{{ t('settings.stage.returnUpper') }}</p>
            <div
              class="stage-custom__segment"
              role="radiogroup"
              :aria-label="t('settings.stage.returnUpper')"
            >
              <button
                v-for="opt in returnUpperOptions"
                :key="String(opt.value)"
                type="button"
                role="radio"
                :aria-checked="returnSettings.upperCase === opt.value"
                class="stage-custom__segment-btn"
                :class="{ 'stage-custom__segment-btn--active': returnSettings.upperCase === opt.value }"
                @click="patchReturn({ upperCase: opt.value })"
              >
                {{ opt.label }}
              </button>
            </div>

            <!-- Próxima estrofe (sempre visível) -->
            <div class="stage-custom__row-head">
              <span>{{ t('settings.stage.returnNextSize') }}</span>
              <span class="stage-custom__chip">
                {{ returnSettings.nextFontSize == null
                  ? t('settings.stage.returnSameAsSlides')
                  : `${Math.round(returnSettings.nextFontSize)}px` }}
              </span>
            </div>
            <input
              type="range"
              :min="RETURN_NEXT_FONT_SIZE_MIN"
              :max="RETURN_FONT_SIZE_MAX"
              step="2"
              :value="returnNextFontSize(returnSettings, settings)"
              :aria-label="t('settings.stage.returnNextSize')"
              @input="patchReturn({ nextFontSize: Number(($event.target as HTMLInputElement).value) })"
            >
            <button
              v-if="returnSettings.nextFontSize != null"
              type="button"
              class="stage-custom__toggle-label"
              @click="patchReturn({ nextFontSize: null })"
            >
              {{ t('settings.stage.returnUseSlides') }}
            </button>

            <!-- Fundo -->
            <p class="stage-custom__label stage-custom__label--sub">{{ t('settings.stage.returnBackground') }}</p>
            <div
              class="stage-custom__segment"
              role="radiogroup"
              :aria-label="t('settings.stage.returnBackground')"
            >
              <button
                v-for="opt in returnBgOptions"
                :key="opt.value"
                type="button"
                role="radio"
                :aria-checked="returnSettings.bgMode === opt.value"
                class="stage-custom__segment-btn"
                :class="{ 'stage-custom__segment-btn--active': returnSettings.bgMode === opt.value }"
                @click="patchReturn({ bgMode: opt.value })"
              >
                {{ opt.label }}
              </button>
            </div>
            <div
              v-if="returnSettings.bgMode !== 'slides'"
              class="stage-custom__swatches"
            >
              <button
                v-for="preset in STAGE_BG_PRESETS"
                :key="preset.color"
                type="button"
                class="stage-custom__swatch"
                :class="{ 'stage-custom__swatch--active': sameColor(returnSettings.bgColor, preset.color) }"
                :style="{ '--swatch': preset.color }"
                :aria-label="preset.label"
                @click="patchReturn({ bgColor: preset.color })"
              />
              <label
                class="stage-custom__swatch stage-custom__swatch--auto"
                :title="t('settings.stage.customColor')"
              >
                <i class="ti ti-color-picker" aria-hidden="true" />
                <input
                  type="color"
                  class="sr-only"
                  :value="returnSettings.bgColor"
                  :aria-label="t('settings.stage.customColor')"
                  @input="patchReturn({ bgColor: ($event.target as HTMLInputElement).value })"
                >
              </label>
              <span
                v-if="isCustomColor(returnSettings.bgColor, STAGE_BG_PRESETS)"
                class="stage-custom__swatch stage-custom__swatch--active stage-custom__swatch--custom"
                :style="{ '--swatch': returnSettings.bgColor }"
                :title="returnSettings.bgColor"
                :aria-label="t('settings.stage.customColor')"
                data-testid="custom-color-bgColor"
              />
            </div>
            <template v-if="returnSettings.bgMode === 'image'">
              <div class="stage-custom__official-grid">
                <button
                  type="button"
                  class="stage-custom__official-tile stage-custom__official-tile--upload"
                  :class="{ 'stage-custom__official-tile--active': returnSettings.bgImage?.startsWith('data:') }"
                  :aria-label="t('settings.stage.selectImage')"
                  :title="t('settings.stage.selectImage')"
                  @click="returnFileInput?.click()"
                >
                  <i class="ti ti-cloud-upload" aria-hidden="true" />
                </button>
                <button
                  v-for="bgId in STAGE_OFFICIAL_BACKGROUNDS"
                  :key="bgId"
                  type="button"
                  class="stage-custom__official-tile"
                  :class="{ 'stage-custom__official-tile--active':
                    returnSettings.bgImage === `${OFFICIAL_BG_PREFIX}${bgId}` }"
                  :aria-label="`${t('settings.stage.officialBackground')} ${bgId}`"
                  @click="patchReturn({ bgImage: `${OFFICIAL_BG_PREFIX}${bgId}` })"
                >
                  <img
                    :src="officialBgUrl(bgId)"
                    alt=""
                    loading="lazy"
                  >
                </button>
              </div>
              <input
                ref="returnFileInput"
                type="file"
                accept="image/*"
                class="sr-only"
                :aria-label="t('settings.stage.selectImage')"
                @change="onReturnFileSelected"
              >
            </template>

            <!-- Barra de progresso (sempre visível): só a cor -->
            <p class="stage-custom__label stage-custom__label--sub">{{ t('settings.stage.returnBarColor') }}</p>
            <div class="stage-custom__swatches">
              <button
                type="button"
                class="stage-custom__swatch stage-custom__swatch--auto"
                :class="{ 'stage-custom__swatch--active': returnSettings.barColor == null }"
                :aria-label="t('settings.stage.returnSameAsSlides')"
                :title="t('settings.stage.returnSameAsSlides')"
                @click="patchReturn({ barColor: null })"
              >
                <i class="ti ti-link" aria-hidden="true" />
              </button>
              <button
                v-for="preset in STAGE_REF_PRESETS"
                :key="preset.color"
                type="button"
                class="stage-custom__swatch"
                :class="{ 'stage-custom__swatch--active': sameColor(returnSettings.barColor, preset.color) }"
                :style="{ '--swatch': preset.color }"
                :aria-label="preset.label"
                @click="patchReturn({ barColor: preset.color })"
              />
              <label
                class="stage-custom__swatch stage-custom__swatch--auto"
                :title="t('settings.stage.customColor')"
              >
                <i class="ti ti-color-picker" aria-hidden="true" />
                <input
                  type="color"
                  class="sr-only"
                  :value="returnSettings.barColor ?? '#fcce02'"
                  :aria-label="t('settings.stage.customColor')"
                  @input="patchReturn({ barColor: ($event.target as HTMLInputElement).value })"
                >
              </label>
              <span
                v-if="isCustomColor(returnSettings.barColor, STAGE_REF_PRESETS)"
                class="stage-custom__swatch stage-custom__swatch--active stage-custom__swatch--custom"
                :style="{ '--swatch': returnSettings.barColor }"
                :title="returnSettings.barColor"
                :aria-label="t('settings.stage.customColor')"
                data-testid="custom-color-barColor"
              />
            </div>

            <button
              v-if="settings.returnScreen"
              type="button"
              class="stage-custom__toggle-label"
              data-testid="return-screen-reset"
              @click="resetReturn"
            >
              <i class="ti ti-restore" aria-hidden="true" />
              {{ t('settings.stage.returnReset') }}
            </button>
          </div>
        </GlassCard>
      </div><!-- /controls -->

    </div><!-- /controls (ver /controls-inner acima) -->
    </div><!-- /body (grid 2 colunas) -->
  </GlassCard>
</template>

<style scoped lang="scss">
.stage-custom__accordion {
  width: 100%;
  min-width: 0;
  overflow: hidden;
}

.stage-custom__accordion-head {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  width: 100%;
  padding: 0.85rem;
  border: 0;
  background: transparent;
  color: var(--ds-color-on-surface);
  text-align: left;
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid var(--ds-color-primary);
    outline-offset: -3px;
  }
}

.stage-custom__accordion-icon {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  flex-shrink: 0;
  border-radius: var(--ds-radius-md);
  background: color-mix(in srgb, var(--ds-color-primary) 12%, transparent);
  color: var(--ds-color-primary);
  font-size: 20px;
}

.stage-custom__accordion-title {
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
}

.stage-custom__accordion-chevron {
  margin-left: auto;
  color: var(--ds-color-on-surface-variant);
  transition: transform 180ms ease;

  &--open {
    transform: rotate(180deg);
  }
}

.stage-custom__accordion-body {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0 0.85rem 0.85rem;
}

.stage-custom {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  padding: 2rem;

  @media (max-width: 1280px) {
    gap: 1rem;
    padding: 1.15rem;
  }
}

.stage-custom__header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

/* Preview ACIMA dos controles (ou abaixo — ambos ok, decide o fluxo),
   compacto e SEMPRE VISÍVEL no abrir do modal; controles vêm depois.
   Sem colunas, sem overlay: rolagem natural da página (Rafael 05/10). */
.stage-custom__body {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.stage-custom__controls {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  min-width: 0;
}

.stage-custom__controls-inner {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  min-width: 0;
}

.stage-custom__preview-pane {
  /* Sempre visível: cola no topo enquanto os controles rolam
     (deixa de aparecer só quando o card inteiro sai da tela). */
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  justify-content: center;
  padding: 0.6rem 0;
  background: var(--ds-color-surface, rgb(16 18 24));
  box-shadow: 0 1px 0 color-mix(in srgb, var(--ds-color-outline) 60%, transparent);
}

/* Preview compacto: vê a personalização em tempo real sem dominar a tela. */
.stage-custom__preview {
  width: 100%;
  max-width: 480px;
}

.stage-custom__header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.stage-custom__icon {
  color: var(--ds-color-tertiary, #ffb77b);
  font-size: 24px;
  line-height: 1;
}

.stage-custom__title {
  margin: 0;
  color: var(--ds-color-on-surface);
  font-size: 20px;
  font-weight: 600;
  line-height: 28px;

  @media (max-width: 1280px) {
    font-size: 16px;
    line-height: 22px;
  }
}

.stage-custom__scopes {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  padding: 0.25rem;
  border-radius: var(--ds-radius-md);
  background: color-mix(in srgb, var(--ds-color-surface-container-high) 80%, transparent);
}

.stage-custom__scope-btn {
  padding: 0.45rem 0.9rem;
  border: 0;
  border-radius: var(--ds-radius-sm);
  background: transparent;
  color: var(--ds-color-on-surface-variant);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 160ms ease, color 160ms ease;

  &:hover {
    background: color-mix(in srgb, var(--ds-color-on-surface) 6%, transparent);
  }

  &--active {
    background: var(--ds-color-primary);
    color: var(--ds-color-on-primary);
  }
}

.stage-custom__hint {
  margin: -0.75rem 0 0;
  color: var(--ds-color-on-surface-variant);
  font-size: 12px;
}

.stage-custom__section {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;

  /* Card de grupo (Título, Bíblia, Fundo, Transições). */
  &--bible,
  &--boxed {
    padding: 1.15rem;
    border: 1px solid var(--ds-color-outline);
    border-radius: var(--ds-radius-lg);
    background: color-mix(in srgb, var(--ds-color-surface) 40%, transparent);
  }
}

.stage-custom__label {
  margin: 0;
  color: var(--ds-color-on-surface-variant);
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.06em;
  line-height: 16px;
  text-transform: uppercase;

  &--sub {
    margin-top: 0.5rem;
  }
}

.stage-custom__row-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--ds-color-on-surface);
  font-size: 14px;
  font-weight: 600;
}

.stage-custom__chip {
  padding: 0.15rem 0.6rem;
  border-radius: var(--ds-radius-full);
  background: color-mix(in srgb, var(--ds-color-primary) 18%, transparent);
  color: var(--ds-color-primary);
  font-size: 12px;
  font-weight: 700;
}

.stage-custom__swatches {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
}

.stage-custom__swatch {
  width: 2.5rem;
  height: 2.5rem;
  border: 2px solid color-mix(in srgb, var(--ds-color-on-surface) 12%, transparent);
  border-radius: var(--ds-radius-full);
  background: var(--swatch);
  cursor: pointer;
  transition: transform 160ms ease, box-shadow 160ms ease;

  &:hover {
    transform: scale(1.08);
  }

  &--active {
    border-color: var(--ds-color-primary);
    box-shadow: 0 0 0 4px color-mix(in srgb, var(--ds-color-primary) 25%, transparent);
  }
}

/* Cor personalizada: só mostra (não é clicável). */
.stage-custom__swatch--custom {
  display: inline-block;
  cursor: default;

  &:hover {
    transform: none;
  }
}

.stage-custom__swatch--auto {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--ds-color-on-surface-variant);
  background: color-mix(in srgb, var(--ds-color-surface-container-high) 70%, transparent);
  border: 1px dashed var(--ds-color-outline);

  .ti {
    font-size: 18px;
  }
}

.stage-custom__picker {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 2.5rem;
  border: 2px dashed color-mix(in srgb, var(--ds-color-on-surface) 20%, transparent);
  border-radius: var(--ds-radius-full);
  color: var(--ds-color-on-surface-variant);
  cursor: pointer;

  input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }

  .ti {
    font-size: 18px;
    pointer-events: none;
  }
}

.stage-custom__segment {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  gap: 0.25rem;
  max-width: 28rem;
  padding: 0.25rem;
  border-radius: var(--ds-radius-md);
  background: color-mix(in srgb, var(--ds-color-surface-container-high) 70%, transparent);
}

.stage-custom__segment-btn {
  padding: 0.45rem 0.5rem;
  border: 0;
  border-radius: var(--ds-radius-sm);
  background: transparent;
  color: var(--ds-color-on-surface-variant);
  font-size: 12px;
  cursor: pointer;
  transition: background-color 160ms ease, color 160ms ease;

  &--active {
    background: color-mix(in srgb, var(--ds-color-primary) 22%, transparent);
    color: var(--ds-color-primary);
    font-weight: 600;
  }
}

.stage-custom__toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.35rem 0;
  border-bottom: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 6%, transparent);
}

.stage-custom__toggle-label {
  flex: 1;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ds-color-on-surface-variant);
  font: inherit;
  font-size: 14px;
  text-align: left;
  cursor: pointer;

  &:hover {
    color: var(--ds-color-on-surface);
  }
}

.stage-custom__dropzone {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  width: 100%;
  min-height: 7rem;
  padding: 1rem;
  border: 2px dashed color-mix(in srgb, var(--ds-color-on-surface) 14%, transparent);
  border-radius: var(--ds-radius-lg);
  background: color-mix(in srgb, var(--ds-color-surface-container) 50%, transparent);
  color: var(--ds-color-on-surface-variant);
  font-size: 12px;
  cursor: pointer;

  .ti {
    color: var(--ds-color-primary);
    font-size: 28px;
  }
}

// Galeria de backgrounds oficiais (assets do casting DLNA do APK)
.stage-custom__official-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 0.5rem;
  margin-top: 0.75rem;
}

.stage-custom__official-tile {
  position: relative;
  aspect-ratio: 16 / 9;
  border-radius: 0.5rem;
  overflow: hidden;
  border: 2px solid transparent;
  cursor: pointer;
  padding: 0;
  background: none;
  transition: border-color 0.15s ease;

  &:hover {
    border-color: rgba(255, 255, 255, 0.4);
  }

  &--active {
    border-color: var(--stage-accent, #fcce02);
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
}

.stage-custom__official-check {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 1.25rem;
  color: #fcce02;
  background: rgba(0, 0, 0, 0.35);
}

.stage-custom__bg-preview {
  position: relative;
  overflow: hidden;
  height: 8rem;
  border: 1px solid var(--ds-color-outline);
  border-radius: var(--ds-radius-lg);
}

.stage-custom__bg-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.stage-custom__bg-actions {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  background: rgb(0 0 0 / 0.35);
}

.stage-custom__bg-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  border: 0;
  border-radius: var(--ds-radius-full);
  background: #fff;
  color: #111;
  cursor: pointer;

  &--danger {
    background: var(--ds-color-error, #ffb4ab);
    color: #1a0a08;
  }
}

.stage-custom__footer {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding-top: 0.5rem;
  border-top: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 8%, transparent);
}

.stage-custom__reset {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.5rem 1rem;
  border: 1px solid var(--ds-color-outline);
  border-radius: var(--ds-radius-md);
  background: transparent;
  color: var(--ds-color-on-surface-variant);
  font-size: 13px;
  cursor: pointer;

  &:hover {
    color: var(--ds-color-on-surface);
  }

  &--confirm {
    border-color: var(--ds-color-error, #ffb4ab);
    color: var(--ds-color-error, #ffb4ab);
  }
}

.stage-custom__reset-msg {
  flex: 1;
  color: var(--ds-color-on-surface-variant);
  font-size: 13px;
}

input[type='range'] {
  width: 100%;
  accent-color: var(--ds-color-primary);
}
</style>

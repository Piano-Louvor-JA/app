<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import {
  SHARE_LAYOUT_IDS,
  shareLayoutPreviewFractions,
  type ShareLayoutId,
} from '@shared/services/share-layout'

const props = defineProps<{
  modelValue: ShareLayoutId
}>()

const emit = defineEmits<{
  'update:modelValue': [ShareLayoutId]
}>()

const { t } = useI18n()

const selectedFractions = computed(() => shareLayoutPreviewFractions(props.modelValue))

function select(id: ShareLayoutId) {
  emit('update:modelValue', id)
}
</script>

<template>
  <div
    class="share-stage"
    data-testid="independent-share-stage"
    role="group"
    :aria-label="t('independentProjection.shareLayout.label')"
  >
    <p class="share-stage__title">
      {{ t('independentProjection.shareLayout.label') }}
    </p>
    <p class="share-stage__hint">
      {{ t('independentProjection.shareLayout.hint') }}
    </p>

    <div
      class="share-stage__canvas"
      aria-hidden="true"
    >
      <div class="share-stage__bg" />
      <div
        class="share-stage__slot"
        :style="{
          left: `${selectedFractions.left * 100}%`,
          top: `${selectedFractions.top * 100}%`,
          width: `${selectedFractions.width * 100}%`,
          height: `${selectedFractions.height * 100}%`,
        }"
      />
    </div>

    <div class="share-stage__options">
      <button
        v-for="id in SHARE_LAYOUT_IDS"
        :key="id"
        type="button"
        class="share-stage__option"
        :class="{ 'share-stage__option--on': modelValue === id }"
        :aria-pressed="modelValue === id ? 'true' : 'false'"
        :data-layout="id"
        :title="t(`independentProjection.shareLayout.${id}`)"
        @click="select(id)"
      >
        <span
          class="share-stage__mini"
          aria-hidden="true"
        >
          <span class="share-stage__mini-bg" />
          <span
            class="share-stage__mini-slot"
            :style="{
              left: `${shareLayoutPreviewFractions(id).left * 100}%`,
              top: `${shareLayoutPreviewFractions(id).top * 100}%`,
              width: `${shareLayoutPreviewFractions(id).width * 100}%`,
              height: `${shareLayoutPreviewFractions(id).height * 100}%`,
            }"
          />
        </span>
        <span class="share-stage__option-label">
          {{ t(`independentProjection.shareLayout.${id}`) }}
        </span>
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
.share-stage {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  margin: 0.35rem 0 0.65rem;
}

.share-stage__title {
  margin: 0;
  font-size: 0.78rem;
  font-weight: 650;
  color: var(--ds-color-on-surface);
}

.share-stage__hint {
  margin: 0;
  font-size: 0.72rem;
  line-height: 1.35;
  color: var(--ds-color-on-surface-variant);
}

.share-stage__canvas {
  position: relative;
  aspect-ratio: 16 / 9;
  width: 100%;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 14%, transparent);
  border-radius: 0.55rem;
  background: #0d0d12;
}

.share-stage__bg {
  position: absolute;
  inset: 8%;
  border-radius: 0.2rem;
  background:
    linear-gradient(135deg, #2a2430 0%, #1a1620 55%, #121018 100%);
  opacity: 0.95;
}

.share-stage__slot {
  position: absolute;
  border-radius: 0.18rem;
  background: color-mix(in srgb, var(--ds-color-primary) 72%, #fff 8%);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--ds-color-primary) 45%, transparent);
  transition: inset 120ms ease, left 120ms ease, top 120ms ease, width 120ms ease, height 120ms ease;
}

.share-stage__options {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.4rem;
}

.share-stage__option {
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
  padding: 0.35rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 12%, transparent);
  border-radius: 0.45rem;
  background: color-mix(in srgb, var(--ds-color-surface) 70%, transparent);
  color: var(--ds-color-on-surface-variant);
  cursor: pointer;
  text-align: left;

  &:hover {
    border-color: color-mix(in srgb, var(--ds-color-primary) 40%, transparent);
    color: var(--ds-color-on-surface);
  }

  &--on {
    border-color: color-mix(in srgb, var(--ds-color-primary) 70%, transparent);
    background: color-mix(in srgb, var(--ds-color-primary) 14%, transparent);
    color: var(--ds-color-on-surface);
  }
}

.share-stage__mini {
  position: relative;
  display: block;
  aspect-ratio: 16 / 9;
  width: 100%;
  overflow: hidden;
  border-radius: 0.25rem;
  background: #14121a;
}

.share-stage__mini-bg {
  position: absolute;
  inset: 10%;
  border-radius: 0.12rem;
  background: #2a2433;
}

.share-stage__mini-slot {
  position: absolute;
  border-radius: 0.1rem;
  background: color-mix(in srgb, var(--ds-color-primary) 75%, #fff);
}

.share-stage__option-label {
  font-size: 0.68rem;
  line-height: 1.2;
  font-weight: 600;
}
</style>

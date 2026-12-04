<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { GlassCard } from '@design-system/index'

import {
  DEFAULT_LIBRAS_APPEARANCE,
  type LibrasAppearance,
  type LibrasBackdrop,
  type LibrasCorner,
  type LibrasSize,
} from '../services/libras-preferences'

const props = defineProps<{
  open: boolean
  appearance: LibrasAppearance
}>()

const emit = defineEmits<{
  close: []
  'update:appearance': [LibrasAppearance]
}>()

const { t } = useI18n()

const draft = computed({
  get: () => props.appearance,
  set: (value: LibrasAppearance) => emit('update:appearance', value),
})

watch(
  () => props.open,
  (open) => {
    if (!open) return
  },
)

function patch(partial: Partial<LibrasAppearance>) {
  emit('update:appearance', { ...props.appearance, ...partial })
}

function reset() {
  emit('update:appearance', { ...DEFAULT_LIBRAS_APPEARANCE })
}

function teleportTarget() {
  return document.fullscreenElement || 'body'
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('close')
}

const sizes: { value: LibrasSize; labelKey: string }[] = [
  { value: 'sm', labelKey: 'settings.general.librasSizeSm' },
  { value: 'md', labelKey: 'settings.general.librasSizeMd' },
  { value: 'lg', labelKey: 'settings.general.librasSizeLg' },
  { value: 'xl', labelKey: 'settings.general.librasSizeXl' },
]

const corners: { value: LibrasCorner; labelKey: string; icon: string }[] = [
  { value: 'top-left', labelKey: 'settings.general.librasCornerTopLeft', icon: 'ti-box-align-top-left' },
  { value: 'top-right', labelKey: 'settings.general.librasCornerTopRight', icon: 'ti-box-align-top-right' },
  { value: 'bottom-left', labelKey: 'settings.general.librasCornerBottomLeft', icon: 'ti-box-align-bottom-left' },
  { value: 'bottom-right', labelKey: 'settings.general.librasCornerBottomRight', icon: 'ti-box-align-bottom-right' },
]

const backdrops: { value: LibrasBackdrop; labelKey: string }[] = [
  { value: 'none', labelKey: 'settings.general.librasBackdropNone' },
  { value: 'soft', labelKey: 'settings.general.librasBackdropSoft' },
  { value: 'solid', labelKey: 'settings.general.librasBackdropSolid' },
]
</script>

<template>
  <Teleport :to="teleportTarget()">
    <Transition name="libras-appear-fade">
      <div
        v-if="open"
        class="libras-appear"
        role="dialog"
        aria-modal="true"
        :aria-label="t('settings.general.librasCustomizeTitle')"
        data-testid="libras-appearance-dialog"
        @keydown="onKeydown"
      >
        <div
          class="libras-appear__backdrop"
          @click="emit('close')"
        />
        <GlassCard
          class="libras-appear__panel"
          elevated
          :padding="false"
        >
          <header class="libras-appear__header">
            <div class="libras-appear__heading">
              <div class="libras-appear__heading-icon">
                <i
                  class="ti ti-accessible"
                  aria-hidden="true"
                />
              </div>
              <div>
                <h2>{{ t('settings.general.librasCustomizeTitle') }}</h2>
                <p>{{ t('settings.general.librasCustomizeHint') }}</p>
              </div>
            </div>
            <button
              type="button"
              class="libras-appear__close"
              :aria-label="t('common.cancel')"
              data-testid="libras-appearance-close"
              @click="emit('close')"
            >
              <i
                class="ti ti-x"
                aria-hidden="true"
              />
            </button>
          </header>

          <div class="libras-appear__body">
            <section class="libras-appear__section">
              <h3>{{ t('settings.general.librasSizeLabel') }}</h3>
              <div
                class="libras-appear__chips"
                role="group"
                :aria-label="t('settings.general.librasSizeLabel')"
              >
                <button
                  v-for="option in sizes"
                  :key="option.value"
                  type="button"
                  class="libras-appear__chip"
                  :class="{ 'libras-appear__chip--active': draft.size === option.value }"
                  :data-testid="`libras-size-${option.value}`"
                  @click="patch({ size: option.value })"
                >
                  {{ t(option.labelKey) }}
                </button>
              </div>
            </section>

            <section class="libras-appear__section">
              <h3>{{ t('settings.general.librasCornerLabel') }}</h3>
              <p class="libras-appear__section-hint">
                {{ t('settings.general.librasCornerHint') }}
              </p>
              <div
                class="libras-appear__corners"
                role="group"
                :aria-label="t('settings.general.librasCornerLabel')"
              >
                <button
                  v-for="option in corners"
                  :key="option.value"
                  type="button"
                  class="libras-appear__corner"
                  :class="{ 'libras-appear__corner--active': draft.corner === option.value }"
                  :aria-label="t(option.labelKey)"
                  :title="t(option.labelKey)"
                  :data-testid="`libras-corner-${option.value}`"
                  @click="patch({ corner: option.value })"
                >
                  <i
                    class="ti"
                    :class="option.icon"
                    aria-hidden="true"
                  />
                </button>
              </div>
            </section>

            <section class="libras-appear__section">
              <h3>{{ t('settings.general.librasBackdropLabel') }}</h3>
              <div
                class="libras-appear__chips"
                role="group"
                :aria-label="t('settings.general.librasBackdropLabel')"
              >
                <button
                  v-for="option in backdrops"
                  :key="option.value"
                  type="button"
                  class="libras-appear__chip"
                  :class="{ 'libras-appear__chip--active': draft.backdrop === option.value }"
                  :data-testid="`libras-backdrop-${option.value}`"
                  @click="patch({ backdrop: option.value })"
                >
                  {{ t(option.labelKey) }}
                </button>
              </div>
            </section>
          </div>

          <footer class="libras-appear__footer">
            <button
              type="button"
              class="libras-appear__reset"
              data-testid="libras-appearance-reset"
              @click="reset"
            >
              {{ t('settings.general.librasCustomizeReset') }}
            </button>
            <button
              type="button"
              class="libras-appear__done"
              data-testid="libras-appearance-done"
              @click="emit('close')"
            >
              {{ t('settings.general.librasCustomizeDone') }}
            </button>
          </footer>
        </GlassCard>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped lang="scss">
.libras-appear {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: grid;
  place-items: center;
  padding: 1rem;
}

.libras-appear__backdrop {
  position: absolute;
  inset: 0;
  background: color-mix(in srgb, #000 55%, transparent);
}

.libras-appear__panel {
  position: relative;
  z-index: 1;
  width: min(440px, 100%);
  overflow: hidden;
}

.libras-appear__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 1rem 1rem 0.75rem;
  border-bottom: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 10%, transparent);
}

.libras-appear__heading {
  display: flex;
  gap: 0.75rem;
  align-items: flex-start;
}

.libras-appear__heading-icon {
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 0.75rem;
  background: color-mix(in srgb, var(--ds-color-primary) 16%, transparent);
  color: var(--ds-color-primary);
  flex-shrink: 0;
}

.libras-appear__heading h2 {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 650;
  color: var(--ds-color-on-surface);
}

.libras-appear__heading p {
  margin: 0.2rem 0 0;
  font-size: 0.8125rem;
  color: var(--ds-color-on-surface-variant);
}

.libras-appear__close {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ds-color-on-surface-variant);
  cursor: pointer;

  &:hover {
    background: color-mix(in srgb, var(--ds-color-on-surface) 8%, transparent);
  }
}

.libras-appear__body {
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
  padding: 1rem;
}

.libras-appear__section h3 {
  margin: 0 0 0.55rem;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--ds-color-on-surface);
}

.libras-appear__section-hint {
  margin: -0.25rem 0 0.55rem;
  font-size: 0.75rem;
  color: var(--ds-color-on-surface-variant);
}

.libras-appear__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.libras-appear__chip {
  padding: 0.4rem 0.8rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 14%, transparent);
  border-radius: 999px;
  background: transparent;
  color: var(--ds-color-on-surface-variant);
  font-size: 0.8125rem;
  cursor: pointer;

  &:hover {
    background: color-mix(in srgb, var(--ds-color-on-surface) 6%, transparent);
  }

  &--active {
    border-color: var(--ds-color-primary);
    background: color-mix(in srgb, var(--ds-color-primary) 14%, transparent);
    color: var(--ds-color-primary);
  }
}

.libras-appear__corners {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
  max-width: 11rem;
}

.libras-appear__corner {
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 14%, transparent);
  border-radius: 0.75rem;
  background: transparent;
  color: var(--ds-color-on-surface-variant);
  font-size: 1.25rem;
  cursor: pointer;

  &:hover {
    background: color-mix(in srgb, var(--ds-color-on-surface) 6%, transparent);
  }

  &--active {
    border-color: var(--ds-color-primary);
    background: color-mix(in srgb, var(--ds-color-primary) 14%, transparent);
    color: var(--ds-color-primary);
  }
}

.libras-appear__footer {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  padding: 0.75rem 1rem 1rem;
  border-top: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 10%, transparent);
}

.libras-appear__reset,
.libras-appear__done {
  padding: 0.5rem 0.95rem;
  border-radius: 999px;
  font-size: 0.875rem;
  font-weight: 550;
  cursor: pointer;
}

.libras-appear__reset {
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 14%, transparent);
  background: transparent;
  color: var(--ds-color-on-surface-variant);
}

.libras-appear__done {
  border: 0;
  background: var(--ds-color-primary);
  color: var(--ds-color-on-primary, #111);
}

.libras-appear-fade-enter-active,
.libras-appear-fade-leave-active {
  transition: opacity 160ms ease;
}

.libras-appear-fade-enter-from,
.libras-appear-fade-leave-to {
  opacity: 0;
}
</style>

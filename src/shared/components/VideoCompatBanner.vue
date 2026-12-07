<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import type { VideoCompatProgress } from '@shared/types/desktop-bridge'

/**
 * Cartão de carregamento enquanto a mídia é convertida e compatibilizada para o
 * player do Piano (SPEC video-compat RF-04). Não bloqueia a tela; se a conversão
 * falhar, avisa por alguns segundos.
 */
const ERROR_VISIBLE_MS = 8000

const { t } = useI18n()

const converting = ref<Record<string, number>>({})
const failed = ref<string | null>(null)
let failTimer: ReturnType<typeof setTimeout> | null = null
let unsubscribe: (() => void) | null = null

function fileName(file: string): string {
  return file.split(/[\\/]/).pop() || file
}

function onProgress(progress: VideoCompatProgress) {
  const next = { ...converting.value }
  if (progress.state === 'converting') {
    next[progress.file] = progress.percent ?? 0
  } else {
    delete next[progress.file]
  }
  converting.value = next
  if (progress.state === 'error') {
    failed.value = fileName(progress.file)
    if (failTimer) clearTimeout(failTimer)
    failTimer = setTimeout(() => (failed.value = null), ERROR_VISIBLE_MS)
  }
}

/** Uma conversão por vez na prática; com mais, mostra a mais atrasada. */
const percent = computed(() => {
  const values = Object.values(converting.value)
  return values.length > 0 ? Math.min(...values) : null
})

const current = computed(() => {
  const files = Object.keys(converting.value)
  return files.length > 0 ? fileName(files[0]!) : ''
})

onMounted(() => {
  unsubscribe = window.louvorja?.media?.onVideoCompatProgress?.(onProgress) ?? null
})

onUnmounted(() => {
  unsubscribe?.()
  if (failTimer) clearTimeout(failTimer)
})
</script>

<template>
  <Transition name="video-compat-fade">
    <div
      v-if="percent !== null"
      class="video-compat-card"
      role="status"
      aria-live="polite"
      data-test="video-compat-converting"
    >
      <span
        class="video-compat-card__spinner"
        aria-hidden="true"
      />
      <div class="video-compat-card__body">
        <strong class="video-compat-card__title">{{ t('videoCompat.loading') }}</strong>
        <p class="video-compat-card__text">{{ t('videoCompat.converting') }}</p>
        <p class="video-compat-card__file">{{ current }}</p>
        <div
          class="video-compat-card__bar"
          role="progressbar"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuenow="percent"
        >
          <span :style="{ width: `${percent}%` }" />
        </div>
      </div>
      <span class="video-compat-card__percent">{{ percent }}%</span>
    </div>
    <div
      v-else-if="failed"
      class="video-compat-card video-compat-card--error"
      role="alert"
      data-test="video-compat-failed"
    >
      <i
        class="ti ti-alert-triangle video-compat-card__icon"
        aria-hidden="true"
      />
      <p class="video-compat-card__text">{{ t('videoCompat.failed', { name: failed }) }}</p>
    </div>
  </Transition>
</template>

<style scoped lang="scss">
.video-compat-card {
  position: fixed;
  left: 50%;
  bottom: 6.5rem;
  z-index: 2000;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 0.9rem;
  width: min(32rem, calc(100vw - 2rem));
  padding: 0.9rem 1.1rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-primary, #f2994a) 55%, transparent);
  border-radius: 0.9rem;
  background: color-mix(in srgb, var(--ds-color-surface-elevated, #1e1b18) 94%, transparent);
  color: var(--ds-color-on-surface, #fff);
  box-shadow: 0 12px 32px rgb(0 0 0 / 35%);
  backdrop-filter: blur(12px);

  &--error {
    border-color: color-mix(in srgb, #f5a524 60%, transparent);
  }

  &__spinner {
    flex-shrink: 0;
    width: 2rem;
    height: 2rem;
    border: 3px solid color-mix(in srgb, var(--ds-color-primary, #f2994a) 25%, transparent);
    border-top-color: var(--ds-color-primary, #f2994a);
    border-radius: 50%;
    animation: video-compat-spin 0.9s linear infinite;
  }

  &__icon {
    flex-shrink: 0;
    color: #f5a524;
    font-size: 1.5rem;
  }

  &__body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
  }

  &__title {
    font-size: 0.95rem;
  }

  &__text {
    margin: 0;
    font-size: 0.8rem;
    line-height: 1.35;
    opacity: 0.85;
  }

  &__file {
    margin: 0;
    overflow: hidden;
    font-size: 0.75rem;
    opacity: 0.6;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__bar {
    height: 0.35rem;
    margin-top: 0.2rem;
    overflow: hidden;
    border-radius: 999px;
    background: color-mix(in srgb, var(--ds-color-on-surface, #fff) 12%, transparent);

    span {
      display: block;
      height: 100%;
      border-radius: inherit;
      background: var(--ds-color-primary, #f2994a);
      transition: width 0.3s ease;
    }
  }

  &__percent {
    flex-shrink: 0;
    font-size: 1.1rem;
    font-variant-numeric: tabular-nums;
    font-weight: 700;
    color: var(--ds-color-primary, #f2994a);
  }
}

.video-compat-fade-enter-active,
.video-compat-fade-leave-active {
  transition: opacity 0.2s ease;
}

.video-compat-fade-enter-from,
.video-compat-fade-leave-to {
  opacity: 0;
}

@keyframes video-compat-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .video-compat-card__spinner {
    animation: none;
  }
}
</style>

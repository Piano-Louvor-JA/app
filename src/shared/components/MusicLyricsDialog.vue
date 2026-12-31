<script setup lang="ts">
import { resolveMediaTrack } from '@modules/media/services/custom-catalog'
import { lyricsToPlainText } from '@modules/media/services/lyric-text'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  musicId: number
  trackName: string
}>()

const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const status = ref<'loading' | 'ready' | 'empty' | 'error'>('loading')
const lyrics = ref('')
const copyState = ref<'idle' | 'copied' | 'failed'>('idle')
const closeButton = ref<HTMLButtonElement | null>(null)
const previousFocus = document.activeElement as HTMLElement | null
let copyTimer: number | undefined

async function load() {
  try {
    const track = await resolveMediaTrack(props.musicId)
    if (!track) {
      status.value = 'error'
      return
    }
    lyrics.value = lyricsToPlainText(track.lyrics)
    status.value = lyrics.value ? 'ready' : 'empty'
  } catch {
    status.value = 'error'
  }
}

async function copy() {
  window.clearTimeout(copyTimer)
  try {
    await navigator.clipboard.writeText(lyrics.value)
    copyState.value = 'copied'
  } catch {
    copyState.value = 'failed'
  }
  copyTimer = window.setTimeout(() => {
    copyState.value = 'idle'
  }, 1800)
}

/** Captura no window: o Esc fecha só o popup, não a projeção nem o modal de trás. */
function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  event.preventDefault()
  event.stopImmediatePropagation()
  emit('close')
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown, true)
  closeButton.value?.focus()
  void load()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown, true)
  window.clearTimeout(copyTimer)
  previousFocus?.focus?.()
})
</script>

<template>
  <Teleport to="body">
    <div
      class="music-lyrics"
      role="dialog"
      aria-modal="true"
      :aria-label="`${t('media.actions.lyric')}: ${trackName}`"
    >
      <div class="music-lyrics__backdrop" aria-hidden="true" @click="emit('close')" />
      <div class="music-lyrics__panel">
        <header class="music-lyrics__header">
          <i class="ti ti-file-text" aria-hidden="true" />
          <h2 class="music-lyrics__title">{{ trackName }}</h2>
          <button
            ref="closeButton"
            type="button"
            class="music-lyrics__close"
            :title="t('common.close')"
            :aria-label="t('common.close')"
            @click="emit('close')"
          >
            <i class="ti ti-x" aria-hidden="true" />
          </button>
        </header>

        <pre v-if="status === 'ready'" class="music-lyrics__text" tabindex="0">{{ lyrics }}</pre>
        <p v-else class="music-lyrics__message" role="status">
          {{ t(`media.lyricsDialog.${status}`) }}
        </p>

        <footer class="music-lyrics__footer">
          <button
            type="button"
            class="music-lyrics__copy"
            :disabled="status !== 'ready'"
            @click="copy"
          >
            <i class="ti" :class="copyState === 'copied' ? 'ti-check' : 'ti-copy'" aria-hidden="true" />
            <span aria-live="polite">
              {{
                copyState === 'copied'
                  ? t('common.copied')
                  : copyState === 'failed'
                    ? t('media.lyricsDialog.copyFailed')
                    : t('media.lyricsDialog.copy')
              }}
            </span>
          </button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.music-lyrics {
  position: fixed;
  inset: 0;
  /* Acima dos modais de playlist (até 120), que também listam músicas. */
  z-index: 140;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 3rem 1.5rem 1.5rem;
}

.music-lyrics__backdrop {
  position: absolute;
  inset: 0;
  background: rgb(0 0 0 / 45%);
}

.music-lyrics__panel {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 36rem;
  max-height: 100%;
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: var(--ds-radius-lg, 16px 0 16px 0);
  background: var(--ds-color-surface-elevated, #1e1e1e);
  color: var(--ds-color-on-surface);
  box-shadow: 0 24px 48px rgb(0 0 0 / 40%);
}

.music-lyrics__header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 1rem 1.25rem;
  border-bottom: 1px solid var(--ds-color-outline-strong);

  > .ti {
    color: var(--ds-color-primary);
    font-size: 1.35rem;
  }
}

.music-lyrics__title {
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
  font-size: 1.1rem;
  font-weight: 600;
}

.music-lyrics__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: inherit;
  cursor: pointer;

  &:hover {
    background: color-mix(in srgb, var(--ds-color-on-surface) 12%, transparent);
  }
}

.music-lyrics__text {
  flex: 1;
  min-height: 0;
  margin: 0;
  padding: 1.25rem;
  overflow-y: auto;
  font-family: inherit;
  font-size: 1rem;
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  user-select: text;
  cursor: text;
}

.music-lyrics__message {
  margin: 0;
  padding: 2.5rem 1.25rem;
  color: var(--ds-color-on-surface-variant);
  text-align: center;
}

.music-lyrics__footer {
  display: flex;
  justify-content: flex-end;
  padding: 0.85rem 1.25rem;
  border-top: 1px solid var(--ds-color-outline-strong);
}

.music-lyrics__copy {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.55rem 1.1rem;
  border: 0;
  border-radius: var(--ds-radius-md, 0.5rem 0 0.5rem 0);
  background: var(--ds-color-primary);
  color: var(--ds-color-on-primary, #171717);
  font-weight: 600;
  cursor: pointer;

  &:hover:not(:disabled) {
    filter: brightness(1.1);
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
}
</style>

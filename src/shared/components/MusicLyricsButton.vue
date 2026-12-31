<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

import MusicLyricsDialog from './MusicLyricsDialog.vue'

/** Botão "Ver letra" das listagens de música: abre a letra em texto, com copiar. */
withDefaults(
  defineProps<{
    musicId: number
    trackName: string
    disabled?: boolean
    /** Mesmo visual do MusicTrackActions ao lado. */
    variant?: 'plain' | 'contained'
  }>(),
  { disabled: false, variant: 'plain' },
)

const { t } = useI18n()
const open = ref(false)
</script>

<template>
  <!-- keydown.stop: a linha toca a música com Enter/Espaço. -->
  <button
    type="button"
    class="music-lyrics-button"
    :class="`music-lyrics-button--${variant}`"
    :disabled="disabled"
    :title="t('media.lyricsDialog.view')"
    :aria-label="t('media.lyricsDialog.view')"
    @click.stop="open = true"
    @keydown.enter.stop
    @keydown.space.stop
  >
    <i class="ti ti-file-text" aria-hidden="true" />
  </button>
  <MusicLyricsDialog
    v-if="open"
    :music-id="musicId"
    :track-name="trackName"
    @close="open = false"
  />
</template>

<style scoped lang="scss">
.music-lyrics-button {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 1.7rem;
  height: 1.7rem;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ds-color-primary);
  cursor: pointer;
  transition: background-color 140ms ease;

  .ti {
    font-size: 1.2rem;
    line-height: 1;
  }

  &:hover:not(:disabled) {
    background: color-mix(in srgb, var(--ds-color-primary) 18%, transparent);
  }

  &:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }

  &--contained {
    background: var(--ds-color-surface-container-high);
    color: var(--ds-color-on-surface-variant);

    &:hover:not(:disabled) {
      background: var(--ds-color-primary);
      color: var(--ds-color-on-primary);
    }
  }
}
</style>

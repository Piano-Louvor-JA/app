<script setup lang="ts">
// RF-5: resumo antes de enviar (N estrofes alteradas, M com tempo) + comparador + aviso de boa-fé.
// TODO(BD-2): texto final de `goodFaithNotice` aguarda aprovação (Rafael) e revisão de tom (Ezequias).
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { countChanged, diffSlides, normalizeSlides } from '../services/edit-diff'

import LyricEditDiff from './LyricEditDiff.vue'

const props = defineProps<{
  open: boolean
  name: string
  official: Array<{ lyric: string; time?: string | number | null; timeEnd?: string | number | null }>
  proposed: Array<{ lyric: string; time?: string | number | null; timeEnd?: string | number | null }>
  busy?: boolean
}>()
const emit = defineEmits<{ close: []; confirm: [] }>()
const { t } = useI18n()

const counts = computed(() => countChanged(diffSlides(normalizeSlides(props.official), normalizeSlides(props.proposed))))
const hasChanges = computed(() => counts.value.stanzas + counts.value.timing > 0)
const canConfirm = computed(() => hasChanges.value && !props.busy)
const panel = ref<HTMLElement | null>(null)

watch(
  () => props.open,
  (o) => {
    if (o) void nextTick(() => panel.value?.focus())
  },
  { immediate: true },
)
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="submit"
      role="dialog"
      aria-modal="true"
      data-testid="submit-dialog"
      :aria-label="t('media.editor.catalog.submitTitle', { name })"
      @keydown.esc="emit('close')"
    >
      <div class="submit__backdrop" aria-hidden="true" @click="emit('close')" />
      <div ref="panel" class="submit__panel" tabindex="-1">
        <h2 class="submit__title">{{ t('media.editor.catalog.submitTitle', { name }) }}</h2>
        <p v-if="hasChanges" class="submit__summary" data-testid="submit-summary">
          {{ t('media.editor.catalog.submitSummary', counts) }}
        </p>
        <p v-else class="submit__summary" data-testid="submit-summary">{{ t('media.editor.catalog.submitSummaryNone') }}</p>
        <div class="submit__diff"><LyricEditDiff :official="official" :proposed="proposed" /></div>
        <p class="submit__notice" data-testid="submit-good-faith">
          <i class="ti ti-shield-check" aria-hidden="true" />
          {{ t('media.editor.catalog.goodFaithNotice') }}
        </p>
        <div class="submit__actions">
          <button type="button" class="submit__btn" data-testid="submit-cancel" @click="emit('close')">
            {{ t('media.editor.catalog.cancel') }}
          </button>
          <button
            type="button"
            class="submit__btn submit__btn--primary"
            data-testid="submit-confirm"
            :disabled="!canConfirm"
            @click="emit('confirm')"
          >
            <i class="ti ti-send" aria-hidden="true" />
            {{ t('media.editor.catalog.submitConfirm') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.submit { position: fixed; inset: 0; z-index: 90; display: flex; align-items: center; justify-content: center; }
.submit__backdrop { position: absolute; inset: 0; background: rgba(0,0,0,.6); }
.submit__panel { position: relative; width: min(760px, 94vw); max-height: 88vh; overflow: auto; display: grid; gap: .75rem; padding: 1.1rem 1.25rem; border-radius: 12px; background: var(--ds-surface, #1b1b22); color: inherit; border: 1px solid var(--ds-border, rgba(255,255,255,.18)); }
.submit__panel:focus { outline: none; }
.submit__title { margin: 0; font-size: 1.1rem; }
.submit__summary { margin: 0; font-weight: 600; }
.submit__notice { margin: 0; display: flex; gap: .5rem; font-size: .85rem; opacity: .9; }
.submit__actions { display: flex; justify-content: flex-end; gap: .6rem; }
.submit__btn { display: inline-flex; align-items: center; gap: .4rem; padding: .5rem .9rem; border-radius: 8px; border: 1px solid var(--ds-border, rgba(255,255,255,.25)); background: transparent; color: inherit; font: inherit; cursor: pointer; }
.submit__btn--primary { background: var(--ds-accent, #3b82f6); border-color: transparent; color: #fff; }
.submit__btn:disabled { opacity: .5; cursor: not-allowed; }
</style>

<script setup lang="ts">
/**
 * F5 RF-1.2 / RF-1.5 — Reportar conteúdo (coletânea, música, correção).
 * Categoria leve/grave + texto resumido do CoC + motivo. O ReportDialog
 * legado fica intacto (consumidores existentes). Erro nunca vira sucesso.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import {
  GRAVE_CATEGORIES,
  LIGHT_CATEGORIES,
  ModerationApiError,
  reportContent,
  type ReportCategory,
  type TargetType,
} from '../services/moderation-api'

const props = defineProps<{
  open: boolean
  targetType: TargetType
  targetId: number
  targetName?: string
}>()
const emit = defineEmits<{
  close: []
  done: [result?: { duplicate: boolean }]
}>()

const { t } = useI18n()

const MIN_OUTRO = 10
const category = ref<ReportCategory | ''>('')
const reason = ref('')
const errorCode = ref<string | null>(null)
const busy = ref(false)

const canSubmit = computed(() => {
  if (category.value === '' || busy.value) return false
  return category.value !== 'outro' || reason.value.trim().length >= MIN_OUTRO
})

watch(
  () => props.open,
  (o) => {
    if (!o) return
    category.value = ''
    reason.value = ''
    errorCode.value = null
    busy.value = false
  },
)

const KNOWN = new Set(['account-too-new', 'own-content', 'rate-limit', 'not-found', 'network', 'session-required'])
const errorKey = computed(() =>
  errorCode.value === null ? '' : KNOWN.has(errorCode.value) ? `moderation.error.${errorCode.value}` : 'moderation.error.generic',
)

async function submit(): Promise<void> {
  if (!canSubmit.value || category.value === '') return
  busy.value = true
  errorCode.value = null
  try {
    const r = await reportContent({
      targetType: props.targetType,
      targetId: props.targetId,
      category: category.value,
      ...(reason.value.trim() ? { reason: reason.value.trim() } : {}),
    })
    emit('done', r.duplicate ? { duplicate: true } : undefined)
  } catch (e) {
    errorCode.value = e instanceof ModerationApiError ? e.code : 'network'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="creport"
      data-testid="report-dialog"
      role="dialog"
      aria-modal="true"
      :aria-label="t('moderation.report.title')"
      @keydown.esc="emit('close')"
    >
      <div class="creport__backdrop" aria-hidden="true" @click="emit('close')" />
      <form class="creport__panel" @submit.prevent="submit">
        <h2 class="creport__title">
          <i class="ti ti-flag" aria-hidden="true" />
          {{ t('moderation.report.title') }}
        </h2>
        <p v-if="targetName" class="creport__target">{{ targetName }}</p>
        <p class="creport__coc" data-testid="report-coc-summary">{{ t('moderation.report.cocSummary') }}</p>

        <fieldset class="creport__group" data-testid="report-group-light">
          <legend>{{ t('moderation.report.groupLight') }}</legend>
          <label v-for="c in LIGHT_CATEGORIES" :key="c">
            <input v-model="category" type="radio" name="report-category" :value="c" :data-testid="`report-cat-${c}`" />
            {{ t(`moderation.category.${c}`) }}
          </label>
        </fieldset>
        <fieldset class="creport__group" data-testid="report-group-grave">
          <legend>{{ t('moderation.report.groupGrave') }}</legend>
          <label v-for="c in GRAVE_CATEGORIES" :key="c">
            <input v-model="category" type="radio" name="report-category" :value="c" :data-testid="`report-cat-${c}`" />
            {{ t(`moderation.category.${c}`) }}
          </label>
        </fieldset>

        <label class="creport__label" for="creport-reason">
          {{ category === 'outro' ? t('moderation.report.reasonRequired', { min: MIN_OUTRO }) : t('moderation.report.reasonOptional') }}
        </label>
        <textarea id="creport-reason" v-model="reason" data-testid="report-reason" class="creport__input" rows="3" maxlength="500" />

        <p v-if="errorKey" data-testid="report-error" class="creport__error" role="alert">{{ t(errorKey) }}</p>

        <div class="creport__actions">
          <button type="button" class="creport__btn" @click="emit('close')">{{ t('community.back') }}</button>
          <button type="submit" data-testid="report-submit" class="creport__btn creport__btn--primary" :disabled="!canSubmit">
            <i class="ti ti-flag" aria-hidden="true" />
            {{ t('moderation.report.submit') }}
          </button>
        </div>
      </form>
    </div>
  </Teleport>
</template>

<style scoped>
/* alvos de clique >= 40px (UX: controles PARECEM controles) */
.creport button { min-height: 40px; }
.creport { position: fixed; inset: 0; z-index: 90; display: flex; align-items: center; justify-content: center; padding: 1.5rem; }
.creport__backdrop { position: absolute; inset: 0; background: rgba(0, 0, 0, 0.6); }
.creport__panel { position: relative; width: min(520px, 100%); max-height: 90vh; overflow-y: auto; display: flex; flex-direction: column; gap: 0.6rem; padding: 1.25rem; border-radius: 14px; background: var(--ds-color-surface-elevated, #1e1e1e); color: var(--ds-color-on-surface, #e5e2e1); }
.creport__title { margin: 0; font-size: 1.1rem; display: flex; gap: 0.5rem; align-items: center; }
.creport__target { margin: 0; font-weight: 600; }
.creport__coc { margin: 0; font-size: 0.8rem; opacity: 0.75; }
.creport__group { display: flex; flex-direction: column; gap: 0.25rem; border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 10px; padding: 0.5rem 0.75rem; }
.creport__input { width: 100%; }
.creport__error { margin: 0; color: #ff8a80; }
.creport__actions { display: flex; justify-content: flex-end; gap: 0.5rem; }
.creport__btn { padding: 0.45rem 0.9rem; border-radius: 8px; border: 1px solid currentColor; background: transparent; color: inherit; cursor: pointer; }
.creport__btn--primary { background: var(--ds-color-primary, #2196f3); border-color: transparent; color: #fff; }
.creport__btn:disabled { opacity: 0.5; cursor: not-allowed; }
</style>

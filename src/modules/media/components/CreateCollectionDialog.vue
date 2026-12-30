<script setup lang="ts">
// F1 (SPEC-editor-colecoes-ux v1.1.0): criar coleção escolhendo singles que já
// existem. Componente burro — sem I/O. O pai cria a coleção e copia os singles
// (copyCustomMusic, que já resolve local/remoto). Segue o padrão .rules-dialog.
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import SinglesPicker, { type PickableSingle } from './SinglesPicker.vue'

const props = defineProps<{
  open: boolean
  singles: PickableSingle[]
  /** Pai está criando/copiando: bloqueia duplo clique. */
  busy?: boolean
}>()
const emit = defineEmits<{
  close: []
  submit: [payload: { name: string; singleIds: number[] }]
}>()

const { t } = useI18n()
const name = ref('')
const picked = ref<number[]>([])
const nameEl = ref<HTMLInputElement | null>(null)

const trimmed = computed(() => name.value.trim())
const canSubmit = computed(() => trimmed.value.length > 0 && !props.busy)

// Reabrir = formulário limpo (sem lixo da vez anterior) + foco no nome.
watch(
  () => props.open,
  (open) => {
    if (!open) return
    name.value = ''
    picked.value = []
    void nextTick(() => nameEl.value?.focus())
  },
  { immediate: true },
)

function onSubmit(): void {
  if (!canSubmit.value) return
  emit('submit', { name: trimmed.value, singleIds: [...picked.value] })
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="create-collection"
      role="dialog"
      aria-modal="true"
      data-testid="create-collection-dialog"
      :aria-label="t('media.editor.addMenuCollection')"
      @keydown.esc="emit('close')"
    >
      <div
        class="create-collection__backdrop"
        aria-hidden="true"
        @click="emit('close')"
      />
      <form
        class="create-collection__panel"
        data-testid="create-collection-form"
        @submit.prevent="onSubmit"
      >
        <h2 class="create-collection__title">
          <i
            class="ti ti-disc"
            aria-hidden="true"
          />
          {{ t('media.editor.addMenuCollection') }}
        </h2>

        <input
          ref="nameEl"
          v-model="name"
          type="text"
          class="create-collection__name"
          data-testid="create-collection-name"
          :placeholder="t('media.editor.newCollection')"
          :aria-label="t('media.editor.newCollection')"
        >

        <h3 class="create-collection__sub">
          {{ t('media.editor.pickerTitle') }}
        </h3>
        <SinglesPicker
          v-model="picked"
          :singles="singles"
        />

        <p
          v-if="picked.length > 0"
          class="create-collection__note"
          data-testid="create-collection-copy-note"
        >
          <i
            class="ti ti-info-circle"
            aria-hidden="true"
          />
          {{ t('media.editor.pickerCopyNote') }}
        </p>

        <div class="create-collection__actions">
          <button
            type="button"
            class="create-collection__btn"
            data-testid="create-collection-cancel"
            @click="emit('close')"
          >
            {{ t('media.editor.cancel') }}
          </button>
          <button
            type="submit"
            class="create-collection__btn create-collection__btn--primary"
            data-testid="create-collection-submit"
            :disabled="!canSubmit"
          >
            <i
              class="ti ti-plus"
              aria-hidden="true"
            />
            {{ picked.length > 0
              ? t('media.editor.createWithSingles', { n: picked.length })
              : t('media.editor.addMenuCollection') }}
          </button>
        </div>
      </form>
    </div>
  </Teleport>
</template>

<style scoped>
.create-collection {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.5rem;
}

.create-collection__backdrop {
  position: absolute;
  inset: 0;
  background: rgb(0 0 0 / 45%);
}

.create-collection__panel {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  width: 100%;
  max-width: 34rem;
  max-height: 88vh;
  overflow-y: auto;
  padding: 1.25rem;
  border-radius: var(--ds-radius-lg, 16px 0 16px 0);
  border: 1px solid var(--ds-color-outline-strong);
  background: var(--ds-color-surface-card, #1e1e1e);
  color: var(--ds-color-on-surface);
  box-shadow: 0 24px 48px rgb(0 0 0 / 40%);
}

.create-collection__title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  font-size: 1.1rem;
  font-weight: 600;
}

.create-collection__sub {
  margin: 0.25rem 0 0;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--ds-color-on-surface-variant);
}

.create-collection__name {
  min-height: 44px;
  padding: 0.45rem 0.7rem;
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: var(--ds-radius-sm, 8px 0 8px 0);
  background: color-mix(in srgb, var(--ds-color-surface) 55%, transparent);
  color: inherit;
  font-size: 0.95rem;
}

.create-collection__note {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0;
  font-size: 0.78rem;
  color: var(--ds-color-on-surface-variant);
}

.create-collection__actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-top: 0.25rem;
}

.create-collection__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 44px;
  padding: 0.5rem 1rem;
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: var(--ds-radius-sm, 8px 0 8px 0);
  background: color-mix(in srgb, var(--ds-color-surface) 55%, transparent);
  color: inherit;
  font-size: 0.9rem;
  cursor: pointer;
}

.create-collection__btn:hover:not(:disabled) {
  border-color: var(--ds-color-primary);
}

.create-collection__btn--primary {
  border-color: var(--ds-color-primary);
  background: color-mix(in srgb, var(--ds-color-primary) 22%, transparent);
}

.create-collection__btn:disabled {
  opacity: 0.5;
  cursor: default;
}
</style>

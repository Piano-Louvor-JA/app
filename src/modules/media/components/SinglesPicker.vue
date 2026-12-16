<script setup lang="ts">
// F1 (SPEC-editor-colecoes-ux v1.1.0): multi-seleção de singles existentes.
// Reutilizado por CreateCollectionDialog (e, na F3, pelo CollectionManager).
// Puro: sem I/O — recebe a lista e emite os ids marcados.
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

export interface PickableSingle {
  id: number
  name: string
  /** Coleção onde ele já vive (contexto p/ o leigo). */
  collectionName?: string
  status?: 'draft' | 'published'
}

const props = withDefaults(
  defineProps<{
    singles: PickableSingle[]
    modelValue: number[]
    /** Já estão no destino: aparecem desabilitados e nunca entram na seleção. */
    disabledIds?: number[]
  }>(),
  { disabledIds: () => [] },
)
const emit = defineEmits<{ 'update:modelValue': [ids: number[]] }>()

const { t } = useI18n()
const query = ref('')

// Seleção local: cliques em sequência (ou o "selecionar todos") não podem ler um
// `modelValue` ainda não re-renderizado — senão cada emit sobrescreve o anterior
// e a seleção some. O pai continua dono do valor via v-model.
const current = ref<number[]>([...props.modelValue])
watch(
  () => props.modelValue,
  (v) => {
    current.value = [...v]
  },
)
function commit(next: number[]): void {
  current.value = next
  emit('update:modelValue', next)
}

// Fold diacrítico (padrão product-search): "missao" acha "Missão".
const fold = (s: string): string =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const visible = computed(() => {
  const q = fold(query.value.trim())
  return q ? props.singles.filter((s) => fold(s.name).includes(q)) : props.singles
})
const selectable = computed(() =>
  visible.value.filter((s) => !props.disabledIds.includes(s.id)),
)

function toggle(id: number): void {
  if (props.disabledIds.includes(id)) return
  commit(
    current.value.includes(id)
      ? current.value.filter((x) => x !== id)
      : [...current.value, id],
  )
}

/** Seleciona só os VISÍVEIS (respeita a busca) somados ao que já estava marcado. */
function selectAllVisible(): void {
  commit([...new Set([...current.value, ...selectable.value.map((s) => s.id)])])
}
</script>

<template>
  <div class="singles-picker">
    <p
      v-if="singles.length === 0"
      class="singles-picker__none"
      data-testid="singles-picker-none"
    >
      {{ t('media.editor.pickerNone') }}
    </p>

    <template v-else>
      <div class="singles-picker__bar">
        <input
          v-model="query"
          type="search"
          class="singles-picker__search"
          data-testid="singles-picker-search"
          :placeholder="t('media.editor.pickerSearch')"
          :aria-label="t('media.editor.pickerSearch')"
        >
        <button
          type="button"
          class="singles-picker__all"
          data-testid="singles-picker-all"
          :disabled="selectable.length === 0"
          @click="selectAllVisible"
        >
          {{ t('media.editor.pickerSelectAll') }}
        </button>
      </div>

      <p
        class="singles-picker__count"
        data-testid="singles-picker-count"
        aria-live="polite"
      >
        {{ t('media.editor.pickerCount', { n: current.length }) }}
      </p>

      <p
        v-if="visible.length === 0"
        class="singles-picker__empty"
        data-testid="singles-picker-empty"
      >
        {{ t('media.editor.pickerEmpty') }}
      </p>

      <ul
        v-else
        class="singles-picker__list"
      >
        <li
          v-for="s in visible"
          :key="s.id"
          class="singles-picker__row"
          :class="{
            'singles-picker__row--on': current.includes(s.id),
            'singles-picker__row--off': disabledIds.includes(s.id),
          }"
          :data-testid="`singles-picker-row-${s.id}`"
          @click="toggle(s.id)"
        >
          <input
            type="checkbox"
            class="singles-picker__check"
            :checked="current.includes(s.id)"
            :disabled="disabledIds.includes(s.id)"
            :aria-label="s.name"
            @click.stop
            @change="toggle(s.id)"
          >
          <i
            class="ti ti-music"
            aria-hidden="true"
          />
          <span class="singles-picker__name">
            {{ s.name }}
            <span
              v-if="s.status === 'draft'"
              class="singles-picker__badge"
            >{{ t('media.editor.draft') }}</span>
            <small
              v-if="disabledIds.includes(s.id)"
              class="singles-picker__sub"
            >{{ t('media.editor.alreadyInCollection') }}</small>
            <small
              v-else-if="s.collectionName"
              class="singles-picker__sub"
            >{{ t('media.editor.reuseIn', { name: s.collectionName }) }}</small>
          </span>
        </li>
      </ul>
    </template>
  </div>
</template>

<style scoped>
.singles-picker {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-height: 0;
}

.singles-picker__bar {
  display: flex;
  gap: 0.5rem;
}

.singles-picker__search {
  flex: 1;
  min-height: 44px;
  padding: 0.45rem 0.7rem;
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: var(--ds-radius-sm, 8px 0 8px 0);
  background: color-mix(in srgb, var(--ds-color-surface) 55%, transparent);
  color: inherit;
  font-size: 0.9rem;
}

.singles-picker__all {
  min-height: 44px;
  padding: 0.45rem 0.9rem;
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: var(--ds-radius-sm, 8px 0 8px 0);
  background: color-mix(in srgb, var(--ds-color-surface) 55%, transparent);
  color: inherit;
  font-size: 0.85rem;
  cursor: pointer;
}

.singles-picker__all:hover:not(:disabled) {
  border-color: var(--ds-color-primary);
  color: var(--ds-color-primary);
}

.singles-picker__all:disabled {
  opacity: 0.5;
  cursor: default;
}

.singles-picker__count,
.singles-picker__none,
.singles-picker__empty {
  margin: 0;
  font-size: 0.8rem;
  color: var(--ds-color-on-surface-variant);
}

.singles-picker__list {
  margin: 0;
  padding: 0;
  list-style: none;
  max-height: 40vh;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.singles-picker__row {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  min-height: 44px;
  padding: 0.35rem 0.7rem;
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: var(--ds-radius-sm, 8px 0 8px 0);
  background: color-mix(in srgb, var(--ds-color-surface) 55%, transparent);
  cursor: pointer;
}

.singles-picker__row:hover {
  border-color: var(--ds-color-primary);
}

.singles-picker__row--on {
  border-color: var(--ds-color-primary);
  background: color-mix(in srgb, var(--ds-color-primary) 14%, transparent);
}

.singles-picker__row--off {
  opacity: 0.55;
  cursor: default;
}

.singles-picker__check {
  width: 18px;
  height: 18px;
  accent-color: var(--ds-color-primary);
}

.singles-picker__name {
  display: flex;
  flex-direction: column;
  min-width: 0;
  font-size: 0.9rem;
}

.singles-picker__sub {
  font-size: 0.72rem;
  color: var(--ds-color-on-surface-variant);
}

.singles-picker__badge {
  margin-left: 0.4rem;
  font-size: 0.68rem;
  color: var(--ds-color-on-surface-variant);
}
</style>

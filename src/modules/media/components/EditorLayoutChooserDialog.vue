<script setup lang="ts">
// EDITOR-LAYOUTS F1 (SPEC v1.1.0 D8): modal estilo setup wizard, SÓ no 1º acesso
// ao Editor de Letras. Pular/fechar = mantém Piano e marca como visto.
import { nextTick, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { EDITOR_LAYOUT_IDS, type EditorLayoutId } from '../stores/useEditorLayoutStore'

const props = defineProps<{ modelValue: EditorLayoutId }>()
const emit = defineEmits<{
  'update:modelValue': [id: EditorLayoutId]
  continue: []
  skip: []
}>()

const { t } = useI18n()
const dialogEl = ref<HTMLElement | null>(null)

onMounted(async () => {
  await nextTick()
  dialogEl.value?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus()
})

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault()
    emit('skip')
    return
  }
  const radios = [...(dialogEl.value?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])]
  const i = radios.indexOf(document.activeElement as HTMLElement)
  const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0
  if (step && i >= 0) {
    e.preventDefault()
    const next = radios[(i + step + radios.length) % radios.length]!
    next.focus()
    emit('update:modelValue', next.dataset.layout as EditorLayoutId)
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      class="layout-chooser__overlay"
      data-testid="editor-layout-chooser"
      @click.self="emit('skip')"
    >
      <div
        ref="dialogEl"
        class="layout-chooser"
        role="dialog"
        aria-modal="true"
        aria-labelledby="layout-chooser-title"
        @keydown="onKeydown"
      >
        <h3 id="layout-chooser-title">
          {{ t('media.editor.layout.chooserTitle') }}
        </h3>
        <p class="layout-chooser__hint">
          {{ t('media.editor.layout.chooserHint') }}
        </p>
        <div
          class="layout-chooser__options"
          role="radiogroup"
          :aria-label="t('media.editor.layout.menuLabel')"
        >
          <button
            v-for="id in EDITOR_LAYOUT_IDS"
            :key="id"
            type="button"
            role="radio"
            class="layout-opt"
            :class="{ 'layout-opt--on': props.modelValue === id }"
            :data-layout="id"
            :aria-checked="props.modelValue === id"
            :tabindex="props.modelValue === id ? 0 : -1"
            @click="emit('update:modelValue', id)"
          >
            <span
              class="layout-thumb"
              :class="`layout-thumb--${id}`"
              aria-hidden="true"
            ><i /><i /><i /></span>
            <span class="layout-opt__name">{{ t(`media.editor.layout.${id}`) }}</span>
            <span class="layout-opt__desc">{{ t(`media.editor.layout.${id}Desc`) }}</span>
          </button>
        </div>
        <footer class="layout-chooser__footer">
          <button
            type="button"
            class="editor__btn"
            data-testid="editor-layout-chooser-skip"
            @click="emit('skip')"
          >
            {{ t('media.editor.layout.skip') }}
          </button>
          <button
            type="button"
            class="editor__btn editor__btn--save"
            data-testid="editor-layout-chooser-continue"
            @click="emit('continue')"
          >
            {{ t('media.editor.layout.continue') }}
          </button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.layout-chooser__overlay {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgb(0 0 0 / 0.55);
}

.layout-chooser {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  width: min(36rem, 92vw);
  padding: 1.25rem;
  background: var(--ds-color-surface-card);
  color: var(--ds-color-on-surface);
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: var(--ds-radius-lg, 16px 0 16px 0);
}

.layout-chooser h3 {
  margin: 0;
  font-size: 1.1rem;
}

.layout-chooser__hint {
  margin: 0;
  font-size: 0.85rem;
  color: var(--ds-color-on-surface-variant);
}

.layout-chooser__options {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr));
  gap: 0.5rem;
}

.layout-opt {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.35rem;
  padding: 0.6rem;
  background: transparent;
  color: inherit;
  border: 1px solid var(--ds-color-outline);
  border-radius: var(--ds-radius-md, 12px 0 12px 0);
  cursor: pointer;
  text-align: left;
}

.layout-opt:hover,
.layout-opt:focus-visible {
  outline: none;
  border-color: var(--ds-color-outline-strong);
  background: color-mix(in srgb, var(--ds-color-primary) 12%, transparent);
}

.layout-opt--on {
  border-color: color-mix(in srgb, var(--ds-color-primary) 70%, transparent);
  background: color-mix(in srgb, var(--ds-color-primary) 9%, transparent);
}

.layout-opt__name {
  font-weight: 600;
}

.layout-opt__desc {
  font-size: 0.75rem;
  color: var(--ds-color-on-surface-variant);
}

.layout-thumb {
  display: grid;
  gap: 2px;
  width: 100%;
  height: 3.2rem;
  padding: 3px;
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: 4px;
}

.layout-thumb i {
  background: color-mix(in srgb, var(--ds-color-primary) 55%, transparent);
  border-radius: 1px;
}

.layout-thumb--piano {
  grid-template: 'a b' 1fr 'a c' 1fr / 0.6fr 1fr;
}

.layout-thumb--classic {
  grid-template: 'a b' 1fr 'c c' 0.5fr / 0.6fr 1fr;
}

.layout-thumb i:nth-child(1) {
  grid-area: a;
}

.layout-thumb i:nth-child(2) {
  grid-area: b;
}

.layout-thumb i:nth-child(3) {
  grid-area: c;
}

.layout-chooser__footer {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}
</style>

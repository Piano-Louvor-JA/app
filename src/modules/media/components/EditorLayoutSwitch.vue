<script setup lang="ts">
// EDITOR-LAYOUTS F1 (SPEC v1.1.0 D4/RF-1/RF-6): botão na toolbar + menu de radios
// (miniatura + nome). Teclado: Tab/setas/Home/End/Enter/Esc; foco volta ao botão.
import { nextTick, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { EDITOR_LAYOUT_IDS, type EditorLayoutId } from '../stores/useEditorLayoutStore'

const props = defineProps<{ modelValue: EditorLayoutId }>()
const emit = defineEmits<{ 'update:modelValue': [id: EditorLayoutId] }>()

const { t } = useI18n()
const open = ref(false)
const btnEl = ref<HTMLButtonElement | null>(null)
const menuEl = ref<HTMLElement | null>(null)

function items(): HTMLElement[] {
  return menuEl.value ? [...menuEl.value.querySelectorAll<HTMLElement>('[role="menuitemradio"]')] : []
}

async function openMenu(): Promise<void> {
  open.value = true
  await nextTick()
  const all = items()
  ;(all.find((el) => el.getAttribute('aria-checked') === 'true') ?? all[0])?.focus()
  document.addEventListener('mousedown', onOutside, true)
}

function closeMenu(restoreFocus = true): void {
  open.value = false
  document.removeEventListener('mousedown', onOutside, true)
  if (restoreFocus) void nextTick(() => btnEl.value?.focus())
}

function onOutside(e: MouseEvent): void {
  const target = e.target as Node
  if (menuEl.value?.contains(target) || btnEl.value?.contains(target)) return
  closeMenu(false)
}

function pick(id: EditorLayoutId): void {
  emit('update:modelValue', id)
  closeMenu()
}

function onKeydown(e: KeyboardEvent): void {
  const all = items()
  const i = all.indexOf(document.activeElement as HTMLElement)
  const move = (to: number) => {
    e.preventDefault()
    all[(to + all.length) % all.length]?.focus()
  }
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    closeMenu()
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') move(i + 1)
  else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') move(i - 1)
  else if (e.key === 'Home') move(0)
  else if (e.key === 'End') move(all.length - 1)
  else if (e.key === 'Tab') closeMenu(false)
}

onBeforeUnmount(() => document.removeEventListener('mousedown', onOutside, true))
</script>

<template>
  <div
    class="layout-switch"
    data-tour="editor-layout-switch"
  >
    <button
      ref="btnEl"
      type="button"
      class="editor__btn"
      data-testid="editor-layout-switch"
      aria-haspopup="menu"
      :aria-expanded="open"
      :title="t('media.editor.layout.switchTitle')"
      @click="open ? closeMenu() : openMenu()"
    >
      <i
        class="ti ti-layout"
        aria-hidden="true"
      />
      {{ t('media.editor.layout.switch') }}
    </button>
    <div
      v-if="open"
      ref="menuEl"
      class="layout-switch__menu"
      role="menu"
      data-testid="editor-layout-menu"
      :aria-label="t('media.editor.layout.menuLabel')"
      @keydown="onKeydown"
    >
      <button
        v-for="id in EDITOR_LAYOUT_IDS"
        :key="id"
        type="button"
        role="menuitemradio"
        class="layout-opt"
        :class="{ 'layout-opt--on': props.modelValue === id }"
        :data-layout="id"
        :aria-checked="props.modelValue === id"
        :tabindex="props.modelValue === id ? 0 : -1"
        @click="pick(id)"
      >
        <span
          class="layout-thumb"
          :class="`layout-thumb--${id}`"
          aria-hidden="true"
        ><i /><i /><i /></span>
        <span class="layout-opt__name">{{ t(`media.editor.layout.${id}`) }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.layout-switch {
  position: relative;
}

.layout-switch__menu {
  position: absolute;
  top: calc(100% + 0.25rem);
  right: 0;
  z-index: 30;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 13rem;
  padding: 0.4rem;
  background: var(--ds-color-surface-card);
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: var(--ds-radius-md, 12px 0 12px 0);
}

.layout-opt {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.35rem 0.5rem;
  background: transparent;
  color: var(--ds-color-on-surface);
  border: 1px solid transparent;
  border-radius: var(--ds-radius-sm, 8px);
  cursor: pointer;
  text-align: left;
}

.layout-opt:hover,
.layout-opt:focus-visible {
  background: color-mix(in srgb, var(--ds-color-primary) 12%, transparent);
  outline: none;
  border-color: var(--ds-color-outline-strong);
}

.layout-opt--on {
  border-color: color-mix(in srgb, var(--ds-color-primary) 70%, transparent);
  background: color-mix(in srgb, var(--ds-color-primary) 9%, transparent);
}

/* Miniaturas: 3 blocos em grid mostrando a organização de cada layout. */
.layout-thumb {
  display: grid;
  gap: 2px;
  width: 3.2rem;
  height: 2.1rem;
  flex: none;
  padding: 2px;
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
</style>

<script setup lang="ts">
// EDITOR-TOUR A3: botão Ajuda (`editor-help`) com menu: Tour do editor · Guia completo · Atalhos.
// "Guia completo" abre o modal do guia dentro do app (SPEC v1.1.0 RF-18b) — nunca o navegador.
// Mesmo padrão de teclado do EditorLayoutSwitch (setas/Home/End/Esc; foco volta ao botão).
import { nextTick, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const emit = defineEmits<{ tour: []; shortcuts: []; guide: [] }>()
const { t } = useI18n()
const open = ref(false)
const btnEl = ref<HTMLButtonElement | null>(null)
const menuEl = ref<HTMLElement | null>(null)

defineExpose({ btnEl })

const items = (): HTMLElement[] =>
  menuEl.value ? [...menuEl.value.querySelectorAll<HTMLElement>('[role="menuitem"]')] : []

async function openMenu(): Promise<void> {
  open.value = true
  await nextTick()
  items()[0]?.focus()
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
  } else if (e.key === 'ArrowDown') move(i + 1)
  else if (e.key === 'ArrowUp') move(i - 1)
  else if (e.key === 'Home') move(0)
  else if (e.key === 'End') move(all.length - 1)
  else if (e.key === 'Tab') closeMenu(false)
}

function pickTour(): void {
  // foco de retorno do tour = este botão (o popover o restaura ao fechar)
  closeMenu(false)
  emit('tour')
}

function pickShortcuts(): void {
  closeMenu(false)
  emit('shortcuts')
}

function openGuide(): void {
  // foco de retorno do modal = este botão: foca ANTES de emitir (o modal guarda o ativo ao abrir)
  closeMenu(false)
  btnEl.value?.focus()
  emit('guide')
}

onBeforeUnmount(() => document.removeEventListener('mousedown', onOutside, true))
</script>

<template>
  <div class="help-menu">
    <button
      ref="btnEl"
      type="button"
      class="editor__btn"
      data-testid="editor-help"
      aria-haspopup="menu"
      :aria-expanded="open"
      :title="t('media.editor.tour.helpTitle')"
      @click="open ? closeMenu() : openMenu()"
    >
      <i
        class="ti ti-help"
        aria-hidden="true"
      />
      {{ t('media.editor.tour.help') }}
    </button>
    <div
      v-if="open"
      ref="menuEl"
      class="help-menu__list"
      role="menu"
      data-testid="editor-help-menu"
      :aria-label="t('media.editor.tour.helpTitle')"
      @keydown="onKeydown"
    >
      <button
        type="button"
        role="menuitem"
        class="help-menu__item"
        data-testid="editor-help-tour"
        @click="pickTour"
      >
        <i
          class="ti ti-route"
          aria-hidden="true"
        />{{ t('media.editor.tour.menuTour') }}
      </button>
      <button
        type="button"
        role="menuitem"
        class="help-menu__item"
        data-testid="editor-help-guide"
        @click="openGuide"
      >
        <i
          class="ti ti-book"
          aria-hidden="true"
        />{{ t('media.editor.tour.menuGuide') }}
      </button>
      <button
        type="button"
        role="menuitem"
        class="help-menu__item"
        data-testid="editor-help-shortcuts"
        @click="pickShortcuts"
      >
        <i
          class="ti ti-keyboard"
          aria-hidden="true"
        />{{ t('media.editor.tour.menuShortcuts') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.help-menu {
  position: relative;
}

.help-menu__list {
  position: absolute;
  top: calc(100% + 0.25rem);
  right: 0;
  z-index: 30;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 13rem;
  padding: 0.4rem;
  background: var(--ds-color-surface-card);
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: var(--ds-radius-md, 12px 0 12px 0);
}

.help-menu__item {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.4rem 0.5rem;
  background: transparent;
  color: var(--ds-color-on-surface);
  border: 1px solid transparent;
  border-radius: var(--ds-radius-sm, 8px);
  cursor: pointer;
  text-align: left;
}

.help-menu__item:hover,
.help-menu__item:focus-visible {
  background: color-mix(in srgb, var(--ds-color-primary) 12%, transparent);
  outline: none;
  border-color: var(--ds-color-outline-strong);
}
</style>

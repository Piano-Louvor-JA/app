<script setup lang="ts">
/**
 * Botão no canto do dock: abre o mapa de atalhos em modal.
 */
import { onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import ModuleShortcutsMap from '@shared/components/ModuleShortcutsMap.vue'

const { t } = useI18n()
const open = ref(false)

function close() {
  open.value = false
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
  }
}

watch(open, (isOpen) => {
  if (typeof window === 'undefined') return
  if (isOpen) {
    window.addEventListener('keydown', onKeydown)
  } else {
    window.removeEventListener('keydown', onKeydown)
  }
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', onKeydown)
  }
})
</script>

<template>
  <div class="shortcuts-dock">
    <button
      type="button"
      class="shortcuts-dock__circle"
      :class="{ 'shortcuts-dock__circle--on': open }"
      data-testid="module-shortcuts-map-button"
      :aria-expanded="open"
      :aria-haspopup="true"
      :aria-label="t('shortcuts.mapTitle')"
      :title="t('shortcuts.mapTitle')"
      @click="open = !open"
    >
      <i class="ti ti-keyboard" aria-hidden="true" />
    </button>

    <Teleport to="body">
      <div
        v-if="open"
        class="shortcuts-dock__modal"
        role="dialog"
        aria-modal="true"
        :aria-label="t('shortcuts.mapTitle')"
        data-testid="module-shortcuts-map-modal"
      >
        <div
          class="shortcuts-dock__backdrop"
          aria-hidden="true"
          @click="close"
        />
        <section class="shortcuts-dock__panel">
          <header class="shortcuts-dock__head">
            <div class="shortcuts-dock__heading">
              <i class="ti ti-keyboard" aria-hidden="true" />
              <h2 class="shortcuts-dock__title">
                {{ t('shortcuts.mapTitle') }}
              </h2>
            </div>
            <button
              type="button"
              class="shortcuts-dock__close"
              data-testid="module-shortcuts-map-close"
              :aria-label="t('common.close')"
              @click="close"
            >
              <i class="ti ti-x" aria-hidden="true" />
            </button>
          </header>
          <ModuleShortcutsMap />
        </section>
      </div>
    </Teleport>
  </div>
</template>

<style scoped lang="scss">
.shortcuts-dock {
  /* À esquerda do círculo de aparelhos (ConnectedDevices em right: 1.5rem). */
  position: fixed;
  right: calc(1.5rem + 3.75rem);
  bottom: calc((var(--ds-dock-height, 72px) - 3rem) / 2);
  z-index: 60;
}

.shortcuts-dock__circle {
  display: grid;
  place-items: center;
  width: 3rem;
  height: 3rem;
  border-radius: 50%;
  border: 1px solid var(--ds-color-outline);
  background: var(--ds-color-surface-container);
  color: var(--ds-color-on-surface-variant);
  font-size: 1.3rem;
  cursor: pointer;
  transition:
    border-color 150ms ease,
    color 150ms ease;

  &:hover {
    border-color: var(--ds-color-primary);
    color: var(--ds-color-primary);
  }

  &--on {
    border-color: var(--ds-color-primary);
    color: var(--ds-color-primary);
  }
}

.shortcuts-dock__modal {
  position: fixed;
  inset: 0;
  z-index: 110;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.25rem;
}

.shortcuts-dock__backdrop {
  position: absolute;
  inset: 0;
  background: rgb(0 0 0 / 0.5);
}

.shortcuts-dock__panel {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  width: min(44rem, calc(100vw - 2rem));
  max-height: min(85vh, 40rem);
  overflow: auto;
  padding: 1.15rem 1.25rem 1.35rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-outline, #fff) 18%, transparent);
  border-radius: 1rem 0 1rem 0;
  background: var(--ds-color-surface, #1a1a1a);
  box-shadow: 0 18px 50px rgb(0 0 0 / 0.5);
}

.shortcuts-dock__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.35rem;
}

.shortcuts-dock__heading {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  min-width: 0;

  > i {
    color: var(--ds-color-primary);
    font-size: 1.5rem;
  }
}

.shortcuts-dock__title {
  margin: 0;
  color: var(--ds-color-on-surface);
  font-size: 1.125rem;
  font-weight: 600;
  line-height: 1.3;
}

.shortcuts-dock__close {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ds-color-on-surface-variant);
  cursor: pointer;

  &:hover {
    color: var(--ds-color-on-surface);
    background: color-mix(in srgb, var(--ds-color-outline, #fff) 12%, transparent);
  }
}
</style>

<script setup lang="ts">
/**
 * Conteúdo do mapa de atalhos Ctrl+letra/número (agrupado, bolinha editável).
 */
import { useI18n } from 'vue-i18n'

import ShortcutBadge from '@shared/components/ShortcutBadge.vue'
import { appConfirm } from '@shared/composables/useAppConfirm'
import { useModuleShortcutsState } from '@shared/composables/useModuleShortcuts'
import {
  formatCtrlShortcut,
  MODULE_SHORTCUT_GROUPS,
  type ModuleShortcutId,
} from '@shared/services/module-shortcuts'

const { t } = useI18n()
const { shortcuts, hideBadges, enabled, assignShortcut, setHideBadges, setEnabled } =
  useModuleShortcutsState()

function toggleEnabled() {
  setEnabled(!enabled.value)
}

function shortcutLabel(id: ModuleShortcutId): string {
  return t(`shortcuts.labels.${id}`)
}

function toggleHideBadges() {
  setHideBadges(!hideBadges.value)
}

async function onShortcutChange(id: ModuleShortcutId, key: string) {
  const result = assignShortcut(id, key)
  if (result.ok) return
  if (result.reason === 'conflict' && result.conflictId) {
    await appConfirm({
      title: t('shortcuts.conflictTitle'),
      message: t('shortcuts.conflictMessage', {
        combo: formatCtrlShortcut(key),
        owner: shortcutLabel(result.conflictId),
      }),
      confirmLabel: t('common.ok'),
      cancelLabel: t('common.close'),
      zIndex: 130,
    })
    return
  }
  await appConfirm({
    title: t('shortcuts.invalidTitle'),
    message: t('shortcuts.invalidMessage'),
    confirmLabel: t('common.ok'),
    cancelLabel: t('common.close'),
    zIndex: 130,
  })
}
</script>

<template>
  <div class="shortcuts-map" data-testid="module-shortcuts-map">
    <p class="shortcuts-map__hint">
      {{ t('shortcuts.mapHint') }}
    </p>

    <button
      type="button"
      class="shortcuts-map__hide-toggle"
      :class="{ 'shortcuts-map__hide-toggle--on': enabled }"
      role="switch"
      :aria-checked="enabled"
      data-testid="shortcuts-enabled-toggle"
      @click="toggleEnabled"
    >
      <span class="shortcuts-map__hide-switch" aria-hidden="true">
        <span class="shortcuts-map__hide-knob" />
      </span>
      <span class="shortcuts-map__hide-label">
        <strong>{{ t('shortcuts.enabledLabel') }}</strong>
        <span class="shortcuts-map__hide-hint">
          {{ enabled ? t('shortcuts.enabledHint') : t('shortcuts.disabledHint') }}
        </span>
      </span>
    </button>

    <button
      type="button"
      class="shortcuts-map__hide-toggle"
      :class="{ 'shortcuts-map__hide-toggle--on': hideBadges }"
      role="switch"
      :aria-checked="hideBadges"
      :disabled="!enabled"
      data-testid="shortcuts-hide-badges-toggle"
      @click="toggleHideBadges"
    >
      <span class="shortcuts-map__hide-switch" aria-hidden="true">
        <span class="shortcuts-map__hide-knob" />
      </span>
      <span class="shortcuts-map__hide-label">
        {{ t('shortcuts.hideBadgesMessage') }}
      </span>
    </button>

    <div
      class="shortcuts-map__groups"
      :class="{ 'shortcuts-map__groups--off': !enabled }"
    >
      <section
        v-for="group in MODULE_SHORTCUT_GROUPS"
        :key="group.id"
        class="shortcuts-map__group"
        :class="{ 'shortcuts-map__group--wide': group.wide }"
        :data-testid="`shortcuts-map-group-${group.id}`"
      >
        <h4 class="shortcuts-map__group-title">
          {{ t(group.labelKey) }}
        </h4>
        <ul
          class="shortcuts-map__list"
          :class="{ 'shortcuts-map__list--two-cols': group.wide }"
        >
          <li
            v-for="id in group.ids"
            :key="id"
            class="shortcuts-map__row"
          >
            <span class="shortcuts-map__label">{{ shortcutLabel(id) }}</span>
            <span class="shortcuts-map__combo" aria-hidden="true">
              {{ formatCtrlShortcut(shortcuts[id].key) }}
            </span>
            <span class="shortcuts-map__badge-wrap">
              <ShortcutBadge
                :shortcut-id="id"
                :shortcut-key="shortcuts[id].key"
                :label="shortcutLabel(id)"
                pinned
                @change="(key) => onShortcutChange(id, key)"
              />
            </span>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>

<style scoped lang="scss">
.shortcuts-map {
  position: relative;
  overflow: visible;
}

.shortcuts-map__hint {
  margin: 0 0 0.85rem;
  color: var(--ds-color-on-surface-variant);
  font-size: 0.875rem;
  line-height: 1.45;
}

.shortcuts-map__hide-toggle {
  display: flex;
  align-items: flex-start;
  gap: 0.7rem;
  width: 100%;
  margin: 0 0 1.15rem;
  padding: 0.55rem 0.65rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-outline, #fff) 14%, transparent);
  border-radius: var(--ds-radius-md, 0.65rem);
  background: color-mix(in srgb, var(--ds-color-surface-card, #201f1f) 55%, transparent);
  color: var(--ds-color-on-surface-variant);
  text-align: left;
  cursor: pointer;
  transition:
    color 160ms ease,
    border-color 160ms ease,
    background-color 160ms ease;

  &--on {
    color: #7dce6f;
    border-color: color-mix(in srgb, #7dce6f 45%, transparent);
    background: color-mix(in srgb, #7dce6f 10%, transparent);

    .shortcuts-map__hide-switch {
      background: #7dce6f;
    }

    .shortcuts-map__hide-knob {
      transform: translateX(1.05rem);
      background: #12210f;
    }
  }

  &:focus-visible {
    outline: 2px solid var(--ds-color-primary);
    outline-offset: 2px;
  }

  // Ocultar bolinhas não vale com os atalhos desligados.
  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.shortcuts-map__hide-switch {
  position: relative;
  flex-shrink: 0;
  width: 2.35rem;
  height: 1.3rem;
  margin-top: 0.1rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ds-color-outline, #fff) 35%, transparent);
  transition: background-color 160ms ease;
}

.shortcuts-map__hide-knob {
  position: absolute;
  top: 0.15rem;
  left: 0.15rem;
  width: 1rem;
  height: 1rem;
  border-radius: 999px;
  background: var(--ds-color-on-surface, #f5f5f5);
  transition: transform 160ms ease, background-color 160ms ease;
}

.shortcuts-map__hide-label {
  flex: 1;
  min-width: 0;
  font-size: 0.84rem;
  font-weight: 600;
  line-height: 1.35;

  strong {
    display: block;
  }
}

.shortcuts-map__hide-hint {
  display: block;
  margin-top: 0.15rem;
  font-weight: 400;
  color: var(--ds-color-on-surface-variant);
}

// Atalhos desligados: a lista fica para consulta, apagada.
.shortcuts-map__groups--off {
  opacity: 0.5;
}

.shortcuts-map__groups {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.25rem 1.5rem;
}

.shortcuts-map__group--wide {
  grid-column: 1 / -1;
}

.shortcuts-map__group-title {
  margin: 0 0 0.55rem;
  color: var(--ds-color-primary);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.shortcuts-map__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;

  &--two-cols {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.4rem 0.85rem;
  }
}

.shortcuts-map__row {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  min-height: 2rem;
  padding: 0.35rem 0.55rem 0.35rem 0.65rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-outline, #fff) 12%, transparent);
  border-radius: var(--ds-radius-md, 0.65rem);
  background: color-mix(in srgb, var(--ds-color-surface-card, #201f1f) 70%, transparent);
}

.shortcuts-map__label {
  flex: 1;
  min-width: 0;
  color: var(--ds-color-on-surface);
  font-size: 0.875rem;
  font-weight: 500;
  line-height: 1.3;
}

.shortcuts-map__combo {
  color: var(--ds-color-on-surface-variant);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  white-space: nowrap;
}

.shortcuts-map__badge-wrap {
  position: relative;
  flex-shrink: 0;
  width: 1.7rem;
  height: 1.7rem;
}

@media (max-width: 900px) {
  .shortcuts-map__groups {
    grid-template-columns: 1fr;
  }
}
</style>

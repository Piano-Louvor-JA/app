<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import { GlassCard } from '@design-system/index'
import ShortcutBadge from '@shared/components/ShortcutBadge.vue'
import { appConfirm } from '@shared/composables/useAppConfirm'
import { useModuleShortcutsState } from '@shared/composables/useModuleShortcuts'
import {
  formatCtrlShortcut,
  type ModuleShortcutId,
} from '@shared/services/module-shortcuts'

const props = defineProps<{
  titleKey: string
  descriptionKey: string
  icon: string
  to?: string | null
  available?: boolean
  /** Atalho Ctrl+tecla (bolinha editável). */
  shortcutId?: ModuleShortcutId
}>()

const { t } = useI18n()
const router = useRouter()
const { shortcuts, assignShortcut } = useModuleShortcutsState()

const isAvailable = props.available !== false

function onActivate() {
  if (!isAvailable || !props.to) return
  void router.push(props.to)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    onActivate()
  }
}

function shortcutLabel(id: ModuleShortcutId): string {
  return t(`shortcuts.labels.${id}`)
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
    })
    return
  }
  await appConfirm({
    title: t('shortcuts.invalidTitle'),
    message: t('shortcuts.invalidMessage'),
    confirmLabel: t('common.ok'),
    cancelLabel: t('common.close'),
  })
}

function onBadgeChange(key: string) {
  if (!props.shortcutId) return
  void onShortcutChange(props.shortcutId, key)
}
</script>

<template>
  <div class="utilities-hub-card-wrap">
    <GlassCard
      class="utilities-hub-card"
      :class="{
        'utilities-hub-card--disabled': !isAvailable,
        'utilities-hub-card--interactive': isAvailable,
      }"
      :padding="false"
      role="button"
      :tabindex="isAvailable ? 0 : -1"
      :aria-disabled="!isAvailable"
      :aria-label="
        shortcutId
          ? `${t(titleKey)} (${formatCtrlShortcut(shortcuts[shortcutId].key)})`
          : t(titleKey)
      "
      @click="onActivate"
      @keydown="onKeydown"
    >
      <div class="utilities-hub-card__icon-wrap">
        <i
          class="ti utilities-hub-card__icon"
          :class="icon"
          aria-hidden="true"
        />
      </div>

      <div class="utilities-hub-card__body">
        <h2 class="utilities-hub-card__title">
          {{ t(titleKey) }}
        </h2>
        <p class="utilities-hub-card__description">
          {{ t(descriptionKey) }}
        </p>
        <span
          v-if="!isAvailable"
          class="utilities-hub-card__badge"
        >
          {{ t('common.comingSoon') }}
        </span>
      </div>

      <i
        v-if="isAvailable"
        class="ti ti-chevron-right utilities-hub-card__chevron"
        aria-hidden="true"
      />
    </GlassCard>

    <ShortcutBadge
      v-if="shortcutId"
      :shortcut-id="shortcutId"
      :shortcut-key="shortcuts[shortcutId].key"
      :label="shortcutLabel(shortcutId)"
      @change="onBadgeChange"
    />
  </div>
</template>

<style scoped lang="scss">
.utilities-hub-card-wrap {
  position: relative;
  width: 100%;
  max-width: 22rem;
}

.utilities-hub-card {
  display: flex;
  align-items: center;
  gap: 1.25rem;
  width: 100%;
  max-width: 22rem;
  padding: 1.25rem 1.35rem;
  text-align: left;
  transition:
    transform 220ms ease,
    border-color 220ms ease,
    opacity 220ms ease;

  &--interactive {
    cursor: pointer;

    &:hover {
      transform: translateY(-4px);
    }

    &:focus-visible {
      outline: 2px solid var(--ds-color-primary);
      outline-offset: 3px;
    }
  }

  &--disabled {
    opacity: 0.55;
    cursor: default;
  }
}

.utilities-hub-card__icon-wrap {
  display: flex;
  width: 3.5rem;
  height: 3.5rem;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: var(--ds-radius-md, 0.75rem 0 0.75rem 0);
  background: color-mix(in srgb, var(--ds-color-primary) 16%, transparent);
}

.utilities-hub-card__icon {
  color: var(--ds-color-primary);
  font-size: 1.75rem;
  line-height: 1;
}

.utilities-hub-card__body {
  min-width: 0;
  flex: 1;
}

.utilities-hub-card__title {
  margin: 0 0 0.2rem;
  color: var(--ds-color-on-surface);
  font-size: 1.125rem;
  font-weight: 600;
  line-height: 1.35;
}

.utilities-hub-card__description {
  margin: 0;
  color: var(--ds-color-on-surface-variant);
  font-size: 0.8125rem;
  line-height: 1.35;
}

.utilities-hub-card__badge {
  display: inline-block;
  margin-top: 0.5rem;
  color: var(--ds-color-on-surface-variant);
  font-size: 0.75rem;
  font-weight: 500;
}

.utilities-hub-card__chevron {
  flex-shrink: 0;
  color: var(--ds-color-on-surface-variant);
  font-size: 1.5rem;
  line-height: 1;
}

@media (max-width: 1280px) {
  .utilities-hub-card {
    gap: 0.85rem;
    padding: 0.9rem;
  }

  .utilities-hub-card__icon-wrap {
    width: 2.75rem;
    height: 2.75rem;
  }

  .utilities-hub-card__icon {
    font-size: 1.4rem;
  }

  .utilities-hub-card__title {
    font-size: 1.05rem;
  }

  .utilities-hub-card__chevron {
    font-size: 1.25rem;
  }
}
</style>

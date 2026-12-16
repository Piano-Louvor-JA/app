<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { GlassCard } from '@design-system/index'
import { appConfirm } from '@shared/composables/useAppConfirm'
import { getDesktopBridge, isDesktopApp } from '@shared/services/desktop-bridge'
import type {
  CacheCleanupResult,
  CacheGroupId,
  CacheUsage,
} from '@shared/types/desktop-bridge'

const { t } = useI18n()

const usage = ref<CacheUsage | null>(null)
const selected = ref<Set<CacheGroupId>>(new Set())
const loading = ref(false)
const cleaning = ref(false)
const errorKey = ref<string | null>(null)
const lastResult = ref<CacheCleanupResult | null>(null)

const supported = computed(
  () => isDesktopApp() && Boolean(getDesktopBridge()?.cacheCleanup),
)

const groups = computed(() => usage.value?.groups ?? [])
const totalBytes = computed(() => usage.value?.totalBytes ?? 0)

const selectedBytes = computed(() =>
  groups.value
    .filter((group) => selected.value.has(group.id))
    .reduce((sum, group) => sum + group.bytes, 0),
)

const busy = computed(() => loading.value || cleaning.value)

function formatBytes(bytes: number): string {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  const kb = n / 1024
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`
  const mb = kb / 1024
  if (mb < 1024) return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`
  const gb = mb / 1024
  return `${gb < 10 ? gb.toFixed(1) : Math.round(gb)} GB`
}

function toggle(id: CacheGroupId) {
  const next = new Set(selected.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selected.value = next
}

async function refresh() {
  if (!supported.value || loading.value) return
  loading.value = true
  errorKey.value = null
  try {
    const result = await getDesktopBridge()?.cacheCleanup?.usage()
    usage.value = result ?? null
    if (!result) {
      errorKey.value = 'settings.general.cacheCleanup.readError'
      return
    }
    // Por padrão marca tudo o que tem algo a limpar.
    selected.value = new Set(
      result.groups.filter((group) => group.bytes > 0).map((group) => group.id),
    )
  } catch (error) {
    console.error('[cache-cleanup] leitura falhou', error)
    errorKey.value = 'settings.general.cacheCleanup.readError'
  } finally {
    loading.value = false
  }
}

async function runCleanup() {
  if (!supported.value || busy.value || selectedBytes.value <= 0) return

  const confirmed = await appConfirm({
    title: t('settings.general.cacheCleanup.confirmTitle'),
    message: t('settings.general.cacheCleanup.confirmMessage', {
      size: formatBytes(selectedBytes.value),
    }),
    confirmLabel: t('settings.general.cacheCleanup.action'),
    cancelLabel: t('common.cancel'),
    danger: false,
  })
  if (!confirmed) return

  cleaning.value = true
  errorKey.value = null
  lastResult.value = null
  try {
    const result = await getDesktopBridge()?.cacheCleanup?.run([...selected.value])
    if (!result?.ok) {
      errorKey.value = 'settings.general.cacheCleanup.runError'
      return
    }
    lastResult.value = result
  } catch (error) {
    console.error('[cache-cleanup] limpeza falhou', error)
    errorKey.value = 'settings.general.cacheCleanup.runError'
  } finally {
    cleaning.value = false
  }
  await refresh()
}

onMounted(() => {
  void refresh()
})
</script>

<template>
  <GlassCard
    v-if="supported"
    class="data-mgmt__card"
    elevated
    data-test="cache-cleanup-card"
  >
    <div
      class="data-mgmt__accent"
      aria-hidden="true"
    />

    <div class="data-mgmt__header">
      <div class="data-mgmt__heading">
        <i
          class="ti ti-tool data-mgmt__icon"
          aria-hidden="true"
        />
        <div class="cache-cleanup__titles">
          <span class="cache-cleanup__eyebrow">
            {{ t('settings.general.cacheCleanup.eyebrow') }}
          </span>
          <h3 class="data-mgmt__title">
            {{ t('settings.general.cacheCleanup.title') }}
          </h3>
        </div>
      </div>
      <button
        type="button"
        class="data-mgmt__btn"
        data-test="cache-cleanup-refresh"
        :disabled="busy"
        @click="refresh"
      >
        <i
          class="ti"
          :class="loading ? 'ti-loader-2 cache-cleanup__spin' : 'ti-refresh'"
          aria-hidden="true"
        />
        {{ t('settings.general.cacheCleanup.refresh') }}
      </button>
    </div>

    <div class="cache-cleanup__intro">
      <p class="data-mgmt__hint cache-cleanup__hint">
        {{ t('settings.general.cacheCleanup.hint') }}
      </p>
      <p
        class="cache-cleanup__total"
        data-test="cache-cleanup-total"
      >
        <span class="cache-cleanup__total-label">
          {{ t('settings.general.cacheCleanup.total') }}
        </span>
        <span class="cache-cleanup__total-value">
          {{ formatBytes(totalBytes) }}
        </span>
      </p>
    </div>

    <ul class="cache-cleanup__list">
      <li
        v-for="group in groups"
        :key="group.id"
        class="cache-cleanup__row"
        :data-test="`cache-cleanup-row-${group.id}`"
      >
        <label class="cache-cleanup__check">
          <input
            type="checkbox"
            :checked="selected.has(group.id)"
            :disabled="busy || group.bytes <= 0"
            :data-test="`cache-cleanup-check-${group.id}`"
            @change="toggle(group.id)"
          >
          <span class="cache-cleanup__text">
            <span class="cache-cleanup__label">
              {{ t(`settings.general.cacheCleanup.group.${group.id}.label`) }}
            </span>
            <span class="cache-cleanup__desc">
              {{ t(`settings.general.cacheCleanup.group.${group.id}.desc`) }}
              <template v-if="group.nextStart">
                {{ t('settings.general.cacheCleanup.nextStartNote') }}
              </template>
            </span>
          </span>
        </label>
        <span class="cache-cleanup__size">{{ formatBytes(group.bytes) }}</span>
      </li>
    </ul>

    <p class="cache-cleanup__safe">
      <i
        class="ti ti-shield-check"
        aria-hidden="true"
      />
      {{ t('settings.general.cacheCleanup.safeNote') }}
    </p>

    <button
      type="button"
      class="data-mgmt__btn data-mgmt__btn--primary"
      data-test="cache-cleanup-run"
      :disabled="busy || selectedBytes <= 0"
      @click="runCleanup"
    >
      <i
        class="ti"
        :class="cleaning ? 'ti-loader-2 cache-cleanup__spin' : 'ti-broom'"
        aria-hidden="true"
      />
      {{
        selectedBytes > 0
          ? t('settings.general.cacheCleanup.actionWithSize', { size: formatBytes(selectedBytes) })
          : t('settings.general.cacheCleanup.action')
      }}
    </button>

    <p
      v-if="lastResult"
      class="data-mgmt__status data-mgmt__status--success"
      data-test="cache-cleanup-success"
    >
      <i
        class="ti ti-circle-check"
        aria-hidden="true"
      />
      <span>
        {{ t('settings.general.cacheCleanup.done', { size: formatBytes(lastResult.freedBytes) }) }}
        <template v-if="lastResult.scheduledBytes > 0">
          {{ t('settings.general.cacheCleanup.doneNextStart', { size: formatBytes(lastResult.scheduledBytes) }) }}
        </template>
      </span>
    </p>
    <p
      v-else-if="usage?.pendingNextStart"
      class="data-mgmt__status cache-cleanup__pending"
      data-test="cache-cleanup-pending"
    >
      <i
        class="ti ti-clock"
        aria-hidden="true"
      />
      {{ t('settings.general.cacheCleanup.pending') }}
    </p>

    <p
      v-if="errorKey"
      class="data-mgmt__status data-mgmt__status--error"
      data-test="cache-cleanup-error"
    >
      <i
        class="ti ti-alert-circle"
        aria-hidden="true"
      />
      {{ t(errorKey) }}
    </p>
  </GlassCard>
</template>

<style scoped lang="scss">
/* Mesmo padrão visual dos cards da DataManagementView (CSS scoped não atravessa filhos). */
.data-mgmt__card {
  position: relative;
  overflow: visible;
}

.data-mgmt__accent {
  position: absolute;
  top: 0;
  left: 0;
  width: 4px;
  height: 100%;
  background: var(--ds-color-primary);
  opacity: 0.8;
}

.data-mgmt__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}

.data-mgmt__heading {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-width: 0;
}

.data-mgmt__icon {
  flex-shrink: 0;
  font-size: 28px;
  line-height: 1;
  color: var(--ds-color-primary);
}

.data-mgmt__title {
  margin: 0;
  color: var(--ds-color-on-surface);
  font-size: 1.25rem;
  font-weight: 700;
}

.data-mgmt__hint {
  margin: 0 0 1rem;
  color: var(--ds-color-on-surface-variant);
  font-size: 0.875rem;
  line-height: 1.5;
  opacity: 0.85;
}

.data-mgmt__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.625rem 1.5rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 12%, transparent);
  border-radius: var(--ds-radius-full);
  background: transparent;
  color: var(--ds-color-on-surface);
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
  cursor: pointer;
  transition:
    background-color 200ms ease,
    transform 150ms ease,
    opacity 150ms ease;

  .ti {
    font-size: 20px;
    line-height: 1;
  }

  &:hover:not(:disabled) {
    background: color-mix(in srgb, var(--ds-color-on-surface) 8%, transparent);
  }

  &:active:not(:disabled) {
    transform: scale(0.96);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.data-mgmt__btn--primary {
  border: 1px solid color-mix(in srgb, var(--ds-color-primary) 28%, transparent);
  background: color-mix(in srgb, var(--ds-color-primary) 12%, transparent);
  color: var(--ds-color-primary);

  &:hover:not(:disabled) {
    background: color-mix(in srgb, var(--ds-color-primary) 22%, transparent);
  }
}

.data-mgmt__status {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  margin: 0.75rem 0 0;
  font-size: 0.875rem;
  font-weight: 500;
  line-height: 1.45;

  .ti {
    font-size: 18px;
    line-height: 1.2;
  }
}

.data-mgmt__status--success {
  color: #4caf50;
}

.data-mgmt__status--error {
  color: rgb(var(--v-theme-error));
}

.cache-cleanup__titles {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}

.cache-cleanup__eyebrow {
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ds-color-primary);
  opacity: 0.9;
}

.cache-cleanup__intro {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 0.75rem;
}

.cache-cleanup__hint {
  margin: 0;
  flex: 1;
  min-width: 0;
}

.cache-cleanup__total {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.15rem;
  margin: 0;
  flex-shrink: 0;
  text-align: right;
}

.cache-cleanup__total-label {
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  color: var(--ds-color-on-surface-variant);
  opacity: 0.85;
}

.cache-cleanup__total-value {
  font-size: 1.15rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--ds-color-primary);
}

.cache-cleanup__list {
  list-style: none;
  margin: 0 0 0.75rem;
  padding: 0;
  display: flex;
  flex-direction: column;
}

.cache-cleanup__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.55rem 0;
  border-bottom: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 8%, transparent);
}

.cache-cleanup__check {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  min-width: 0;
  cursor: pointer;

  input {
    flex-shrink: 0;
    width: 18px;
    height: 18px;
    margin-top: 0.15rem;
    accent-color: var(--ds-color-primary);
    cursor: pointer;

    &:disabled {
      cursor: not-allowed;
    }
  }
}

.cache-cleanup__text {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}

.cache-cleanup__label {
  font-size: 0.92rem;
  font-weight: 600;
  color: var(--ds-color-on-surface);
}

.cache-cleanup__desc {
  font-size: 0.8rem;
  line-height: 1.4;
  color: var(--ds-color-on-surface-variant);
}

.cache-cleanup__size {
  flex-shrink: 0;
  min-width: 4.5rem;
  font-size: 0.9rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  text-align: right;
  color: var(--ds-color-on-surface-variant);
}

.cache-cleanup__safe {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  margin: 0 0 1rem;
  font-size: 0.8rem;
  line-height: 1.45;
  color: var(--ds-color-on-surface-variant);

  .ti {
    font-size: 16px;
    line-height: 1.3;
    color: #4caf50;
  }
}

.cache-cleanup__pending {
  color: var(--ds-color-on-surface-variant);
}

.cache-cleanup__spin {
  animation: cache-cleanup-spin 0.8s linear infinite;
}

@keyframes cache-cleanup-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 640px) {
  .cache-cleanup__intro {
    flex-direction: column;
    align-items: stretch;
  }

  .cache-cleanup__total {
    align-items: flex-start;
    text-align: left;
  }
}
</style>

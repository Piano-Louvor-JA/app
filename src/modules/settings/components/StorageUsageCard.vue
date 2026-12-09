<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { GlassCard } from '@design-system/index'
import { appConfirm } from '@shared/composables/useAppConfirm'
import { getDesktopBridge, isDesktopApp } from '@shared/services/desktop-bridge'
import type { StorageUsageEntry } from '@shared/types/desktop-bridge'

const { t } = useI18n()

const entries = ref<StorageUsageEntry[]>([])
const loading = ref(false)
const clearingId = ref<string | null>(null)
const errorKey = ref<string | null>(null)

const supported = computed(() => isDesktopApp() && Boolean(getDesktopBridge()?.storage))

type StorageSection = {
  id: string
  kind: StorageUsageEntry['kind']
  titleKey: string
  test: string
  totalTest: string
  danger: boolean
  showClearAllCaches?: boolean
}

const SECTION_DEFS: StorageSection[] = [
  {
    id: 'media',
    kind: 'media',
    titleKey: 'settings.general.storageMediaSection',
    test: 'storage-media-section',
    totalTest: 'storage-media-total',
    danger: true,
  },
  {
    id: 'agendados',
    kind: 'agendados',
    titleKey: 'settings.general.storageAgendadosSection',
    test: 'storage-agendados-section',
    totalTest: 'storage-agendados-total',
    danger: true,
  },
  {
    id: 'fundos',
    kind: 'fundos',
    titleKey: 'settings.general.storageFundosSection',
    test: 'storage-fundos-section',
    totalTest: 'storage-fundos-total',
    danger: true,
  },
  {
    id: 'youtube',
    kind: 'youtube',
    titleKey: 'settings.general.storageYoutubeSection',
    test: 'storage-youtube-section',
    totalTest: 'storage-youtube-total',
    danger: true,
  },
  {
    id: 'cache',
    kind: 'cache',
    titleKey: 'settings.general.storageCacheSection',
    test: 'storage-cache-section',
    totalTest: 'storage-cache-total',
    danger: false,
    showClearAllCaches: true,
  },
]

function entriesOf(kind: StorageUsageEntry['kind']) {
  return entries.value.filter((e) => e.kind === kind)
}

function totalOf(kind: StorageUsageEntry['kind']) {
  return entriesOf(kind).reduce((sum, e) => sum + (e.bytes || 0), 0)
}

const sections = computed(() =>
  SECTION_DEFS.map((def) => ({
    ...def,
    entries: entriesOf(def.kind),
    totalBytes: totalOf(def.kind),
  })).filter((section) => section.kind === 'media' || section.kind === 'cache' || section.entries.length > 0),
)

const cacheTotalBytes = computed(() => totalOf('cache'))
const grandTotalBytes = computed(() =>
  SECTION_DEFS.reduce((sum, def) => sum + totalOf(def.kind), 0),
)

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

function labelFor(id: string): string {
  if (id.startsWith('agendados:')) {
    const collection = id.slice('agendados:'.length)
    const key = `settings.general.storageItem.agendadosCollection.${collection}`
    const labeled = t(key)
    return labeled === key ? collection : labeled
  }
  return t(`settings.general.storageItem.${id}`)
}

async function refresh() {
  if (!supported.value || loading.value) return
  loading.value = true
  errorKey.value = null
  try {
    const list = await getDesktopBridge()?.storage?.usage()
    entries.value = Array.isArray(list) ? list : []
  } catch (error) {
    console.error('[storage] usage falhou', error)
    errorKey.value = 'settings.general.storageError'
  } finally {
    loading.value = false
  }
}

function clearableBytesOf(entry: StorageUsageEntry): number {
  return typeof entry.clearableBytes === 'number' ? entry.clearableBytes : entry.bytes || 0
}

/** Há espaço ocupado, mas só por defaults do sistema — exclusão desabilitada. */
function showsDefaultsOnlyNote(entry: StorageUsageEntry): boolean {
  return Boolean(
    entry.preservesDefaults && (entry.bytes || 0) > 0 && clearableBytesOf(entry) <= 0,
  )
}

async function clearEntry(entry: StorageUsageEntry) {
  const clearable = clearableBytesOf(entry)
  if (!supported.value || clearingId.value || clearable <= 0) return

  const destructive = entry.kind !== 'cache'
  const confirmed = await appConfirm({
    title: t(
      destructive
        ? 'settings.general.storageClearMediaTitle'
        : 'settings.general.storageClearCacheTitle',
      { name: labelFor(entry.id) },
    ),
    message: t(
      entry.preservesDefaults
        ? 'settings.general.storageClearUserMediaMessage'
        : destructive
          ? 'settings.general.storageClearMediaMessage'
          : 'settings.general.storageClearCacheMessage',
      { name: labelFor(entry.id), size: formatBytes(clearable) },
    ),
    confirmLabel: t('settings.general.storageClearAction'),
    cancelLabel: t('common.cancel'),
    danger: destructive,
  })
  if (!confirmed) return

  clearingId.value = entry.id
  errorKey.value = null
  try {
    const result = await getDesktopBridge()?.storage?.clear(entry.id)
    if (!result?.ok) {
      errorKey.value = 'settings.general.storageClearError'
      return
    }
    await refresh()
  } catch (error) {
    console.error('[storage] clear falhou', entry.id, error)
    errorKey.value = 'settings.general.storageClearError'
  } finally {
    clearingId.value = null
  }
}

async function clearAllCaches() {
  if (!supported.value || clearingId.value || cacheTotalBytes.value <= 0) return

  const confirmed = await appConfirm({
    title: t('settings.general.storageClearAllCachesTitle'),
    message: t('settings.general.storageClearAllCachesMessage', {
      size: formatBytes(cacheTotalBytes.value),
    }),
    confirmLabel: t('settings.general.storageClearAllCachesAction'),
    cancelLabel: t('common.cancel'),
    danger: false,
  })
  if (!confirmed) return

  clearingId.value = 'all-caches'
  errorKey.value = null
  try {
    const result = await getDesktopBridge()?.storage?.clear('all-caches')
    if (!result?.ok) {
      errorKey.value = 'settings.general.storageClearError'
      return
    }
    await refresh()
  } catch (error) {
    console.error('[storage] clear all-caches falhou', error)
    errorKey.value = 'settings.general.storageClearError'
  } finally {
    clearingId.value = null
  }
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
    data-test="storage-usage-card"
  >
    <div
      class="data-mgmt__accent"
      aria-hidden="true"
    />

    <div class="data-mgmt__header">
      <div class="data-mgmt__heading">
        <i
          class="ti ti-database-search data-mgmt__icon"
          aria-hidden="true"
        />
        <h3
          class="data-mgmt__title"
          data-test="storage-title"
        >
          {{ t('settings.general.storageTitle') }}
        </h3>
      </div>
      <button
        type="button"
        class="data-mgmt__btn"
        data-test="storage-refresh"
        :disabled="loading || Boolean(clearingId)"
        @click="refresh"
      >
        <i
          class="ti"
          :class="loading ? 'ti-loader-2 general-settings__spin' : 'ti-refresh'"
          aria-hidden="true"
        />
        {{ t('settings.general.storageRefresh') }}
      </button>
    </div>

    <div class="storage-usage__intro">
      <p class="data-mgmt__hint storage-usage__hint">
        {{ t('settings.general.storageHint') }}
      </p>
      <p
        class="storage-usage__grand-total"
        data-test="storage-grand-total"
      >
        <span class="storage-usage__grand-total-label">
          {{ t('settings.general.storageGrandTotal') }}
        </span>
        <span class="storage-usage__grand-total-value">
          {{ formatBytes(grandTotalBytes) }}
        </span>
      </p>
    </div>

    <section
      v-for="section in sections"
      :key="section.id"
      class="storage-usage__section"
      :data-test="section.test"
    >
      <div class="storage-usage__section-head">
        <h4 class="storage-usage__section-title">
          {{ t(section.titleKey) }}
        </h4>
        <span
          class="storage-usage__section-total"
          :data-test="section.totalTest"
        >
          {{ formatBytes(section.totalBytes) }}
        </span>
      </div>
      <ul class="storage-usage__list">
        <li
          v-for="entry in section.entries"
          :key="entry.id"
          class="storage-usage__row"
          :class="{ 'storage-usage__row--with-note': showsDefaultsOnlyNote(entry) }"
          :data-test="`storage-row-${entry.id}`"
        >
          <span class="storage-usage__label">{{ labelFor(entry.id) }}</span>
          <span class="storage-usage__size">{{ formatBytes(entry.bytes) }}</span>
          <button
            type="button"
            class="data-mgmt__btn storage-usage__clear"
            :class="{ 'data-mgmt__btn--danger': section.danger }"
            :disabled="clearableBytesOf(entry) <= 0 || Boolean(clearingId) || loading"
            :data-test="`storage-clear-${entry.id}`"
            @click="clearEntry(entry)"
          >
            <i
              class="ti"
              :class="clearingId === entry.id ? 'ti-loader-2 general-settings__spin' : 'ti-trash'"
              aria-hidden="true"
            />
            {{ t('settings.general.storageClearAction') }}
          </button>
          <p
            v-if="showsDefaultsOnlyNote(entry)"
            class="storage-usage__defaults-note"
            :data-test="`storage-defaults-note-${entry.id}`"
          >
            {{ t('settings.general.storageDefaultsOnlyNote') }}
          </p>
        </li>
      </ul>

      <button
        v-if="section.showClearAllCaches"
        type="button"
        class="data-mgmt__btn data-mgmt__btn--primary storage-usage__clear-all"
        data-test="storage-clear-all-caches"
        :disabled="cacheTotalBytes <= 0 || Boolean(clearingId) || loading"
        @click="clearAllCaches"
      >
        <i
          class="ti"
          :class="clearingId === 'all-caches' ? 'ti-loader-2 general-settings__spin' : 'ti-broom'"
          aria-hidden="true"
        />
        {{ t('settings.general.storageClearAllCachesAction') }}
      </button>
    </section>

    <p
      v-if="errorKey"
      class="data-mgmt__status data-mgmt__status--error"
      data-test="storage-error"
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

.data-mgmt__btn--danger {
  border: 1px solid color-mix(in srgb, rgb(var(--v-theme-error)) 28%, transparent);
  background: color-mix(in srgb, rgb(var(--v-theme-error)) 12%, transparent);
  color: rgb(var(--v-theme-error));

  &:hover:not(:disabled) {
    background: color-mix(in srgb, rgb(var(--v-theme-error)) 22%, transparent);
  }
}

.data-mgmt__status {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0.75rem 0 0;
  font-size: 0.875rem;
  font-weight: 500;

  .ti {
    font-size: 18px;
    line-height: 1;
  }
}

.data-mgmt__status--error {
  color: rgb(var(--v-theme-error));
}

.storage-usage__intro {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1rem;
}

.storage-usage__hint {
  margin: 0;
  flex: 1;
  min-width: 0;
}

.storage-usage__grand-total {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.15rem;
  margin: 0;
  flex-shrink: 0;
  text-align: right;
}

.storage-usage__grand-total-label {
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  color: var(--ds-color-on-surface-variant);
  opacity: 0.85;
}

.storage-usage__grand-total-value {
  font-size: 1.15rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--ds-color-primary);
}

.storage-usage__section {
  margin-bottom: 1.25rem;
}

.storage-usage__section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.5rem;
}

.storage-usage__section-title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--ds-color-on-surface);
}

.storage-usage__section-total {
  font-size: 0.95rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--ds-color-on-surface-variant);
  min-width: 4.5rem;
  text-align: right;
}

.storage-usage__list {
  list-style: none;
  margin: 0;
  padding: 0 0 0 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.storage-usage__row {
  display: grid;
  grid-template-columns: 1fr auto auto;
  grid-template-areas: 'label size clear';
  gap: 0.35rem 0.75rem;
  align-items: center;
  padding: 0.35rem 0;
  border-bottom: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 8%, transparent);
}

.storage-usage__row--with-note {
  grid-template-areas:
    'label size clear'
    'note note note';
}

.storage-usage__label {
  grid-area: label;
  font-size: 0.9rem;
  color: var(--ds-color-on-surface);
}

.storage-usage__size {
  grid-area: size;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  font-size: 0.9rem;
  color: var(--ds-color-on-surface-variant);
  min-width: 4.5rem;
  text-align: right;
}

.storage-usage__clear {
  grid-area: clear;
  padding: 0.35rem 0.9rem;
  font-size: 13px;
}

.storage-usage__defaults-note {
  grid-area: note;
  margin: 0;
  font-size: 0.78rem;
  line-height: 1.35;
  color: var(--ds-color-on-surface-variant);
}

.storage-usage__clear-all {
  margin-top: 0.75rem;
  margin-left: 1.25rem;
}

:deep(.general-settings__spin) {
  animation: storage-spin 0.8s linear infinite;
}

@keyframes storage-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 640px) {
  .storage-usage__intro {
    flex-direction: column;
    align-items: stretch;
  }

  .storage-usage__grand-total {
    align-items: flex-start;
    text-align: left;
  }

  .storage-usage__row {
    grid-template-columns: 1fr auto;
    grid-template-areas:
      'label size'
      'clear clear';
  }

  .storage-usage__row--with-note {
    grid-template-areas:
      'label size'
      'clear clear'
      'note note';
  }

  .storage-usage__clear {
    justify-self: start;
  }
}
</style>

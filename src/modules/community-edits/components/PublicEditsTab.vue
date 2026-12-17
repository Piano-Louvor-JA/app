<script setup lang="ts">
// RF-8: "Correções em avaliação" — lista pública, SOMENTE LEITURA. Nunca aplica edit de terceiro
// ao catálogo local (só `approved` vale para todos — v1.0 §3).
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { getPublicEdit, listPublicEdits } from '../services/edits-api'
import type { PublicEditDetail, PublicEditItem } from '../services/edits-types'

import LyricEditDiff from './LyricEditDiff.vue'

const props = defineProps<{ resolveName?: (musicId: number) => string | undefined }>()
const { t } = useI18n()

const items = ref<PublicEditItem[]>([])
const cursor = ref<string | null>(null)
const loading = ref(false)
const error = ref(false)
const detail = ref<PublicEditDetail | null>(null)

const nameOf = (id: number): string =>
  props.resolveName?.(id) ?? t('media.editor.catalog.mine.unknownMusic', { id })

const ageDays = (iso: number | string): number => {
  const ms = Date.now() - new Date(iso).getTime()
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 86_400_000)) : 0
}

async function load(more = false): Promise<void> {
  if (loading.value) return
  loading.value = true
  try {
    const page = await listPublicEdits({ ...(more && cursor.value ? { cursor: cursor.value } : {}), limit: 20 })
    error.value = Boolean(page.error)
    items.value = more ? [...items.value, ...page.edits] : page.edits
    cursor.value = page.nextCursor
  } finally {
    loading.value = false
  }
}

async function openDiff(id: number): Promise<void> {
  detail.value = await getPublicEdit(id)
}

const hasMore = computed(() => cursor.value != null)
onMounted(() => load())
</script>

<template>
  <section class="public-edits" data-testid="public-edits-tab">
    <h2 class="public-edits__title">{{ t('media.editor.catalog.tab.title') }}</h2>
    <p class="public-edits__note" data-testid="public-readonly-note">
      <i class="ti ti-eye" aria-hidden="true" />
      {{ t('media.editor.catalog.tab.readOnlyNote') }}
    </p>

    <p v-if="error" class="public-edits__error" data-testid="public-error" role="alert">
      {{ t('media.editor.catalog.tab.error') }}
    </p>
    <p v-else-if="!loading && items.length === 0" class="public-edits__empty" data-testid="public-empty">
      {{ t('media.editor.catalog.tab.empty') }}
    </p>

    <ul class="public-edits__list">
      <li v-for="e in items" :key="e.id" class="public-edits__item" :data-testid="`public-edit-${e.id}`">
        <span class="public-edits__music">{{ nameOf(e.musicId) }}</span>
        <span class="public-edits__meta">
          {{ t('media.editor.catalog.tab.by', { name: e.displayName }) }} ·
          {{ t('media.editor.catalog.tab.changed', { n: e.changedStanzas }) }} ·
          {{ t('media.editor.catalog.tab.ageDays', { n: ageDays(e.createdAt) }) }}
        </span>
        <span v-if="e.stale" class="public-edits__stale" :data-testid="`public-edit-${e.id}-stale`">
          <i class="ti ti-alert-triangle" aria-hidden="true" />
          {{ t('media.editor.catalog.state.stale') }}
        </span>
        <button
          type="button"
          class="public-edits__btn"
          :data-testid="`public-edit-${e.id}-diff`"
          @click="openDiff(e.id)"
        >
          {{ t('media.editor.catalog.tab.seeDiff') }}
        </button>
      </li>
    </ul>

    <button
      v-if="hasMore"
      type="button"
      class="public-edits__btn"
      data-testid="public-more"
      :disabled="loading"
      @click="load(true)"
    >
      {{ t('media.editor.catalog.tab.loadMore') }}
    </button>

    <Teleport to="body">
      <div
        v-if="detail"
        class="public-edits__modal"
        role="dialog"
        aria-modal="true"
        data-testid="public-diff-dialog"
        :aria-label="t('media.editor.catalog.diff.title')"
        @keydown.esc="detail = null"
      >
        <div class="public-edits__backdrop" aria-hidden="true" @click="detail = null" />
        <div class="public-edits__panel">
          <LyricEditDiff :official="detail.official" :proposed="detail.proposed" />
          <button type="button" class="public-edits__btn" data-testid="public-diff-close" @click="detail = null">
            {{ t('media.editor.catalog.diff.close') }}
          </button>
        </div>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.public-edits { display: grid; gap: 0.6rem; }
.public-edits__title { margin: 0; font-size: 1.1rem; }
.public-edits__note { margin: 0; opacity: 0.75; font-size: 0.85rem; display: flex; gap: 0.4rem; }
.public-edits__error { color: var(--danger, #e5484d); margin: 0; }
.public-edits__empty { opacity: 0.7; margin: 0; }
.public-edits__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.5rem; }
.public-edits__item { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3rem 0.75rem; padding: 0.55rem 0.7rem; border-radius: 8px; border: 1px solid var(--ds-border, rgba(255,255,255,.12)); }
.public-edits__music { font-weight: 600; }
.public-edits__meta { opacity: 0.75; font-size: 0.85rem; }
.public-edits__stale { color: var(--warning, #f5a524); font-size: 0.8rem; display: inline-flex; gap: 0.25rem; }
.public-edits__btn { margin-left: auto; padding: 0.3rem 0.7rem; border-radius: 6px; border: 1px solid var(--ds-border, rgba(255,255,255,.25)); background: transparent; color: inherit; font: inherit; cursor: pointer; }
.public-edits__modal { position: fixed; inset: 0; z-index: 90; display: flex; align-items: center; justify-content: center; }
.public-edits__backdrop { position: absolute; inset: 0; background: rgba(0,0,0,.6); }
.public-edits__panel { position: relative; width: min(820px, 94vw); max-height: 88vh; overflow: auto; display: grid; gap: 0.75rem; padding: 1.1rem 1.25rem; border-radius: 12px; background: var(--ds-surface, #1b1b22); color: inherit; border: 1px solid var(--ds-border, rgba(255,255,255,.18)); }
</style>

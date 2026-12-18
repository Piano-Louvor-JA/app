<script setup lang="ts">
/**
 * F5 F5-2 — Painel do GM (UMA entrada; abas Reports | Correções).
 * A aba Correções só existe se a fatia do Editor injetar o slot `corrections`
 * (sem aba vazia). Autorização real = 403 do servidor; aqui só estado/UX.
 */
import { computed, nextTick, onMounted, ref, useSlots } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { GlassCard } from '@design-system/index'

import { cocKey } from '../services/coc-key'
import {
  COC_ITEMS,
  GRAVE_CATEGORIES,
  LIGHT_CATEGORIES,
  ModerationApiError,
  decideCase,
  fetchCaseDetail,
  fetchMine,
  fetchQueue,
  type CaseDetail,
  type MyOpinion,
  type QueueItem,
  type ReportCategory,
  type TargetType,
} from '../services/moderation-api'

const { t } = useI18n()
const router = useRouter()
const slots = useSlots()

type Tab = 'reports' | 'mine' | 'corrections'
const tab = ref<Tab>('reports')
const hasCorrections = computed(() => !!slots.corrections)

// ───────── fila ─────────
const items = ref<QueueItem[]>([])
const count = ref(0)
const oldestAge = ref(0)
const nextCursor = ref<string | null>(null)
const loading = ref(true)
const loadError = ref(false)
const denied = ref(false)
const filterType = ref<TargetType | ''>('')
const filterCategory = ref<ReportCategory | ''>('')
const selectedIdx = ref(0)
const allCategories: ReportCategory[] = [...LIGHT_CATEGORIES, ...GRAVE_CATEGORIES]

function query(cursor?: string) {
  return {
    ...(filterType.value ? { type: filterType.value } : {}),
    ...(filterCategory.value ? { category: filterCategory.value } : {}),
    ...(cursor ? { cursor } : {}),
  }
}

async function loadQueue(append = false): Promise<void> {
  loading.value = true
  loadError.value = false
  denied.value = false
  try {
    const page = await fetchQueue(query(append ? (nextCursor.value ?? undefined) : undefined))
    items.value = append ? [...items.value, ...page.items] : page.items
    count.value = page.count
    oldestAge.value = page.oldest_age_days
    nextCursor.value = page.next_cursor
    if (!append) selectedIdx.value = 0
  } catch (e) {
    if (e instanceof ModerationApiError && e.status === 403) denied.value = true
    else loadError.value = true
    if (!append) items.value = []
  } finally {
    loading.value = false
  }
}

function onFilter(): void {
  void loadQueue()
}

// ───────── teclado (↑/↓/Enter) ─────────
function onListKey(e: KeyboardEvent): void {
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    selectedIdx.value = Math.min(items.value.length - 1, selectedIdx.value + 1)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    selectedIdx.value = Math.max(0, selectedIdx.value - 1)
  } else if (e.key === 'Enter') {
    e.preventDefault()
    const it = items.value[selectedIdx.value]
    if (it) void openCase(it.id)
  }
}

// ───────── detalhe ─────────
const detail = ref<CaseDetail | null>(null)
const detailLoading = ref(false)
const conflict = ref(false)
const detailError = ref(false)
const decision = ref<'mantido' | 'removido' | ''>('')
const note = ref('')
const cocItem = ref<string>('1.6')
const decideError = ref<string | null>(null)
const result = ref<string | null>(null)
const submitting = ref(false)

const MIN_NOTE = 20
const canSubmit = computed(
  () => decision.value !== '' && note.value.trim().length >= MIN_NOTE && !submitting.value,
)

async function openCase(id: number): Promise<void> {
  detail.value = null
  conflict.value = false
  detailError.value = false
  decideError.value = null
  result.value = null
  decision.value = ''
  note.value = ''
  detailLoading.value = true
  const idx = items.value.findIndex((i) => i.id === id)
  if (idx >= 0) selectedIdx.value = idx
  try {
    const d = await fetchCaseDetail(id)
    detail.value = d
    cocItem.value = d.suggested_coc_item
  } catch (e) {
    if (e instanceof ModerationApiError && e.status === 403 && e.code === 'conflict-of-interest') conflict.value = true
    else detailError.value = true
  } finally {
    detailLoading.value = false
  }
}

async function submit(): Promise<void> {
  if (!detail.value || !canSubmit.value || decision.value === '') return
  submitting.value = true
  decideError.value = null
  result.value = null
  try {
    const r = await decideCase(detail.value.id, {
      decision: decision.value,
      note: note.value.trim(),
      cocItem: cocItem.value,
    })
    result.value = r.status
    await loadQueue()
  } catch (e) {
    decideError.value = e instanceof ModerationApiError ? e.code : 'network'
  } finally {
    submitting.value = false
  }
}

// ───────── Meus pareceres ─────────
const mine = ref<MyOpinion[]>([])
const mineError = ref(false)
async function loadMine(): Promise<void> {
  mineError.value = false
  try {
    mine.value = (await fetchMine()).items
  } catch {
    mineError.value = true
    mine.value = []
  }
}
function setTab(next: Tab): void {
  tab.value = next
  if (next === 'mine') void loadMine()
}

// Padrão WAI-ARIA tablist: ←/→ circulam, Home/End vão às pontas, foco acompanha.
const tabOrder = computed<Tab[]>(() => (hasCorrections.value ? ['reports', 'corrections', 'mine'] : ['reports', 'mine']))
function onTabKey(e: KeyboardEvent): void {
  const order = tabOrder.value
  const i = order.indexOf(tab.value)
  let next: Tab | null = null
  if (e.key === 'ArrowRight') next = order[(i + 1) % order.length] ?? null
  else if (e.key === 'ArrowLeft') next = order[(i - 1 + order.length) % order.length] ?? null
  else if (e.key === 'Home') next = order[0] ?? null
  else if (e.key === 'End') next = order[order.length - 1] ?? null
  if (!next) return
  e.preventDefault()
  setTab(next)
  void nextTick(() => document.querySelector<HTMLElement>(`[data-testid="gm-tab-${next}"]`)?.focus())
}

const ERROR_KEYS = new Set(['conflict-of-interest', 'already-opined', 'already-decided', 'note-too-short', 'invalid-coc-item', 'invalid-decision', 'forbidden', 'network'])
const decideErrorKey = computed(() =>
  decideError.value === null
    ? ''
    : ERROR_KEYS.has(decideError.value)
      ? `moderation.error.${decideError.value}`
      : 'moderation.error.generic',
)

onMounted(() => void loadQueue())
</script>

<template>
  <section class="gm-panel" data-testid="gm-panel">
    <header class="gm-panel__header">
      <button type="button" class="gm-panel__back" :aria-label="t('community.back')" @click="router.back()">
        <i class="ti ti-arrow-left" aria-hidden="true" />
      </button>
      <div>
        <h1 class="gm-panel__title">{{ t('moderation.gm.title') }}</h1>
        <p class="gm-panel__subtitle">{{ t('moderation.gm.subtitle') }}</p>
      </div>
    </header>

    <nav class="gm-panel__tabs" role="tablist" :aria-label="t('moderation.gm.title')">
      <button type="button" role="tab" data-testid="gm-tab-reports" :aria-selected="tab === 'reports'" :tabindex="tab === 'reports' ? 0 : -1" class="gm-panel__tab" @click="setTab('reports')" @keydown="onTabKey">
        {{ t('moderation.gm.tabReports') }}
      </button>
      <button v-if="hasCorrections" type="button" role="tab" data-testid="gm-tab-corrections" :aria-selected="tab === 'corrections'" :tabindex="tab === 'corrections' ? 0 : -1" class="gm-panel__tab" @click="setTab('corrections')" @keydown="onTabKey">
        {{ t('moderation.gm.tabCorrections') }}
      </button>
      <button type="button" role="tab" data-testid="gm-tab-mine" :aria-selected="tab === 'mine'" :tabindex="tab === 'mine' ? 0 : -1" class="gm-panel__tab" @click="setTab('mine')" @keydown="onTabKey">
        {{ t('moderation.gm.tabMine') }}
      </button>
    </nav>

    <!-- Correções (fatia B do Editor injeta aqui) -->
    <div v-if="tab === 'corrections' && hasCorrections"><slot name="corrections" /></div>

    <!-- Meus pareceres -->
    <GlassCard v-else-if="tab === 'mine'" class="gm-panel__card">
      <p v-if="mineError" data-testid="gm-mine-error" class="gm-panel__error">{{ t('moderation.gm.loadError') }}</p>
      <p v-else-if="mine.length === 0" data-testid="gm-mine-empty" class="gm-panel__muted">{{ t('moderation.gm.mineEmpty') }}</p>
      <ul v-else class="gm-panel__list">
        <li v-for="o in mine" :key="o.case_id" :data-testid="`gm-mine-${o.case_id}`" class="gm-panel__row">
          <span>#{{ o.case_id }} · {{ t(`moderation.target.${o.target_type}`) }}</span>
          <span>{{ t(`moderation.gm.decision.${o.my_decision}`) }}</span>
          <span>{{ t(`moderation.gm.status.${o.final_status}`) }}</span>
          <span v-if="o.diverged" class="gm-panel__badge">{{ t('moderation.gm.diverged') }}</span>
        </li>
      </ul>
    </GlassCard>

    <!-- Reports -->
    <div v-else class="gm-panel__grid">
      <GlassCard class="gm-panel__card">
        <div class="gm-panel__filters">
          <label>
            <span class="gm-panel__sr">{{ t('moderation.gm.filterType') }}</span>
            <select v-model="filterType" data-testid="gm-filter-type" @change="onFilter">
              <option value="">{{ t('moderation.gm.allTypes') }}</option>
              <option v-for="ty in ['collection', 'music', 'edit']" :key="ty" :value="ty">{{ t(`moderation.target.${ty}`) }}</option>
            </select>
          </label>
          <label>
            <span class="gm-panel__sr">{{ t('moderation.gm.filterCategory') }}</span>
            <select v-model="filterCategory" data-testid="gm-filter-category" @change="onFilter">
              <option value="">{{ t('moderation.gm.allCategories') }}</option>
              <option v-for="c in allCategories" :key="c" :value="c">{{ t(`moderation.category.${c}`) }}</option>
            </select>
          </label>
        </div>

        <p data-testid="gm-count" aria-live="polite" class="gm-panel__muted">
          {{ t('moderation.gm.count', { count }) }}
          <span v-if="count > 0" data-testid="gm-oldest">· {{ t('moderation.gm.oldest', { days: oldestAge }) }}</span>
        </p>

        <p v-if="denied" data-testid="gm-denied" class="gm-panel__error" role="alert">{{ t('moderation.gm.denied') }}</p>
        <div v-else-if="loadError" class="gm-panel__error" role="alert" data-testid="gm-error">
          {{ t('moderation.gm.loadError') }}
          <button type="button" data-testid="gm-retry" @click="loadQueue()">{{ t('community.retry') }}</button>
        </div>
        <p v-else-if="!loading && items.length === 0" data-testid="gm-empty" class="gm-panel__muted">{{ t('moderation.gm.empty') }}</p>

        <ul
          v-if="!denied && !loadError && items.length > 0"
          data-testid="gm-list"
          class="gm-panel__list"
          role="listbox"
          tabindex="0"
          :aria-label="t('moderation.gm.queue')"
          :aria-activedescendant="items[selectedIdx] ? `gm-opt-${items[selectedIdx].id}` : undefined"
          @keydown="onListKey"
        >
          <li
            v-for="(it, i) in items"
            :key="it.id"
            :id="`gm-opt-${it.id}`"
            :data-testid="`gm-case-${it.id}`"
            role="option"
            :aria-selected="i === selectedIdx"
            class="gm-panel__row"
            :class="{ 'gm-panel__row--sel': i === selectedIdx }"
            @click="openCase(it.id)"
          >
            <span class="gm-panel__prio" :class="`gm-panel__prio--${it.priority}`">
              <i :class="it.priority === 'grave' ? 'ti ti-alert-triangle' : it.priority === 'tres' ? 'ti ti-flag-3' : 'ti ti-flag'" aria-hidden="true" />
              {{ t(`moderation.gm.priority.${it.priority}`) }}
            </span>
            <span>{{ t(`moderation.target.${it.target_type}`) }} #{{ it.target_id }}</span>
            <span>{{ t(`moderation.gm.status.${it.status}`) }}</span>
            <span v-if="it.overdue" class="gm-panel__overdue">{{ t('moderation.gm.overdue') }}</span>
          </li>
        </ul>
        <button v-if="nextCursor" type="button" data-testid="gm-more" @click="loadQueue(true)">{{ t('moderation.gm.more') }}</button>
      </GlassCard>

      <GlassCard class="gm-panel__card" data-testid="gm-detail">
        <p v-if="detailLoading" class="gm-panel__muted">{{ t('community.loading') }}</p>
        <p v-else-if="conflict" data-testid="gm-conflict" class="gm-panel__error" role="alert">{{ t('moderation.error.conflict-of-interest') }}</p>
        <p v-else-if="detailError" data-testid="gm-detail-error" class="gm-panel__error" role="alert">{{ t('moderation.gm.loadError') }}</p>
        <p v-else-if="!detail" class="gm-panel__muted">{{ t('moderation.gm.pick') }}</p>
        <template v-else>
          <h2>{{ (detail.target.preview as Record<string, unknown> | null)?.name ?? `${t(`moderation.target.${detail.target.type}`)} #${detail.target.id}` }}</h2>
          <p v-if="(detail.target.preview as Record<string, unknown> | null)?.description" class="gm-panel__muted">{{ (detail.target.preview as Record<string, unknown>).description }}</p>

          <h3>{{ t('moderation.gm.reports') }}</h3>
          <ul class="gm-panel__list">
            <li v-for="(r, i) in detail.reports" :key="i" class="gm-panel__row">
              <span>{{ t(`moderation.category.${r.category}`) }}</span>
              <span>{{ r.reason }}</span>
              <span :data-testid="`gm-reporter-${i}`">{{ t('moderation.gm.reporter', { id: r.reporter_id }) }}</span>
            </li>
          </ul>

          <p data-testid="gm-author-history" class="gm-panel__muted">
            {{ t('moderation.gm.authorHistory', { strikes: detail.author_history.strikes, removed: detail.author_history.removed_items }) }}
          </p>

          <form class="gm-panel__form" @submit.prevent="submit">
            <fieldset>
              <legend>{{ t('moderation.gm.decision.label') }}</legend>
              <label><input v-model="decision" type="radio" value="mantido" data-testid="gm-decision-mantido" /> {{ t('moderation.gm.decision.mantido') }}</label>
              <label><input v-model="decision" type="radio" value="removido" data-testid="gm-decision-removido" /> {{ t('moderation.gm.decision.removido') }}</label>
            </fieldset>
            <label>
              {{ t('moderation.gm.cocItem') }}
              <select v-model="cocItem" data-testid="gm-coc-item">
                <option v-for="c in COC_ITEMS" :key="c" :value="c">{{ t(`moderation.coc.${cocKey(c)}`) }}</option>
              </select>
            </label>
            <label>
              {{ t('moderation.gm.note') }}
              <textarea v-model="note" data-testid="gm-note" rows="4" maxlength="2000" />
            </label>
            <p v-if="note.length > 0 && note.trim().length < MIN_NOTE" class="gm-panel__muted">{{ t('moderation.gm.noteMin', { min: MIN_NOTE }) }}</p>
            <button type="submit" data-testid="gm-decide-submit" :disabled="!canSubmit">{{ t('moderation.gm.submit') }}</button>
            <p v-if="decideErrorKey" data-testid="gm-decide-error" class="gm-panel__error" role="alert">{{ t(decideErrorKey) }}</p>
            <p v-if="result" data-testid="gm-result" class="gm-panel__ok" role="status">{{ t(`moderation.gm.result.${result}`) }}</p>
          </form>
        </template>
      </GlassCard>
    </div>
  </section>
</template>

<style scoped>
/* alvos de clique >= 40px (UX: controles PARECEM controles) */
.gm-panel button, .gm-panel select { min-height: 40px; }
.gm-panel button { padding-inline: 0.9rem; cursor: pointer; }
.gm-panel select { padding-inline: 0.5rem; }
.gm-panel { display: flex; flex-direction: column; gap: 1rem; padding: 1.25rem; }
.gm-panel__header { display: flex; align-items: center; gap: 0.75rem; }
.gm-panel__title { margin: 0; font-size: 1.25rem; }
.gm-panel__subtitle, .gm-panel__muted { margin: 0; opacity: 0.7; font-size: 0.85rem; }
.gm-panel__back { background: transparent; border: 0; color: inherit; cursor: pointer; font-size: 1.25rem; }
.gm-panel__tabs { display: flex; gap: 0.5rem; }
.gm-panel__tab { padding: 0.4rem 0.9rem; border-radius: 999px; border: 1px solid currentColor; background: transparent; color: inherit; cursor: pointer; }
.gm-panel__tab[aria-selected='true'] { background: var(--ds-color-primary, #2196f3); color: #fff; border-color: transparent; }
.gm-panel__grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 1rem; }
@media (max-width: 960px) { .gm-panel__grid { grid-template-columns: minmax(0, 1fr); } }
.gm-panel__card { padding: 1rem; display: flex; flex-direction: column; gap: 0.6rem; }
.gm-panel__filters { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.gm-panel__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.35rem; }
.gm-panel__list:focus-visible { outline: 2px solid var(--ds-color-primary, #2196f3); outline-offset: 2px; }
.gm-panel__row { display: flex; gap: 0.75rem; flex-wrap: wrap; align-items: center; padding: 0.5rem 0.65rem; border-radius: 8px; cursor: pointer; border: 1px solid transparent; }
.gm-panel__row--sel { border-color: var(--ds-color-primary, #2196f3); }
.gm-panel__prio { font-weight: 600; display: inline-flex; gap: 0.3rem; align-items: center; }
.gm-panel__prio--grave { color: #ff8a80; }
.gm-panel__overdue { font-weight: 700; color: #ffb74d; }
.gm-panel__badge { padding: 0.1rem 0.5rem; border-radius: 999px; background: rgba(255, 183, 77, 0.2); }
.gm-panel__form { display: flex; flex-direction: column; gap: 0.6rem; }
.gm-panel__form textarea, .gm-panel__form select { width: 100%; }
.gm-panel__error { color: #ff8a80; margin: 0; }
.gm-panel__ok { color: #81c784; margin: 0; }
.gm-panel__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
</style>

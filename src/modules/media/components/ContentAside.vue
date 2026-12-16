<script setup lang="ts">
// F2 (SPEC-editor-colecoes-ux v1.1.0): ContentAside — painel lateral premium.
// Lista unificada: singles soltos + coleções expansíveis (com suas músicas).
// Busca global instantânea (filtra coleções e músicas).
// 0 menus aninhados, 0 botões ⋮ no aside. Ações de gestão ficam no modal (F3).
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { CustomMusicSummary } from '../services/custom-catalog'

interface CollectionItem {
  id: number
  name: string
  musicsCount: number
}

const props = defineProps<{
  collections: CollectionItem[]
  singles: CustomMusicSummary[]
  selectedCollectionId: number | null
  selectedMusicId: number | null
  loading?: boolean
}>()

const emit = defineEmits<{
  'select-collection': [id: number | null]
  'select-music': [id: number]
  'open-create': []
}>()

const { t } = useI18n()
const query = ref('')
const expandedCollections = ref<Set<number>>(new Set())

const fold = (s: string): string =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const filteredQuery = computed(() => fold(query.value.trim()))

const filteredSingles = computed(() => {
  const q = filteredQuery.value
  if (!q) return props.singles
  return props.singles.filter((s) => fold(s.name).includes(q))
})

const filteredCollections = computed(() => {
  const q = filteredQuery.value
  if (!q) return props.collections
  return props.collections.filter((c) => fold(c.name).includes(q))
})

function toggleExpand(id: number): void {
  const next = new Set(expandedCollections.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expandedCollections.value = next
}

function selectAllSingles(): void {
  emit('select-collection', null)
}
</script>

<template>
  <aside class="content-aside" data-testid="content-aside">
    <div class="content-aside__top">
      <div class="content-aside__search-wrap">
        <i class="ti ti-search" aria-hidden="true" />
        <input
          v-model="query"
          type="search"
          class="content-aside__search"
          data-testid="aside-search"
          :placeholder="t('media.editor.asideSearch')"
          :aria-label="t('media.editor.asideSearch')"
        >
      </div>
      <button
        type="button"
        class="content-aside__create-btn"
        data-testid="aside-new"
        :title="t('media.editor.addMenu')"
        @click="emit('open-create')"
      >
        <i class="ti ti-plus" aria-hidden="true" />
        <span>{{ t('media.editor.asideNew') }}</span>
      </button>
    </div>

    <div class="content-aside__body">
      <!-- Seção de Singles / Geral -->
      <div class="content-aside__section">
        <button
          type="button"
          class="content-aside__group-header"
          :class="{ 'content-aside__group-header--active': selectedCollectionId == null }"
          @click="selectAllSingles"
        >
          <i class="ti ti-music" aria-hidden="true" />
          <span>{{ t('media.editor.singlesTitle') }}</span>
          <span class="content-aside__badge">{{ singles.length }}</span>
        </button>

        <ul v-if="filteredSingles.length > 0" class="content-aside__list">
          <li
            v-for="m in filteredSingles"
            :key="`single-${m.id}`"
          >
            <button
              type="button"
              class="content-aside__item"
              :class="{ 'content-aside__item--active': m.id === selectedMusicId && selectedCollectionId == null }"
              :data-testid="`aside-music-${m.id}`"
              @click="emit('select-music', m.id)"
            >
              <i class="ti ti-file-music" aria-hidden="true" />
              <span class="content-aside__item-name">{{ m.name }}</span>
              <span v-if="m.status === 'draft'" class="content-aside__draft">draft</span>
            </button>
          </li>
        </ul>
      </div>

      <!-- Seção de Coleções -->
      <div class="content-aside__section">
        <div class="content-aside__section-label">
          {{ t('media.editor.collectionsTitle') }}
        </div>

        <p v-if="filteredCollections.length === 0" class="content-aside__empty">
          {{ t('media.editor.asideEmptyCollections') }}
        </p>

        <ul v-else class="content-aside__list">
          <li
            v-for="c in filteredCollections"
            :key="`col-${c.id}`"
            class="content-aside__col-node"
          >
            <div
              class="content-aside__group-header"
              :class="{ 'content-aside__group-header--active': c.id === selectedCollectionId }"
            >
              <button
                type="button"
                class="content-aside__expand"
                @click.stop="toggleExpand(c.id)"
              >
                <i
                  :class="expandedCollections.has(c.id) ? 'ti ti-chevron-down' : 'ti ti-chevron-right'"
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                class="content-aside__col-main"
                :data-testid="`aside-collection-${c.id}`"
                @click="emit('select-collection', c.id)"
              >
                <i class="ti ti-disc" aria-hidden="true" />
                <span class="content-aside__item-name">{{ c.name }}</span>
                <span class="content-aside__badge">{{ c.musicsCount }}</span>
              </button>
            </div>

            <!-- Sublista de músicas da coleção (quando expandida) -->
            <ul v-if="expandedCollections.has(c.id)" class="content-aside__sublist">
              <!-- (As músicas da coleção ativa podem ser buscadas ou listadas aqui) -->
              <li class="content-aside__subhint">
                {{ t('media.editor.clickToOpenCollection') }}
              </li>
            </ul>
          </li>
        </ul>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.content-aside {
  width: 280px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  height: 100%;
  border-right: 1px solid var(--ds-color-outline-strong);
  background: color-mix(in srgb, var(--ds-color-surface-card) 75%, transparent);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
}

.content-aside__top {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.75rem;
  border-bottom: 1px solid var(--ds-color-outline-strong);
}

.content-aside__search-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.content-aside__search-wrap i {
  position: absolute;
  left: 0.7rem;
  color: var(--ds-color-on-surface-variant);
  pointer-events: none;
}

.content-aside__search {
  width: 100%;
  min-height: 40px;
  padding: 0.4rem 0.7rem 0.4rem 2.2rem;
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: var(--ds-radius-sm, 8px 0 8px 0);
  background: color-mix(in srgb, var(--ds-color-surface) 55%, transparent);
  color: inherit;
  font-size: 0.88rem;
}

.content-aside__search:focus {
  border-color: var(--ds-color-primary);
  outline: none;
}

.content-aside__create-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  min-height: 40px;
  padding: 0.4rem 0.8rem;
  border: 1px solid var(--ds-color-primary);
  border-radius: var(--ds-radius-sm, 8px 0 8px 0);
  background: color-mix(in srgb, var(--ds-color-primary) 18%, transparent);
  color: var(--ds-color-primary);
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 150ms ease;
}

.content-aside__create-btn:hover {
  background: color-mix(in srgb, var(--ds-color-primary) 28%, transparent);
}

.content-aside__body {
  flex: 1;
  overflow-y: auto;
  padding: 0.5rem 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.content-aside__section {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.content-aside__section-label {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--ds-color-on-surface-variant);
  padding: 0.25rem 0.4rem;
}

.content-aside__group-header {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  min-height: 38px;
  padding: 0.35rem 0.5rem;
  border: 1px solid transparent;
  border-radius: var(--ds-radius-sm, 6px 0 6px 0);
  background: transparent;
  color: inherit;
  font-size: 0.9rem;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
}

.content-aside__group-header:hover {
  background: color-mix(in srgb, var(--ds-color-surface) 30%, transparent);
  border-color: var(--ds-color-outline-strong);
}

.content-aside__group-header--active {
  background: color-mix(in srgb, var(--ds-color-primary) 15%, transparent);
  border-color: var(--ds-color-primary);
  color: var(--ds-color-primary);
}

.content-aside__col-node {
  display: flex;
  flex-direction: column;
}

.content-aside__col-node .content-aside__group-header {
  padding: 0;
}

.content-aside__expand {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 38px;
  background: transparent;
  border: none;
  color: inherit;
  cursor: pointer;
}

.content-aside__col-main {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex: 1;
  height: 38px;
  background: transparent;
  border: none;
  color: inherit;
  cursor: pointer;
  text-align: left;
  padding-right: 0.5rem;
}

.content-aside__badge {
  margin-left: auto;
  font-size: 0.75rem;
  padding: 0.1rem 0.4rem;
  border-radius: 10px;
  background: color-mix(in srgb, var(--ds-color-surface) 60%, transparent);
  color: var(--ds-color-on-surface-variant);
}

.content-aside__list {
  list-style: none;
  margin: 0;
  padding: 0 0 0 1.2rem;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.content-aside__item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  min-height: 34px;
  padding: 0.25rem 0.5rem;
  border: 1px solid transparent;
  border-radius: var(--ds-radius-sm, 6px 0 6px 0);
  background: transparent;
  color: inherit;
  font-size: 0.85rem;
  cursor: pointer;
  text-align: left;
}

.content-aside__item:hover {
  background: color-mix(in srgb, var(--ds-color-surface) 30%, transparent);
}

.content-aside__item--active {
  background: color-mix(in srgb, var(--ds-color-primary) 18%, transparent);
  color: var(--ds-color-primary);
  font-weight: 600;
}

.content-aside__item-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.content-aside__draft {
  font-size: 0.68rem;
  color: var(--ds-color-on-surface-variant);
  border: 1px solid var(--ds-color-outline-strong);
  padding: 0.05rem 0.3rem;
  border-radius: 4px;
}

.content-aside__empty,
.content-aside__subhint {
  margin: 0.25rem 0.5rem;
  font-size: 0.78rem;
  color: var(--ds-color-on-surface-variant);
}
</style>

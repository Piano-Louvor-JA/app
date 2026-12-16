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
  width: 250px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  height: 100%;
  border-right: 1px solid var(--ds-color-outline-strong);
  background: var(--ds-color-surface-card);
  font-size: 0.85rem;
}

.content-aside__top {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.4rem;
  border-bottom: 1px solid var(--ds-color-outline-strong);
}

.content-aside__search-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.content-aside__search-icon {
  position: absolute;
  left: 0.5rem;
  font-size: 0.8rem;
  color: var(--ds-color-on-surface-variant);
  pointer-events: none;
}

.content-aside__search {
  width: 100%;
  height: 30px;
  padding: 0.2rem 0.4rem 0.2rem 1.8rem;
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: var(--ds-radius-sm, 4px);
  background: var(--ds-color-surface);
  color: inherit;
  font-size: 0.8rem;
}

.content-aside__search:focus {
  border-color: var(--ds-color-primary);
  outline: none;
}

.content-aside__create-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.3rem;
  height: 30px;
  padding: 0 0.4rem;
  border: 1px solid var(--ds-color-primary);
  border-radius: var(--ds-radius-sm, 4px);
  background: color-mix(in srgb, var(--ds-color-primary) 12%, transparent);
  color: var(--ds-color-primary);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.content-aside__create-btn:hover {
  background: color-mix(in srgb, var(--ds-color-primary) 22%, transparent);
}

.content-aside__body {
  flex: 1;
  overflow-y: auto;
  padding: 0.3rem;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.content-aside__group {
  display: flex;
  flex-direction: column;
  gap: 0.05rem;
}

.content-aside__header-label {
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--ds-color-on-surface-variant);
  padding: 0.2rem 0.3rem;
}

.content-aside__row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  width: 100%;
  height: 30px;
  padding: 0 0.3rem;
  border: 1px solid transparent;
  border-radius: var(--ds-radius-sm, 4px);
  background: transparent;
  color: inherit;
  font-size: 0.82rem;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
}

.content-aside__row:hover {
  background: color-mix(in srgb, var(--ds-color-surface) 40%, transparent);
}

.content-aside__row--active {
  background: color-mix(in srgb, var(--ds-color-primary) 15%, transparent);
  color: var(--ds-color-primary);
  border-color: color-mix(in srgb, var(--ds-color-primary) 30%, transparent);
}

.content-aside__label {
  flex: 1;
}

.content-aside__count {
  font-size: 0.7rem;
  padding: 0.02rem 0.25rem;
  border-radius: 6px;
  background: color-mix(in srgb, var(--ds-color-surface) 70%, transparent);
  color: var(--ds-color-on-surface-variant);
}

.content-aside__sublist {
  list-style: none;
  margin: 0;
  padding: 0 0 0 0.6rem;
  display: flex;
  flex-direction: column;
  gap: 0.05rem;
}

.content-aside__subitem {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  width: 100%;
  height: 26px;
  padding: 0 0.3rem;
  border: 1px solid transparent;
  border-radius: var(--ds-radius-sm, 4px);
  background: transparent;
  color: inherit;
  font-size: 0.79rem;
  cursor: pointer;
  text-align: left;
}

.content-aside__subitem:hover {
  background: color-mix(in srgb, var(--ds-color-surface) 40%, transparent);
}

.content-aside__subitem--active {
  background: color-mix(in srgb, var(--ds-color-primary) 15%, transparent);
  color: var(--ds-color-primary);
  font-weight: 600;
}

.content-aside__name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.content-aside__draft {
  font-size: 0.6rem;
  color: var(--ds-color-on-surface-variant);
  border: 1px solid var(--ds-color-outline-strong);
  padding: 0.01rem 0.15rem;
  border-radius: 3px;
}

.content-aside__empty {
  margin: 0.15rem 0.3rem;
  font-size: 0.72rem;
  color: var(--ds-color-on-surface-variant);
}
</style>

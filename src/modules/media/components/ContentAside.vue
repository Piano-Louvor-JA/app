<script setup lang="ts">
// F2 (SPEC-editor-colecoes-ux v1.2.0): lateral = UMA busca + lista unificada
// (singles soltos + coleções expansíveis com as músicas reais). Sem criação,
// sem popovers de gestão: isso mora no modal aberto fora da lateral.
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
  /** Músicas reais por coleção (id da coleção → músicas). */
  collectionMusics?: Record<number, CustomMusicSummary[]>
  selectedCollectionId: number | null
  selectedMusicId: number | null
  loading?: boolean
}>()

const emit = defineEmits<{
  'select-collection': [id: number | null]
  'select-music': [id: number]
}>()

const { t } = useI18n()
const query = ref('')
const expanded = ref<Set<number>>(new Set())

const fold = (s: string): string =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const q = computed(() => fold(query.value.trim()))
const searching = computed(() => q.value.length > 0)

const musicsOf = (id: number): CustomMusicSummary[] => props.collectionMusics?.[id] ?? []

const visibleSingles = computed(() =>
  searching.value ? props.singles.filter((s) => fold(s.name).includes(q.value)) : props.singles,
)

/** Busca: coleção aparece se o NOME casa (mostra tudo) ou se alguma música casa
 * (mostra só as que casam) — o contexto da coleção é preservado. */
const visibleCollections = computed(() =>
  props.collections
    .map((c) => {
      const all = musicsOf(c.id)
      if (!searching.value) return { c, musics: all, open: expanded.value.has(c.id) }
      const nameHit = fold(c.name).includes(q.value)
      const hits = all.filter((m) => fold(m.name).includes(q.value))
      if (!nameHit && hits.length === 0) return null
      return { c, musics: nameHit ? all : hits, open: true }
    })
    .filter((x): x is { c: CollectionItem; musics: CustomMusicSummary[]; open: boolean } => x !== null),
)

const noResults = computed(
  () => searching.value && visibleSingles.value.length === 0 && visibleCollections.value.length === 0,
)
const libraryEmpty = computed(
  () => !searching.value && props.singles.length === 0 && props.collections.length === 0,
)

function onCollectionClick(id: number): void {
  const next = new Set(expanded.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expanded.value = next
  emit('select-collection', id)
}
</script>

<template>
  <aside class="content-aside" data-testid="content-aside">
    <div class="content-aside__top">
      <div class="content-aside__search-wrap">
        <i class="ti ti-search content-aside__search-icon" aria-hidden="true" />
        <input
          v-model="query"
          type="search"
          class="content-aside__search"
          data-testid="aside-search"
          :placeholder="t('media.editor.asideSearch')"
          :aria-label="t('media.editor.asideSearch')"
        >
      </div>
    </div>

    <div class="content-aside__body">
      <p v-if="libraryEmpty" class="content-aside__empty" data-testid="aside-empty">
        {{ t('media.editor.asideEmptyLibrary') }}
      </p>
      <p v-else-if="noResults" class="content-aside__empty" data-testid="aside-no-results">
        {{ t('media.editor.asideNoResults') }}
      </p>

      <p v-if="visibleSingles.length > 0" class="content-aside__title" data-testid="aside-title-singles">
        {{ t('media.editor.singlesTitle') }}
      </p>
      <ul v-if="visibleSingles.length > 0" class="content-aside__list">
        <li v-for="m in visibleSingles" :key="`single-${m.id}`">
          <button
            type="button"
            class="content-aside__row"
            :class="{ 'content-aside__row--active': m.id === selectedMusicId }"
            :data-testid="`aside-music-${m.id}`"
            @click="emit('select-music', m.id)"
          >
            <i class="ti ti-file-music" aria-hidden="true" />
            <span class="content-aside__name">{{ m.name }}</span>
            <span v-if="m.status === 'draft'" class="content-aside__draft">{{ t('media.editor.draft') }}</span>
          </button>
        </li>
      </ul>

      <p v-if="visibleCollections.length > 0" class="content-aside__title" data-testid="aside-title-collections">
        {{ t('media.editor.collectionsTitle') }}
      </p>
      <ul v-if="visibleCollections.length > 0" class="content-aside__list">
        <li v-for="v in visibleCollections" :key="`col-${v.c.id}`">
          <button
            type="button"
            class="content-aside__row content-aside__row--collection"
            :class="{ 'content-aside__row--active': v.c.id === selectedCollectionId }"
            :aria-expanded="v.open"
            :data-testid="`aside-collection-${v.c.id}`"
            @click="onCollectionClick(v.c.id)"
          >
            <i :class="v.open ? 'ti ti-chevron-down' : 'ti ti-chevron-right'" aria-hidden="true" />
            <i class="ti ti-disc" aria-hidden="true" />
            <span class="content-aside__name">{{ v.c.name }}</span>
            <span class="content-aside__count">{{ v.c.musicsCount }}</span>
          </button>
          <ul v-if="v.open" class="content-aside__sublist">
            <li v-for="m in v.musics" :key="`m-${v.c.id}-${m.id}`">
              <button
                type="button"
                class="content-aside__row content-aside__row--sub"
                :class="{ 'content-aside__row--active': m.id === selectedMusicId }"
                :data-testid="`aside-music-${m.id}`"
                @click="emit('select-music', m.id)"
              >
                <i class="ti ti-file-music" aria-hidden="true" />
                <span class="content-aside__name">{{ m.name }}</span>
                <span v-if="m.status === 'draft'" class="content-aside__draft">{{ t('media.editor.draft') }}</span>
              </button>
            </li>
            <li v-if="v.musics.length === 0" class="content-aside__empty">
              {{ t('media.editor.asideCollectionEmpty') }}
            </li>
          </ul>
        </li>
      </ul>
    </div>
  </aside>
</template>

<style scoped>
.content-aside {
  width: 250px;
  flex-shrink: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--ds-color-outline-strong);
  background: var(--ds-color-surface-card);
  font-size: 0.85rem;
}
.content-aside__top {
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
.content-aside__body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0.3rem;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}
.content-aside__list,
.content-aside__sublist {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.05rem;
}
.content-aside__sublist {
  padding-left: 0.9rem;
}
.content-aside__row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  width: 100%;
  min-height: 30px;
  padding: 0 0.3rem;
  border: 1px solid transparent;
  border-radius: var(--ds-radius-sm, 4px);
  background: transparent;
  color: inherit;
  font-size: 0.82rem;
  cursor: pointer;
  text-align: left;
}
.content-aside__row--collection {
  font-weight: 600;
}
.content-aside__row--sub {
  min-height: 26px;
  font-size: 0.79rem;
}
.content-aside__row:hover {
  background: color-mix(in srgb, var(--ds-color-surface) 40%, transparent);
}
.content-aside__row--active {
  background: color-mix(in srgb, var(--ds-color-primary) 15%, transparent);
  color: var(--ds-color-primary);
  border-color: color-mix(in srgb, var(--ds-color-primary) 30%, transparent);
}
.content-aside__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.content-aside__count {
  font-size: 0.7rem;
  padding: 0.02rem 0.25rem;
  border-radius: 6px;
  background: color-mix(in srgb, var(--ds-color-surface) 70%, transparent);
  color: var(--ds-color-on-surface-variant);
}
.content-aside__draft {
  font-size: 0.6rem;
  color: var(--ds-color-on-surface-variant);
  border: 1px solid var(--ds-color-outline-strong);
  padding: 0.01rem 0.15rem;
  border-radius: 3px;
}
.content-aside__title {
  margin: 0.35rem 0.3rem 0.1rem;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--ds-color-on-surface-variant);
}
.content-aside__title:first-child {
  margin-top: 0.1rem;
}
.content-aside__empty {
  margin: 0.15rem 0.3rem;
  font-size: 0.72rem;
  color: var(--ds-color-on-surface-variant);
  list-style: none;
}
@media (max-width: 768px) {
  .content-aside {
    width: 100%;
    max-height: 40vh;
  }
}
</style>

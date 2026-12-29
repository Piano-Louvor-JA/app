<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import {
  categoryLookForChildren,
  DEFAULT_LITURGY_APPEARANCE,
  LITURGY_ITEM_SPACING_STEP_REM,
  type LiturgyAppearance,
  type LiturgyCategoryAppearance,
  type LiturgyItemLook,
} from '../services/liturgy-appearance'
import type { LiturgyItem } from '../types/liturgy'
import type { OnlineVideoItemStatus } from '@/shared/types/desktop-bridge'
import { getCategoryBlockEnd } from '../services/liturgy-item-helpers'
import LiturgyTimelineItem from './LiturgyTimelineItem.vue'

const props = defineProps<{
  items: LiturgyItem[]
  selectedIndex: number | null
  siteProjectionItemId?: string | null
  videoProjectionItemId?: string | null
  startLabels: string[]
  durationLabels: string[]
  canClone?: boolean
  deletionLocked?: boolean
  /** musicId → tem instrumental no catálogo. */
  musicInstrumentalById?: Record<number, boolean>
  busyMusicId?: number | null
  /** Placeholder agendado: id do item → entrada resolvida OU estado vazio (rotação/data). */
  scheduledResolvedByItemId?: Record<
    string,
    | { entryName: string; kindLabel: string; kind?: string; filePath?: string }
    | { empty: string }
  >
  /** Item → cópia baixada do vídeo do YouTube. */
  offlineStatusByItemId?: Record<string, OnlineVideoItemStatus>
  /** Aparência da lista (personalização da liturgia). */
  appearance?: LiturgyAppearance
}>()

const emit = defineEmits<{
  videoFileSelected: [itemId: string, durationSec: number]
  select: [index: number]
  playScreens: [index: number]
  edit: [index: number]
  duplicate: [index: number]
  remove: [index: number]
  toggleDone: [index: number]
  reorder: [fromIndex: number, toIndex: number]
  clone: []
  addSubItem: [categoryId: string]
  adjustSpacing: [delta: number]
  musicSung: [index: number]
  musicInstrumental: [index: number]
  musicSlides: [index: number]
  musicLyric: [index: number]
  playlistPlay: [index: number]
  playlistInstrumental: [index: number]
  playlistNoAudio: [index: number]
  playlistShuffle: [index: number]
  setPlayer: [index: number, playerId: string]
  setCategoryLook: [index: number, patch: { look?: LiturgyCategoryAppearance; inherit?: boolean; logo?: string }]
  setItemLook: [index: number, look: LiturgyItemLook]
}>()

function musicHasInstrumental(item: LiturgyItem): boolean {
  if (item.type !== 'music' || item.musicId == null) return false
  return Boolean(props.musicInstrumentalById?.[item.musicId])
}

function isMusicBusy(item: LiturgyItem): boolean {
  if (item.type !== 'music' || item.musicId == null) return false
  return props.busyMusicId === item.musicId
}

const { t } = useI18n()
const dragFrom = ref<number | null>(null)
/** IDs das categorias com filhos recolhidos. */
const collapsedCategoryIds = ref<Set<string>>(new Set())

type TimelineEntry = { item: LiturgyItem; index: number }

type TimelineSegment =
  | { kind: 'item'; entry: TimelineEntry; linked: boolean; childCount: number }
  | { kind: 'branch'; categoryId: string; children: TimelineEntry[] }

/** SPEC t_50c9ac95: filhos por categoria p/ estimativa na timeline. */
// Espaço extra entre os itens (aparência da liturgia, − / + nas categorias).
const spacingStyle = computed(() => {
  const level = props.appearance?.itemSpacing ?? 0
  return level > 0
    ? { '--liturgy-spacing-extra': `${+(level * LITURGY_ITEM_SPACING_STEP_REM).toFixed(2)}rem` }
    : undefined
})

const childItemsByCategory = computed<Record<string, LiturgyItem[]>>(() => {
  const map: Record<string, LiturgyItem[]> = {}
  for (const item of props.items) {
    if (item.type === 'category' || !item.categoryId) continue
    ;(map[item.categoryId] ??= []).push(item)
  }
  return map
})

const segments = computed((): TimelineSegment[] => {
  const result: TimelineSegment[] = []
  let index = 0

  while (index < props.items.length) {
    const item = props.items[index]
    if (!item) break

    if (item.type === 'category') {
      const categoryIndex = index
      index += 1

      const children: TimelineEntry[] = []
      while (index < props.items.length) {
        const child = props.items[index]
        if (!child || child.type === 'category') break
        if (child.categoryId !== item.id) break
        children.push({ item: child, index })
        index += 1
      }

      result.push({
        kind: 'item',
        entry: { item, index: categoryIndex },
        linked: false,
        childCount: children.length,
      })

      if (children.length > 0) {
        result.push({
          kind: 'branch',
          categoryId: item.id,
          children,
        })
      }
      continue
    }

    result.push({
      kind: 'item',
      entry: { item, index },
      linked: Boolean(item.categoryId),
      childCount: 0,
    })
    index += 1
  }

  return result
})

/**
 * Blocos da lista: a categoria + os seus itens ficam no MESMO bloco, para o
 * cabeçalho da categoria grudar no topo enquanto os itens rolam e ser
 * empurrado pela próxima categoria quando o bloco acaba (position: sticky).
 */
type TimelineGroup = {
  key: string
  head: Extract<TimelineSegment, { kind: 'item' }>
  branch: Extract<TimelineSegment, { kind: 'branch' }> | null
}

const groups = computed((): TimelineGroup[] => {
  const result: TimelineGroup[] = []
  for (const segment of segments.value) {
    if (segment.kind === 'branch') {
      const last = result.at(-1)
      if (last) last.branch = segment
      continue
    }
    result.push({ key: segment.entry.item.id, head: segment, branch: null })
  }
  return result
})

/** Fundo e cor do título que a categoria repassa aos itens (null = nada). */
function inheritedLookFor(category: LiturgyItem) {
  const look = props.appearance ?? DEFAULT_LITURGY_APPEARANCE
  return categoryLookForChildren(category, look.category, look.typeColors.category || 'var(--ds-color-primary)')
}

function isCategoryCollapsed(categoryId: string): boolean {
  return collapsedCategoryIds.value.has(categoryId)
}

function toggleCategoryCollapse(categoryId: string) {
  const next = new Set(collapsedCategoryIds.value)
  if (next.has(categoryId)) next.delete(categoryId)
  else next.add(categoryId)
  collapsedCategoryIds.value = next
}

function onDragStart(itemIndex: number) {
  dragFrom.value = itemIndex
}

function onDragEnd() {
  dragFrom.value = null
}

function onDrop(toIndex: number) {
  if (dragFrom.value == null) return
  emit('reorder', dragFrom.value, toIndex)
  dragFrom.value = null
}

const dragBlockRange = computed(() => {
  if (dragFrom.value == null) return null
  const item = props.items[dragFrom.value]
  if (!item) return null
  if (item.type !== 'category') {
    return { start: dragFrom.value, end: dragFrom.value + 1 }
  }
  return {
    start: dragFrom.value,
    end: getCategoryBlockEnd(props.items, dragFrom.value),
  }
})

function isDragBlockIndex(index: number): boolean {
  const range = dragBlockRange.value
  if (!range) return false
  return index >= range.start && index < range.end
}

function isCategoryIndeterminate(categoryId: string): boolean {
  const children = props.items.filter(
    (item) => item.type !== 'category' && item.categoryId === categoryId,
  )
  if (children.length === 0) return false
  const doneCount = children.filter((item) => item.done).length
  return doneCount > 0 && doneCount < children.length
}

/** Todas as categorias acima desta já estão concluídas. */
function arePreviousCategoriesDone(categoryId: string): boolean {
  for (const item of props.items) {
    if (item.type !== 'category') continue
    if (item.id === categoryId) return true
    if (!item.done) return false
  }
  /* v8 ignore next 1 -- chamada só ocorre com categoryId existente ⇒ loop sempre retorna antes */
  return true
}

/** Categoria abaixo de outra ainda incompleta → Aguardando. */
function isCategorySectionWaiting(categoryId: string): boolean {
  const category = props.items.find((item) => item.id === categoryId)
  if (!category || category.type !== 'category' || category.done) return false
  return !arePreviousCategoriesDone(categoryId)
}

/** Categoria atual (anteriores ok) com filhos incompletos → Em andamento. */
function isCategorySectionInProgress(categoryId: string): boolean {
  const category = props.items.find((item) => item.id === categoryId)
  if (!category || category.type !== 'category' || category.done) return false
  if (!arePreviousCategoriesDone(categoryId)) return false

  const children = props.items.filter(
    (item) => item.type !== 'category' && item.categoryId === categoryId,
  )
  if (children.length === 0) return true
  return children.some((item) => !item.done)
}
</script>

<template>
  <div class="liturgy-timeline">
    <div
      v-if="items.length === 0"
      class="liturgy-timeline__empty"
    >
      <i
        class="ti ti-playlist-add"
        aria-hidden="true"
      />
      <p class="liturgy-timeline__empty-title">
        {{ t('liturgy.emptyList') }}
      </p>
      <p class="liturgy-timeline__empty-hint">
        {{ t('liturgy.emptyListHint') }}
      </p>
      <p class="liturgy-timeline__clone-note">
        {{
          canClone
            ? t('liturgy.emptyListCloneReady')
            : t('liturgy.emptyListCloneLocked')
        }}
      </p>
      <button
        type="button"
        class="liturgy-timeline__clone"
        :disabled="!canClone"
        @click="emit('clone')"
      >
        <i
          class="ti ti-copy"
          aria-hidden="true"
        />
        {{ t('liturgy.clone.action') }}
      </button>
    </div>

    <div
      v-else
      class="liturgy-timeline__list"
      :class="{ 'liturgy-timeline__list--reordering': dragFrom != null }"
      :style="spacingStyle"
      data-testid="liturgy-timeline-list"
    >
      <div
        class="liturgy-timeline__line"
        aria-hidden="true"
      />

      <div
        v-for="group in groups"
        :key="group.key"
        class="liturgy-timeline__group"
        :class="{
          'liturgy-timeline__group--category': group.head.entry.item.type === 'category',
          'liturgy-timeline__group--open': group.branch != null && !isCategoryCollapsed(group.branch.categoryId),
        }"
        data-testid="liturgy-timeline-group"
      >
        <div
          :class="{ 'liturgy-timeline__sticky': group.head.entry.item.type === 'category' }"
        >
        <LiturgyTimelineItem
          :item="group.head.entry.item"
          :appearance="appearance"
          :index="group.head.entry.index"
          :selected="selectedIndex === group.head.entry.index"
          :site-projecting="siteProjectionItemId === group.head.entry.item.id"
          :video-projecting="videoProjectionItemId === group.head.entry.item.id"
          :start-label="startLabels[group.head.entry.index] ?? '—'"
          :duration-label="durationLabels[group.head.entry.index] ?? '—'"
          :linked="group.head.linked"
          :category-children="
            group.head.entry.item.type === 'category' && group.head.childCount > 0
              ? childItemsByCategory[group.head.entry.item.id] ?? []
              : []
          "
          :indeterminate="
            group.head.entry.item.type === 'category'
              ? isCategoryIndeterminate(group.head.entry.item.id)
              : false
          "
          :section-in-progress="
            group.head.entry.item.type === 'category'
              ? isCategorySectionInProgress(group.head.entry.item.id)
              : false
          "
          :section-waiting="
            group.head.entry.item.type === 'category'
              ? isCategorySectionWaiting(group.head.entry.item.id)
              : false
          "
          :collapsible="
            group.head.entry.item.type === 'category' && group.head.childCount > 0
          "
          :collapsed="
            group.head.entry.item.type === 'category'
              ? isCategoryCollapsed(group.head.entry.item.id)
              : false
          "
          :child-count="group.head.childCount"
          :reorder-active="dragFrom != null"
          :is-drag-source="isDragBlockIndex(group.head.entry.index)"
          :deletion-locked="deletionLocked"
          :has-instrumental="musicHasInstrumental(group.head.entry.item)"
          :music-busy="isMusicBusy(group.head.entry.item)"
          :resolved-schedule="scheduledResolvedByItemId?.[group.head.entry.item.id] ?? null"
          :offline-status="offlineStatusByItemId?.[group.head.entry.item.id] ?? null"
          @select="emit('select', group.head.entry.index)"
          @video-file-selected="
            emit('videoFileSelected', group.head.entry.item.id, $event)
          "
          @play-screens="emit('playScreens', group.head.entry.index)"
          @edit="emit('edit', group.head.entry.index)"
          @add-sub-item="emit('addSubItem', group.head.entry.item.id)"
          @adjust-spacing="emit('adjustSpacing', $event)"
          @duplicate="emit('duplicate', group.head.entry.index)"
          @remove="emit('remove', group.head.entry.index)"
          @toggle-done="emit('toggleDone', group.head.entry.index)"
          @toggle-collapse="toggleCategoryCollapse(group.head.entry.item.id)"
          @music-sung="emit('musicSung', group.head.entry.index)"
          @music-instrumental="emit('musicInstrumental', group.head.entry.index)"
          @music-slides="emit('musicSlides', group.head.entry.index)"
          @music-lyric="emit('musicLyric', group.head.entry.index)"
          @playlist-play="emit('playlistPlay', group.head.entry.index)"
          @playlist-instrumental="emit('playlistInstrumental', group.head.entry.index)"
          @playlist-no-audio="emit('playlistNoAudio', group.head.entry.index)"
          @playlist-shuffle="emit('playlistShuffle', group.head.entry.index)"
          @set-player="emit('setPlayer', group.head.entry.index, $event)"
          @set-category-look="emit('setCategoryLook', group.head.entry.index, $event)"
          @set-item-look="emit('setItemLook', group.head.entry.index, $event)"
          @drag-start="onDragStart"
          @drag-end="onDragEnd"
          @drop="onDrop"
        />

        </div>
        <div
          v-if="group.branch && !isCategoryCollapsed(group.branch.categoryId)"
          class="liturgy-timeline__branch"
        >
          <div
            class="liturgy-timeline__branch-line"
            aria-hidden="true"
          />
          <LiturgyTimelineItem
            v-for="child in group.branch.children"
            :key="child.item.id"
            :item="child.item"
            :appearance="appearance"
            :inherited-look="inheritedLookFor(group.head.entry.item)"
            :index="child.index"
            :selected="selectedIndex === child.index"
            :site-projecting="siteProjectionItemId === child.item.id"
            :video-projecting="videoProjectionItemId === child.item.id"
            :start-label="startLabels[child.index] ?? '—'"
            :duration-label="durationLabels[child.index] ?? '—'"
            :resolved-schedule="scheduledResolvedByItemId?.[child.item.id] ?? null"
            :offline-status="offlineStatusByItemId?.[child.item.id] ?? null"
            linked
            :reorder-active="dragFrom != null"
            :is-drag-source="isDragBlockIndex(child.index)"
            :deletion-locked="deletionLocked"
            :has-instrumental="musicHasInstrumental(child.item)"
            :music-busy="isMusicBusy(child.item)"
            @select="emit('select', child.index)"
            @play-screens="emit('playScreens', child.index)"
            @edit="emit('edit', child.index)"
            @duplicate="emit('duplicate', child.index)"
            @remove="emit('remove', child.index)"
            @toggle-done="emit('toggleDone', child.index)"
            @music-sung="emit('musicSung', child.index)"
            @music-instrumental="emit('musicInstrumental', child.index)"
            @music-slides="emit('musicSlides', child.index)"
            @music-lyric="emit('musicLyric', child.index)"
            @playlist-play="emit('playlistPlay', child.index)"
            @playlist-instrumental="emit('playlistInstrumental', child.index)"
            @playlist-no-audio="emit('playlistNoAudio', child.index)"
            @playlist-shuffle="emit('playlistShuffle', child.index)"
            @set-player="emit('setPlayer', child.index, $event)"
            @set-item-look="emit('setItemLook', child.index, $event)"

            @drag-start="onDragStart"
            @drag-end="onDragEnd"
            @drop="onDrop"
          />
        </div>
      </div>
    </div>

  </div>
</template>

<style scoped lang="scss">
.liturgy-timeline {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  min-height: 0;
  flex: 1 1 auto;
  overflow: hidden;
  padding-right: 0.25rem;
}

.liturgy-timeline__empty {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  min-height: 0;
  overflow: auto;
  text-align: center;
  opacity: 0.85;

  > i {
    font-size: 3rem;
    margin-bottom: 0.35rem;
    color: var(--ds-color-primary);
  }
}

.liturgy-timeline__empty-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
  color: var(--ds-color-on-surface);
}

.liturgy-timeline__empty-hint {
  margin: 0;
  max-width: 18rem;
  font-size: 0.875rem;
  color: color-mix(in srgb, var(--ds-color-on-surface) 65%, transparent);
  white-space: pre-line;
}

.liturgy-timeline__clone-note {
  margin: 0.85rem 0 0;
  max-width: 18rem;
  font-size: 0.8125rem;
  line-height: 1.35;
  color: color-mix(in srgb, var(--ds-color-on-surface) 55%, transparent);
}

.liturgy-timeline__clone {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin-top: 0.65rem;
  min-height: 2.25rem;
  padding: 0.4rem 0.95rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-primary) 40%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--ds-color-primary) 14%, transparent);
  color: var(--ds-color-primary);
  font-size: 0.8125rem;
  font-weight: 700;
  cursor: pointer;
  transition:
    background-color 160ms ease,
    transform 140ms ease,
    opacity 160ms ease;

  &:hover:not(:disabled) {
    background: color-mix(in srgb, var(--ds-color-primary) 22%, transparent);
  }

  &:active:not(:disabled) {
    transform: scale(0.97);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  i {
    font-size: 1rem;
  }
}

.liturgy-timeline__list {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  /* --liturgy-spacing-extra: espaço extra escolhido no − / + das categorias. */
  gap: calc(0.7rem + var(--liturgy-spacing-extra, 0rem));
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  /* Espaço para o botão de recolher da categoria (mais largo que a caixinha). */
  padding-left: 0.6rem;
  padding-right: 0.35rem;
  padding-bottom: 0.5rem;
  width: 100%;

  &--reordering {
    .liturgy-timeline__line,
    .liturgy-timeline__branch-line {
      opacity: 0.28;
    }
  }
}

.liturgy-timeline__line {
  position: absolute;
  left: 1rem;
  top: 1rem;
  bottom: 0.4rem;
  width: 2px;
  background: linear-gradient(
    to bottom,
    color-mix(in srgb, var(--ds-color-primary) 40%, transparent),
    color-mix(in srgb, var(--ds-color-primary) 5%, transparent)
  );
  pointer-events: none;
}

.liturgy-timeline__group {
  display: flex;
  flex-direction: column;
  gap: calc(0.7rem + var(--liturgy-spacing-extra, 0rem));
}

/* Última categoria aberta ocupa pelo menos a altura visível da lista: assim
   ela também sobe até o topo e toma o lugar da anterior, mesmo sem itens
   suficientes abaixo para rolar. */
.liturgy-timeline__group--category.liturgy-timeline__group--open:last-child {
  min-height: 100%;
}

/* Cabeçalho da categoria fixo no topo enquanto os itens dela rolam. O limite
   é o próprio bloco: quando a próxima categoria chega, empurra esta para cima. */
.liturgy-timeline__sticky {
  position: sticky;
  top: 0;
  z-index: 3;
  /* Fundo opaco: os itens que passam por baixo não aparecem através do card. */
  background: var(--ds-color-background);
}

.liturgy-timeline__branch {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: calc(0.5rem + var(--liturgy-spacing-extra, 0rem));
  /* Recuo: sob o conteúdo da categoria (marker + gap + ícone do card). */
  margin-left: calc(1.25rem + 0.65rem + 0.2rem);
  margin-top: -0.2rem;
  padding-left: 1.25rem;
  width: calc(100% - 1.25rem - 0.65rem - 0.2rem);
  box-sizing: border-box;
}

.liturgy-timeline__branch-line {
  position: absolute;
  left: 0.45rem;
  top: 1rem;
  bottom: 1rem;
  width: 2px;
  border-radius: 999px;
  background: linear-gradient(
    to bottom,
    color-mix(in srgb, var(--ds-color-secondary, #78d6d2) 55%, transparent),
    color-mix(in srgb, var(--ds-color-secondary, #78d6d2) 12%, transparent)
  );
  pointer-events: none;
}

@media (max-width: 1280px) {
  .liturgy-timeline {
    gap: 0.65rem;
  }

  .liturgy-timeline__empty {
    gap: 0.25rem;

    > i {
      font-size: 2.15rem;
      margin-bottom: 0.15rem;
    }
  }

  .liturgy-timeline__empty-title {
    font-size: 0.9rem;
  }

  .liturgy-timeline__empty-hint {
    font-size: 0.78rem;
  }

  .liturgy-timeline__clone-note {
    margin-top: 0.55rem;
    font-size: 0.72rem;
  }

  .liturgy-timeline__clone {
    margin-top: 0.45rem;
    min-height: 1.85rem;
    padding: 0.3rem 0.75rem;
    font-size: 0.72rem;

    i {
      font-size: 0.9rem;
    }
  }

  .liturgy-timeline__list {
    gap: 0.5rem;
  }
}
</style>

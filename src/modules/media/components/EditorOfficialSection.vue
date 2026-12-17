<script setup lang="ts">
// RF-1 (SPEC-editor-catalogo v1.0.0): seção "Catálogo oficial" no aside do Editor.
// Recolhida por padrão; busca no índice local (offline), nome + letra, sem acento,
// ≥2 chars, 30 resultados + "ver mais". Só músicas OFICIAIS (id 1..999999).
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { filterAlbumMusicIndex, loadAlbumMusicIndex } from '@modules/albums/services/album-music-search'
import type { AlbumSearchHit } from '@modules/albums/types/albums'

export type OfficialEditState = 'draft' | 'published' | 'approved' | 'rejected'

const props = defineProps<{
  /** estado da MINHA edição por musicId (selo no resultado) */
  editStates: Record<number, OfficialEditState | undefined>
}>()
const emit = defineEmits<{
  'open-official': [musicId: number]
  'open-catalog-settings': []
}>()

const PAGE = 30
const MIN_CHARS = 2
const { t } = useI18n()

const open = ref(false)
const query = ref('')
const limit = ref(PAGE)
const index = ref<AlbumSearchHit[] | null>(null)
let loading: Promise<void> | null = null

/** Oficial = id positivo abaixo de 1.000.000 (custom online ≥1M, local <0). */
const isOfficialId = (id: number): boolean => id > 0 && id < 1_000_000

async function ensureIndex(): Promise<void> {
  if (index.value) return
  loading ??= loadAlbumMusicIndex()
    .then((rows) => {
      index.value = rows.filter((r) => isOfficialId(r.musicId))
    })
    .catch(() => {
      index.value = []
    })
  await loading
}

async function toggle(): Promise<void> {
  open.value = !open.value
  if (open.value) await ensureIndex()
}

const hasIndex = computed(() => (index.value?.length ?? 0) > 0)
const active = computed(() => query.value.trim().length >= MIN_CHARS)
const matches = computed<AlbumSearchHit[]>(() =>
  active.value && index.value ? filterAlbumMusicIndex(index.value, query.value.trim()) : [],
)
const shown = computed(() => matches.value.slice(0, limit.value))

function onInput(e: Event): void {
  query.value = (e.target as HTMLInputElement).value
  limit.value = PAGE
}
function openOne(id: number): void {
  emit('open-official', id)
}
function onEnter(): void {
  const first = shown.value[0]
  if (first) openOne(first.musicId)
}
</script>

<template>
  <section class="official" data-testid="aside-official-section">
    <button
      type="button"
      class="official__head"
      data-testid="aside-official-toggle"
      :aria-expanded="open"
      @click="toggle"
    >
      <i :class="open ? 'ti ti-chevron-down' : 'ti ti-chevron-right'" aria-hidden="true" />
      <i class="ti ti-books" aria-hidden="true" />
      <span>{{ t('media.editor.catalog.title') }}</span>
    </button>

    <div v-if="open" class="official__body">
      <div v-if="index && !hasIndex" class="official__empty" data-testid="aside-official-no-index">
        <p>{{ t('media.editor.catalog.noIndex') }}</p>
        <button
          type="button"
          class="official__btn"
          data-testid="aside-official-download"
          @click="emit('open-catalog-settings')"
        >
          {{ t('media.editor.catalog.noIndexAction') }}
        </button>
      </div>

      <template v-else>
        <input
          type="search"
          class="official__search"
          data-testid="aside-official-search"
          :value="query"
          :placeholder="t('media.editor.catalog.searchPlaceholder')"
          :aria-label="t('media.editor.catalog.searchPlaceholder')"
          @input="onInput"
          @keydown.enter.prevent="onEnter"
        >
        <p v-if="!active" class="official__hint">{{ t('media.editor.catalog.minChars') }}</p>
        <p v-else-if="matches.length === 0" class="official__hint" data-testid="aside-official-empty">
          {{ t('media.editor.catalog.noResults') }}
        </p>
        <ul v-else class="official__list">
          <li v-for="h in shown" :key="h.musicId">
            <button
              type="button"
              class="official__row"
              :data-testid="`aside-official-item-${h.musicId}`"
              @click="openOne(h.musicId)"
            >
              <span class="official__name">{{ h.name }}</span>
              <span v-if="h.albumNames" class="official__album">{{ h.albumNames }}</span>
              <span
                v-if="props.editStates[h.musicId]"
                class="official__badge"
                :class="`official__badge--${props.editStates[h.musicId]}`"
              >{{ t(`media.editor.catalog.state.${props.editStates[h.musicId]}`) }}</span>
            </button>
          </li>
        </ul>
        <button
          v-if="matches.length > shown.length"
          type="button"
          class="official__btn"
          data-testid="aside-official-more"
          @click="limit += PAGE"
        >
          {{ t('media.editor.catalog.more', { n: matches.length - shown.length }) }}
        </button>
      </template>
    </div>
  </section>
</template>

<style scoped>
.official { border-top: 1px solid var(--ds-border, rgba(255,255,255,.1)); margin-top: .5rem; padding-top: .25rem; }
.official__head { display: flex; align-items: center; gap: .4rem; width: 100%; padding: .5rem .6rem; background: none; border: 0; color: inherit; font: inherit; font-weight: 600; cursor: pointer; text-align: left; }
.official__body { padding: 0 .5rem .5rem; display: grid; gap: .4rem; }
.official__search { width: 100%; padding: .4rem .55rem; border-radius: 6px; border: 1px solid var(--ds-border, rgba(255,255,255,.2)); background: transparent; color: inherit; font: inherit; }
.official__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.official__row { display: flex; flex-wrap: wrap; align-items: center; gap: .1rem .5rem; width: 100%; padding: .4rem .5rem; border: 0; border-radius: 6px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.official__row:hover, .official__row:focus-visible { background: var(--ds-hover, rgba(255,255,255,.08)); }
.official__name { font-weight: 500; }
.official__album { opacity: .65; font-size: .8rem; }
.official__badge { margin-left: auto; font-size: .7rem; padding: .05rem .4rem; border-radius: 999px; border: 1px solid currentColor; }
.official__badge--approved { color: var(--success, #30a46c); }
.official__badge--rejected { color: var(--danger, #e5484d); }
.official__badge--published { color: var(--warning, #f5a524); }
.official__hint, .official__empty p { margin: 0; opacity: .7; font-size: .85rem; }
.official__btn { padding: .4rem .6rem; border-radius: 6px; border: 1px solid var(--ds-border, rgba(255,255,255,.25)); background: transparent; color: inherit; font: inherit; cursor: pointer; }
</style>

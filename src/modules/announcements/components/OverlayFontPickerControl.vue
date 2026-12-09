<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { loadLocalFont } from '@shared/services/font-loader'
import {
  DEFAULT_FONT_FAMILY,
  FONT_CATALOG,
  findFont,
  type CatalogFont,
  type FontCategory,
} from '@modules/settings/data/font-catalog'
import { useFontStore } from '@modules/settings/stores/useFontStore'

const props = defineProps<{
  fontId: string | null
  fontFamily: string
  previewText?: string
}>()

const emit = defineEmits<{
  change: [value: { fontId: string | null; fontFamily: string }]
}>()

const { t } = useI18n()
const fontStore = useFontStore()

const fontModalOpen = ref(false)
const fontSearch = ref('')
const fontCategory = ref<FontCategory | ''>('')
const fontPicking = ref(false)
const fontApplyStatus = ref('')
const fontError = ref('')
const fontPreviews = ref<Record<string, string>>({})
const hoveredFontId = ref<string | null>(null)
const pendingFontId = ref<string | null>(null)
const FONT_CATEGORIES: FontCategory[] = ['sans', 'serif', 'display', 'handwriting']
let fontPreviewGen = 0
const fontPreviewJobs = new Map<string, string>()

const selectedFontLabel = computed(() => {
  const catalogName = findFont(props.fontId)?.family
  if (catalogName) return catalogName
  return props.fontFamily.split(',')[0]?.trim() || t('announcements.dialog.overlayChooseFont')
})

const filteredCatalogFonts = computed(() => {
  const q = fontSearch.value.trim().toLocaleLowerCase()
  return FONT_CATALOG.filter((font) => {
    if (fontCategory.value && font.category !== fontCategory.value) return false
    if (!q) return true
    return font.family.toLocaleLowerCase().includes(q)
  })
})

const installedFontIds = computed(() => new Set(fontStore.installed.map((font) => font.id)))

const fontPreviewPhrase = computed(() => props.previewText?.trim() || 'Aa')

const draftFontId = computed(
  () => hoveredFontId.value ?? pendingFontId.value ?? props.fontId ?? null,
)

const liveFontPreviewFamily = computed(() => {
  const id = draftFontId.value
  if (id && fontPreviews.value[id]) return fontPreviews.value[id]
  return props.fontFamily || DEFAULT_FONT_FAMILY
})

const liveFontPreviewName = computed(() => {
  const id = draftFontId.value
  return findFont(id)?.family ?? selectedFontLabel.value
})

const canApplyPendingFont = computed(() => Boolean(pendingFontId.value) && !fontPicking.value)

const categoryLabel = (item: FontCategory) => t(`announcements.dialog.overlayFontCategory.${item}`)

async function loadFontPreview(fontId: string) {
  if (fontPreviews.value[fontId]) return
  const installed = fontStore.installed.find((item) => item.id === fontId)
  if (installed) {
    try {
      const family = await loadLocalFont(fontId, installed)
      fontPreviews.value = { ...fontPreviews.value, [fontId]: family }
    } catch {
      /* prévia opcional */
    }
    return
  }

  const jobId = crypto.randomUUID()
  fontPreviewJobs.set(jobId, fontId)
  try {
    const manifest = await fontStore.api().preview(fontId, jobId)
    const family = await loadLocalFont(fontId, manifest)
    fontPreviews.value = { ...fontPreviews.value, [fontId]: family }
  } catch {
    /* prévia opcional */
  } finally {
    fontPreviewJobs.delete(jobId)
    try {
      await fontStore.api().cancel(jobId)
    } catch {
      /* ignore */
    }
    try {
      await fontStore.api().release(jobId)
    } catch {
      /* ignore */
    }
  }
}

async function loadVisibleFontPreviews() {
  const gen = ++fontPreviewGen
  const batch = filteredCatalogFonts.value.slice(0, 8)
  for (const font of batch) {
    if (!fontModalOpen.value || gen !== fontPreviewGen || fontPicking.value) return
    await loadFontPreview(font.id)
  }
}

async function cancelFontPreviewJobs() {
  fontPreviewGen += 1
  hoveredFontId.value = null
  const ids = [...fontPreviewJobs.keys()]
  fontPreviewJobs.clear()
  await Promise.all(
    ids.map(async (jobId) => {
      try {
        await fontStore.api().cancel(jobId)
      } catch {
        /* ignore */
      }
      try {
        await fontStore.api().release(jobId)
      } catch {
        /* ignore */
      }
    }),
  )
}

async function openFontModal() {
  fontModalOpen.value = true
  fontSearch.value = ''
  fontCategory.value = ''
  fontError.value = ''
  fontApplyStatus.value = ''
  pendingFontId.value = props.fontId
  hoveredFontId.value = pendingFontId.value
  try {
    await fontStore.refresh()
  } catch {
    /* catálogo ainda funciona */
  }
  void loadVisibleFontPreviews()
}

function closeFontModal() {
  if (fontPicking.value) return
  fontModalOpen.value = false
  pendingFontId.value = null
  void cancelFontPreviewJobs()
}

function selectPendingFont(font: CatalogFont) {
  pendingFontId.value = font.id
  hoveredFontId.value = font.id
  if (!fontPicking.value) void loadFontPreview(font.id)
}

async function applyPendingFont() {
  const fontId = pendingFontId.value
  const font = findFont(fontId)
  if (!font || fontPicking.value) return
  fontPicking.value = true
  fontApplyStatus.value = ''
  fontError.value = ''
  await cancelFontPreviewJobs()
  const jobId = crypto.randomUUID()
  try {
    const alreadyInstalled = installedFontIds.value.has(font.id)
    let family: string
    if (!alreadyInstalled) {
      fontApplyStatus.value = t('announcements.dialog.overlayFontDownloading')
      await fontStore.prepare(font.id, jobId)
      family = await loadLocalFont(font.id)
    } else {
      fontApplyStatus.value = t('announcements.dialog.overlayFontApplying')
      try {
        family = await loadLocalFont(font.id)
      } catch {
        fontApplyStatus.value = t('announcements.dialog.overlayFontDownloading')
        await fontStore.prepare(font.id, jobId)
        family = await loadLocalFont(font.id)
      }
    }
    fontPreviews.value = { ...fontPreviews.value, [font.id]: family }
    emit('change', { fontId: font.id, fontFamily: family })
    fontModalOpen.value = false
    pendingFontId.value = null
    fontApplyStatus.value = ''
  } catch (err) {
    console.error('[OverlayFontPicker] apply failed', err)
    fontApplyStatus.value = ''
    const detail = err instanceof Error ? err.message : String(err)
    fontError.value = detail.includes('font-job-limit')
      ? t('announcements.dialog.overlayFontBusy')
      : t('announcements.dialog.overlayFontFailed')
  } finally {
    try {
      await fontStore.api().release(jobId)
    } catch {
      /* ignore */
    }
    fontPicking.value = false
  }
}

watch(fontSearch, () => {
  if (fontModalOpen.value) void loadVisibleFontPreviews()
})
watch(fontCategory, () => {
  if (fontModalOpen.value) void loadVisibleFontPreviews()
})

onBeforeUnmount(() => {
  void cancelFontPreviewJobs()
})

/** Garante que a fonte já salva carregue no editor. */
watch(
  () => props.fontId,
  async (id) => {
    if (!id) return
    try {
      const family = await loadLocalFont(id)
      if (family && family !== props.fontFamily) {
        emit('change', { fontId: id, fontFamily: family })
      }
      fontPreviews.value = { ...fontPreviews.value, [id]: family }
    } catch {
      /* mantém fallback */
    }
  },
  { immediate: true },
)
</script>

<template>
  <div class="overlay-font">
    <button
      type="button"
      class="overlay-font__trigger"
      data-test="editor-overlay-font"
      :disabled="fontPicking"
      @click="openFontModal"
    >
      <span
        class="overlay-font__sample"
        :style="{ fontFamily: fontFamily || DEFAULT_FONT_FAMILY }"
      >Aa</span>
      <span>{{ selectedFontLabel }}</span>
      <i class="ti ti-chevron-down" aria-hidden="true" />
    </button>

    <Teleport to="body">
      <div
        v-if="fontModalOpen"
        class="overlay-font-modal"
        role="dialog"
        aria-modal="true"
        :aria-label="t('announcements.dialog.overlayChooseFont')"
        @click.self="closeFontModal"
      >
        <div class="overlay-font-modal__panel">
          <header class="overlay-font-modal__head">
            <div>
              <h4>{{ t('announcements.dialog.overlayFontTitle') }}</h4>
              <p>{{ t('announcements.dialog.overlayFontCount', { count: filteredCatalogFonts.length }) }}</p>
            </div>
            <button
              type="button"
              class="overlay-font-modal__icon"
              :aria-label="t('announcements.cancel')"
              :disabled="fontPicking"
              @click="closeFontModal"
            >
              <i class="ti ti-x" aria-hidden="true" />
            </button>
          </header>

          <label class="overlay-font-modal__search">
            <i class="ti ti-search" aria-hidden="true" />
            <input
              v-model="fontSearch"
              type="search"
              :placeholder="t('announcements.dialog.overlayFontSearch')"
              :disabled="fontPicking"
            >
          </label>

          <div
            class="overlay-font-modal__filters"
            role="group"
            :aria-label="t('announcements.dialog.overlayFontCategories')"
          >
            <button
              type="button"
              :aria-pressed="fontCategory === ''"
              :disabled="fontPicking"
              @click="fontCategory = ''"
            >
              {{ t('announcements.dialog.overlayFontAll') }}
            </button>
            <button
              v-for="item in FONT_CATEGORIES"
              :key="item"
              type="button"
              :aria-pressed="fontCategory === item"
              :disabled="fontPicking"
              @click="fontCategory = item"
            >
              {{ categoryLabel(item) }}
            </button>
          </div>

          <div class="overlay-font-modal__live" aria-live="polite">
            <p
              class="overlay-font-modal__live-text"
              :style="{ fontFamily: liveFontPreviewFamily, fontSynthesis: 'none' }"
            >
              {{ fontPreviewPhrase }}
            </p>
            <span class="overlay-font-modal__live-name">{{ liveFontPreviewName }}</span>
          </div>

          <ul class="overlay-font-modal__list" :aria-busy="fontPicking">
            <li
              v-if="!filteredCatalogFonts.length"
              class="overlay-font-modal__empty"
            >
              {{ t('announcements.dialog.overlayFontEmpty') }}
            </li>
            <li
              v-for="font in filteredCatalogFonts"
              :key="font.id"
            >
              <button
                type="button"
                class="overlay-font-modal__item"
                :class="{ 'is-on': pendingFontId === font.id }"
                :disabled="fontPicking"
                @mouseenter="hoveredFontId = font.id"
                @focus="hoveredFontId = font.id"
                @click="selectPendingFont(font)"
              >
                <span
                  class="overlay-font-modal__phrase"
                  :style="{
                    fontFamily: fontPreviews[font.id] || 'inherit',
                    fontSynthesis: 'none',
                  }"
                >
                  {{ fontPreviewPhrase }}
                </span>
                <span class="overlay-font-modal__meta">
                  <strong>{{ font.family }}</strong>
                  <span>
                    <i
                      class="ti"
                      :class="installedFontIds.has(font.id) ? 'ti-circle-check' : 'ti-cloud-download'"
                      aria-hidden="true"
                    />
                    {{
                      installedFontIds.has(font.id)
                        ? t('announcements.dialog.overlayFontOffline')
                        : t('announcements.dialog.overlayFontNotDownloaded')
                    }}
                  </span>
                </span>
                <i
                  v-if="pendingFontId === font.id"
                  class="ti ti-check"
                  aria-hidden="true"
                />
              </button>
            </li>
          </ul>

          <div class="overlay-font-modal__footer">
            <p
              v-if="fontApplyStatus || fontError"
              class="overlay-font-modal__status"
              role="status"
            >
              {{ fontApplyStatus || fontError }}
            </p>
            <div class="overlay-font-modal__footer-actions">
              <button
                type="button"
                class="overlay-font-modal__btn"
                :disabled="fontPicking"
                @click="closeFontModal"
              >
                {{ t('announcements.cancel') }}
              </button>
              <button
                type="button"
                class="overlay-font-modal__btn overlay-font-modal__btn--primary"
                :disabled="!canApplyPendingFont"
                @click="applyPendingFont"
              >
                <template v-if="fontPicking">
                  {{ fontApplyStatus || t('announcements.dialog.overlayFontApplying') }}
                </template>
                <template v-else-if="pendingFontId && !installedFontIds.has(pendingFontId)">
                  {{ t('announcements.dialog.overlayFontDownloadApply') }}
                </template>
                <template v-else>
                  {{ t('announcements.dialog.overlayFontApply') }}
                </template>
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped lang="scss">
.overlay-font {
  flex: 1;
  min-width: 0;
}

.overlay-font__trigger {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  width: 100%;
  min-width: 0;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 16%, transparent);
  border-radius: 0.5rem;
  background: color-mix(in srgb, var(--ds-color-on-surface) 5%, transparent);
  color: inherit;
  padding: 0.35rem 0.55rem;
  text-align: left;
  cursor: pointer;

  > span:nth-child(2) {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.85rem;
  }

  > i {
    opacity: 0.7;
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
}

.overlay-font__sample {
  display: grid;
  place-items: center;
  width: 1.85rem;
  height: 1.85rem;
  border-radius: 0.4rem;
  background: color-mix(in srgb, var(--ds-color-on-surface) 8%, transparent);
  font-size: 0.95rem;
  flex-shrink: 0;
}

.overlay-font-modal {
  position: fixed;
  inset: 0;
  z-index: 5000;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgb(0 0 0 / 0.55);
}

.overlay-font-modal__panel {
  width: min(34rem, 100%);
  max-height: min(82vh, 44rem);
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.95rem 1rem 1rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 12%, transparent);
  border-radius: 0.85rem;
  background: color-mix(in srgb, var(--ds-color-surface-card, #1e1e1e) 96%, #000);
  box-shadow: 0 18px 48px rgb(0 0 0 / 0.45);
  color: var(--ds-color-on-surface);
}

.overlay-font-modal__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;

  h4 {
    margin: 0;
    font-size: 1rem;
  }

  p {
    margin: 0.2rem 0 0;
    font-size: 0.78rem;
    opacity: 0.7;
  }
}

.overlay-font-modal__icon {
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  padding: 0.25rem;
  opacity: 0.8;
}

.overlay-font-modal__search {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.45rem 0.65rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 14%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--ds-color-on-surface) 5%, transparent);

  input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    background: transparent;
    color: inherit;
  }
}

.overlay-font-modal__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;

  button {
    border: 1px solid transparent;
    border-radius: 999px;
    background: color-mix(in srgb, var(--ds-color-on-surface) 8%, transparent);
    color: inherit;
    padding: 0.3rem 0.7rem;
    font-size: 0.75rem;
    cursor: pointer;

    &[aria-pressed='true'] {
      border-color: color-mix(in srgb, var(--ds-color-primary) 40%, transparent);
      background: color-mix(in srgb, var(--ds-color-primary) 18%, transparent);
    }
  }
}

.overlay-font-modal__live {
  display: grid;
  gap: 0.25rem;
  padding: 0.75rem;
  border-radius: 0.65rem;
  background: color-mix(in srgb, var(--ds-color-on-surface) 6%, transparent);
}

.overlay-font-modal__live-text {
  margin: 0;
  font-size: 1.45rem;
  line-height: 1.2;
  word-break: break-word;
}

.overlay-font-modal__live-name {
  font-size: 0.75rem;
  opacity: 0.7;
}

.overlay-font-modal__list {
  margin: 0;
  padding: 0;
  list-style: none;
  overflow: auto;
  flex: 1;
  min-height: 10rem;
  display: grid;
  gap: 0.35rem;
}

.overlay-font-modal__empty {
  padding: 1rem;
  text-align: center;
  opacity: 0.65;
  font-size: 0.85rem;
}

.overlay-font-modal__item {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-rows: auto auto;
  column-gap: 0.5rem;
  width: 100%;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 10%, transparent);
  border-radius: 0.55rem;
  background: transparent;
  color: inherit;
  padding: 0.55rem 0.65rem;
  text-align: left;
  cursor: pointer;

  > .ti-check {
    grid-row: 1 / span 2;
    align-self: center;
    color: var(--ds-color-primary);
  }

  &.is-on {
    border-color: color-mix(in srgb, var(--ds-color-primary) 45%, transparent);
    background: color-mix(in srgb, var(--ds-color-primary) 12%, transparent);
  }
}

.overlay-font-modal__phrase {
  grid-column: 1;
  font-size: 1.05rem;
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.overlay-font-modal__meta {
  grid-column: 1;
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.75rem;
  margin-top: 0.2rem;
  font-size: 0.72rem;
  opacity: 0.75;

  strong {
    opacity: 1;
  }

  span {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
  }
}

.overlay-font-modal__footer {
  display: grid;
  gap: 0.55rem;
}

.overlay-font-modal__status {
  margin: 0;
  font-size: 0.8rem;
  opacity: 0.85;
}

.overlay-font-modal__footer-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}

.overlay-font-modal__btn {
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 16%, transparent);
  border-radius: 0.5rem;
  background: transparent;
  color: inherit;
  padding: 0.45rem 0.85rem;
  font-size: 0.85rem;
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  &--primary {
    border-color: transparent;
    background: var(--ds-color-primary);
    color: var(--ds-color-on-primary, #111);
  }
}
</style>

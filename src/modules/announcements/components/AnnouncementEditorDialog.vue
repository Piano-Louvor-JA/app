<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { GlassCard } from '@design-system/index'
import LiturgyRichNotesEditor from '@modules/liturgy/components/LiturgyRichNotesEditor.vue'
import LiturgyTitleColorPicker from '@modules/liturgy/components/LiturgyTitleColorPicker.vue'
import SettingsToggle from '@modules/settings/components/SettingsToggle.vue'
import { resolveMediaUrl } from '@shared/services/workspace-api'

import { useAnnouncementDraft } from '../composables/useAnnouncementDraft'
import { liveUpdateOverlayProjection } from '../composables/useAnnouncementsOverlay'
import { useUrlTitleAutofill } from '../composables/useUrlTitleAutofill'
import { formatOverlayClock } from '../services/overlay-clock'
import type { Announcement, OverlayAnnouncement } from '../types/announcements'
import OverlayFontPickerControl from './OverlayFontPickerControl.vue'
import OverlayStagePreview from './OverlayStagePreview.vue'

/** Montado com `v-if` pelo pai: cada abertura é um rascunho novo. */
const props = defineProps<{
  item: Announcement
  isNew: boolean
}>()

const emit = defineEmits<{
  close: []
  save: [item: Announcement]
  notice: [key: string, params?: Record<string, unknown>]
}>()

const { t } = useI18n()
const {
  draft,
  busy,
  isValid,
  pickFiles,
  pickOverlayMedia,
  clearOverlayMedia,
  removeImage,
  moveImage,
  setText,
  commit,
  discard,
} = useAnnouncementDraft(props.item, props.isNew)

const { loading: titleLoading } = useUrlTitleAutofill(draft)

const showErrors = ref(false)
const errorMessage = computed(() => {
  if (draft.value.kind === 'text') return t('announcements.dialog.emptyText')
  if (draft.value.kind === 'url') return t('announcements.dialog.invalidUrl')
  if (draft.value.kind === 'overlay') return t('announcements.dialog.emptyOverlayContent')
  return t('announcements.dialog.emptyFiles')
})
const kindLabel = computed(() => t(`announcements.kinds.${draft.value.kind}`))
const heading = computed(() =>
  props.isNew
    ? t('announcements.dialog.newTitle', { kind: kindLabel.value })
    : t('announcements.dialog.editTitle', { kind: kindLabel.value }),
)
const overlayDraft = computed(() =>
  draft.value.kind === 'overlay' ? (draft.value as OverlayAnnouncement) : null,
)

function pushLiveOverlay() {
  const item = overlayDraft.value
  if (!item) return
  liveUpdateOverlayProjection(item)
}

function onOverlayField<K extends keyof OverlayAnnouncement>(
  field: K,
  value: OverlayAnnouncement[K],
) {
  const item = overlayDraft.value
  if (!item) return
  item[field] = value
  pushLiveOverlay()
}

watch(
  () => {
    const item = overlayDraft.value
    if (!item) return null
    return [
      item.text,
      item.textColor,
      item.fontId,
      item.fontFamily,
      item.fontSize,
      item.textX,
      item.textY,
      item.imageFile?.relativePath ?? '',
      item.imageX,
      item.imageY,
      item.imageScale,
      item.videoFile?.relativePath ?? '',
      item.videoX,
      item.videoY,
      item.videoScale,
      item.loopVideo,
      item.clockEnabled,
      item.clockShowSeconds,
      item.clockFormat24h,
      item.clockFontId,
      item.clockFontFamily,
      item.clockFontSize,
      item.clockColor,
      item.clockBold,
      item.clockX,
      item.clockY,
    ]
  },
  () => {
    pushLiveOverlay()
  },
)

const clockNow = ref(Date.now())
let clockTimer: ReturnType<typeof setInterval> | null = null

watch(
  () => overlayDraft.value?.clockEnabled === true,
  (enabled) => {
    if (enabled) {
      clockNow.value = Date.now()
      if (!clockTimer) {
        clockTimer = setInterval(() => {
          clockNow.value = Date.now()
        }, 1000)
      }
      return
    }
    if (clockTimer) {
      clearInterval(clockTimer)
      clockTimer = null
    }
  },
  { immediate: true },
)

const clockSample = computed(() => {
  const item = overlayDraft.value
  if (!item) return ''
  return formatOverlayClock(
    { showSeconds: item.clockShowSeconds, format24h: item.clockFormat24h },
    clockNow.value,
  )
})

async function onPick() {
  const result = await pickFiles()
  if (!result.ok) {
    if (result.reason !== 'cancelled') emit('notice', 'announcements.notices.pickFailed')
    return
  }
  if (result.rejected.length > 0) {
    emit('notice', 'announcements.notices.rejected', {
      count: result.rejected.length,
      names: result.rejected.map((r) => r.name).join(', '),
    })
  }
}

async function onPickOverlay(slot: 'image' | 'video') {
  const result = await pickOverlayMedia(slot)
  if (!result.ok) {
    if (result.reason !== 'cancelled') emit('notice', 'announcements.notices.pickFailed')
    return
  }
  if (result.rejected.length > 0) {
    emit('notice', 'announcements.notices.rejected', {
      count: result.rejected.length,
      names: result.rejected.map((r) => r.name).join(', '),
    })
  }
  pushLiveOverlay()
}

async function onClearOverlay(slot: 'image' | 'video') {
  await clearOverlayMedia(slot)
  pushLiveOverlay()
}

function onOverlayFontChange(value: { fontId: string | null; fontFamily: string }) {
  const item = overlayDraft.value
  if (!item) return
  item.fontId = value.fontId
  item.fontFamily = value.fontFamily
  pushLiveOverlay()
}

function onClockFontChange(value: { fontId: string | null; fontFamily: string }) {
  const item = overlayDraft.value
  if (!item) return
  item.clockFontId = value.fontId
  item.clockFontFamily = value.fontFamily
  pushLiveOverlay()
}

function setClockEnabled(enabled: boolean) {
  const item = overlayDraft.value
  if (!item) return
  item.clockEnabled = enabled
  pushLiveOverlay()
}

onBeforeUnmount(() => {
  if (clockTimer) {
    clearInterval(clockTimer)
    clockTimer = null
  }
})

async function onSave() {
  if (busy.value) return
  if (!isValid.value) {
    showErrors.value = true
    return
  }
  emit('save', await commit())
}

async function onCancel() {
  if (busy.value) return
  await discard()
  emit('close')
}
</script>

<template>
  <Teleport to="body">
    <div
      class="announcement-editor"
      role="dialog"
      aria-modal="true"
      :aria-label="heading"
      @keydown.esc="onCancel"
    >
      <GlassCard
        class="announcement-editor__panel"
        :class="{ 'announcement-editor__panel--wide': draft.kind === 'overlay' }"
        elevated
        :padding="false"
      >
        <form
          class="announcement-editor__form"
          @submit.prevent="onSave"
        >
          <header class="announcement-editor__header">
            <h2 class="announcement-editor__heading">
              {{ heading }}
            </h2>
            <button
              type="button"
              class="announcement-editor__close"
              :disabled="busy"
              :aria-label="t('announcements.cancel')"
              :title="t('announcements.cancel')"
              data-test="editor-close"
              @click="onCancel"
            >
              <i class="ti ti-x" aria-hidden="true" />
            </button>
          </header>

          <div class="announcement-editor__field">
            <label
              class="announcement-editor__label"
              for="announcement-title"
            >
              {{ t('announcements.dialog.title') }}
            </label>
            <div class="announcement-editor__title-row">
              <LiturgyTitleColorPicker
                v-if="draft.kind === 'text'"
                :model-value="draft.titleColor"
                @update:model-value="draft.kind === 'text' && (draft.titleColor = $event)"
              />
              <input
                id="announcement-title"
                v-model="draft.title"
                class="announcement-editor__input"
                type="text"
                maxlength="120"
                :placeholder="t('announcements.dialog.titlePlaceholder')"
                data-test="editor-title"
              >
            </div>
          </div>

          <div
            v-if="draft.kind === 'text'"
            class="announcement-editor__field"
          >
            <span
              id="announcement-text-label"
              class="announcement-editor__label"
            >{{ t('announcements.dialog.text') }}</span>
            <LiturgyRichNotesEditor
              :model-value="draft.html"
              labelledby="announcement-text-label"
              @update:model-value="setText"
            />
          </div>

          <div
            v-else-if="draft.kind === 'url'"
            class="announcement-editor__field"
          >
            <label
              class="announcement-editor__label"
              for="announcement-url"
            >
              {{ t('announcements.dialog.url') }}
            </label>
            <input
              id="announcement-url"
              v-model="draft.url"
              class="announcement-editor__input"
              type="url"
              inputmode="url"
              placeholder="https://"
              data-test="editor-url"
            >
            <p
              class="announcement-editor__hint"
              data-test="editor-url-hint"
            >
              {{ titleLoading ? t('announcements.dialog.fetchingTitle') : t('announcements.dialog.urlHint') }}
            </p>
          </div>

          <div
            v-else-if="draft.kind === 'overlay'"
            class="announcement-editor__field announcement-editor__overlay"
          >
            <span class="announcement-editor__label">{{ t('announcements.dialog.overlayContent') }}</span>
            <p class="announcement-editor__hint">
              {{ t('announcements.dialog.overlayCombineHint') }}
            </p>

            <div class="announcement-editor__overlay-block">
              <label class="announcement-editor__label" for="overlay-text">
                {{ t('announcements.dialog.overlayText') }}
              </label>
              <textarea
                id="overlay-text"
                v-model="draft.text"
                class="announcement-editor__input"
                rows="3"
                maxlength="500"
                data-test="editor-overlay-text"
              />
              <div class="announcement-editor__overlay-font">
                <span class="announcement-editor__label">{{ t('announcements.dialog.overlayFont') }}</span>
                <OverlayFontPickerControl
                  :font-id="draft.fontId"
                  :font-family="draft.fontFamily"
                  :preview-text="draft.text"
                  @change="onOverlayFontChange"
                />
              </div>
              <div class="announcement-editor__overlay-color">
                <label class="announcement-editor__label" for="overlay-text-color">
                  {{ t('announcements.dialog.overlayTextColor') }}
                </label>
                <input
                  id="overlay-text-color"
                  v-model="draft.textColor"
                  type="color"
                >
              </div>
              <label class="announcement-editor__label">
                {{ t('announcements.dialog.overlayFontSize') }} ({{ draft.fontSize }})
              </label>
              <input
                v-model.number="draft.fontSize"
                type="range"
                min="24"
                max="180"
                step="2"
              >
            </div>

            <div class="announcement-editor__overlay-block">
              <div class="announcement-editor__overlay-head">
                <span class="announcement-editor__label">{{ t('announcements.dialog.overlayClock') }}</span>
                <div class="announcement-editor__overlay-toggle">
                  <span>{{ t('announcements.dialog.overlayClockEnable') }}</span>
                  <SettingsToggle
                    :model-value="draft.clockEnabled"
                    :label="t('announcements.dialog.overlayClockEnable')"
                    @update:model-value="setClockEnabled"
                  />
                </div>
              </div>
              <template v-if="draft.clockEnabled">
                <p
                  class="announcement-editor__clock-sample"
                  :style="{
                    fontFamily: draft.clockFontFamily,
                    color: draft.clockColor,
                    fontWeight: draft.clockBold ? 700 : 400,
                  }"
                >
                  {{ clockSample }}
                </p>
                <div class="announcement-editor__overlay-toggle">
                  <span>{{ t('announcements.dialog.overlayClockSeconds') }}</span>
                  <SettingsToggle
                    v-model="draft.clockShowSeconds"
                    :label="t('announcements.dialog.overlayClockSeconds')"
                  />
                </div>
                <div
                  class="announcement-editor__format-row"
                  role="group"
                  :aria-label="t('announcements.dialog.overlayClockFormat')"
                >
                  <button
                    type="button"
                    :aria-pressed="draft.clockFormat24h !== false"
                    @click="draft.clockFormat24h = true"
                  >
                    {{ t('announcements.dialog.overlayClock24h') }}
                  </button>
                  <button
                    type="button"
                    :aria-pressed="draft.clockFormat24h === false"
                    @click="draft.clockFormat24h = false"
                  >
                    {{ t('announcements.dialog.overlayClock12h') }}
                  </button>
                </div>
                <div class="announcement-editor__overlay-font">
                  <span class="announcement-editor__label">{{ t('announcements.dialog.overlayFont') }}</span>
                  <div class="announcement-editor__font-row">
                    <OverlayFontPickerControl
                      :font-id="draft.clockFontId"
                      :font-family="draft.clockFontFamily"
                      :preview-text="clockSample"
                      @change="onClockFontChange"
                    />
                    <button
                      type="button"
                      class="announcement-editor__bold-btn"
                      :aria-pressed="draft.clockBold"
                      :title="t('announcements.dialog.overlayClockBold')"
                      @click="draft.clockBold = !draft.clockBold"
                    >
                      B
                    </button>
                  </div>
                </div>
                <div class="announcement-editor__overlay-color">
                  <label class="announcement-editor__label" for="overlay-clock-color">
                    {{ t('announcements.dialog.overlayTextColor') }}
                  </label>
                  <input
                    id="overlay-clock-color"
                    v-model="draft.clockColor"
                    type="color"
                  >
                </div>
                <label class="announcement-editor__label">
                  {{ t('announcements.dialog.overlayFontSize') }} ({{ draft.clockFontSize }})
                </label>
                <input
                  v-model.number="draft.clockFontSize"
                  type="range"
                  min="24"
                  max="180"
                  step="2"
                >
              </template>
              <p
                v-else
                class="announcement-editor__hint"
              >
                {{ t('announcements.dialog.overlayClockHint') }}
              </p>
            </div>

            <div class="announcement-editor__overlay-block">
              <span class="announcement-editor__label">{{ t('announcements.dialog.overlayImage') }}</span>
              <p
                v-if="draft.imageFile"
                class="announcement-editor__file"
                data-test="editor-overlay-image"
              >
                <i class="ti ti-photo" aria-hidden="true" />
                {{ draft.imageFile.name }}
              </p>
              <div class="announcement-editor__overlay-actions">
                <button
                  type="button"
                  class="announcement-editor__pick"
                  :disabled="busy"
                  data-test="editor-pick-image"
                  @click="onPickOverlay('image')"
                >
                  <i class="ti ti-file-upload" aria-hidden="true" />
                  <template v-if="busy">
                    {{ t('announcements.dialog.copying') }}
                  </template>
                  <template v-else-if="draft.imageFile">
                    {{ t('announcements.dialog.replaceFile') }}
                  </template>
                  <template v-else>
                    {{ t('announcements.dialog.chooseOverlayImage') }}
                  </template>
                </button>
                <button
                  v-if="draft.imageFile"
                  type="button"
                  class="announcement-editor__clear"
                  :disabled="busy"
                  data-test="editor-clear-image"
                  @click="onClearOverlay('image')"
                >
                  {{ t('announcements.dialog.removeOverlayImage') }}
                </button>
              </div>
            </div>

            <div class="announcement-editor__overlay-block">
              <span class="announcement-editor__label">{{ t('announcements.dialog.overlayVideo') }}</span>
              <p
                v-if="draft.videoFile"
                class="announcement-editor__file"
                data-test="editor-overlay-video"
              >
                <i class="ti ti-video" aria-hidden="true" />
                {{ draft.videoFile.name }}
              </p>
              <div class="announcement-editor__overlay-actions">
                <button
                  type="button"
                  class="announcement-editor__pick"
                  :disabled="busy"
                  data-test="editor-pick-video"
                  @click="onPickOverlay('video')"
                >
                  <i class="ti ti-file-upload" aria-hidden="true" />
                  <template v-if="busy">
                    {{ t('announcements.dialog.copying') }}
                  </template>
                  <template v-else-if="draft.videoFile">
                    {{ t('announcements.dialog.replaceFile') }}
                  </template>
                  <template v-else>
                    {{ t('announcements.dialog.chooseVideo') }}
                  </template>
                </button>
                <button
                  v-if="draft.videoFile"
                  type="button"
                  class="announcement-editor__clear"
                  :disabled="busy"
                  data-test="editor-clear-video"
                  @click="onClearOverlay('video')"
                >
                  {{ t('announcements.dialog.removeOverlayVideo') }}
                </button>
              </div>
              <label
                v-if="draft.videoFile"
                class="announcement-editor__check"
              >
                <input v-model="draft.loopVideo" type="checkbox">
                {{ t('announcements.dialog.overlayLoop') }}
              </label>
            </div>

            <OverlayStagePreview
              v-if="overlayDraft"
              :item="overlayDraft"
              @update:text-x="onOverlayField('textX', $event)"
              @update:text-y="onOverlayField('textY', $event)"
              @update:font-size="onOverlayField('fontSize', $event)"
              @update:image-x="onOverlayField('imageX', $event)"
              @update:image-y="onOverlayField('imageY', $event)"
              @update:image-scale="onOverlayField('imageScale', $event)"
              @update:video-x="onOverlayField('videoX', $event)"
              @update:video-y="onOverlayField('videoY', $event)"
              @update:video-scale="onOverlayField('videoScale', $event)"
              @update:clock-x="onOverlayField('clockX', $event)"
              @update:clock-y="onOverlayField('clockY', $event)"
              @update:clock-font-size="onOverlayField('clockFontSize', $event)"
            />
            <p class="announcement-editor__hint">
              {{ t('announcements.dialog.overlayHint') }}
            </p>
          </div>

          <div
            v-else-if="draft.kind === 'images'"
            class="announcement-editor__field"
          >
            <ol
              v-if="draft.files.length > 0"
              class="announcement-editor__images"
            >
              <li
                v-for="(file, index) in draft.files"
                :key="file.relativePath"
                class="announcement-editor__image"
                data-test="editor-image"
              >
                <img
                  :src="resolveMediaUrl(file.relativePath)"
                  :alt="file.name"
                  loading="lazy"
                >
                <span class="announcement-editor__image-name">{{ file.name }}</span>
                <div class="announcement-editor__image-actions">
                  <button
                    type="button"
                    :disabled="index === 0"
                    :aria-label="t('announcements.dialog.moveImageUp')"
                    :title="t('announcements.dialog.moveImageUp')"
                    @click="moveImage(index, index - 1)"
                  >
                    <i
                      class="ti ti-arrow-left"
                      aria-hidden="true"
                    />
                  </button>
                  <button
                    type="button"
                    :disabled="index === draft.files.length - 1"
                    :aria-label="t('announcements.dialog.moveImageDown')"
                    :title="t('announcements.dialog.moveImageDown')"
                    @click="moveImage(index, index + 1)"
                  >
                    <i
                      class="ti ti-arrow-right"
                      aria-hidden="true"
                    />
                  </button>
                  <button
                    type="button"
                    :aria-label="t('announcements.dialog.removeImage')"
                    :title="t('announcements.dialog.removeImage')"
                    data-test="editor-image-remove"
                    @click="removeImage(index)"
                  >
                    <i
                      class="ti ti-x"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </li>
            </ol>
            <button
              type="button"
              class="announcement-editor__pick"
              :disabled="busy"
              data-test="editor-pick"
              @click="onPick"
            >
              <i
                class="ti ti-photo-plus"
                aria-hidden="true"
              />
              {{ busy ? t('announcements.dialog.copying') : t('announcements.dialog.addImages') }}
            </button>
          </div>

          <div
            v-else
            class="announcement-editor__field"
          >
            <p
              v-if="draft.file"
              class="announcement-editor__file"
              data-test="editor-file"
            >
              <i
                class="ti"
                :class="draft.kind === 'video' ? 'ti-video' : 'ti-presentation'"
                aria-hidden="true"
              />
              {{ draft.file.name }}
            </p>
            <button
              type="button"
              class="announcement-editor__pick"
              :disabled="busy"
              data-test="editor-pick"
              @click="onPick"
            >
              <i
                class="ti ti-file-upload"
                aria-hidden="true"
              />
              <template v-if="busy">
                {{ t('announcements.dialog.copying') }}
              </template>
              <template v-else-if="draft.file">
                {{ t('announcements.dialog.replaceFile') }}
              </template>
              <template v-else>
                {{ draft.kind === 'video' ? t('announcements.dialog.chooseVideo') : t('announcements.dialog.chooseFile') }}
              </template>
            </button>
          </div>

          <p
            v-if="showErrors && !isValid"
            class="announcement-editor__error"
            role="alert"
            data-test="editor-error"
          >
            {{ errorMessage }}
          </p>

          <div class="announcement-editor__actions">
            <button
              type="button"
              class="announcement-editor__btn"
              :disabled="busy"
              data-test="editor-cancel"
              @click="onCancel"
            >
              {{ t('announcements.cancel') }}
            </button>
            <button
              type="submit"
              class="announcement-editor__btn announcement-editor__btn--primary"
              :disabled="busy"
              data-test="editor-save"
            >
              {{ t('announcements.save') }}
            </button>
          </div>
        </form>
      </GlassCard>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.announcement-editor {
  position: fixed;
  z-index: 2000;
  inset: var(--app-titlebar-height, 0px) 0 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  background: rgb(0 0 0 / 55%);
}

.announcement-editor__panel {
  width: min(44rem, 100%);
  max-height: calc(100vh - var(--app-titlebar-height, 0px) - 2rem);
  padding: 0 1.25rem;
  overflow-y: auto;

  &--wide {
    width: min(56rem, 100%);
  }
}

.announcement-editor__form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.announcement-editor__header {
  position: sticky;
  z-index: 2;
  top: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin: 0 -1.25rem;
  padding: 1.1rem 1.25rem 0.75rem;
  border-bottom: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 10%, transparent);
  background: var(--ds-color-surface-elevated);
}

.announcement-editor__close {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 14%, transparent);
  border-radius: 50%;
  background: transparent;
  color: var(--ds-color-on-surface);
  font-size: 1.15rem;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: color-mix(in srgb, var(--ds-color-on-surface) 10%, transparent);
  }

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
}

.announcement-editor__heading {
  margin: 0;
  color: var(--ds-color-on-surface);
  font-size: 1.15rem;
  font-weight: 600;
}

.announcement-editor__field {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.announcement-editor__label {
  color: var(--ds-color-on-surface-variant);
  font-size: 0.8rem;
  font-weight: 600;
}

.announcement-editor__title-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.announcement-editor__input {
  height: 2.5rem;
  flex: 1;
  padding: 0 0.75rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 16%, transparent);
  border-radius: 0.5rem;
  background: color-mix(in srgb, var(--ds-color-on-surface) 5%, transparent);
  color: var(--ds-color-on-surface);
  font-size: 0.95rem;

  &:focus {
    border-color: var(--ds-color-primary);
    outline: none;
  }

  &[rows] {
    height: auto;
    min-height: 4.5rem;
    padding: 0.55rem 0.75rem;
    resize: vertical;
  }
}

.announcement-editor__check {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.85rem;
}

.announcement-editor__overlay {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;

  input[type='range'] {
    width: 100%;
  }

  input[type='color'] {
    width: 3rem;
    height: 2.2rem;
    padding: 0.15rem;
    border-radius: 0.4rem;
    border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 16%, transparent);
    background: transparent;
    cursor: pointer;
  }
}

.announcement-editor__overlay-block {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.65rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 12%, transparent);
  border-radius: 0.65rem;
}

.announcement-editor__overlay-color {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.announcement-editor__overlay-font {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.announcement-editor__overlay-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.announcement-editor__overlay-toggle {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  font-size: 0.85rem;
}

.announcement-editor__clock-sample {
  margin: 0;
  padding: 0.55rem 0.7rem;
  border-radius: 0.55rem;
  background: color-mix(in srgb, var(--ds-color-on-surface) 6%, transparent);
  font-size: 1.35rem;
  line-height: 1.2;
  font-synthesis: none;
}

.announcement-editor__format-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.4rem;

  button {
    border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 16%, transparent);
    border-radius: 0.5rem;
    background: color-mix(in srgb, var(--ds-color-on-surface) 5%, transparent);
    color: inherit;
    padding: 0.45rem 0.4rem;
    font-size: 0.82rem;
    cursor: pointer;

    &[aria-pressed='true'] {
      border-color: color-mix(in srgb, var(--ds-color-primary) 50%, transparent);
      background: color-mix(in srgb, var(--ds-color-primary) 22%, transparent);
    }
  }
}

.announcement-editor__font-row {
  display: flex;
  align-items: stretch;
  gap: 0.45rem;
}

.announcement-editor__bold-btn {
  width: 2.4rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 16%, transparent);
  border-radius: 0.5rem;
  background: transparent;
  color: inherit;
  font-weight: 700;
  cursor: pointer;

  &[aria-pressed='true'] {
    border-color: color-mix(in srgb, var(--ds-color-primary) 50%, transparent);
    background: color-mix(in srgb, var(--ds-color-primary) 22%, transparent);
  }
}

.announcement-editor__overlay-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.announcement-editor__clear {
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 16%, transparent);
  border-radius: 0.5rem;
  background: transparent;
  color: inherit;
  padding: 0.45rem 0.75rem;
  font-size: 0.82rem;
  cursor: pointer;
}

.announcement-editor__images {
  display: grid;
  gap: 0.6rem;
  grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
  margin: 0;
  padding: 0;
  list-style: none;
}

.announcement-editor__image {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  padding: 0.4rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 10%, transparent);
  border-radius: 0.5rem;

  img {
    width: 100%;
    aspect-ratio: 16 / 9;
    border-radius: 0.35rem;
    background: rgb(0 0 0 / 35%);
    object-fit: contain;
  }
}

.announcement-editor__image-name {
  overflow: hidden;
  color: var(--ds-color-on-surface-variant);
  font-size: 0.72rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.announcement-editor__image-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.15rem;

  button {
    display: inline-flex;
    width: 1.75rem;
    height: 1.75rem;
    align-items: center;
    justify-content: center;
    border: 0;
    border-radius: 9999px;
    background: transparent;
    color: var(--ds-color-on-surface-variant);
    cursor: pointer;

    &:hover:not(:disabled) {
      background: color-mix(in srgb, var(--ds-color-on-surface) 10%, transparent);
      color: var(--ds-color-on-surface);
    }

    &:disabled {
      cursor: default;
      opacity: 0.35;
    }
  }
}

.announcement-editor__file {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  color: var(--ds-color-on-surface);
  font-size: 0.9rem;
  word-break: break-all;
}

.announcement-editor__pick {
  display: inline-flex;
  height: 2.4rem;
  align-items: center;
  align-self: flex-start;
  gap: 0.4rem;
  padding: 0 1rem;
  border: 1px dashed color-mix(in srgb, var(--ds-color-primary) 55%, transparent);
  border-radius: 0.5rem 0 0.5rem 0;
  background: color-mix(in srgb, var(--ds-color-primary) 10%, transparent);
  color: var(--ds-color-primary);
  cursor: pointer;
  font-weight: 600;

  &:disabled {
    cursor: progress;
    opacity: 0.7;
  }
}

.announcement-editor__hint {
  margin: 0;
  color: var(--ds-color-on-surface-variant);
  font-size: 0.75rem;
}

.announcement-editor__error {
  margin: 0;
  color: var(--ds-color-error, #ffb4ab);
  font-size: 0.85rem;
}

.announcement-editor__actions {
  position: sticky;
  z-index: 2;
  bottom: 0;
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  margin: 0 -1.25rem;
  padding: 0.75rem 1.25rem 1.1rem;
  border-top: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 10%, transparent);
  background: var(--ds-color-surface-elevated);
}

.announcement-editor__btn {
  height: 2.4rem;
  padding: 0 1.1rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 14%, transparent);
  border-radius: 0.5rem 0 0.5rem 0;
  background: transparent;
  color: var(--ds-color-on-surface);
  cursor: pointer;
  font-weight: 600;

  &--primary {
    border-color: transparent;
    background: var(--ds-color-primary);
    color: var(--ds-color-on-primary);
  }

  &:disabled {
    opacity: 0.6;
  }
}
</style>

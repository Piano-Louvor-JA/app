<script setup lang="ts">
import QRCode from 'qrcode'
import { nextTick, onUnmounted, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { appConfirm } from '@shared/composables/useAppConfirm'

import { useRandomOnlineStore } from '../stores/useRandomOnlineStore'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const online = useRandomOnlineStore()
const panel = useTemplateRef<HTMLElement>('panel')

const title = ref('')
const maxCompanions = ref(5)
const onePerDevice = ref(true)
const failed = ref(false)
const copied = ref(false)
const image = ref('')
let confirming = false

watch(() => online.session?.joinUrl, async (url) => {
  image.value = ''
  if (!url) return
  try {
    const data = await QRCode.toDataURL(url, { margin: 1, width: 480 })
    if (url === online.session?.joinUrl) image.value = data
  } catch {
    /* o link por extenso continua visível */
  }
}, { immediate: true })

async function openRaffle() {
  failed.value = !(await online.open({
    title: title.value.trim(),
    onePerDevice: onePerDevice.value,
    maxCompanions: maxCompanions.value,
  }))
}

async function toggleStatus() {
  const next = online.session?.status === 'open' ? 'closed' : 'open'
  failed.value = !(await online.setStatus(next))
}

async function copyLink() {
  if (!online.session) return
  try {
    await navigator.clipboard.writeText(online.session.joinUrl)
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  } catch {
    /* sem área de transferência: o link está na tela */
  }
}

async function endRaffle() {
  confirming = true
  const confirmed = await appConfirm({
    title: t('random.onlineEnd'),
    message: t('random.onlineEndConfirm'),
    confirmLabel: t('random.onlineEnd'),
    danger: true,
    zIndex: 200,
  })
  confirming = false
  if (confirmed) online.end()
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && !confirming) emit('close')
}
watch(() => props.open, async (open) => {
  window.removeEventListener('keydown', onKey)
  if (!open) return
  failed.value = false
  window.addEventListener('keydown', onKey)
  await nextTick()
  panel.value?.focus()
}, { immediate: true })
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="random-online"
      role="dialog"
      aria-modal="true"
      :aria-label="t('random.online')"
    >
      <div
        class="random-online__backdrop"
        aria-hidden="true"
        @click="emit('close')"
      />
      <div
        ref="panel"
        class="random-online__panel"
        tabindex="-1"
      >
        <header class="random-online__head">
          <h2>{{ online.session?.title || t('random.online') }}</h2>
          <button
            type="button"
            class="random-online__close"
            :aria-label="t('random.close')"
            @click="emit('close')"
          >
            <i
              class="ti ti-x"
              aria-hidden="true"
            />
          </button>
        </header>

        <form
          v-if="!online.session"
          class="random-online__form"
          @submit.prevent="openRaffle"
        >
          <p
            v-if="online.expired"
            class="random-online__alert"
            role="status"
          >
            {{ t('random.onlineExpired') }}
          </p>
          <p class="random-online__hint">
            {{ t('random.onlineIntro') }}
          </p>
          <label class="random-online__field">
            <span>{{ t('random.onlineName') }}</span>
            <input
              v-model="title"
              type="text"
              maxlength="80"
              :placeholder="t('random.onlineNamePlaceholder')"
            >
          </label>
          <label class="random-online__row">
            <span>
              {{ t('random.onlineCompanions') }}
              <small>{{ t('random.onlineCompanionsHint') }}</small>
            </span>
            <select v-model.number="maxCompanions">
              <option
                v-for="n in 11"
                :key="n"
                :value="n - 1"
              >{{ n - 1 }}</option>
            </select>
          </label>
          <label class="random-online__row">
            <span>
              {{ t('random.onlineOnePerDevice') }}
              <small>{{ t('random.onlineOnePerDeviceHint') }}</small>
            </span>
            <input
              v-model="onePerDevice"
              type="checkbox"
            >
          </label>
          <button
            type="submit"
            class="random-online__button random-online__button--primary"
            :disabled="online.busy"
          >
            {{ t('random.onlineOpen') }}
          </button>
        </form>

        <div
          v-else
          class="random-online__live"
        >
          <img
            v-if="image"
            class="random-online__qr"
            :class="{ 'random-online__qr--closed': online.session.status === 'closed' }"
            :src="image"
            :alt="t('random.onlineScan')"
          >
          <button
            type="button"
            class="random-online__link"
            :title="t('random.onlineCopy')"
            @click="copyLink"
          >
            <i
              :class="['ti', copied ? 'ti-check' : 'ti-copy']"
              aria-hidden="true"
            />
            {{ copied ? t('random.onlineCopied') : online.session.joinUrl.replace(/^https?:\/\//, '') }}
          </button>
          <p
            class="random-online__status"
            role="status"
          >
            {{ online.session.status === 'open' ? t('random.onlineStatusOpen') : t('random.onlineStatusClosed') }}
            · {{ t('random.onlineCount', { count: online.session.total }) }}
          </p>
          <p
            v-if="online.offline"
            class="random-online__alert"
            role="status"
          >
            {{ t('random.onlineOffline') }}
          </p>
          <button
            type="button"
            class="random-online__button random-online__button--primary"
            @click="online.toggleQr()"
          >
            {{ online.showingQr ? t('random.onlineHideQr') : t('random.onlineShowQr') }}
          </button>
          <div class="random-online__actions">
            <button
              type="button"
              class="random-online__button"
              :disabled="online.busy"
              @click="toggleStatus"
            >
              {{ online.session.status === 'open' ? t('random.onlinePause') : t('random.onlineResume') }}
            </button>
            <button
              type="button"
              class="random-online__button random-online__button--danger"
              @click="endRaffle"
            >
              {{ t('random.onlineEnd') }}
            </button>
          </div>
        </div>

        <p
          v-if="failed"
          class="random-online__alert"
          role="alert"
        >
          {{ t('random.onlineUnavailable') }}
        </p>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.random-online {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;

  &__backdrop { position: absolute; inset: 0; background: rgb(0 0 0 / 0.6); }

  &__panel {
    position: relative;
    width: min(27rem, 100%);
    max-height: 100%;
    overflow-y: auto;
    padding: 1.5rem;
    border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 14%, transparent);
    border-radius: 1.5rem 0 1.5rem 0;
    outline: none;
    background: var(--ds-color-surface-elevated);
    color: var(--ds-color-on-surface);
    box-sizing: border-box;
  }

  &__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 1rem;

    h2 { margin: 0; font-size: 1.15rem; font-weight: 600; overflow-wrap: anywhere; }
  }

  &__close {
    display: inline-flex;
    padding: 0.25rem;
    border: 0;
    background: transparent;
    color: var(--ds-color-on-surface-variant);
    cursor: pointer;
    font-size: 1.25rem;
  }

  &__form,
  &__live { display: flex; flex-direction: column; gap: 1rem; }

  &__live { align-items: stretch; text-align: center; }

  &__hint { margin: 0; color: var(--ds-color-on-surface-variant); font-size: 0.85rem; line-height: 1.5; }

  &__field { display: flex; flex-direction: column; gap: 0.35rem; font-size: 0.85rem; font-weight: 600; }

  &__field input,
  &__row select {
    min-height: 2.6rem;
    padding: 0 0.85rem;
    border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 18%, transparent);
    border-radius: 0.75rem 0 0.75rem 0;
    background: var(--ds-color-surface);
    color: var(--ds-color-on-surface);
    font: inherit;
    font-weight: 400;
  }

  &__row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    font-size: 0.85rem;
    font-weight: 600;

    small { display: block; color: var(--ds-color-on-surface-variant); font-weight: 400; line-height: 1.4; }

    input {
      width: 1.25rem;
      height: 1.25rem;
      flex-shrink: 0;
      accent-color: var(--ds-color-primary);
    }
  }

  &__qr {
    width: min(15rem, 100%);
    align-self: center;
    border-radius: 0.75rem;
    background: #fff;

    &--closed { opacity: 0.35; }
  }

  &__link {
    border: 0;
    background: transparent;
    color: var(--ds-color-primary);
    cursor: pointer;
    font: inherit;
    font-size: 0.85rem;
    overflow-wrap: anywhere;
  }

  &__status { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; }

  &__alert { margin: 0; color: var(--ds-color-error, #ffb4ab); font-size: 0.85rem; }
  &__panel > &__alert { margin-top: 1rem; }

  &__actions { display: flex; flex-wrap: wrap; gap: 0.75rem; }
  &__actions &__button { flex: 1 1 10rem; }

  &__button {
    min-height: 2.6rem;
    padding: 0.4rem 1rem;
    border: 1px solid color-mix(in srgb, var(--ds-color-primary) 40%, transparent);
    border-radius: 0.75rem 0 0.75rem 0;
    background: transparent;
    color: var(--ds-color-primary);
    cursor: pointer;
    font: inherit;
    font-size: 0.85rem;
    font-weight: 600;

    &:disabled { cursor: progress; opacity: 0.6; }

    &--primary { border: 0; background: var(--ds-color-primary); color: var(--ds-color-on-primary); }

    &--danger {
      border-color: color-mix(in srgb, var(--ds-color-error, #ffb4ab) 45%, transparent);
      color: var(--ds-color-error, #ffb4ab);
    }
  }
}
</style>

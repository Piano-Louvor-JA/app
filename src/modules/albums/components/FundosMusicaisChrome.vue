<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'

import FloatingPreviewTitle from '@shared/components/FloatingPreviewTitle.vue'
import MiniPlayerCloseButton from '@shared/components/MiniPlayerCloseButton.vue'
import { FLOATING_STACK_ORDER, useFloatingDrag } from '@shared/composables/useFloatingDrag'
import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'
import { isDesktopApp } from '@shared/services/desktop-bridge'

import { useFundosMusicaisPlayerStore } from '../stores/useFundosMusicaisPlayerStore'
import { useFundosVideoStore } from '../stores/useFundosVideoStore'

const FUNDOS_ROUTE = 'albums-fundos-musicais'

const route = useRoute()
const router = useRouter()
const store = useFundosMusicaisPlayerStore()
// Sempre montado: o "Vídeo automático" acompanha o fundo musical em qualquer tela.
if (isDesktopApp()) void useFundosVideoStore().reload()
const { hasSession, playing, playingTitle, currentTime, duration } = storeToRefs(store)

const onFundosRoute = computed(() => route.name === FUNDOS_ROUTE)
const dismissed = ref(false)

watch(
  () => route.name,
  () => {
    dismissed.value = false
  },
)
watch(hasSession, (active) => {
  if (active) dismissed.value = false
})

const visible = computed(() => !dismissed.value && hasSession.value && !onFundosRoute.value)

const chromeRoot = ref<HTMLElement | null>(null)
const { positionStyle, dragging, onPointerDown, resetPosition } = useFloatingDrag(
  chromeRoot,
  USER_PREFERENCE_KEYS.fundosMusicaisChromePosition,
  { stackOrder: FLOATING_STACK_ORDER.fundosMusicais },
)

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

const progressLabel = computed(
  () => `${formatClock(currentTime.value)} / ${formatClock(duration.value)}`,
)

function onCloseChrome() {
  store.stop()
  dismissed.value = true
}

async function onExpand() {
  await router.push({ name: FUNDOS_ROUTE })
}

async function onToggleAudio() {
  await store.togglePause()
}
</script>

<template>
  <div
    v-if="visible"
    ref="chromeRoot"
    class="fundos-chrome"
    :class="{ 'fundos-chrome--dragging': dragging }"
    :style="positionStyle"
    @pointerdown="onPointerDown"
  >
    <FloatingPreviewTitle label="Fundos Musicais" :detail="playingTitle || undefined" />

    <aside
      class="fundos-chrome__preview"
      title="Arraste para mover · duplo clique restaura a posição"
      @dblclick="resetPosition"
    >
      <MiniPlayerCloseButton label="Fundos Musicais" @close="onCloseChrome" />
      <p class="fundos-chrome__title">{{ playingTitle || 'Fundo musical' }}</p>
      <p class="fundos-chrome__time">{{ progressLabel }}</p>
    </aside>

    <div class="fundos-chrome__actions">
      <button
        type="button"
        class="fundos-chrome__icon-btn"
        :aria-label="playing ? 'Pausar' : 'Tocar'"
        :title="playing ? 'Pausar' : 'Tocar'"
        @click="onToggleAudio"
      >
        <i class="ti" :class="playing ? 'ti-player-pause' : 'ti-player-play'" aria-hidden="true" />
      </button>

      <button
        type="button"
        class="fundos-chrome__icon-btn"
        aria-label="Abrir Fundos Musicais"
        title="Abrir Fundos Musicais"
        @click="onExpand"
      >
        <i class="ti ti-arrows-maximize" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
.fundos-chrome {
  position: fixed;
  right: 2rem;
  bottom: calc(var(--ds-dock-height, 5.5rem) + 1.25rem);
  z-index: 111;
  display: flex;
  align-items: flex-end;
  gap: 0.75rem;
  pointer-events: none;
  user-select: none;
  touch-action: none;
}

.fundos-chrome__preview {
  position: relative;
  width: 14rem;
  min-height: 5.5rem;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 0.35rem;
  padding: 0.85rem;
  border-radius: 0.75rem 0 0.75rem 0;
  background: rgb(0 0 0 / 0.88);
  border: 1px solid rgb(255 255 255 / 0.2);
  box-shadow: 0 16px 40px rgb(0 0 0 / 0.45);
  pointer-events: auto;
  cursor: grab;
}

.fundos-chrome__title {
  margin: 0;
  color: #fff;
  font-size: 0.85rem;
  font-weight: 600;
  line-height: 1.3;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.fundos-chrome__time {
  margin: 0;
  color: #fb8c00;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.fundos-chrome__actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  pointer-events: auto;
}

.fundos-chrome--dragging,
.fundos-chrome--dragging .fundos-chrome__preview {
  cursor: grabbing;
}

.fundos-chrome__icon-btn {
  width: 2.5rem;
  height: 2.5rem;
  border: 1px solid color-mix(in srgb, #fff 18%, transparent);
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--ds-color-surface-card) 88%, transparent);
  color: var(--ds-color-on-surface);
  cursor: pointer;
  transition: transform 160ms ease, background-color 160ms ease;

  .ti {
    font-size: 1.25rem;
    line-height: 1;
  }

  &:hover {
    transform: scale(1.06);
    background: color-mix(in srgb, var(--ds-color-primary) 28%, transparent);
  }
}
</style>

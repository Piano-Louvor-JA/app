<script setup lang="ts">
/**
 * Bolinha de atalho (Ctrl+X) no canto do botão.
 * Clique inicia captura; em captura mostra legenda Ctrl+letra/número.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { subscribeModuleShortcuts } from '@shared/composables/useModuleShortcuts'
import {
  formatCtrlShortcut,
  getHideShortcutBadges,
  getShortcutsEnabled,
  normalizeShortcutKey,
  type ModuleShortcutId,
} from '@shared/services/module-shortcuts'

const props = withDefaults(
  defineProps<{
    shortcutId: ModuleShortcutId
    /** Letra/dígito atual (sem "Ctrl+"). */
    shortcutKey: string
    /** Rótulo amigável do recurso (ex.: "YouTube") p/ aria. */
    label: string
    /** Sempre visível (mapa de atalhos), ignora “ocultar badges”. */
    pinned?: boolean
  }>(),
  { pinned: false },
)

const emit = defineEmits<{
  /** Nova tecla capturada (já normalizada). */
  change: [key: string]
  /** Pedido de captura cancelado (Esc / blur). */
  cancel: []
}>()

const { t } = useI18n()
const hideBadges = ref(getHideShortcutBadges())
const enabled = ref(getShortcutsEnabled())
// Atalhos desligados: nenhuma bolinha nos botões (o mapa continua mostrando).
const visible = computed(() => props.pinned || (enabled.value && !hideBadges.value))
const capturing = ref(false)
let stopHideSubscribe: (() => void) | null = null

onMounted(() => {
  stopHideSubscribe = subscribeModuleShortcuts(() => {
    hideBadges.value = getHideShortcutBadges()
    enabled.value = getShortcutsEnabled()
  })
})
onBeforeUnmount(() => {
  stopHideSubscribe?.()
  stopHideSubscribe = null
})
/** Evita cancelar no mesmo gesto de clique que abriu a captura. */
const captureArmed = ref(false)
const rootEl = ref<HTMLElement | null>(null)
const legendStyle = ref<Record<string, string>>({})

/** Bolinha mostra só a tecla (como no print); o title traz Ctrl+… */
const display = computed(() => (capturing.value ? '…' : props.shortcutKey))

const title = computed(() =>
  capturing.value
    ? t('shortcuts.captureHint')
    : t('shortcuts.badgeTitle', {
        action: props.label,
        combo: formatCtrlShortcut(props.shortcutKey),
      }),
)

function placeLegend() {
  const el = rootEl.value
  if (!el || typeof window === 'undefined') return
  const rect = el.getBoundingClientRect()
  const gap = 8
  const maxWidth = 260
  let left = rect.left + rect.width / 2 - maxWidth / 2
  left = Math.max(8, Math.min(left, window.innerWidth - maxWidth - 8))
  let top = rect.bottom + gap
  if (top + 88 > window.innerHeight) {
    top = Math.max(8, rect.top - gap - 88)
  }
  legendStyle.value = {
    top: `${Math.round(top)}px`,
    left: `${Math.round(left)}px`,
    width: `${maxWidth}px`,
  }
}

async function startCapture(event: MouseEvent) {
  event.preventDefault()
  event.stopPropagation()
  captureArmed.value = false
  capturing.value = true
  await nextTick()
  placeLegend()
  // Libera o cancelamento por clique fora só no próximo tick.
  window.setTimeout(() => {
    if (capturing.value) captureArmed.value = true
  }, 0)
}

function endCapture(cancelled: boolean) {
  if (!capturing.value) return
  capturing.value = false
  captureArmed.value = false
  if (cancelled) emit('cancel')
}

function onKeyDown(event: KeyboardEvent) {
  if (!capturing.value) return
  event.preventDefault()
  event.stopPropagation()

  if (event.key === 'Escape') {
    endCapture(true)
    return
  }

  // Durante a captura: Ctrl + letra/número (como a legenda pede).
  // Também aceita só a tecla se Ctrl ainda não estiver pressionado — o atalho
  // salvo continua sendo Ctrl+tecla na execução.
  const key = normalizeShortcutKey(event.key)
  if (!key) return
  if (event.altKey || event.metaKey) return

  capturing.value = false
  emit('change', key)
}

function onDocPointerDown(event: MouseEvent) {
  if (!capturing.value || !captureArmed.value) return
  const el = event.target
  if (el instanceof Node && rootEl.value?.contains(el)) return
  if (el instanceof Element && el.closest('.shortcut-badge__legend')) return
  endCapture(true)
}

function onResize() {
  if (capturing.value) placeLegend()
}

watch(capturing, (on) => {
  if (on) void nextTick(placeLegend)
})

onMounted(() => {
  window.addEventListener('keydown', onKeyDown, true)
  document.addEventListener('pointerdown', onDocPointerDown, true)
  window.addEventListener('resize', onResize)
  window.addEventListener('scroll', onResize, true)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown, true)
  document.removeEventListener('pointerdown', onDocPointerDown, true)
  window.removeEventListener('resize', onResize)
  window.removeEventListener('scroll', onResize, true)
})
</script>

<template>
  <template v-if="visible">
    <button
      ref="rootEl"
      type="button"
      class="shortcut-badge"
      :class="{ 'shortcut-badge--capturing': capturing }"
      :data-testid="`shortcut-badge-${shortcutId}`"
      :aria-label="title"
      :title="title"
      :aria-expanded="capturing"
      @click="startCapture"
    >
      <span class="shortcut-badge__text">{{ display }}</span>
    </button>

    <Teleport to="body">
      <div
        v-if="capturing"
        class="shortcut-badge__legend"
        role="status"
        data-testid="shortcut-badge-legend"
        :style="legendStyle"
      >
        <p class="shortcut-badge__legend-title">
          {{ t('shortcuts.captureLegendTitle') }}
        </p>
        <p class="shortcut-badge__legend-body">
          {{ t('shortcuts.captureLegendBody') }}
        </p>
        <p class="shortcut-badge__legend-combo" aria-hidden="true">
          Ctrl + <span>A–Z</span> / <span>0–9</span>
        </p>
      </div>
    </Teleport>
  </template>
</template>

<style scoped>
.shortcut-badge {
  position: absolute;
  top: -0.45rem;
  right: -0.45rem;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.55rem;
  height: 1.55rem;
  padding: 0 0.28rem;
  border: 2px solid color-mix(in srgb, var(--ds-color-surface, #121212) 55%, transparent);
  border-radius: 999px;
  background: var(--ds-color-primary, #ff8a3d);
  color: var(--ds-color-on-primary, #1a1208);
  font: inherit;
  font-size: 0.62rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1;
  cursor: pointer;
  box-shadow: 0 1px 4px color-mix(in srgb, var(--ds-color-primary, #ff8a3d) 45%, transparent);
  transition:
    transform 120ms ease,
    filter 120ms ease,
    background-color 120ms ease,
    color 120ms ease,
    box-shadow 120ms ease;
}

.shortcut-badge:hover {
  filter: brightness(1.08);
  transform: scale(1.06);
}

.shortcut-badge:focus-visible {
  outline: 2px solid var(--ds-color-primary, #ff8a3d);
  outline-offset: 2px;
}

.shortcut-badge--capturing {
  background: color-mix(in srgb, var(--ds-color-primary, #ff8a3d) 72%, #fff);
  color: var(--ds-color-on-primary, #1a1208);
  animation: shortcut-badge-pulse 0.9s ease infinite;
}

.shortcut-badge__text {
  pointer-events: none;
  white-space: nowrap;
}

@keyframes shortcut-badge-pulse {
  0%,
  100% {
    transform: scale(1);
  }
  50% {
    transform: scale(1.08);
  }
}
</style>

<!-- Legenda no body (Teleport): sem scoped para o class no portal. -->
<style>
.shortcut-badge__legend {
  position: fixed;
  z-index: 5000;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.7rem 0.85rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-outline, #fff) 18%, transparent);
  border-radius: 10px;
  background: color-mix(in srgb, var(--ds-color-surface-card, #201f1f) 96%, #000);
  color: var(--ds-color-on-surface, #f5f5f5);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
  pointer-events: auto;
}

.shortcut-badge__legend-title {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--ds-color-primary, #ff8a3d);
}

.shortcut-badge__legend-body {
  margin: 0;
  font-size: 0.78rem;
  line-height: 1.35;
  opacity: 0.92;
}

.shortcut-badge__legend-combo {
  margin: 0.15rem 0 0;
  font-size: 0.8rem;
  font-weight: 800;
  letter-spacing: 0.02em;
  color: var(--ds-color-primary, #ff8a3d);
}

.shortcut-badge__legend-combo span {
  display: inline-block;
  padding: 0.05rem 0.35rem;
  border-radius: 4px;
  background: color-mix(in srgb, var(--ds-color-primary, #ff8a3d) 22%, transparent);
  color: var(--ds-color-on-surface, #f5f5f5);
}
</style>

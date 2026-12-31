<script setup lang="ts">
// SPEC editor-tour-guia v1.1.0 D14: "Guia completo" abre aqui, no idioma ativo, offline.
// Padrão do CodeOfConductDialog (role=dialog, foco preso/devolvido, Esc/fundo/botão) + índice por seção.
// Somente leitura (RF-31): não toca store de mídia/prefs nem áudio; teclas do editor não vazam.
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { loadGuide } from './guideContent'
import { renderGuide, type RenderedGuide } from './renderGuide'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const { t, locale } = useI18n()

const RTL_LOCALES = new Set(['ar'])
const TITLE_ID = 'editor-guide-title'

const panelEl = ref<HTMLElement | null>(null)
const bodyEl = ref<HTMLElement | null>(null)
const rendered = ref<RenderedGuide | null>(null)
const failed = ref(false)
let trigger: HTMLElement | null = null
let seq = 0

const dir = computed(() => (RTL_LOCALES.has(String(locale.value)) ? 'rtl' : 'ltr'))

async function load(): Promise<void> {
  const mine = ++seq
  rendered.value = null
  failed.value = false
  try {
    const { md, assets } = await loadGuide(String(locale.value))
    if (mine !== seq) return // idioma mudou/fechou no meio do carregamento
    rendered.value = renderGuide(md, { assets })
  } catch {
    if (mine === seq) failed.value = true // erro tratado: nunca cai em guia de outro idioma
  }
}

function focusables(): HTMLElement[] {
  return Array.from(panelEl.value?.querySelectorAll<HTMLElement>('button, [tabindex="0"]') ?? [])
}

/**
 * Capture em `document`, enquanto aberto: o modal é dono do teclado. A captura em `document` roda ANTES
 * da captura em `window` (atalhos globais Ctrl+1…7, Ctrl+N/L, navegação por histórico) e da bolha do editor
 * (Espaço/Enter/K/J/M/Backspace/setas) — nada disso chega ao editor nem ao tour.
 */
function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopImmediatePropagation()
    emit('close')
    return
  }
  if (e.key === 'Tab') {
    const els = focusables()
    if (els.length === 0) return
    // Tab é sempre resolvido aqui (nunca nativo): o foco pode estar num título (tabindex=-1) ou fora da lista.
    e.preventDefault()
    e.stopImmediatePropagation()
    const active = document.activeElement as HTMLElement | null
    let i = active ? els.indexOf(active) : -1
    if (i < 0 && active) {
      // elemento fora da lista (título do índice): segue pelo próximo/anterior em ordem de documento
      const after = els.findIndex((el) => active.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)
      i = e.shiftKey ? (after < 0 ? els.length : after) : after - 1
      if (after < 0 && !e.shiftKey) i = els.length - 1
    }
    const next = e.shiftKey ? i - 1 : i + 1
    els[(next + els.length) % els.length]!.focus()
    return
  }
  // Enter/Espaço em botão = ativação nativa do botão; o resto não vaza para o editor.
  const el = e.target as HTMLElement | null
  const native = el?.tagName === 'BUTTON' && (e.key === 'Enter' || e.key === ' ')
  if (!native) e.stopImmediatePropagation()
  else e.stopPropagation()
}

function goTo(id: string): void {
  const el = bodyEl.value?.querySelector<HTMLElement>(`#${id}`)
  if (!el) return
  el.setAttribute('tabindex', '-1')
  el.scrollIntoView?.({ block: 'start' })
  el.focus({ preventScroll: true })
}

function onBodyClick(e: MouseEvent): void {
  const a = (e.target as HTMLElement | null)?.closest('a')
  if (!a) return
  const href = a.getAttribute('href') ?? ''
  if (href.startsWith('#')) {
    e.preventDefault()
    goTo(href.slice(1))
  } else if (href.startsWith('https://')) {
    // Electron: setWindowOpenHandler → shell.openExternal; nunca navega a janela do app.
    e.preventDefault()
    window.open(href, '_blank', 'noopener,noreferrer')
  }
}

watch(
  () => props.open,
  async (open) => {
    if (open) {
      trigger = document.activeElement as HTMLElement | null
      document.addEventListener('keydown', onKeydown, true)
      void load()
      await nextTick()
      panelEl.value?.querySelector<HTMLElement>('[data-testid="guide-close"]')?.focus()
    } else {
      document.removeEventListener('keydown', onKeydown, true)
      seq++
      const el = trigger
      trigger = null
      await nextTick()
      el?.focus?.() // devolve o foco ao botão Ajuda
    }
  },
  { immediate: true },
)

watch(locale, () => {
  if (props.open) void load()
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown, true)
  seq++
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="guide-dialog"
      role="dialog"
      aria-modal="true"
      data-testid="guide-dialog"
      :dir="dir"
      :aria-labelledby="TITLE_ID"
    >
      <div
        class="guide-dialog__backdrop"
        data-testid="guide-backdrop"
        aria-hidden="true"
        @click="emit('close')"
      />
      <div
        ref="panelEl"
        class="guide-dialog__panel"
      >
        <header class="guide-dialog__head">
          <h2
            :id="TITLE_ID"
            class="guide-dialog__title"
          >
            <i
              class="ti ti-book"
              aria-hidden="true"
            />
            {{ rendered?.title ?? '' }}
          </h2>
          <button
            type="button"
            class="guide-dialog__close"
            data-testid="guide-close"
            :aria-label="t('media.editor.guide.close')"
            :title="t('media.editor.guide.close')"
            @click="emit('close')"
          >
            <i
              class="ti ti-x"
              aria-hidden="true"
            />
          </button>
        </header>

        <p
          v-if="failed"
          class="guide-dialog__error"
          data-testid="guide-error"
          role="alert"
        >
          {{ t('media.editor.guide.error') }}
        </p>

        <div
          v-else-if="rendered"
          class="guide-dialog__layout"
        >
          <nav
            class="guide-dialog__toc"
            data-testid="guide-toc"
            :aria-label="t('media.editor.guide.toc')"
          >
            <button
              v-for="s in rendered.toc"
              :key="s.id"
              type="button"
              class="guide-dialog__toc-item"
              @click="goTo(s.id)"
            >
              {{ s.text }}
            </button>
          </nav>
          <!-- eslint-disable vue/no-v-html -- HTML gerado por renderGuide: texto escapado + DOMPurify (allowlist), D13 -->
          <div
            ref="bodyEl"
            class="guide-dialog__body"
            data-testid="guide-body"
            tabindex="0"
            v-html="rendered.html"
            @click="onBodyClick"
          />
          <!-- eslint-enable vue/no-v-html -->
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.guide-dialog {
  position: fixed;
  inset: 0;
  /* acima do rules-dialog (90), do CoC (100) e do tour */
  z-index: 110;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.5rem;
}

.guide-dialog__backdrop {
  position: absolute;
  inset: 0;
  background: rgb(0 0 0 / 55%);
}

.guide-dialog__panel {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 62rem;
  height: min(88vh, 100%);
  padding: 1.25rem 1.5rem;
  border-radius: var(--ds-radius-lg);
  border: 1px solid var(--ds-color-outline-strong);
  background: var(--ds-color-surface-elevated);
  box-shadow: 0 24px 48px rgb(0 0 0 / 40%);
}

.guide-dialog__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 0.75rem;
}

.guide-dialog__title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  color: var(--ds-color-on-surface);
  font-size: 18px;
  font-weight: 600;
}

.guide-dialog__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: 0.5rem;
  background: transparent;
  color: var(--ds-color-on-surface);
  cursor: pointer;
}

.guide-dialog__close:hover,
.guide-dialog__close:focus-visible {
  background: var(--ds-color-surface-container-high);
}

.guide-dialog__error {
  margin: 1rem 0;
  color: var(--ds-color-on-surface);
}

.guide-dialog__layout {
  display: grid;
  grid-template-columns: 14rem minmax(0, 1fr);
  gap: 1rem;
  min-height: 0;
  flex: 1 1 auto;
}

.guide-dialog__toc {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  overflow-y: auto;
  padding-inline-end: 0.5rem;
  border-inline-end: 1px solid var(--ds-color-outline-strong);
}

.guide-dialog__toc-item {
  padding: 0.4rem 0.5rem;
  border: 0;
  border-radius: 0.5rem;
  background: transparent;
  color: var(--ds-color-on-surface-variant);
  font-size: 13px;
  text-align: start;
  cursor: pointer;
}

.guide-dialog__toc-item:hover,
.guide-dialog__toc-item:focus-visible {
  background: var(--ds-color-surface-container-high);
  color: var(--ds-color-on-surface);
}

.guide-dialog__body {
  min-height: 0;
  overflow-y: auto;
  padding-inline-end: 0.5rem;
  color: var(--ds-color-on-surface-variant);
  font-size: 14px;
  line-height: 1.6;
}

.guide-dialog__body :deep(h1),
.guide-dialog__body :deep(h2) {
  margin: 1.25rem 0 0.5rem;
  color: var(--ds-color-on-surface);
  font-weight: 600;
}

.guide-dialog__body :deep(h1) {
  font-size: 20px;
}

.guide-dialog__body :deep(h2) {
  font-size: 16px;
}

.guide-dialog__body :deep(p),
.guide-dialog__body :deep(ul),
.guide-dialog__body :deep(ol) {
  margin: 0 0 0.7rem;
}

.guide-dialog__body :deep(img) {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 0.75rem 0;
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: 0.5rem;
}

.guide-dialog__body :deep(blockquote) {
  margin: 0.75rem 0;
  padding-inline-start: 0.75rem;
  border-inline-start: 3px solid var(--ds-color-primary);
  font-style: italic;
}

.guide-dialog__body :deep(table) {
  width: 100%;
  margin: 0.75rem 0;
  border-collapse: collapse;
  font-size: 13px;
}

.guide-dialog__body :deep(th),
.guide-dialog__body :deep(td) {
  padding: 0.35rem 0.5rem;
  border: 1px solid var(--ds-color-outline-strong);
  text-align: start;
  vertical-align: top;
}

/* atalhos e código sempre da esquerda para a direita, inclusive em árabe */
.guide-dialog__body :deep(code) {
  direction: ltr;
  unicode-bidi: isolate;
  padding: 0.05rem 0.3rem;
  border-radius: 0.3rem;
  background: var(--ds-color-surface-container-high);
  color: var(--ds-color-on-surface);
  font-size: 0.92em;
}

.guide-dialog__body :deep(hr) {
  margin: 1rem 0;
  border: 0;
  border-top: 1px solid var(--ds-color-outline-strong);
}

@media (max-width: 760px) {
  .guide-dialog__layout {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
  }

  .guide-dialog__toc {
    flex-direction: row;
    flex-wrap: wrap;
    max-height: 5.5rem;
    border-inline-end: 0;
  }
}
</style>

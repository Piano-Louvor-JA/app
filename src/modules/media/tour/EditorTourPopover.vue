<script setup lang="ts">
// EDITOR-TOUR A2 (SPEC-editor-tour-guia v1.0.0): spotlight CSS + popover. Somente leitura (D5).
// RF-2 controles · RF-3 teclado/a11y · RF-4 acompanha scroll/resize · RF-12 <900px.
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { findTourTarget, type EditorTourStep } from './useEditorTour'

const props = defineProps<{
  step: EditorTourStep
  index: number
  total: number
  isFirst: boolean
  isLast: boolean
  empty: boolean
  /** elemento que abriu o tour (Ajuda): recebe o foco ao fechar (RF-3). */
  returnFocus?: HTMLElement | null
}>()
const emit = defineEmits<{ next: []; back: []; skip: [] }>()

const { t, locale } = useI18n()
// RFC-P6: o app não tem RTL global; o popover (teleportado ao body) define a própria direção.
const dir = computed(() => (String(locale.value) === 'ar' ? 'rtl' : 'ltr'))
const dialogEl = ref<HTMLElement | null>(null)
const nextBtn = ref<HTMLButtonElement | null>(null)
const rect = ref<{ top: number; left: number; width: number; height: number } | null>(null)
const pop = ref<{ top: number; left: number }>({ top: 16, left: 16 })

const PAD = 6
const GAP = 12
const uid = `editor-tour-${useId()}`
const titleId = `${uid}-title`
const descId = `${uid}-desc`

const title = computed(() => t(`media.editor.tour.steps.${props.step.id}.title`))
const text = computed(() => t(`media.editor.tour.steps.${props.step.id}.text`))
const counter = computed(() => t('media.editor.tour.counter', { n: props.index + 1, total: props.total }))
const announce = computed(() => `${counter.value}. ${title.value}. ${text.value}`)

let target: HTMLElement | null = null
let prevDescribedBy: string | null = null

function clearTargetAria(): void {
  if (!target) return
  if (prevDescribedBy == null) target.removeAttribute('aria-describedby')
  else target.setAttribute('aria-describedby', prevDescribedBy)
  target = null
  prevDescribedBy = null
}

function place(): void {
  const el = target
  if (!el) return
  const r = el.getBoundingClientRect()
  rect.value = { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 }
  const dlg = dialogEl.value
  const vw = window.innerWidth
  const vh = window.innerHeight
  const pw = Math.min(dlg?.offsetWidth ?? 320, vw - 16)
  const ph = dlg?.offsetHeight ?? 180
  // RF-12: abaixo do alvo se couber, senão acima, senão fixa no fim da viewport; sempre dentro dela.
  let top = r.bottom + PAD + GAP
  let left = Math.min(Math.max(8, r.left + r.width / 2 - pw / 2), vw - pw - 8)
  if (top + ph > vh - 8) top = r.top - PAD - GAP - ph
  if (top < 8) {
    // alvo alto (ex.: lateral): ao lado dele, sem cobri-lo; senão cola no fim da viewport
    const right = r.right + PAD + GAP
    const leftSide = r.left - PAD - GAP - pw
    if (right + pw <= vw - 8) {
      left = right
      top = Math.min(Math.max(8, r.top), vh - ph - 8)
    } else if (leftSide >= 8) {
      left = leftSide
      top = Math.min(Math.max(8, r.top), vh - ph - 8)
    } else top = Math.max(8, vh - ph - 8)
  }
  pop.value = { top, left }
}

async function focusStep(): Promise<void> {
  clearTargetAria()
  target = findTourTarget(props.step.target)
  if (target) {
    prevDescribedBy = target.getAttribute('aria-describedby')
    target.setAttribute('aria-describedby', descId)
    // RF-4: alvo fora da viewport => centraliza.
    target.scrollIntoView?.({ block: 'center', inline: 'nearest' })
  }
  await nextTick()
  place()
  nextBtn.value?.focus()
}

let raf = 0
function schedulePlace(): void {
  cancelAnimationFrame(raf)
  raf = requestAnimationFrame(place)
}

watch(() => props.step.target, () => void focusStep(), { immediate: true, flush: 'post' })

window.addEventListener('resize', schedulePlace)
window.addEventListener('scroll', schedulePlace, true)
// RF-4: troca de layout (Piano↔Clássico) muda a geometria sem resize/scroll.
let ro: ResizeObserver | null = null
if (typeof ResizeObserver !== 'undefined') {
  ro = new ResizeObserver(schedulePlace)
  ro.observe(document.body)
}

onBeforeUnmount(() => {
  window.removeEventListener('resize', schedulePlace)
  window.removeEventListener('scroll', schedulePlace, true)
  document.removeEventListener('keydown', onKeydown, true)
  ro?.disconnect()
  cancelAnimationFrame(raf)
  clearTargetAria()
  props.returnFocus?.focus?.()
})

function focusables(): HTMLElement[] {
  return dialogEl.value
    ? [...dialogEl.value.querySelectorAll<HTMLElement>('button:not([disabled])')]
    : []
}

function onKeydown(e: KeyboardEvent): void {
  // Enter em botão = ativação nativa; fora dele = próximo (RF-3).
  if (e.key === 'Enter') {
    if ((e.target as HTMLElement | null)?.tagName === 'BUTTON') return
    e.preventDefault()
    e.stopPropagation()
    emit('next')
    return
  }
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    emit('skip')
  } else if (e.key === 'ArrowRight') {
    e.preventDefault()
    emit('next')
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault()
    emit('back')
  } else if (e.key === 'Tab') {
    // focus trap (RF-3)
    const f = focusables()
    if (f.length === 0) return
    const first = f[0]
    const last = f[f.length - 1]
    const activeEl = document.activeElement
    if (e.shiftKey && (activeEl === first || !dialogEl.value?.contains(activeEl))) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && (activeEl === last || !dialogEl.value?.contains(activeEl))) {
      e.preventDefault()
      first.focus()
    }
  }
}
// Escopo de documento (capture): o foco pode cair no BODY (clique no shield) e o tour
// precisa continuar respondendo a Esc/setas; Tab continua preso no popover.
document.addEventListener('keydown', onKeydown, true)

const spotStyle = computed(() =>
  rect.value
    ? {
        top: `${rect.value.top}px`,
        left: `${rect.value.left}px`,
        width: `${rect.value.width}px`,
        height: `${rect.value.height}px`,
      }
    : { display: 'none' },
)
</script>

<template>
  <Teleport to="body">
    <div
      class="etour"
      data-testid="editor-tour"
    >
      <!-- D5: captura cliques — alvos ficam inertes durante o tour. -->
      <div
        class="etour__shield"
        aria-hidden="true"
        @mousedown.prevent="nextBtn?.focus()"
      />
      <div
        class="etour__spot"
        data-testid="editor-tour-spot"
        :style="spotStyle"
        aria-hidden="true"
      />
      <div
        :id="uid"
        ref="dialogEl"
        class="etour__pop"
        data-testid="editor-tour-popover"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        :aria-describedby="descId"
        :dir="dir"
        :style="{ top: `${pop.top}px`, left: `${pop.left}px` }"
      >
        <header class="etour__head">
          <span
            class="etour__counter"
            data-testid="editor-tour-counter"
          >{{ counter }}</span>
          <button
            type="button"
            class="etour__x"
            data-testid="editor-tour-close"
            :aria-label="t('media.editor.tour.close')"
            :title="t('media.editor.tour.close')"
            @click="emit('skip')"
          >
            <i
              class="ti ti-x"
              aria-hidden="true"
            />
          </button>
        </header>
        <h2
          :id="titleId"
          class="etour__title"
        >
          {{ title }}
        </h2>
        <p
          :id="descId"
          class="etour__text"
        >
          {{ text }}
        </p>
        <p
          v-if="empty && isLast"
          class="etour__note"
          data-testid="editor-tour-empty-note"
        >
          {{ t('media.editor.tour.emptyDone') }}
        </p>
        <!-- RF-3: anúncio do passo para leitores de tela -->
        <span
          class="etour__live"
          aria-live="polite"
          role="status"
        >{{ announce }}</span>
        <footer class="etour__foot">
          <button
            type="button"
            class="etour__btn etour__btn--ghost"
            data-testid="editor-tour-skip"
            @click="emit('skip')"
          >
            {{ t('media.editor.tour.skip') }}
          </button>
          <span class="etour__spacer" />
          <button
            v-if="!isFirst"
            type="button"
            class="etour__btn"
            data-testid="editor-tour-back"
            @click="emit('back')"
          >
            {{ t('media.editor.tour.back') }}
          </button>
          <button
            ref="nextBtn"
            type="button"
            class="etour__btn etour__btn--primary"
            data-testid="editor-tour-next"
            @click="emit('next')"
          >
            {{ isLast ? t('media.editor.tour.finish') : t('media.editor.tour.next') }}
          </button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.etour {
  position: fixed;
  inset: 0;
  z-index: 2600;
}

.etour__shield {
  position: absolute;
  inset: 0;
  background: transparent;
}

/* Spotlight: o recorte é o próprio elemento; a sombra gigante escurece o resto. */
.etour__spot {
  position: fixed;
  border-radius: var(--ds-radius-sm, 8px);
  box-shadow:
    0 0 0 2px var(--ds-color-primary),
    0 0 0 9999px rgb(0 0 0 / 62%);
  pointer-events: none;
  transition:
    top 0.18s ease,
    left 0.18s ease,
    width 0.18s ease,
    height 0.18s ease;
}

.etour__pop {
  position: fixed;
  box-sizing: border-box;
  width: min(22rem, calc(100vw - 1rem));
  max-height: calc(100vh - 1rem);
  overflow: auto;
  padding: 0.85rem 1rem;
  background: var(--ds-color-surface-card);
  color: var(--ds-color-on-surface);
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: var(--ds-radius-md, 12px 0 12px 0);
  box-shadow: 0 10px 30px rgb(0 0 0 / 45%);
}

.etour__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.etour__counter {
  font-size: 0.75rem;
  color: var(--ds-color-on-surface);
  opacity: 0.8;
}

.etour__x {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  background: transparent;
  color: var(--ds-color-on-surface);
  border: 1px solid transparent;
  border-radius: var(--ds-radius-sm, 8px);
  cursor: pointer;
}

.etour__title {
  margin: 0.25rem 0;
  font-size: 1rem;
}

.etour__text,
.etour__note {
  margin: 0 0 0.6rem;
  font-size: 0.875rem;
  line-height: 1.45;
}

.etour__note {
  color: var(--ds-color-primary);
}

.etour__live {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.etour__foot {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.etour__spacer {
  flex: 1;
}

.etour__btn {
  min-height: 2.25rem;
  padding: 0.35rem 0.8rem;
  background: transparent;
  color: var(--ds-color-on-surface);
  border: 1px solid var(--ds-color-outline-strong);
  border-radius: var(--ds-radius-sm, 8px);
  cursor: pointer;
}

.etour__btn--ghost {
  border-color: transparent;
  text-decoration: underline;
}

.etour__btn--primary {
  background: var(--ds-color-primary);
  color: var(--ds-color-on-primary, #000);
  border-color: var(--ds-color-primary);
  font-weight: 600;
}

.etour__btn:focus-visible,
.etour__x:focus-visible {
  outline: 2px solid var(--ds-color-primary);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .etour__spot {
    transition: none;
  }
}
</style>

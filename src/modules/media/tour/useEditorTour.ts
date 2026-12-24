import { computed, ref } from 'vue'

import { getUserPreference, setUserPreference } from '@shared/services/user-preferences'

/** Chave em `user-preferences` (local, não sincroniza). */
export const EDITOR_TOUR_PREF_KEY = 'editorTour.v1'

export interface EditorTourState {
  seenAt?: number
  skippedAt?: number
}

export interface EditorTourStep {
  /** valor de `data-tour` do alvo */
  target: string
  /** chave i18n sob `media.editor.tour.steps.<id>` (title/text) */
  id: string
  /** presente no estado vazio (sem música selecionada)? */
  emptyOk?: boolean
}

/** Ordem = SPEC §6, ajustada ao BUILD (lateral ContentAside no lugar de coleção/+/música). */
export const EDITOR_TOUR_STEPS: readonly EditorTourStep[] = [
  { id: 'aside', target: 'content-aside', emptyOk: true },
  { id: 'onboarding', target: 'editor-onboarding', emptyOk: true },
  { id: 'paste', target: 'paste-lyric' },
  { id: 'stanza', target: 'add-stanza' },
  { id: 'time', target: 'stanza-time' },
  { id: 'bg', target: 'stanza-bg' },
  { id: 'preview', target: 'editor-preview' },
  { id: 'player', target: 'editor-player' },
  { id: 'layout', target: 'editor-layout-switch' },
  { id: 'shortcuts', target: 'editor-shortcuts-hint' },
]

export function findTourTarget(target: string): HTMLElement | null {
  const el = document.querySelector<HTMLElement>(`[data-tour="${target}"]`)
  if (!el) return null
  // Presente mas oculto (v-show/display:none) = ausente (RF-7). jsdom não tem layout: só
  // descarta quando o estilo inline/computado diz display:none.
  if (el.hidden || getComputedStyle(el).display === 'none') return null
  return el
}

function readState(): EditorTourState {
  try {
    const v = getUserPreference<unknown>(EDITOR_TOUR_PREF_KEY)
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {}
    const o = v as Record<string, unknown>
    const out: EditorTourState = {}
    if (typeof o.seenAt === 'number') out.seenAt = o.seenAt
    if (typeof o.skippedAt === 'number') out.skippedAt = o.skippedAt
    return out
  } catch {
    return {}
  }
}

function writeState(next: EditorTourState): void {
  try {
    setUserPreference(EDITOR_TOUR_PREF_KEY, next)
  } catch {
    // sem persistência: o tour continua reabrível (RF-8)
  }
}

/**
 * Tour contextual do Editor de Letras (SPEC-editor-tour-guia v1.0.0).
 * Somente leitura (D5): só consulta o DOM e grava `editorTour.v1`.
 */
export function useEditorTour() {
  const active = ref(false)
  const index = ref(0)
  const steps = ref<readonly EditorTourStep[]>([])
  const empty = ref(false)
  const state = ref<EditorTourState>(readState())

  const total = computed(() => steps.value.length)
  const current = computed(() => (active.value ? (steps.value[index.value] ?? null) : null))
  const isFirst = computed(() => index.value === 0)
  const isLast = computed(() => index.value === steps.value.length - 1)

  function start(): boolean {
    // D6: sem música selecionada => `editor-onboarding` existe e a área de edição não.
    empty.value = findTourTarget('editor-onboarding') !== null
    const base = empty.value ? EDITOR_TOUR_STEPS.filter((s) => s.emptyOk) : EDITOR_TOUR_STEPS
    // RF-7: alvo ausente => passo omitido.
    const present = base.filter((s) => findTourTarget(s.target) !== null)
    if (present.length === 0) return false
    steps.value = present
    index.value = 0
    active.value = true
    return true
  }

  function close(): void {
    active.value = false
  }

  function next(): void {
    if (!active.value) return
    if (isLast.value) {
      finish()
      return
    }
    index.value += 1
  }

  function back(): void {
    if (!active.value || isFirst.value) return
    index.value -= 1
  }

  /** Concluir: marca seenAt (RF-6). */
  function finish(): void {
    state.value = { seenAt: Date.now() }
    writeState(state.value)
    close()
  }

  /** Pular/Fechar/Esc: marca skippedAt (RF-6). */
  function skip(): void {
    state.value = { skippedAt: Date.now() }
    writeState(state.value)
    close()
  }

  return { active, index, steps, empty, state, total, current, isFirst, isLast, start, next, back, skip, finish }
}

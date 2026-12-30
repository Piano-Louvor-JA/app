import { defineStore, getActivePinia } from 'pinia'
import { reactive, ref, type UnwrapRef } from 'vue'

import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'
import { getUserPreference, setUserPreference } from '@shared/services/user-preferences'

/** F1 (SPEC v1.6.0): piano, classic e slides (grade 3-4 colunas). Flute/Violin fora. */
export const EDITOR_LAYOUT_IDS = ['piano', 'classic', 'slides'] as const
export type EditorLayoutId = (typeof EDITOR_LAYOUT_IDS)[number]

function isLayoutId(v: unknown): v is EditorLayoutId {
  return typeof v === 'string' && (EDITOR_LAYOUT_IDS as readonly string[]).includes(v)
}

/**
 * Layout do Editor de Letras. Local ao dispositivo (não entra no sync .louvorja).
 * Ausente/inválido = piano (o layout atual, DOM/CSS inalterados).
 */
function setup() {
  const layout = ref<EditorLayoutId>('piano')
  const chosen = ref(false)
  let hydrated = false

  function hydrate(): void {
    if (hydrated) return
    hydrated = true
    // Armazenamento bloqueado/corrompido nunca derruba o editor: cai em piano.
    try {
      const saved = getUserPreference<unknown>(USER_PREFERENCE_KEYS.editorLayout)
      layout.value = isLayoutId(saved) ? saved : 'piano'
      chosen.value = getUserPreference<unknown>(USER_PREFERENCE_KEYS.editorLayoutChosen) === true
    } catch {
      layout.value = 'piano'
      chosen.value = false
    }
  }

  function markChosen(): void {
    chosen.value = true
    try {
      setUserPreference(USER_PREFERENCE_KEYS.editorLayoutChosen, true)
    } catch {
      // sem persistência: o modal reaparece na próxima abertura
    }
  }

  function setLayout(next: EditorLayoutId): void {
    if (!isLayoutId(next)) return
    layout.value = next
    try {
      setUserPreference(USER_PREFERENCE_KEYS.editorLayout, next)
    } catch {
      // sem persistência: vale só nesta sessão
    }
    markChosen()
  }

  return { layout, chosen, hydrate, setLayout, markChosen }
}

const useStore = defineStore('media-editor-layout', setup)

/**
 * Sem Pinia ativa (view montada isolada, ex.: testes legados) cai num estado
 * local com a MESMA lógica/persistência — o editor nunca quebra por falta de store.
 */
/** Forma pública da store: valores desembrulhados (o Pinia expõe refs como valores). */
export type EditorLayoutStore = {
  [K in keyof ReturnType<typeof setup>]: UnwrapRef<ReturnType<typeof setup>[K]>
}

export function useEditorLayoutStore(): EditorLayoutStore {
  // O fallback sem Pinia devolve refs; reativo via reactive() para ler/gravar como valor.
  return (getActivePinia() ? useStore() : reactive(setup())) as unknown as EditorLayoutStore
}

/**
 * Estado do MODO CORREÇÃO (SPEC-editor-catalogo RF-2..RF-5). Fica fora do
 * MediaEditorView (hotspot do #698): a view só delega e liga o template.
 *
 * Invariante RF-08 v1.0: nada aqui escreve no registro oficial — só
 * local-edits-store (rascunho) e publish-edit (POST /edits).
 */
import { computed, ref, type Ref } from 'vue'

import { baseHash } from './base-hash'
import { getLocalEdit, saveLocalEdit, type LocalEdit } from './local-edits-store'
import {
  canSubmit,
  isDirty,
  mergeWithNext,
  splitStanza,
  type SessionStanza,
  type SubmitCheck,
} from './official-edit-session'

/** Forma mínima de estrofe do editor que a sessão enxerga (resto é preservado). */
export type EditorStanzaLike = {
  id: number | null
  lyric: string
  auxLyric: string
  time: string
  timeEnd: string
  imageUrl: string
}

type OfficialSlide = {
  order?: number
  lyric: string
  auxLyric?: string | null
  time?: string | null
  timeEnd?: string | null
  imageUrl?: string | null
}

export type CorrectionState = 'fresh' | 'draft' | 'published' | 'approved' | 'rejected'

export function useOfficialCorrection(lyrics: Ref<EditorStanzaLike[]>) {
  const musicId = ref<number | null>(null)
  /** estrofes OFICIAIS (sem camada local/applied) na abertura — base do diff e do baseHash */
  const officialSlides = ref<SessionStanza[]>([])
  /** estado salvo (rascunho/oficial resolvido) — referência do "sujo" */
  const savedSlides = ref<SessionStanza[]>([])
  const baseHashValue = ref<string | null>(null)
  const serverState = ref<{ state: CorrectionState; reason?: string | null } | null>(null)

  const active = computed(() => musicId.value != null)
  const toSession = (rows: ReadonlyArray<EditorStanzaLike>): SessionStanza[] =>
    rows.map((r) => ({ lyric: r.lyric, time: r.time, timeEnd: r.timeEnd }))
  const current = computed(() => toSession(lyrics.value))

  const dirty = computed(() => active.value && isDirty(savedSlides.value, current.value))
  const check = computed<SubmitCheck>(() => canSubmit(current.value))
  /** difere do OFICIAL (não do rascunho): é o que vale enviar */
  const differsFromOfficial = computed(() => active.value && isDirty(officialSlides.value, current.value))
  const canSend = computed(() => check.value.ok && differsFromOfficial.value)

  const bannerState = computed<CorrectionState>(() => {
    if (serverState.value && serverState.value.state !== 'fresh') return serverState.value.state
    const local = musicId.value != null ? getLocalEdit(musicId.value) : null
    if (local?.status === 'published') return 'published'
    if (local || dirty.value) return 'draft'
    return 'fresh'
  })

  /** Abre: oficial intacto = base; rascunho local (se houver) vira o conteúdo editável. */
  async function open(id: number, official: OfficialSlide[], resolved: OfficialSlide[]): Promise<EditorStanzaLike[]> {
    musicId.value = id
    const norm = (s: OfficialSlide): SessionStanza => ({ lyric: s.lyric, time: s.time ?? '00:00', timeEnd: s.timeEnd ?? '' })
    officialSlides.value = official.map(norm)
    baseHashValue.value = await baseHash(official)
    const local: LocalEdit | null = getLocalEdit(id)
    let rows = resolved
    if (local?.lyrics) {
      try {
        const parsed = JSON.parse(local.lyrics) as OfficialSlide[]
        if (Array.isArray(parsed) && parsed.length > 0) rows = parsed
      } catch {
        /* rascunho corrompido: mantém o resolvido */
      }
    }
    const out = rows.map((s, i) => ({
      id: s.order ?? i + 1,
      lyric: s.lyric,
      auxLyric: s.auxLyric ?? '',
      time: s.time ?? '00:00',
      timeEnd: s.timeEnd ?? '',
      imageUrl: s.imageUrl ?? '',
    }))
    savedSlides.value = toSession(out)
    return out
  }

  /** Persiste só letra/tempo no store local (nunca rede). Mantém o baseHash da abertura. */
  function saveDraft(): boolean {
    if (musicId.value == null) return false
    const slides = lyrics.value.map((r, i) => ({
      order: i + 1,
      lyric: r.lyric,
      showSlide: true,
      time: r.time,
      timeEnd: r.timeEnd || null,
      instrumentalTime: '',
      imageUrl: null,
      imagePosition: null,
      frameDataUrl: null,
    }))
    saveLocalEdit(musicId.value, {
      lyrics: JSON.stringify(slides),
      timing: null,
      status: 'draft',
      baseHash: baseHashValue.value,
    })
    savedSlides.value = current.value
    return true
  }

  function split(index: number, offset: number): void {
    const next = splitStanza(current.value, index, offset)
    if (next === current.value) return
    lyrics.value = rebuild(next)
  }

  function merge(index: number): void {
    const next = mergeWithNext(current.value, index)
    if (next === current.value) return
    lyrics.value = rebuild(next)
  }

  /** IDs sequenciais: estrofe de correção não tem id de servidor. */
  function rebuild(rows: SessionStanza[]): EditorStanzaLike[] {
    return rows.map((r, i) => ({ id: i + 1, lyric: r.lyric, auxLyric: '', time: r.time, timeEnd: r.timeEnd, imageUrl: '' }))
  }

  function reset(): void {
    musicId.value = null
    officialSlides.value = []
    savedSlides.value = []
    baseHashValue.value = null
    serverState.value = null
  }

  return {
    musicId, active, officialSlides, dirty, check, canSend, differsFromOfficial, bannerState,
    serverState, baseHashValue, current,
    open, saveDraft, split, merge, reset,
  }
}

// @vitest-environment jsdom
// EDITOR-TOUR A1 — composable useEditorTour (SPEC-editor-tour-guia v1.0.0 RF-1..RF-8).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { EDITOR_TOUR_PREF_KEY, EDITOR_TOUR_STEPS, findTourTarget, useEditorTour } from '../useEditorTour'

const present = (ids: string[]) => {
  document.body.innerHTML = ids.map((id) => `<div data-tour="${id}"></div>`).join('')
}
// edição com música selecionada: tudo presente, exceto o CTA de estado vazio
const ALL = EDITOR_TOUR_STEPS.map((s) => s.target).filter((t) => t !== 'editor-onboarding')

beforeEach(() => {
  localStorage.clear()
  document.body.innerHTML = ''
})
afterEach(() => {
  document.body.innerHTML = ''
})

describe('useEditorTour', () => {
  it('começa inativo; start() abre o 1º passo com alvo existente (RF-1)', () => {
    present(ALL)
    const tour = useEditorTour()
    expect(tour.active.value).toBe(false)
    expect(tour.start()).toBe(true)
    expect(tour.active.value).toBe(true)
    expect(tour.index.value).toBe(0)
    expect(tour.current.value?.target).toBe(ALL[0])
    expect(tour.total.value).toBe(ALL.length)
  })

  it('alvo ausente => passo omitido, sem erro (RF-7)', () => {
    present(ALL.filter((id) => id !== 'paste-lyric'))
    const tour = useEditorTour()
    tour.start()
    expect(tour.steps.value.map((s) => s.target)).not.toContain('paste-lyric')
    expect(tour.total.value).toBe(ALL.length - 1)
  })

  it('só o 1º passo ausente: abre no seguinte (RF-1)', () => {
    present(ALL.filter((id) => id !== ALL[0]))
    const tour = useEditorTour()
    tour.start()
    expect(tour.current.value?.target).toBe(ALL[1])
  })

  it('next/back preservam posição; back no 1º é no-op; isFirst/isLast (RF-2)', () => {
    present(ALL)
    const tour = useEditorTour()
    tour.start()
    expect(tour.isFirst.value).toBe(true)
    tour.back()
    expect(tour.index.value).toBe(0)
    tour.next()
    tour.next()
    expect(tour.index.value).toBe(2)
    tour.back()
    expect(tour.index.value).toBe(1)
    while (!tour.isLast.value) tour.next()
    expect(tour.index.value).toBe(tour.total.value - 1)
  })

  it('next no último = Concluir: encerra e grava seenAt (RF-2/RF-6)', () => {
    present(ALL)
    const tour = useEditorTour()
    tour.start()
    while (!tour.isLast.value) tour.next()
    tour.next()
    expect(tour.active.value).toBe(false)
    const saved = JSON.parse(localStorage.getItem('user_data') as string)
    expect(typeof saved[EDITOR_TOUR_PREF_KEY].seenAt).toBe('number')
    expect(saved[EDITOR_TOUR_PREF_KEY].skippedAt).toBeUndefined()
  })

  it('skip encerra e grava skippedAt, sem seenAt (RF-6)', () => {
    present(ALL)
    const tour = useEditorTour()
    tour.start()
    tour.skip()
    expect(tour.active.value).toBe(false)
    expect(tour.state.value.skippedAt).toBeTypeOf('number')
    expect(tour.state.value.seenAt).toBeUndefined()
  })

  it('reabrir após pular/concluir sempre possível (RF-8)', () => {
    present(ALL)
    const tour = useEditorTour()
    tour.start()
    tour.skip()
    expect(tour.start()).toBe(true)
    expect(tour.index.value).toBe(0)
    expect(tour.active.value).toBe(true)
  })

  it('estado vazio D6: só passos do estado vazio + mensagem final', () => {
    present(['content-aside', 'editor-onboarding', 'editor-layout-switch'])
    const tour = useEditorTour()
    tour.start()
    expect(tour.empty.value).toBe(true)
    expect(tour.steps.value.map((s) => s.target)).toEqual(['content-aside', 'editor-onboarding'])
  })

  it('zero passos: start() devolve false e não ativa (toast "nada para mostrar")', () => {
    present([])
    const tour = useEditorTour()
    expect(tour.start()).toBe(false)
    expect(tour.active.value).toBe(false)
  })

  it('preferência corrompida/ausente não derruba (cai em {})', () => {
    localStorage.setItem('user_data', '{"editorTour.v1": 7}')
    const tour = useEditorTour()
    expect(tour.state.value).toEqual({})
  })

  it('chave de preferência é editorTour.v1', () => {
    expect(EDITOR_TOUR_PREF_KEY).toBe('editorTour.v1')
  })

  it('RF-5: tour não muta storage além de editorTour.v1 (snapshot antes/depois)', () => {
    localStorage.setItem('user_data', JSON.stringify({ theme: 'dark', 'media.editorLayout': 'classic' }))
    localStorage.setItem('other', 'x')
    present(ALL)
    const snap = () => {
      const o: Record<string, unknown> = {}
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)!
        o[k] = localStorage.getItem(k)
      }
      const prefs = JSON.parse((o['user_data'] as string) ?? '{}')
      delete prefs[EDITOR_TOUR_PREF_KEY]
      o['user_data'] = prefs
      return JSON.stringify(o)
    }
    const before = snap()
    const tour = useEditorTour()
    tour.start()
    tour.next()
    tour.back()
    while (!tour.isLast.value) tour.next()
    tour.next()
    tour.start()
    tour.skip()
    expect(snap()).toBe(before)
  })

  it('RF-5: tour não altera o DOM dos alvos (sem clique/valor/atributo além de aria-describedby)', () => {
    present(ALL)
    const target = document.querySelector<HTMLElement>(`[data-tour="${EDITOR_TOUR_STEPS[0].target}"]`)!
    const before = target.outerHTML
    const tour = useEditorTour()
    tour.start()
    tour.next()
    tour.skip()
    expect(target.outerHTML).toBe(before)
  })

  it('alvo repetido: ignora cópias em ancestral oculto (estrofe recolhida) e usa a visível', () => {
    document.body.innerHTML =
      '<div style="display:none"><i data-tour="stanza-time" id="hidden"></i></div><i data-tour="stanza-time" id="shown"></i>'
    expect(findTourTarget('stanza-time')?.id).toBe('shown')
  })

  it('só cópias ocultas => alvo ausente (passo omitido, nunca spotlight 0x0)', () => {
    document.body.innerHTML = '<div style="display:none"><i data-tour="stanza-time"></i></div>'
    expect(findTourTarget('stanza-time')).toBeNull()
  })
})

// @vitest-environment jsdom
// EDITOR-TOUR A2/A3 na VIEW REAL: entrada via Ajuda, passos ancorados, RF-5 (stores intactos),
// RF-11 (testids preservados), RF-12 (Piano/Clássico), D5 (somente leitura).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({ getSession: vi.fn(() => null as null | { token: string }), fetchMock: vi.fn() }))

vi.mock('../../services/auth-client', () => ({ getAuthSession: mocks.getSession }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ name: 'media-editor', path: '/media/editor', query: {} }),
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
}))
vi.mock('vue-i18n', async () => {
  const { tPtBR } = await import('../../../../test/i18n-stub')
  return { useI18n: () => ({ t: tPtBR, locale: { value: 'pt-BR' } }) }
})
vi.mock('../../components/MediaStageRenderer.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../../components/MediaAccountBar.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../../components/PublicationRulesCard.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@shared/components/AppConfirm.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@modules/albums/services/album-music-search', () => ({ filterAlbumMusicIndex: vi.fn(() => []), loadAlbumMusicIndex: vi.fn(async () => []) }))
vi.mock('../../../../shared/services/slja', () => ({ buildSlja: vi.fn(), parseSljaFile: vi.fn() }))
vi.mock('@modules/auth/services/firebase-client', () => ({ getAuthReadiness: vi.fn(async () => null) }))
vi.mock('../../services/outbox-loop', () => ({ startOutboxLoop: vi.fn() }))
vi.mock('../../services/local-media-store', () => ({ putMedia: vi.fn(async () => {}), getMedia: vi.fn(async () => null), deleteMedia: vi.fn(async () => {}) }))
vi.mock('../../services/local-custom-store', () => ({
  getLocalMusic: vi.fn(), getLocalCollection: vi.fn(() => null),
  isLocalId: vi.fn((id: number | string | null | undefined) => Number(id) < 0),
  updateLocalMusic: vi.fn(() => true), updateLocalCollection: vi.fn(() => true), publishLocalMusic: vi.fn(() => true),
  listLocalCollections: vi.fn(() => []), createLocalCollection: vi.fn(() => ({ id: -1, name: 'Singles' })),
  createLocalMusic: vi.fn(() => ({ id: -5, name: 'x' })), listLocalMusics: vi.fn(() => []),
  loadLocalDb: vi.fn(() => ({ collections: [], musics: [] })),
}))
vi.mock('../../services/custom-catalog', () => ({
  listCustomCollections: vi.fn(async () => [{ id: 3, name: 'Adoração', coverUrl: null, musicsCount: 1, isOwner: true }]),
  listCustomMusics: vi.fn(async () => [{ id: 7, name: 'Louvai a Deus', officialMusicId: null }]),
  createCustomCollection: vi.fn(async () => ({ id: 9 })), createCustomMusic: vi.fn(async () => ({ id: -5 })),
  createCustomLyric: vi.fn(async () => ({ id: 900 })), updateCustomLyric: vi.fn(async () => true), deleteCustomLyric: vi.fn(async () => true),
  updateCustomMusic: vi.fn(async () => null), updateCustomCollection: vi.fn(async () => null), deleteCustomCollection: vi.fn(async () => true),
  deleteCustomMusic: vi.fn(async () => true), uploadCustomFile: vi.fn(async () => null),
  audioDataUrlFromBase64: (b64: string) => `data:audio/mpeg;base64,${b64}`,
  customApiUrl: (p: string) => `https://api.test/v1/custom${p}`, customFileUrl: (p: string) => `/files/${p}`,
  addOfficialMusicToCollection: vi.fn(async () => null), copyCustomMusic: vi.fn(async () => null),
  listAllCustomMusics: vi.fn(async () => []), resolveMediaTrack: vi.fn(async () => null),
}))

import MediaEditorView from '../MediaEditorView.vue'
import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'
import { useMediaStore } from '../../stores/useMediaStore'

interface RawState {
  lyrics: { value: Array<Record<string, unknown>> }
  selectedCollectionId: { value: number | null }
  selectedMusicId: { value: number | null }
  musicName: { value: string }
}

let wrapper: VueWrapper | undefined
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
const ROWS = Array.from({ length: 6 }, (_, i) => ({
  id: 11 + i, lyric: `Frase ${i + 1}`, auxLyric: '', time: `00:0${i}`, timeEnd: '', imageUrl: '',
}))

/** `fresh` = perfil sem seenAt/skippedAt (abertura automática). Padrão: tour já visto + layout escolhido. */
async function mountEditor(withMusic = true, fresh = false): Promise<RawState> {
  if (!fresh && localStorage.getItem('user_data') === null) {
    localStorage.setItem('user_data', JSON.stringify({
      [USER_PREFERENCE_KEYS.editorLayoutChosen]: true,
      'editorTour.v1': { seenAt: 1 },
    }))
  }
  wrapper = mount(MediaEditorView, {
    attachTo: document.body,
    global: { stubs: { 'v-snackbar': { name: 'VSnackbar', template: '<div><slot /></div>' } } },
  })
  await flushPromises()
  const st = wrapper.vm.$.devtoolsRawSetupState as unknown as RawState
  if (withMusic) {
    st.selectedCollectionId.value = 3
    st.selectedMusicId.value = 7
    st.musicName.value = 'Louvai a Deus'
    st.lyrics.value = ROWS.map((r) => ({ ...r }))
    await flushPromises()
  }
  return st
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  setActivePinia(createPinia())
  global.fetch = mocks.fetchMock as unknown as typeof fetch
  mocks.fetchMock.mockImplementation(async () => ({ ok: true, status: 200, json: async () => ({}) }))
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

describe('entrada Ajuda (D3) + tour completo na view real', () => {
  it('botão editor-help existe e o menu tem Tour/Guia completo/Atalhos', async () => {
    await mountEditor()
    expect(q('editor-help')).not.toBeNull()
    expect(q('editor-help')!.getAttribute('data-testid')).toBe('editor-help')
    q('editor-help')!.click()
    await flushPromises()
    expect(q('editor-help-menu')).not.toBeNull()
    expect(q('editor-help-tour')).not.toBeNull()
    expect(q('editor-help-guide')).not.toBeNull()
    expect(q('editor-help-shortcuts')).not.toBeNull()
  })

  it('"Tour do editor" abre o 1º passo com foco no popover (RF-1)', async () => {
    await mountEditor()
    q('editor-help')!.click()
    await flushPromises()
    q('editor-help-tour')!.click()
    await flushPromises()
    const pop = q('editor-tour-popover')
    expect(pop).not.toBeNull()
    expect(document.getElementById(pop!.getAttribute('aria-labelledby')!)!.textContent).toContain('Suas coleções')
    expect(document.activeElement).toBe(q('editor-tour-next'))
  })

  it('percorre todos os passos existentes no editor com música (RF-2/RF-7)', async () => {
    await mountEditor()
    q('editor-help')!.click()
    await flushPromises()
    q('editor-help-tour')!.click()
    await flushPromises()
    const targets = () =>
      [...document.querySelectorAll('[data-tour]')].map((e) => e.getAttribute('data-tour'))
    const seen: string[] = []
    for (let guard = 0; guard < 25; guard++) {
      const dlg = q('editor-tour-popover')
      if (!dlg) break
      const target = [...document.querySelectorAll('[data-tour]')].find(
        (e) => e.getAttribute('aria-describedby') === dlg.getAttribute('aria-describedby'),
      )
      if (target) seen.push(target.getAttribute('data-tour')!)
      q('editor-tour-next')!.click()
      await flushPromises()
    }
    // sem áudio o passo do player ancora no aviso inerte
    expect(seen).toContain('editor-player')
    for (const t of ['content-aside', 'paste-lyric', 'add-stanza', 'stanza-time', 'stanza-bg', 'editor-preview', 'editor-layout-switch', 'editor-shortcuts-hint'])
      expect(seen).toContain(t)
    // concluir persiste seenAt e reabrir é possível (RF-6/RF-8)
    const prefs = JSON.parse(localStorage.getItem('user_data')!)
    expect(typeof prefs['editorTour.v1'].seenAt).toBe('number')
    q('editor-help')!.click()
    await flushPromises()
    q('editor-help-tour')!.click()
    await flushPromises()
    expect(q('editor-tour-popover')).not.toBeNull()
  })

  it('D6 estado vazio: só passos de estado vazio (aside + onboarding) e nota final', async () => {
    await mountEditor(false)
    expect(q('editor-onboarding')).not.toBeNull()
    expect(q('add-stanza-btn')).toBeNull()
    q('editor-help')!.click()
    await flushPromises()
    q('editor-help-tour')!.click()
    await flushPromises()
    expect(q('editor-tour-popover')).not.toBeNull()
    const seen: string[] = []
    for (let guard = 0; guard < 5; guard++) {
      const dlg = q('editor-tour-popover')
      if (!dlg) break
      const target = [...document.querySelectorAll('[data-tour]')].find(
        (e) => e.getAttribute('aria-describedby') === dlg.getAttribute('aria-describedby'),
      )
      if (target) seen.push(target.getAttribute('data-tour')!)
      q('editor-tour-next')!.click()
      await flushPromises()
    }
    expect(seen).toEqual(['content-aside', 'editor-onboarding'])
    // após concluir, o tour fecha (sem "nada para mostrar" bloqueante) e é reabrível
    q('editor-help')!.click()
    await flushPromises()
    q('editor-help-tour')!.click()
    await flushPromises()
    expect(q('editor-tour-popover')).not.toBeNull()
  })

  it('Pular grava skippedAt e encerra (RF-6)', async () => {
    await mountEditor()
    q('editor-help')!.click()
    await flushPromises()
    q('editor-help-tour')!.click()
    await flushPromises()
    q('editor-tour-skip')!.click()
    await flushPromises()
    expect(q('editor-tour-popover')).toBeNull()
    const prefs = JSON.parse(localStorage.getItem('user_data')!)
    expect(typeof prefs['editorTour.v1'].skippedAt).toBe('number')
  })
})

describe('RF-5 — o tour não muta stores/prefs além de editorTour.v1', () => {
  it('snapshot idêntico de media store + localStorage (exceto editorTour.v1) antes/depois', async () => {
    await mountEditor()
    const store = useMediaStore()
    const snapStores = () =>
      JSON.stringify({
        media: JSON.parse(JSON.stringify(store.$state)),
        prefs: (() => {
          const o: Record<string, unknown> = {}
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i)!
            o[k] = localStorage.getItem(k)
          }
          const p = JSON.parse((o['user_data'] as string) ?? '{}')
          delete p['editorTour.v1']
          o['user_data'] = p
          return o
        })(),
      })
    const before = snapStores()
    q('editor-help')!.click()
    await flushPromises()
    q('editor-help-tour')!.click()
    await flushPromises()
    for (let i = 0; i < 20 && q('editor-tour-popover'); i++) {
      q('editor-tour-next')!.click()
      await flushPromises()
    }
    q('editor-help')!.click()
    await flushPromises()
    q('editor-help-tour')!.click()
    await flushPromises()
    q('editor-tour-skip')!.click()
    await flushPromises()
    expect(snapStores()).toBe(before)
  })
})

describe('RF-11/RF-12 — testids preservados; tour funciona em Piano e Clássico', () => {
  const REQUIRED = [
    'content-aside', 'add-stanza-btn', 'paste-lyric-btn', 'editor-preview',
    'editor-shortcuts-hint', 'stanza-bg-upload', 'editor-layout-switch', 'editor-help',
  ]

  it.each(['piano', 'classic'] as const)('layout %s: todos os testids-alvo existem e o tour percorre até o fim', async (layout) => {
    localStorage.setItem('user_data', JSON.stringify({
      [USER_PREFERENCE_KEYS.editorLayout]: layout, [USER_PREFERENCE_KEYS.editorLayoutChosen]: true,
    }))
    await mountEditor()
    for (const id of REQUIRED) expect(q(id), id).not.toBeNull()
    q('editor-help')!.click()
    await flushPromises()
    q('editor-help-tour')!.click()
    await flushPromises()
    let steps = 0
    for (let guard = 0; guard < 25 && q('editor-tour-popover'); guard++) {
      steps++
      q('editor-tour-next')!.click()
      await flushPromises()
    }
    // 10 passos do roteiro - onboarding (estado vazio) = 9 (player ancorado mesmo sem áudio)
    expect(steps).toBe(9)
    expect(q('editor-tour-popover')).toBeNull()
  })
})

describe('Ajuda → Atalhos: foca e destaca a legenda, sem toast', () => {
  const hint = () => q('editor-shortcuts-hint')!
  const pickShortcuts = async (via: 'click' | 'enter') => {
    q('editor-help')!.click()
    await flushPromises()
    const item = q('editor-help-shortcuts')!
    if (via === 'click') item.click()
    else {
      item.focus()
      // Enter num <button> dispara click nativo; jsdom não — reproduz o comportamento do navegador.
      item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      item.click()
    }
    await flushPromises()
  }
  const snackbarText = () => document.body.textContent ?? ''

  it.each(['click', 'enter'] as const)('%s: foco + destaque na legenda e nenhum toast', async (via) => {
    await mountEditor()
    expect(hint().getAttribute('tabindex')).toBe('-1')
    expect(hint().classList.contains('editor__shortcuts-hint--active')).toBe(false)
    await pickShortcuts(via)
    expect(document.activeElement).toBe(hint())
    expect(hint().classList.contains('editor__shortcuts-hint--active')).toBe(true)
    // toast antigo copiava o texto da legenda para o snackbar: agora só existe 1 ocorrência
    const txt = hint().textContent!.trim()
    expect(snackbarText().split(txt).length - 1).toBe(1)
  })

  it('destaque sai sozinho após o prazo e ao perder o foco; novo clique reinicia', async () => {
    vi.useFakeTimers()
    try {
      await mountEditor()
      await pickShortcuts('click')
      expect(hint().classList.contains('editor__shortcuts-hint--active')).toBe(true)
      await vi.advanceTimersByTimeAsync(3000)
      await pickShortcuts('click') // reinicia o relógio
      await vi.advanceTimersByTimeAsync(3000)
      expect(hint().classList.contains('editor__shortcuts-hint--active')).toBe(true)
      await vi.advanceTimersByTimeAsync(3000)
      expect(hint().classList.contains('editor__shortcuts-hint--active')).toBe(false)
      await pickShortcuts('click')
      expect(hint().classList.contains('editor__shortcuts-hint--active')).toBe(true)
      hint().blur()
      await flushPromises()
      expect(hint().classList.contains('editor__shortcuts-hint--active')).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('desmontar com destaque ativo limpa o timer (sem pendências)', async () => {
    vi.useFakeTimers()
    try {
      await mountEditor()
      await pickShortcuts('click')
      const before = vi.getTimerCount()
      wrapper!.unmount()
      wrapper = undefined
      // desmontar cancela ao menos o timer do destaque
      expect(vi.getTimerCount()).toBeLessThan(before)
    } finally {
      vi.useRealTimers()
    }
  })

  it('sem música aberta (legenda ausente): mantém o aviso media.editor.tour.nothing', async () => {
    await mountEditor(false)
    await pickShortcuts('click')
    expect(snackbarText()).toContain('Nada')
  })

  it.each([
    ['piano', 'K player'],
    ['classic', ''],
    ['slides', ''],
  ] as const)('layout %s: destaca a legenda com o texto do layout', async (layout, needle) => {
    localStorage.setItem('user_data', JSON.stringify({
      [USER_PREFERENCE_KEYS.editorLayout]: layout, [USER_PREFERENCE_KEYS.editorLayoutChosen]: true,
    }))
    await mountEditor()
    expect(hint().getAttribute('data-tour')).toBe('editor-shortcuts-hint')
    await pickShortcuts('click')
    expect(document.activeElement).toBe(hint())
    expect(hint().classList.contains('editor__shortcuts-hint--active')).toBe(true)
    if (needle) expect(hint().textContent).toContain(needle)
    else expect(hint().textContent).not.toContain('K player')
  })
})

describe('Ajuda → Guia completo: modal dentro do app (RF-18b/25/31)', () => {
  async function openGuide(): Promise<void> {
    q('editor-help')!.click()
    await flushPromises()
    q('editor-help-guide')!.click()
    await flushPromises()
  }

  it('abre o modal do guia, não abre navegador, e devolve o foco ao botão Ajuda ao fechar', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    await mountEditor()
    q('editor-help')!.focus()
    await openGuide()
    expect(q('guide-dialog')).not.toBeNull()
    expect(open).not.toHaveBeenCalled()
    q('guide-close')!.click()
    await flushPromises()
    expect(q('guide-dialog')).toBeNull()
    expect(document.activeElement).toBe(q('editor-help'))
    open.mockRestore()
  })

  it('RF-31: com o guia aberto, atalhos do editor não disparam (espaço/K/J/Backspace) e o tour não é afetado', async () => {
    const st = await mountEditor()
    const before = JSON.stringify(st.lyrics.value)
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => {})
    await openGuide()
    const body = q('guide-body') ?? q('guide-dialog')!
    for (const code of ['Space', 'KeyK', 'KeyJ', 'Backspace', 'KeyM', 'Enter']) {
      body.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true }))
    }
    expect(pause).not.toHaveBeenCalled()
    expect(JSON.stringify(st.lyrics.value)).toBe(before)
    pause.mockRestore()
  })

  it('RF-31: snapshot de media store + localStorage idêntico antes/depois de abrir, navegar e fechar o guia', async () => {
    await mountEditor()
    const store = useMediaStore()
    const snap = () =>
      JSON.stringify({
        media: JSON.parse(JSON.stringify(store.$state)),
        ls: Object.fromEntries(Array.from({ length: localStorage.length }, (_, i) => [localStorage.key(i)!, localStorage.getItem(localStorage.key(i)!)])),
      })
    const before = snap()
    await openGuide()
    q('guide-toc')?.querySelector('button')?.click()
    await flushPromises()
    q('guide-close')!.click()
    await flushPromises()
    expect(snap()).toBe(before)
  })

  it('o tour não inicia com o guia aberto (Esc fecha só o guia)', async () => {
    await mountEditor()
    await openGuide()
    q('guide-dialog')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    expect(q('editor-tour-popover')).toBeNull()
  })
})

describe('Enter/Espaço no menu Ajuda ativam o item (o atalho Enter=Marcar do editor não pode engolir)', () => {
  it('Enter com foco em "Guia completo" não é cancelado pelo editor (defaultPrevented=false)', async () => {
    await mountEditor()
    q('editor-help')!.click()
    await flushPromises()
    const item = q('editor-help-guide')!
    item.focus()
    const ev = new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter', bubbles: true, cancelable: true })
    item.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
  })

  it('Espaço com foco em item do menu não alterna o play do editor', async () => {
    await mountEditor()
    q('editor-help')!.click()
    await flushPromises()
    const item = q('editor-help-tour')!
    item.focus()
    const ev = new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true })
    item.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
  })
})

// ── Rework #706 (t_9d59a047): contrato alvo↔DOM, abertura automática e ordem tour→modal ──
import { EDITOR_TOUR_STEPS, EDITOR_TOUR_PREF_KEY } from '../../tour/useEditorTour'

const prefsOf = () => JSON.parse(localStorage.getItem('user_data') ?? '{}') as Record<string, unknown>

describe('contrato: cada alvo de EDITOR_TOUR_STEPS existe no DOM real da view montada', () => {
  it.each(['piano', 'classic', 'slides'] as const)('layout %s com música + áudio + estrofes: nenhum alvo some', async (layout) => {
    localStorage.setItem('user_data', JSON.stringify({
      [USER_PREFERENCE_KEYS.editorLayout]: layout, [USER_PREFERENCE_KEYS.editorLayoutChosen]: true,
      [EDITOR_TOUR_PREF_KEY]: { seenAt: 1 },
    }))
    const st = await mountEditor()
    ;(st as unknown as { audioSrc?: { value: string } }).audioSrc && ((st as unknown as { audioSrc: { value: string } }).audioSrc.value = 'data:audio/mpeg;base64,AAAA')
    await flushPromises()
    const missing = EDITOR_TOUR_STEPS.filter((s) => s.target !== 'editor-onboarding' && s.target !== 'editor-player')
      .filter((s) => document.querySelector(`[data-tour="${s.target}"]`) === null)
      .map((s) => s.target)
    expect(missing).toEqual([])
  })
})

describe('abertura automática no 1º acesso (tour → modal, nunca simultâneos)', () => {
  it('perfil novo + música aberta: o tour abre sozinho e o modal de layout NÃO aparece junto', async () => {
    await mountEditor(true, true)
    expect(q('editor-tour-popover')).not.toBeNull()
    expect(q('editor-layout-chooser')).toBeNull()
  })

  it('concluir o tour abre o modal de layout em seguida; reabrir o editor não repete nenhum', async () => {
    await mountEditor(true, true)
    for (let g = 0; g < 25 && q('editor-tour-popover'); g++) {
      q('editor-tour-next')!.click()
      await flushPromises()
    }
    expect(q('editor-tour-popover')).toBeNull()
    expect(q('editor-layout-chooser')).not.toBeNull()
    expect(typeof (prefsOf()[EDITOR_TOUR_PREF_KEY] as { seenAt?: number }).seenAt).toBe('number')
  })

  it.each(['skip-first', 'esc'] as const)('%s: modal de layout aparece em seguida', async (how) => {
    await mountEditor(true, true)
    if (how === 'skip-first') q('editor-tour-skip')!.click()
    else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    expect(q('editor-tour-popover')).toBeNull()
    expect(q('editor-layout-chooser')).not.toBeNull()
  })

  it('já viu o tour (seenAt) e nunca escolheu layout: só o modal, sem tour', async () => {
    localStorage.setItem('user_data', JSON.stringify({ [EDITOR_TOUR_PREF_KEY]: { seenAt: 1 } }))
    await mountEditor(true, true)
    expect(q('editor-tour-popover')).toBeNull()
    expect(q('editor-layout-chooser')).not.toBeNull()
  })

  it('fechar o app no meio (nada gravado): remontar recomeça do passo 1', async () => {
    await mountEditor(true, true)
    q('editor-tour-next')!.click()
    await flushPromises()
    expect(prefsOf()[EDITOR_TOUR_PREF_KEY]).toBeUndefined()
    wrapper!.unmount()
    wrapper = undefined
    document.body.innerHTML = ''
    await mountEditor(true, true)
    expect(q('editor-tour-counter')!.textContent).toMatch(/^1 /)
  })

  it('reabrir por Ajuda (modal ainda pendente) não abre o modal de layout', async () => {
    await mountEditor(true, true)
    q('editor-tour-skip')!.click() // pula → modal abre
    await flushPromises()
    q('editor-layout-chooser-skip')?.click()
    await flushPromises()
    q('editor-help')!.click(); await flushPromises()
    q('editor-help-tour')!.click(); await flushPromises()
    expect(q('editor-tour-popover')).not.toBeNull()
    expect(q('editor-layout-chooser')).toBeNull()
  })
})

describe('música vazia (sem estrofes): tour completo, sem alterar dados', () => {
  it('todos os passos essenciais presentes e nada omitido em silêncio', async () => {
    localStorage.setItem('user_data', JSON.stringify({
      [USER_PREFERENCE_KEYS.editorLayoutChosen]: true,
      [EDITOR_TOUR_PREF_KEY]: { seenAt: 1 },
    }))
    const st = await mountEditor(true, true)
    st.lyrics.value = []
    await flushPromises()
    const before = JSON.stringify(st.lyrics.value)
    q('editor-help')!.click(); await flushPromises()
    q('editor-help-tour')!.click(); await flushPromises()
    const ids: string[] = []
    for (let g = 0; g < 25 && q('editor-tour-popover'); g++) {
      ids.push(document.querySelector('[data-testid="editor-tour-popover"] h2')!.textContent!)
      q('editor-tour-next')!.click(); await flushPromises()
    }
    expect(ids.length).toBe(9)
    expect(JSON.stringify(st.lyrics.value)).toBe(before)
  })
})

describe('Ajuda nunca abre/fecha o modal de layout por conta própria', () => {
  it('modal pendente (layout nunca escolhido): abrir o tour por Ajuda esconde o modal e, ao fechar, ele volta (uma vez)', async () => {
    localStorage.setItem('user_data', JSON.stringify({ [EDITOR_TOUR_PREF_KEY]: { seenAt: 1 } }))
    await mountEditor(true, true)
    expect(q('editor-layout-chooser')).not.toBeNull()
    q('editor-help')!.click(); await flushPromises()
    q('editor-help-tour')!.click(); await flushPromises()
    expect(q('editor-tour-popover')).not.toBeNull()
    expect(q('editor-layout-chooser')).toBeNull() // nunca simultâneos
    q('editor-tour-skip')!.click(); await flushPromises()
    expect(q('editor-layout-chooser')).not.toBeNull()
  })

  it('layout já escolhido: Ajuda → tour não abre modal ao terminar', async () => {
    await mountEditor() // seed padrão: layout escolhido + tour visto
    q('editor-help')!.click(); await flushPromises()
    q('editor-help-tour')!.click(); await flushPromises()
    q('editor-tour-skip')!.click(); await flushPromises()
    expect(q('editor-layout-chooser')).toBeNull()
  })
})

describe('música vazia: exemplo inerte ancora tempo/fundo e some com a 1ª estrofe', () => {
  it('demo existe só sem estrofes, inerte, sem testids de edição e sem dados', async () => {
    const st = await mountEditor()
    st.lyrics.value = []
    await flushPromises()
    const demo = q('editor-stanza-demo')!
    expect(demo).not.toBeNull()
    expect(demo.hasAttribute('inert')).toBe(true)
    expect(demo.querySelector('input,textarea,button')).toBeNull()
    expect(demo.querySelector('[data-tour="stanza-time"]')).not.toBeNull()
    expect(demo.querySelector('[data-tour="stanza-bg"]')).not.toBeNull()
    st.lyrics.value = ROWS.map((r) => ({ ...r }))
    await flushPromises()
    expect(q('editor-stanza-demo')).toBeNull()
  })

  it('perfil novo + música vazia: tour completo (9 passos) e seenAt gravado, store/prefs intactos', async () => {
    const st = await mountEditor(false, true)
    st.selectedCollectionId.value = 3
    st.selectedMusicId.value = 7
    st.musicName.value = 'Louvai a Deus'
    st.lyrics.value = []
    await flushPromises()
    const store = useMediaStore()
    const before = JSON.stringify(store.$state)
    const lsBefore = Object.fromEntries(Array.from({ length: localStorage.length }, (_, i) => [localStorage.key(i)!, localStorage.getItem(localStorage.key(i)!)]))
    // o tour automático já abriu ao selecionar a música
    expect(q('editor-tour-popover')).not.toBeNull()
    let n = 0
    for (let g = 0; g < 25 && q('editor-tour-popover'); g++) { n++; q('editor-tour-next')!.click(); await flushPromises() }
    expect(n).toBe(9)
    expect(JSON.stringify(store.$state)).toBe(before)
    const ud = JSON.parse(localStorage.getItem('user_data')!)
    delete ud[EDITOR_TOUR_PREF_KEY]
    const lsAfter = Object.fromEntries(Array.from({ length: localStorage.length }, (_, i) => [localStorage.key(i)!, localStorage.getItem(localStorage.key(i)!)]))
    const udBefore = JSON.parse((lsBefore['user_data'] as string) ?? '{}'); delete udBefore[EDITOR_TOUR_PREF_KEY]
    expect(ud).toEqual(udBefore)
    expect(Object.keys(lsAfter).filter((k) => k !== 'user_data').sort()).toEqual(Object.keys(lsBefore).filter((k) => k !== 'user_data').sort())
    expect(typeof JSON.parse(lsAfter['user_data'] as string)[EDITOR_TOUR_PREF_KEY].seenAt).toBe('number')
  })
})

describe('decisão Rafael 25/12 (RF-C3 revogado): o disparo depende só de seenAt/skippedAt, nunca do layout escolhido', () => {
  it('layout JÁ escolhido + tour nunca visto: tour abre sozinho; ao fechar, NENHUM modal', async () => {
    localStorage.setItem('user_data', JSON.stringify({
      [USER_PREFERENCE_KEYS.editorLayout]: 'slides', [USER_PREFERENCE_KEYS.editorLayoutChosen]: true,
    }))
    await mountEditor(true, true)
    expect(q('editor-tour-popover')).not.toBeNull()
    expect(q('editor-layout-chooser')).toBeNull()
    q('editor-tour-skip')!.click(); await flushPromises()
    expect(q('editor-tour-popover')).toBeNull()
    expect(q('editor-layout-chooser')).toBeNull()
    expect(typeof (prefsOf()[EDITOR_TOUR_PREF_KEY] as { skippedAt?: number }).skippedAt).toBe('number')
  })

  it('layout NÃO escolhido + tour nunca visto: tour primeiro, modal depois', async () => {
    await mountEditor(true, true)
    expect(q('editor-tour-popover')).not.toBeNull()
    expect(q('editor-layout-chooser')).toBeNull()
    q('editor-tour-skip')!.click(); await flushPromises()
    expect(q('editor-layout-chooser')).not.toBeNull()
  })

  it('layout escolhido + tour já visto: nada abre sozinho', async () => {
    localStorage.setItem('user_data', JSON.stringify({
      [USER_PREFERENCE_KEYS.editorLayoutChosen]: true, [EDITOR_TOUR_PREF_KEY]: { seenAt: 1 },
    }))
    await mountEditor(true, true)
    expect(q('editor-tour-popover')).toBeNull()
    expect(q('editor-layout-chooser')).toBeNull()
  })
})

describe('abertura automática espera a música terminar de carregar (nenhum passo omitido por corrida)', () => {
  it('música com áudio: o tour automático inclui o player (passo não é perdido por start() precoce)', async () => {
    const st = await mountEditor(false, true)
    ;(st as unknown as { loading: { value: boolean } }).loading.value = true
    st.selectedCollectionId.value = 3
    st.selectedMusicId.value = 7
    st.musicName.value = 'Louvai a Deus'
    st.lyrics.value = ROWS.map((r) => ({ ...r }))
    await flushPromises()
    // carregando: o tour ainda não abriu (alvos incompletos)
    expect(q('editor-tour-popover')).toBeNull()
    ;(st as unknown as { audioSrc: { value: string } }).audioSrc.value = 'data:audio/mpeg;base64,AAAA'
    ;(st as unknown as { loading: { value: boolean } }).loading.value = false
    await flushPromises()
    expect(q('editor-tour-popover')).not.toBeNull()
    const total = Number(q('editor-tour-counter')!.textContent!.trim().split(' ').pop())
    expect(total).toBe(9) // 10 passos - onboarding (só no estado vazio)
  })
})

describe('sem áudio: mesmos 9 passos da música completa, âncora do player inerte (3 layouts)', () => {
  const layouts = ['piano', 'classic', 'slides'] as const
  const cases = layouts.flatMap((l) => [[l, 'vazia'], [l, 'letra sem áudio']] as const)

  it.each(cases)('layout %s, música %s', async (layout, kind) => {
    localStorage.setItem('user_data', JSON.stringify({
      [USER_PREFERENCE_KEYS.editorLayout]: layout, [USER_PREFERENCE_KEYS.editorLayoutChosen]: true,
      [EDITOR_TOUR_PREF_KEY]: { seenAt: 1 },
    }))
    const st = await mountEditor()
    if (kind === 'vazia') st.lyrics.value = []
    await flushPromises()
    const anchor = document.querySelector<HTMLElement>('[data-tour="editor-player"]')!
    expect(anchor).not.toBeNull()
    expect(anchor.querySelector('button,input,audio,a')).toBeNull()
    expect(q('editor-player')).toBeNull()
    const before = JSON.stringify(st.lyrics.value)
    q('editor-help')!.click(); await flushPromises()
    q('editor-help-tour')!.click(); await flushPromises()
    let n = 0
    for (let g = 0; g < 25 && q('editor-tour-popover'); g++) { n++; q('editor-tour-next')!.click(); await flushPromises() }
    expect(n).toBe(9)
    expect(JSON.stringify(st.lyrics.value)).toBe(before)
  })
})

describe('música vazia COM áudio: player real não monta, o passo continua', () => {
  it.each(['piano', 'classic', 'slides'] as const)('layout %s', async (layout) => {
    localStorage.setItem('user_data', JSON.stringify({
      [USER_PREFERENCE_KEYS.editorLayout]: layout, [USER_PREFERENCE_KEYS.editorLayoutChosen]: true,
      [EDITOR_TOUR_PREF_KEY]: { seenAt: 1 },
    }))
    const st = await mountEditor()
    st.lyrics.value = []
    ;(st as unknown as { audioSrc: { value: string } }).audioSrc.value = 'data:audio/mpeg;base64,AAAA'
    await flushPromises()
    // âncora única, com texto que faz sentido fora do tour (nunca o título de um passo)
    const anchors = document.querySelectorAll('[data-tour="editor-player"]')
    expect(anchors).toHaveLength(1)
    expect(anchors[0]!.textContent).toMatch(/playerPendingHint|depois da 1ª frase/)
    q('editor-help')!.click(); await flushPromises()
    q('editor-help-tour')!.click(); await flushPromises()
    expect(q('editor-tour-counter')!.textContent!.trim().endsWith('9')).toBe(true)
  })
})

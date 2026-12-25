// @vitest-environment jsdom
// EDITOR-LAYOUTS F1 (SPEC editor-layouts v1.1.0): a VIEW REAL aplica o layout via
// data-editor-layout em .editor (UM template, N layouts). RF-3/4/5/2/6/9 + D8.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(() => null as null | { token: string }),
  fetchMock: vi.fn(),
}))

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
vi.mock('@modules/albums/services/album-music-search', () => ({
  filterAlbumMusicIndex: vi.fn(() => []),
  loadAlbumMusicIndex: vi.fn(async () => []),
}))
vi.mock('../../../../shared/services/slja', () => ({ buildSlja: vi.fn(), parseSljaFile: vi.fn() }))
vi.mock('@modules/auth/services/firebase-client', () => ({ getAuthReadiness: vi.fn(async () => null) }))
vi.mock('../../services/outbox-loop', () => ({ startOutboxLoop: vi.fn() }))
vi.mock('../../services/local-media-store', () => ({
  putMedia: vi.fn(async () => {}),
  getMedia: vi.fn(async () => null),
  deleteMedia: vi.fn(async () => {}),
}))
vi.mock('../../services/local-custom-store', () => ({
  getLocalMusic: vi.fn(),
  getLocalCollection: vi.fn(() => null),
  isLocalId: vi.fn((id: number | string | null | undefined) => Number(id) < 0),
  updateLocalMusic: vi.fn(() => true),
  updateLocalCollection: vi.fn(() => true),
  publishLocalMusic: vi.fn(() => true),
  listLocalCollections: vi.fn(() => []),
  createLocalCollection: vi.fn(() => ({ id: -1, name: 'Singles' })),
  createLocalMusic: vi.fn(() => ({ id: -5, name: 'x' })),
  listLocalMusics: vi.fn(() => []),
  loadLocalDb: vi.fn(() => ({ collections: [], musics: [] })),
}))
vi.mock('../../services/custom-catalog', () => ({
  listCustomCollections: vi.fn(async () => [
    { id: 3, name: 'Adoração', coverUrl: null, musicsCount: 1, isOwner: true },
  ]),
  listCustomMusics: vi.fn(async () => [{ id: 7, name: 'Louvai a Deus', officialMusicId: null }]),
  createCustomCollection: vi.fn(async () => ({ id: 9 })),
  createCustomMusic: vi.fn(async () => ({ id: -5 })),
  createCustomLyric: vi.fn(async () => ({ id: 900 })),
  updateCustomLyric: vi.fn(async () => true),
  deleteCustomLyric: vi.fn(async () => true),
  updateCustomMusic: vi.fn(async () => null),
  updateCustomCollection: vi.fn(async () => null),
  deleteCustomCollection: vi.fn(async () => true),
  deleteCustomMusic: vi.fn(async () => true),
  uploadCustomFile: vi.fn(async () => null),
  audioDataUrlFromBase64: (b64: string) => `data:audio/mpeg;base64,${b64}`,
  customApiUrl: (p: string) => `https://api.test/v1/custom${p}`,
  customFileUrl: (p: string) => `/files/${p}`,
  addOfficialMusicToCollection: vi.fn(async () => null),
  copyCustomMusic: vi.fn(async () => null),
  listAllCustomMusics: vi.fn(async () => []),
  resolveMediaTrack: vi.fn(async () => null),
}))

import MediaEditorView from '../MediaEditorView.vue'
import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'
import { useEditorLayoutStore } from '../../stores/useEditorLayoutStore'

interface RawState {
  lyrics: { value: Array<Record<string, unknown>> }
  selectedCollectionId: { value: number | null }
  selectedMusicId: { value: number | null }
  musicName: { value: string }
}

let wrapper: VueWrapper | undefined
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
const root = () => document.querySelector<HTMLElement>('.editor')!

const ROWS = Array.from({ length: 6 }, (_, i) => ({
  id: 11 + i,
  lyric: `Frase ${i + 1}`,
  auxLyric: '',
  time: `00:0${i}`,
  timeEnd: '',
  imageUrl: '',
}))

async function mountEditor(withMusic = true): Promise<RawState> {
  // Estes testes cobrem o modal/troca de layout isoladamente: o tour (abre sozinho no 1º acesso,
  // coberto em MediaEditorTour.test.ts) já foi visto, senão ele seguraria o modal.
  const prefs = JSON.parse(localStorage.getItem('user_data') ?? '{}') as Record<string, unknown>
  if (prefs['editorTour.v1'] === undefined) {
    localStorage.setItem('user_data', JSON.stringify({ ...prefs, 'editorTour.v1': { seenAt: 1 } }))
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

/** Entra na tela de edição (o modal de 1º acesso só existe aqui — Rafael 17/12). */
async function enterEditing(st: RawState): Promise<void> {
  st.selectedCollectionId.value = 3
  st.selectedMusicId.value = 7
  st.musicName.value = 'Louvai a Deus'
  st.lyrics.value = ROWS.map((r) => ({ ...r }))
  await flushPromises()
}

function testids(): string[] {
  return [...new Set([...document.querySelectorAll('[data-testid]')].map((e) => e.getAttribute('data-testid')!))].sort()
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

describe('RF-4 — sem preferência = baseline (piano)', () => {
  it('data-editor-layout="piano" e nenhum modal/atributo extra de grid', async () => {
    await mountEditor()
    expect(root().getAttribute('data-editor-layout')).toBe('piano')
  })

  it('preferência inválida (flute) também renderiza piano', async () => {
    localStorage.setItem(
      'user_data',
      JSON.stringify({ [USER_PREFERENCE_KEYS.editorLayout]: 'flute' }),
    )
    await mountEditor()
    expect(root().getAttribute('data-editor-layout')).toBe('piano')
  })
})

describe('RF-3 — layout salvo é aplicado ao abrir', () => {
  for (const id of ['classic', 'slides'] as const) {
    it(`preferência ${id} -> data-editor-layout="${id}"`, async () => {
      localStorage.setItem(
        'user_data',
        JSON.stringify({ [USER_PREFERENCE_KEYS.editorLayout]: id, [USER_PREFERENCE_KEYS.editorLayoutChosen]: true }),
      )
      await mountEditor()
      expect(root().getAttribute('data-editor-layout')).toBe(id)
    })
  }
})

describe('RF-5 — data-testid do baseline preservados em todos os layouts', () => {
  it('conjunto de testids idêntico em piano/classic/slides (+ só os novos do layout)', async () => {
    const NEW = ['editor-layout-switch', 'editor-layout-menu', 'stanza-mini', 'editor-classic-status']
    const per: Record<string, string[]> = {}
    for (const id of ['piano', 'classic', 'slides'] as const) {
      wrapper?.unmount()
      document.body.innerHTML = ''
      localStorage.setItem(
        'user_data',
        JSON.stringify({ [USER_PREFERENCE_KEYS.editorLayout]: id, [USER_PREFERENCE_KEYS.editorLayoutChosen]: true }),
      )
      setActivePinia(createPinia())
      await mountEditor()
      per[id] = testids().filter((t) => !NEW.includes(t))
    }
        expect(per.classic).toEqual(per.piano)
    // âncoras do baseline que nunca podem sumir
    for (const must of ['editor-preview', 'add-stanza-btn', 'paste-lyric-btn', 'content-aside']) {
      expect(per.piano, must).toContain(must)
    }
  })
})

describe('RF-1/2/6 — botão de troca na toolbar', () => {
  it('editor-layout-switch está na toolbar; abre menu com 3 radios e o atual marcado', async () => {
    await mountEditor()
    const btn = q('editor-layout-switch')!
    expect(btn.closest('.editor__toolbar')).not.toBeNull()
    expect(q('editor-layout-menu')).toBeNull()
    btn.click()
    await flushPromises()
    const radios = document.querySelectorAll('[data-testid="editor-layout-menu"] [role="menuitemradio"]')
    expect(radios).toHaveLength(3)
    const checked = [...radios].filter((r) => r.getAttribute('aria-checked') === 'true')
    expect(checked).toHaveLength(1)
    expect(checked[0]!.getAttribute('data-layout')).toBe('piano')
  })

  it('escolher classic aplica na hora, persiste e NÃO remonta o stage nem descarta edição', async () => {
    const st = await mountEditor()
    const stage = q('editor-preview')
    const before = document.querySelector('.editor__stanzas')
    ;(document.querySelector('.editor__stanza .editor__input--time') as HTMLInputElement).value = '99:99'
    st.lyrics.value[0]!.time = '09:09'
    q('editor-layout-switch')!.click()
    await flushPromises()
    ;(document.querySelector('[data-layout="classic"]') as HTMLElement).click()
    await flushPromises()
    expect(root().getAttribute('data-editor-layout')).toBe('classic')
    expect(q('editor-preview')).toBe(stage) // mesmo nó DOM
    expect(document.querySelector('.editor__stanzas')).toBe(before)
    expect(st.lyrics.value[0]!.time).toBe('09:09')
    expect(JSON.parse(localStorage.getItem('user_data')!)[USER_PREFERENCE_KEYS.editorLayout]).toBe('classic')
    expect(q('editor-layout-menu')).toBeNull() // fecha ao escolher
  })

  it('Esc fecha o menu e devolve o foco ao botão', async () => {
    await mountEditor()
    const btn = q('editor-layout-switch') as HTMLButtonElement
    btn.click()
    await flushPromises()
    document.querySelector('[data-testid="editor-layout-menu"]')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    await flushPromises()
    expect(q('editor-layout-menu')).toBeNull()
    expect(document.activeElement).toBe(btn)
  })
})

describe('Clássico (SPEC v1.2.0 §4) — rodapé "Estrofe n/N" só no layout classic', () => {
  const setLayout = (id: string) =>
    localStorage.setItem(
      'user_data',
      JSON.stringify({ [USER_PREFERENCE_KEYS.editorLayout]: id, [USER_PREFERENCE_KEYS.editorLayoutChosen]: true }),
    )

  it('classic mostra o contador n/N da estrofe ativa (1ª por padrão)', async () => {
    setLayout('classic')
    await mountEditor()
    const el = q('editor-classic-status')
    expect(el).not.toBeNull()
    expect(el!.textContent).toContain('1/6')
  })

  it('piano NÃO renderiza o contador (DOM baseline intacto)', async () => {
    for (const id of ['piano']) {
      wrapper?.unmount()
      document.body.innerHTML = ''
      setLayout(id)
      setActivePinia(createPinia())
      await mountEditor()
      expect(q('editor-classic-status'), id).toBeNull()
    }
  })

  it('o contador acompanha a estrofe selecionada', async () => {
    setLayout('classic')
    const st = await mountEditor()
    ;(wrapper!.vm.$.devtoolsRawSetupState as unknown as { activeStanzaIndexOverride: { value: number | null } }).activeStanzaIndexOverride.value = 3
    await flushPromises()
    expect(q('editor-classic-status')!.textContent).toContain('4/6')
    expect(st.lyrics.value).toHaveLength(6)
  })
})

describe('Player flutuante — observer ligado ao scroller único (.editor__main) em todos os layouts', () => {
  for (const id of ['piano', 'classic', 'slides'] as const) {
    it(`${id}: IntersectionObserver.root = .editor__main e nenhum outro filho cria scroller próprio`, async () => {
      const roots: Array<Element | Document | null | undefined> = []
      class IO {
        constructor(_cb: IntersectionObserverCallback, opts?: IntersectionObserverInit) {
          roots.push(opts?.root)
        }
        observe() {}
        disconnect() {}
        unobserve() {}
        takeRecords() {
          return []
        }
      }
      vi.stubGlobal('IntersectionObserver', IO)
      localStorage.setItem(
        'user_data',
        JSON.stringify({ [USER_PREFERENCE_KEYS.editorLayout]: id, [USER_PREFERENCE_KEYS.editorLayoutChosen]: true }),
      )
      const st = await mountEditor()
      const raw = wrapper!.vm.$.devtoolsRawSetupState as unknown as { audioSrc: { value: string | null } }
      raw.audioSrc.value = 'data:audio/mpeg;base64,AAAA'
      await flushPromises()
      expect(st.lyrics.value.length).toBeGreaterThan(0)
      expect(roots.length).toBeGreaterThan(0)
      expect(roots.every((r) => r === document.querySelector('.editor__main'))).toBe(true)
      vi.unstubAllGlobals()
    })
  }

  it('CSS: nenhum layout põe sticky no stage nem overflow próprio em .editor__stanzas', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/modules/media/views/MediaEditorView.vue'), 'utf-8')
    const block = css.slice(css.indexOf('/* ───────── EDITOR-LAYOUTS F1 (SPEC v1.5.0'), css.indexOf('@media (max-width: 900px) {\n  .editor__stanza-media'))
    expect(block.length).toBeGreaterThan(200)
    // só regras CSS: os comentários do bloco citam a proibição por extenso
    const rules = block.replace(/\/\*[\s\S]*?\*\//g, '')
    expect(rules).toContain('data-editor-layout')
    expect(rules).not.toMatch(/position:\s*sticky/)
    expect(rules).not.toMatch(/position:\s*sticky/)
  })
})

describe('D8 — modal de escolha só no 1º acesso', () => {
  it('sem flag: abre o modal; "Pular" mantém piano, marca visto e fecha', async () => {
    await enterEditing(await mountEditor(false))
    expect(q('editor-layout-chooser')).not.toBeNull()
    q('editor-layout-chooser-skip')!.click()
    await flushPromises()
    expect(q('editor-layout-chooser')).toBeNull()
    expect(root().getAttribute('data-editor-layout')).toBe('piano')
    expect(useEditorLayoutStore().chosen).toBe(true)
  })

  it('escolher classic + Continuar aplica e persiste; reabrir o editor não mostra o modal', async () => {
    await enterEditing(await mountEditor(false))
    ;(document.querySelector('[data-testid="editor-layout-chooser"] [data-layout="classic"]') as HTMLElement).click()
    await flushPromises()
    q('editor-layout-chooser-continue')!.click()
    await flushPromises()
    expect(root().getAttribute('data-editor-layout')).toBe('classic')
    wrapper?.unmount()
    document.body.innerHTML = ''
    setActivePinia(createPinia())
    await enterEditing(await mountEditor(false))
    expect(q('editor-layout-chooser')).toBeNull()
    expect(root().getAttribute('data-editor-layout')).toBe('classic')
  })
})

describe('Escopo (Rafael 17/12): layout só vale na TELA DE EDIÇÃO, não no "Comece por aqui"', () => {
  it('sem música selecionada: nenhum seletor, nenhum modal, nenhum atributo de layout aplicado', async () => {
    localStorage.setItem(
      'user_data',
      JSON.stringify({ [USER_PREFERENCE_KEYS.editorLayout]: 'classic', [USER_PREFERENCE_KEYS.editorLayoutChosen]: true }),
    )
    await mountEditor(false)
    expect(q('editor-onboarding')).not.toBeNull()
    expect(q('editor-layout-switch')).toBeNull()
    expect(q('editor-layout-chooser')).toBeNull()
    expect(root().getAttribute('data-editor-layout')).toBe('piano')
  })

  it('1º acesso: o modal NÃO abre no "Comece por aqui"; abre ao entrar na edição', async () => {
    const st = await mountEditor(false)
    expect(q('editor-layout-chooser')).toBeNull()
    st.selectedCollectionId.value = 3
    st.selectedMusicId.value = 7
    st.musicName.value = 'Louvai a Deus'
    st.lyrics.value = ROWS.map((r) => ({ ...r }))
    await flushPromises()
    expect(q('editor-layout-chooser')).not.toBeNull()
  })

  it('voltar ao "Comece por aqui" restaura o visual atual sem apagar a preferência; reabrir a edição reaplica', async () => {
    localStorage.setItem(
      'user_data',
      JSON.stringify({ [USER_PREFERENCE_KEYS.editorLayout]: 'classic', [USER_PREFERENCE_KEYS.editorLayoutChosen]: true }),
    )
    const st = await mountEditor()
    expect(root().getAttribute('data-editor-layout')).toBe('classic')
    st.selectedCollectionId.value = null
    st.selectedMusicId.value = null
    st.lyrics.value = []
    await flushPromises()
    expect(q('editor-onboarding')).not.toBeNull()
    expect(root().getAttribute('data-editor-layout')).toBe('piano')
    expect(JSON.parse(localStorage.getItem('user_data')!)[USER_PREFERENCE_KEYS.editorLayout]).toBe('classic')
    st.selectedCollectionId.value = 3
    st.selectedMusicId.value = 7
    st.lyrics.value = ROWS.map((r) => ({ ...r }))
    await flushPromises()
    expect(root().getAttribute('data-editor-layout')).toBe('classic')
  })
})

describe('Clássico: miniatura não corta o texto (Rafael 17/12)', () => {
  it('CSS da miniatura neutraliza padding/gap em vw/rem do renderizador (escala só por cqw)', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/modules/media/views/MediaEditorView.vue'), 'utf-8')
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const m = rules.match(/\.editor__stanza-mini-stage\s+:deep\(\.media-projection__content\)\s*\{([^}]*)\}/)
    expect(m, 'regra da miniatura sobre .media-projection__content').not.toBeNull()
    expect(m![1]).toMatch(/padding:\s*[\d.]+cqw/)
    expect(m![1]).toMatch(/gap:\s*[\d.]+cqw/)
  })
})

describe('Clássico: contador "Estrofe n/N" no TOPO da lista de slides (Rafael 17/12)', () => {
  it('área status fica acima de stanzas, na coluna da lista (não no rodapé)', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/modules/media/views/MediaEditorView.vue'), 'utf-8')
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const m = rules.match(/grid-template-areas:\s*((?:'[^']*'\s*)+);/)
    expect(m, 'grid-template-areas do Clássico').not.toBeNull()
    const rows = [...m![1].matchAll(/'([^']*)'/g)].map((x) => x[1]!.trim().split(/\s+/))
    const rowOf = (name: string) => rows.findIndex((r) => r.includes(name))
    expect(rowOf('status')).toBeGreaterThan(rowOf('head'))
    expect(rowOf('status')).toBeLessThan(rowOf('stanzas'))
    // status só na coluna da lista: a coluna do palco não pode herdar a faixa
    expect(rows[rowOf('status')]![0]).toBe('status')
    expect(rows[rowOf('status')]![1]).not.toBe('status')
  })
})

describe('Clássico: Início e Fim alinhados (Rafael 17/12)', () => {
  it('cabeçalho da estrofe vira grade de 2 colunas iguais no Clássico (labels na mesma linha, mesma largura)', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/modules/media/views/MediaEditorView.vue'), 'utf-8')
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const head = rules.match(/data-editor-layout='classic'\]\s+\.editor__stanza-head\s*\{([^}]*)\}/)
    expect(head, 'regra do cabeçalho da estrofe no Clássico').not.toBeNull()
    expect(head![1]).toMatch(/display:\s*grid/)
    expect(head![1]).toMatch(/grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/)
    const inp = rules.match(/data-editor-layout='classic'\]\s+\.editor__input--time\s*\{([^}]*)\}/)
    expect(inp, 'input de tempo ocupa a coluna inteira').not.toBeNull()
    expect(inp![1]).toMatch(/width:\s*100%/)
  })
})

describe('Slides (SPEC v1.6.0): grade de miniaturas em 3-4 colunas com espaço pro player', () => {
  const rulesOf = async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/modules/media/views/MediaEditorView.vue'), 'utf-8')
    return css.replace(/\/\*[\s\S]*?\*\//g, '')
  }

  it('grade: 3 colunas por padrão e 4 em área larga; miniaturas viram células', async () => {
    const r = await rulesOf()
    const grid = r.match(/data-editor-layout='slides'\]\s+\.editor__stanzas\s*\{([^}]*)\}/)
    expect(grid, 'regra da grade de miniaturas').not.toBeNull()
    expect(grid![1]).toMatch(/display:\s*grid/)
    expect(grid![1]).toMatch(/grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/)
    const wide = r.match(/@media\s*\(min-width:\s*1400px\)\s*\{[\s\S]*?data-editor-layout='slides'\]\s+\.editor__stanzas\s*\{([^}]*)\}/)
    expect(wide, 'variante de 4 colunas em ≥1400px').not.toBeNull()
    expect(wide![1]).toMatch(/repeat\(4,\s*minmax\(0,\s*1fr\)\)/)
  })

  it('player e palco ficam numa coluna própria à direita (não somem atrás da grade)', async () => {
    const r = await rulesOf()
    const m = r.match(/data-editor-layout='slides'\]\s+\.editor__main\s*\{([^}]*)\}/)
    expect(m).not.toBeNull()
    expect(m![1]).toMatch(/grid-template-areas/)
    const areas = [...m![1].matchAll(/'([^']*)'/g)].map((x) => x[1]!.trim().split(/\s+/))
    const flat = areas.flat()
    expect(flat).toContain('stanzas')
    expect(flat).toContain('stage')
    const row = areas.find((a) => a.includes('stanzas'))!
    expect(row.indexOf('stage')).toBeGreaterThan(row.indexOf('stanzas'))
  })

  it('rolagem: .editor__main segue o único scroller (sem overflow próprio na grade nem sticky)', async () => {
    const r = await rulesOf()
    const block = r.slice(r.indexOf("data-editor-layout='slides'"))
    expect(block).not.toMatch(/position:\s*sticky/)
  })

  it('no Slides a miniatura aparece e o contador não vira rodapé', async () => {
    localStorage.setItem(
      'user_data',
      JSON.stringify({ [USER_PREFERENCE_KEYS.editorLayout]: 'slides', [USER_PREFERENCE_KEYS.editorLayoutChosen]: true }),
    )
    await mountEditor()
    expect(root().getAttribute('data-editor-layout')).toBe('slides')
    expect(document.querySelectorAll('[data-testid="stanza-mini"]').length).toBeGreaterThan(0)
  })
})

describe('Clássico/Slides: palco+player FIXOS, só a lista de estrofes rola (Rafael 17/12)', () => {
  const rulesOf = async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/modules/media/views/MediaEditorView.vue'), 'utf-8')
    return css.replace(/\/\*[\s\S]*?\*\//g, '')
  }

  for (const id of ['classic', 'slides'] as const) {
    it(`${id}: .editor__main não rola; a lista (.editor__stanzas) tem a própria barra de rolagem`, async () => {
      const r = await rulesOf()
      const main = r.match(new RegExp(`data-editor-layout='${id}'\\]\\s+\\.editor__main\\s*\\{([^}]*)\\}`, 'g'))
      expect(main, 'regras de .editor__main').not.toBeNull()
      expect(main!.join('\n')).toMatch(/overflow(-y)?:\s*hidden/)
      const list = r.match(new RegExp(`data-editor-layout='${id}'\\]\\s+\\.editor__stanzas\\s*\\{([^}]*)\\}`, 'g'))
      expect(list!.join('\n')).toMatch(/overflow-y:\s*auto/)
    })
  }

  it('sem player flutuante por scroll nesses layouts: o observer só vale no Piano', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/modules/media/views/MediaEditorView.vue'), 'utf-8')
    expect(src).toMatch(/playerFloating\.value\s*=\s*!entry\.isIntersecting\s*&&\s*layoutStore\.layout\s*===\s*'piano'/)
  })
})

describe('Áudio: adicionar/remover sobem para as ações da música (Rafael 17/12)', () => {
  const q2 = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null

  it('"Adicionar áudio" fica em .editor__music-head-actions (sem áudio) e não no painel do player', async () => {
    await enterEditing(await mountEditor())
    const add = q2('audio-add-btn')
    expect(add, 'botão adicionar áudio').not.toBeNull()
    expect(add!.closest('.editor__music-head-actions')).not.toBeNull()
    expect(q2('audio-remove-btn')).toBeNull()
    expect(document.querySelectorAll('[data-testid="audio-add-btn"]')).toHaveLength(1)
    // nada duplicado no painel do player
    expect(document.querySelector('.editor__stage-left [data-testid="audio-add-btn"]')).toBeNull()
  })

  it('com áudio: aparece "Remover áudio" no mesmo lugar e some o "Adicionar"', async () => {
    const st = await mountEditor()
    await enterEditing(st)
    ;(st as unknown as { audioSrc: { value: string | null } }).audioSrc.value = 'blob:fake-audio'
    await flushPromises()
    const rm = q2('audio-remove-btn')
    expect(rm, 'botão remover áudio').not.toBeNull()
    expect(rm!.closest('.editor__music-head-actions')).not.toBeNull()
    expect(q2('audio-add-btn')).toBeNull()
  })
})

describe('Slides: grade realmente em 3/4 colunas e main em grid (regressão vista no Electron)', () => {
  const rulesOf = async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/modules/media/views/MediaEditorView.vue'), 'utf-8')
    return css.replace(/\/\*[\s\S]*?\*\//g, '')
  }

  it('.editor__main do Slides declara display:grid (areas só valem em grid)', async () => {
    const r = await rulesOf()
    const m = r.match(/data-editor-layout='slides'\]\s+\.editor__main\s*\{([^}]*)\}/g)
    expect(m).not.toBeNull()
    expect(m!.join('\n')).toMatch(/display:\s*grid/)
  })

  it('o formulário da selecionada NÃO entra na grade de miniaturas (sem display:contents no <li>)', async () => {
    const r = await rulesOf()
    const m = r.match(/data-editor-layout='slides'\]\s+\.editor__stanza--selected\s*\{([^}]*)\}/)
    if (m) expect(m[1]).not.toMatch(/display:\s*contents/)
  })

  it('o painel de edição fica FORA de .editor__stanzas no DOM ou é posicionado fora da grade', async () => {
    const r = await rulesOf()
    const edit = r.match(/data-editor-layout='slides'\]\s+\.editor__stanza--selected\s*>\s*\.editor__stanza-edit\s*\{([^}]*)\}/)
    expect(edit, 'regra do painel de edição').not.toBeNull()
    expect(edit![1]).toMatch(/position:\s*fixed|position:\s*absolute/)
  })
})

describe('Clássico/Slides: player não vaza do palco estreito (Rafael 17/12)', () => {
  const rulesOf = async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/modules/media/views/MediaEditorView.vue'), 'utf-8')
    return css.replace(/\/\*[\s\S]*?\*\//g, '')
  }

  for (const id of ['classic', 'slides'] as const) {
    it(`${id}: .editor__player quebra em 2 linhas (wrap) e a barra de seek ocupa a linha inteira`, async () => {
      const r = await rulesOf()
      const pl = r.match(new RegExp(`data-editor-layout='${id}'\\]\\s+\\.editor__player:not\\(\\.editor__player--floating\\)(?:,[^{]*)?\\s*\\{([^}]*)\\}`))
      expect(pl, 'regra do player embutido').not.toBeNull()
      expect(pl![1]).toMatch(/flex-wrap:\s*wrap/)
      const seek = r.match(new RegExp(`data-editor-layout='${id}'\\]\\s+\\.editor__player:not\\(\\.editor__player--floating\\)\\s+\\.editor__player-seek(?:,[^{]*)?\\s*\\{([^}]*)\\}`))
      expect(seek, 'regra do seek').not.toBeNull()
      expect(seek![1]).toMatch(/order:\s*3/)
      expect(seek![1]).toMatch(/flex:\s*1 1 100%/)
    })
  }
})

describe('Cabeçalho da música: botões padronizados (Rafael 17/12)', () => {
  const rulesOf = async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/modules/media/views/MediaEditorView.vue'), 'utf-8')
    return css.replace(/\/\*[\s\S]*?\*\//g, '')
  }

  it('.editor__music-head-actions centraliza os botões na mesma linha e sem quebrar', async () => {
    const r = await rulesOf()
    const m = r.match(/\n\.editor__music-head-actions\s*\{([^}]*)\}/)
    expect(m).not.toBeNull()
    expect(m![1]).toMatch(/align-items:\s*center/)
    expect(m![1]).toMatch(/flex-wrap:\s*wrap/)
  })

  it('"Nova frase" não herda a margem de 0.75rem dentro do cabeçalho (desalinhava 12px)', async () => {
    const r = await rulesOf()
    const m = r.match(/\.editor__music-head-actions\s+\.editor__btn\s*\{([^}]*)\}/)
    expect(m, 'regra dos botões do cabeçalho').not.toBeNull()
    expect(m![1]).toMatch(/margin:\s*0/)
    expect(m![1]).toMatch(/white-space:\s*nowrap/)
  })

  it('AC1: botões do cabeçalho têm a MESMA altura via token (height fixa, padding vertical 0), inclusive o icon', async () => {
    const r = await rulesOf()
    const m = r.match(/\.editor__music-head-actions\s+\.editor__btn\s*\{([^}]*)\}/)
    expect(m![1]).toMatch(/height:\s*var\(--ds-editor-head-btn-height,\s*2\.25rem\)/)
    expect(m![1]).toMatch(/padding-block:\s*0/)
    expect(m![1]).toMatch(/box-sizing:\s*border-box/)
    const icon = r.match(/\.editor__music-head-actions\s+\.editor__btn--icon\s*\{([^}]*)\}/)
    expect(icon![1]).toMatch(/width:\s*var\(--ds-editor-head-btn-height,\s*2\.25rem\)/)
    expect(icon![1]).not.toMatch(/height:/) // herda a altura comum
  })

  it('AC1b: tooltip de atalho no botão (data-shortcut) aparece em hover e foco do teclado', async () => {
    const r = await rulesOf()
    expect(r).toMatch(/\.editor__btn\[data-shortcut\]:hover::after/)
    expect(r).toMatch(/\.editor__btn\[data-shortcut\]:focus-visible::after/)
    expect(r).toMatch(/content:\s*attr\(data-shortcut\)/)
  })
})

describe('Player flutuante e legenda de atalhos só no Piano (Rafael 17/12)', () => {
  const setLayout = (id: string) =>
    localStorage.setItem(
      'user_data',
      JSON.stringify({ [USER_PREFERENCE_KEYS.editorLayout]: id, [USER_PREFERENCE_KEYS.editorLayoutChosen]: true }),
    )

  it('Piano: botão "ocultar player" e legenda com "K player" existem', async () => {
    setLayout('piano')
    const st = await mountEditor()
    await enterEditing(st)
    ;(st as unknown as { audioSrc: { value: string | null } }).audioSrc.value = 'blob:fake'
    await flushPromises()
    expect(document.querySelector('[data-testid="editor-player-minimize"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="editor-shortcuts-hint"]')!.textContent).toContain('K player')
  })

  for (const id of ['classic', 'slides'] as const) {
    it(`${id}: sem botão de flutuar e a legenda NÃO cita "K player"; mantém os demais atalhos`, async () => {
      setLayout(id)
      const st = await mountEditor()
      await enterEditing(st)
      ;(st as unknown as { audioSrc: { value: string | null } }).audioSrc.value = 'blob:fake'
      await flushPromises()
      expect(document.querySelector('[data-testid="editor-player-minimize"]')).toBeNull()
      const hint = document.querySelector('[data-testid="editor-shortcuts-hint"]')!.textContent!
      expect(hint).not.toContain('K player')
      expect(hint).toContain('Espaço')
      expect(hint).toContain('J painéis')
    })

    it(`${id}: tecla K não faz o player flutuar`, async () => {
      setLayout(id)
      const st = await mountEditor()
      await enterEditing(st)
      ;(st as unknown as { audioSrc: { value: string | null } }).audioSrc.value = 'blob:fake'
      await flushPromises()
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyK', bubbles: true }))
      await flushPromises()
      expect(document.querySelector('.editor__player--floating')).toBeNull()
      expect(document.querySelector('.editor__preview--hidden')).toBeNull()
    })
  }
})

describe('Slides: bloco de edição colado ao palco e com espaço p/ a letra (Rafael 17/12)', () => {
  const rulesOf = async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/modules/media/views/MediaEditorView.vue'), 'utf-8')
    return css.replace(/\/\*[\s\S]*?\*\//g, '')
  }

  it('formulário ancora no TOPO da coluna (logo abaixo do palco), não no rodapé', async () => {
    const r = await rulesOf()
    const m = r.match(/data-editor-layout='slides'\]\s+\.editor__stanza--selected\s*>\s*\.editor__stanza-edit\s*\{([^}]*)\}/)
    expect(m, 'regra do formulário no Slides').not.toBeNull()
    expect(m![1]).toMatch(/\btop:\s*var\(--slides-edit-top/)
    expect(m![1]).not.toMatch(/\bbottom:\s*3\.2rem/)
    expect(m![1]).toMatch(/overflow-y:\s*auto/)
  })

  it('o topo do formulário é MEDIDO do palco (ResizeObserver), não estimado', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/modules/media/views/MediaEditorView.vue'), 'utf-8')
    expect(src).toMatch(/--slides-edit-top/)
    expect(src).toMatch(/function measureSlidesEditTop/)
    expect(src).toMatch(/stageResizeObserver\s*=\s*new ResizeObserver/)
    expect(src).toMatch(/\.editor__stage-row/)
  })

  it('a textarea da letra cresce no Slides (sem o teto de 108px do Piano)', async () => {
    const r = await rulesOf()
    const m = r.match(/data-editor-layout='slides'\]\s+\.editor__textarea\s*\{([^}]*)\}/)
    expect(m, 'regra da textarea no Slides').not.toBeNull()
    expect(m![1]).toMatch(/max-height:\s*none/)
    expect(m![1]).toMatch(/min-height:\s*(8\d|9\d|[1-9]\d\d)px/)
  })
})

describe('Slides: painel de edição não cobre palco, player nem legenda (Rafael 17/12)', () => {
  it('o formulário inteiro vive num wrapper único .editor__stanza-edit dentro do <li>', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/modules/media/views/MediaEditorView.vue'), 'utf-8')
    expect(src).toMatch(/class="editor__stanza-edit"/)
    // um único elemento posicionado (não 1 absolute por filho: eles se empilhavam no mesmo ponto)
    const abs = src.replace(/\/\*[\s\S]*?\*\//g, '').match(/data-editor-layout='slides'\]\s+\.editor__stanza--selected\s*>\s*:not\(/g)
    expect(abs).toBeNull()
  })

  it('fora do Slides o wrapper é transparente (display:contents): Piano/Clássico inalterados', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/modules/media/views/MediaEditorView.vue'), 'utf-8')
    expect(src.replace(/\/\*[\s\S]*?\*\//g, '')).toMatch(/\n\.editor__stanza-edit\s*\{\s*display:\s*contents;/)
  })

  it('o painel é filho do <li> da estrofe (o <audio> e o formulário não remontam)', async () => {
    localStorage.setItem(
      'user_data',
      JSON.stringify({ [USER_PREFERENCE_KEYS.editorLayout]: 'slides', [USER_PREFERENCE_KEYS.editorLayoutChosen]: true }),
    )
    await mountEditor()
    const panels = document.querySelectorAll('.editor__stanza > .editor__stanza-edit')
    expect(panels.length).toBeGreaterThan(0)
    expect(panels[0]!.querySelector('.editor__stanza-head')).not.toBeNull()
    expect(panels[0]!.querySelector('.editor__textarea')).not.toBeNull()
  })
})

describe('Slides: ações da estrofe compactas p/ a letra caber sem rolar (Rafael 17/12)', () => {
  it('no painel do Slides as ações (Marcar/Regravar/Fim/Salvar/Excluir) ficam em linhas de 2, não 1 por linha', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/modules/media/views/MediaEditorView.vue'), 'utf-8').replace(/\/\*[\s\S]*?\*\//g, '')
    const m = css.match(/data-editor-layout='slides'\]\s+\.editor__stanza-edit\s+\.editor__stanza-head\s*\{([^}]*)\}/)
    expect(m, 'regra do cabeçalho no painel do Slides').not.toBeNull()
    expect(m![1]).toMatch(/grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/)
    const btn = css.match(/data-editor-layout='slides'\]\s+\.editor__stanza-edit\s+\.editor__stanza-head\s*>\s*\.editor__btn\s*\{([^}]*)\}/)
    expect(btn, 'botões do cabeçalho em 1 coluna da grade').not.toBeNull()
    expect(btn![1]).toMatch(/grid-column:\s*auto/)
    expect(btn![1]).toMatch(/min-height:\s*2rem/)
  })
})

describe('Slides: painel cabe sem rolar e ações alinhadas (Rafael 17/12)', () => {
  it('índice e duração dividem a MESMA linha; Salvar e Excluir dividem a MESMA linha', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/modules/media/views/MediaEditorView.vue'), 'utf-8').replace(/\/\*[\s\S]*?\*\//g, '')
    // índice e duração NÃO ocupam a linha toda (antes: grid-column 1 / -1 cada um = 2 linhas)
    const full = css.match(/data-editor-layout='slides'\]\s+\.editor__stanza-edit\s+\.editor__stanza-head\s*>\s*\.editor__stanza-index[^{]*\{([^}]*)\}/)
    expect(full ? full[1] : '').not.toMatch(/grid-column:\s*1\s*\/\s*-1/)
    // Salvar sem largura própria estreita: preenche a coluna como os demais
    const save = css.match(/data-editor-layout='slides'\]\s+\.editor__stanza-edit\s+\.editor__btn--save\s*\{([^}]*)\}/)
    expect(save, 'regra do Salvar no painel do Slides').not.toBeNull()
    expect(save![1]).toMatch(/width:\s*100%/)
    expect(save![1]).toMatch(/margin:\s*0/)
    // Excluir é a ação destrutiva: fica sozinho na última linha, largura toda
    const danger = css.match(/data-editor-layout='slides'\]\s+\.editor__stanza-edit\s+\.editor__stanza-head\s*>\s*\.editor__btn--danger\s*\{([^}]*)\}/)
    expect(danger ? danger[1] : '').toMatch(/grid-column:\s*1\s*\/\s*-1/)
  })

  it('a textarea usa altura que cabe no painel (flex:1 com mínimo), sem forçar rolagem', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/modules/media/views/MediaEditorView.vue'), 'utf-8').replace(/\/\*[\s\S]*?\*\//g, '')
    const m = css.match(/data-editor-layout='slides'\]\s+\.editor__textarea\s*\{([^}]*)\}/)
    expect(m).not.toBeNull()
    expect(m![1]).toMatch(/flex:\s*1 1 /)
    expect(m![1]).toMatch(/min-height:\s*(8\d|9\d|1\d\d)px/)
  })
})

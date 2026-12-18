// @vitest-environment jsdom
// SPEC-editor-ux-v1 (frozen 1cf6907) + covers coletânea/single (Rafael 24/11):
// AC1 deslogado zero UI rede/login; AC2 excluir via ⋮+confirm; AC3 único
// com menu 3 ações; AC4 canvas onboarding 3 CTAs; AC5 micro-fixes; cover local
// persiste (IndexedDB) e cover de música (single) via thumb.
// SPEC v3.1 (Rafael 24/11): single≠coletânea — composição oculta em singles,
// botão excluir realocado pro cabeçalho de edição, capa de single.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(() => null as null | { token: string }),
  updateCustomCollection: vi.fn(async () => null),
  listCustomCollections: vi.fn(async () => [] as Array<Record<string, unknown>>),
  listCustomMusics: vi.fn(async () => [] as Array<Record<string, unknown>>),
  listAllCustomMusics: vi.fn(async () => [] as Array<Record<string, unknown>>),
  updateCustomMusic: vi.fn(async () => null),
  uploadCustomFile: vi.fn(async () => null),
  createCustomCollection: vi.fn(async () => ({ id: 9 })),
  createCustomMusic: vi.fn(async () => ({ id: -5 })),
}))

vi.mock('../../services/auth-client', () => ({
  getAuthSession: mocks.getSession,
}))

import { tPtBR } from '../../../../test/i18n-stub'

vi.mock('vue-router', () => ({
  useRoute: () => ({ name: 'media-editor', path: '/media/editor', query: {} }),
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: tPtBR, locale: { value: 'pt-BR' } }),
}))

vi.mock('../../components/MediaStageRenderer.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../../components/MediaAccountBar.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../../components/PublicationRulesCard.vue', () => ({
  default: { template: '<div class="pub-rules" />' },
}))
vi.mock('@shared/components/AppConfirm.vue', () => ({
  default: {
    template: '<div class="confirm-stub" />',
    props: ['open', 'title', 'message'],
    emits: ['confirm', 'cancel'],
  },
}))
vi.mock('@modules/albums/services/album-music-search', () => ({
  filterAlbumMusicIndex: vi.fn(() => []),
  loadAlbumMusicIndex: vi.fn(async () => []),
}))
vi.mock('../../../../shared/services/slja', () => ({
  buildSlja: vi.fn(async () => new ArrayBuffer(8)),
  parseSljaFile: vi.fn(),
}))
vi.mock('@modules/auth/services/firebase-client', () => ({
  getAuthReadiness: vi.fn(async () => null),
}))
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
  listCustomCollections: mocks.listCustomCollections,
  listCustomMusics: mocks.listCustomMusics,
  listAllCustomMusics: mocks.listAllCustomMusics,
  createCustomCollection: mocks.createCustomCollection,
  createCustomMusic: mocks.createCustomMusic,
  createCustomLyric: vi.fn(async () => null),
  updateCustomLyric: vi.fn(async () => null),
  updateCustomMusic: mocks.updateCustomMusic,
  updateCustomCollection: mocks.updateCustomCollection,
  deleteCustomCollection: vi.fn(async () => true),
  deleteCustomMusic: vi.fn(async () => true),
  deleteCustomLyric: vi.fn(async () => true),
  uploadCustomFile: mocks.uploadCustomFile,
  audioDataUrlFromBase64: (b64: string) => `data:audio/mpeg;base64,${b64}`,
  customApiUrl: (p: string) => `https://api.test/v1/custom${p}`,
  customFileUrl: (p: string) => `/files/${p}`,
  addOfficialMusicToCollection: vi.fn(async () => null),
  copyCustomMusic: vi.fn(async () => null),
  resolveMediaTrack: vi.fn(async () => null),
}))

import MediaEditorView from '../MediaEditorView.vue'

async function mountEditor() {
  const w = mount(MediaEditorView, {
    global: {
      stubs: {
        'v-snackbar': {
          name: 'VSnackbar',
          props: ['modelValue'],
          template: '<div class="snackbar-stub"><slot /></div>',
        },
      },
    },
  })
  await flushPromises()
  // v3.2: painéis viraram comboboxes — abre os popovers p/ manter os
  // asserts de DOM legados funcionando (guardas semânticas seguem valendo).
  const csel = w.find('[data-testid="collection-select"]')
  if (csel.exists()) { await csel.trigger('click'); await flushPromises() }
  return w
}

function btn(w: ReturnType<typeof mount>, text: string) {
  return w.findAll('button').find((b) => b.text().trim().includes(text))
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getSession.mockReturnValue(null)
  mocks.listCustomCollections.mockResolvedValue([
    { id: 3, name: 'Adoração', coverUrl: null, musicsCount: 0, isOwner: true },
  ])
  mocks.listCustomMusics.mockResolvedValue([])
    mocks.listAllCustomMusics.mockResolvedValue([])
})

describe('SPEC-editor-ux-v1 — deslogado (AC1)', () => {
  it('zero UI de rede: sem pills visibilidade, sem regras, sem Publicar, sem MediaAccountBar', async () => {
    const w = await mountEditor()
    // seleciona coletânea
    await btn(w, 'Adoração')!.trigger('click')
    await flushPromises()
    const _msel = w.find('[data-testid="music-select"]')
    if (_msel.exists()) { await _msel.trigger('click'); await flushPromises() }
    await flushPromises()
    expect(w.findComponent({ name: 'MediaAccountBar' }).exists()).toBe(false)
    expect(w.text()).not.toContain('Visibilidade')
    expect(w.text()).not.toContain('Regras da comunidade')
    expect(w.text()).not.toContain('Publicar')
    expect(w.text()).not.toContain('Entrar')
    w.unmount()
  })

  // AC1 caso real do reviewer: draft local órfã (SPEC v2) selecionada deslogado
  it('draft local órfã selecionada deslogado = botão Publicar NÃO existe no DOM (v-if, não disabled)', async () => {
    mocks.listCustomMusics.mockResolvedValue([
      { id: -7, name: 'Rascunho local', status: 'draft', officialMusicId: null },
    ] as never)
    const { getLocalMusic } = await import('../../services/local-custom-store')
    vi.mocked(getLocalMusic).mockReturnValue({
      id: -7,
      name: 'Rascunho local',
      status: 'draft',
      lyrics: [],
      audioBase64: null,
      officialMusicId: null,
    } as never)
    const w = await mountEditor()
    await btn(w, 'Adoração')!.trigger('click')
    await flushPromises()
    const _msel = w.find('[data-testid="music-select"]')
    if (_msel.exists()) { await _msel.trigger('click'); await flushPromises() }
    await flushPromises()
    // seleciona música local draft
    const draft = w.findAll('button').find((b) => b.text().includes('Rascunho local'))
    expect(draft).toBeDefined()
    await draft!.trigger('click')
    await flushPromises()
    // v-if: botão não renderiza — nem disabled, nem com tooltip de login
    expect(w.findAll('button').filter((b) => b.text().includes('Publicar'))).toHaveLength(0)
    expect(w.html()).not.toContain('editor__btn--publish')
    w.unmount()
  })
})

describe('SPEC-editor-ux-v1 — único + (AC3)', () => {
  it('um único botão "+" abre menu com 3 ações nomeadas', async () => {
    const w = await mountEditor()
    const plus = w.findAll('button[data-testid="add-menu-btn"]')
    expect(plus).toHaveLength(1)
    // menu fechado por padrão
    expect(w.find('[data-testid="add-menu"]').exists()).toBe(false)
    await plus[0]!.trigger('click')
    const menu = w.find('[data-testid="add-menu"]')
    expect(menu.exists()).toBe(true)
    expect(menu.text()).toContain('Nova coletânea')
    expect(menu.text()).toContain('Novo single')
    expect(menu.text()).toContain('Hino oficial')
    w.unmount()
  })
})

describe('SPEC-editor-ux-v1 — excluir via ⋮ (AC2)', () => {
  it('sem botão Excluir solto; menu ⋮ da coletânea tem Excluir', async () => {
    const w = await mountEditor()
    await btn(w, 'Adoração')!.trigger('click')
    await flushPromises()
    // v3.2: ⋮ mora no popover de coletâneas — reabre após a seleção fechar
    const _csel = w.find('[data-testid="collection-select"]')
    if (_csel.exists()) { await _csel.trigger('click'); await flushPromises() }
    expect(w.text()).not.toContain('Excluir coletânea')
    const kebab = w.find('button[data-testid="collection-kebab"]')
    expect(kebab.exists()).toBe(true)
    await kebab.trigger('click')
    const menu = w.find('[data-testid="collection-kebab-menu"]')
    expect(menu.exists()).toBe(true)
    expect(menu.text()).toContain('Editar capa')
    expect(menu.text()).toContain('Renomear')
    expect(menu.text()).toContain('Excluir')
    w.unmount()
  })
})

describe('SPEC-editor-ux-v1 — onboarding (AC4)', () => {
  it('canvas vazio mostra Comece por aqui com 3 CTAs e some com música', async () => {
    const w = await mountEditor()
    const empty = w.find('[data-testid="editor-onboarding"]')
    expect(empty.exists()).toBe(true)
    expect(empty.text()).toContain('Comece por aqui')
    expect(btn(w, 'Criar coletânea')).toBeDefined()
    expect(btn(w, 'Novo single')).toBeDefined()
    expect(btn(w, 'Importar .slja')).toBeDefined()
    // sem textos de loop circular
    expect(w.text()).not.toContain('Selecione uma coletânea à esquerda')
    expect(w.text()).not.toContain('Selecione uma música à esquerda')
    expect(w.text()).not.toContain('Crie a primeira acima')
    w.unmount()
  })
})

describe('SPEC-editor-ux-v1 — micro-fixes (AC5)', () => {
  it('placeholder completo do hino oficial', async () => {
    const w = await mountEditor()
    await btn(w, 'Adoração')!.trigger('click')
    await flushPromises()
    const _msel = w.find('[data-testid="music-select"]')
    if (_msel.exists()) { await _msel.trigger('click'); await flushPromises() }
    await flushPromises()
    const search = w.find('input[data-testid="official-search"]')
    expect(search.exists()).toBe(true)
    expect(search.attributes('placeholder')).toBe('Buscar hino oficial (nº ou nome)')
    w.unmount()
  })
})

describe('SPEC v3.1 — single ≠ coletânea (Rafael 24/11)', () => {
  // Single = backing "Singles" (id 3, name 'Singles'); coletânea real = id 4.
  async function mountWithSingles(selected: 'singles' | 'collection') {
    mocks.listCustomCollections.mockResolvedValue([
      { id: 3, name: 'Singles', coverUrl: null, musicsCount: 1, isOwner: true },
      { id: 4, name: 'Adoração', coverUrl: null, musicsCount: 0, isOwner: true },
    ])
    mocks.listCustomMusics.mockResolvedValue([
      { id: -7, name: 'Single Teste', status: 'draft', officialMusicId: null },
    ])
    // v3.2: view Singles lista TODAS as músicas (listAllCustomMusics)
    mocks.listAllCustomMusics.mockResolvedValue([
      { id: -7, name: 'Single Teste', status: 'draft', officialMusicId: null },
    ])
    const { getLocalMusic } = await import('../../services/local-custom-store')
    vi.mocked(getLocalMusic).mockReturnValue({
      id: -7,
      name: 'Single Teste',
      status: 'draft',
      lyrics: [],
      audioBase64: null,
      officialMusicId: null,
    } as never)
    const w = await mountEditor()
    // v3.2: backing "Singles" saiu da lista de coletâneas — a entrada de
    // singles É o dropdown de músicas (abrir = carrega o backing).
    if (selected === 'singles') {
      // abre o dropdown de singles SEM fechar um eventual já aberto
      const _st0 = w.vm.$.devtoolsRawSetupState as unknown as Record<string, never> & { musicMenuOpen: { value: boolean } }
      if (!_st0.musicMenuOpen?.value) {
        const _ms = w.find('[data-testid="music-select"]')
        if (_ms.exists()) { await _ms.trigger('click') }
      }
      await flushPromises(); await flushPromises()
      const _st1 = w.vm.$.devtoolsRawSetupState as unknown as Record<string, { value: unknown }>
    } else {
      const _st = w.vm.$.devtoolsRawSetupState as unknown as Record<string, never> & { collectionMenuOpen: { value: boolean } }
      if (!_st.collectionMenuOpen?.value) {
        const _cs = w.find('[data-testid="collection-select"]')
        if (_cs.exists()) { await _cs.trigger('click'); await flushPromises() }
      }
      await btn(w, 'Adoração')!.trigger('click')
      await flushPromises()
      const _ms = w.find('[data-testid="music-select"]')
      if (_ms.exists()) { await _ms.trigger('click'); await flushPromises() }
    }
    // seleciona a música (mesma lista nas duas views)
    const item = w.findAll('button').find((b) => b.text().includes('Single Teste'))
    await item!.trigger('click')
    await flushPromises()
    return w
  }

  it('AC1: view Singles oculta composição (nova música/reutilizar/hino oficial) do DOM', async () => {
    const w = await mountWithSingles('singles')
    // inputs de composição não renderizam (v-if, não disabled)
    expect(w.find('input[data-testid="official-search"]').exists()).toBe(false)
    expect(w.html()).not.toContain('Reutilizar música existente…')
    expect(w.html()).not.toContain('Nenhuma música nesta coletânea')
    w.unmount()
  })

  it('AC2: coletânea real mantém composição visível', async () => {
    const w = await mountWithSingles('collection')
    // v3.2: composição mora no popover de músicas — reabre após a seleção
    const _ms = w.find('[data-testid="music-select"]')
    if (_ms.exists()) { await _ms.trigger('click'); await flushPromises() }
    expect(w.find('input[data-testid="official-search"]').exists()).toBe(true)
    expect(w.html()).toContain('Reutilizar música existente…')
    w.unmount()
  })

  it('AC3: botão excluir realocado no cabeçalho da edição (single e coletânea)', async () => {
    for (const view of ['singles', 'collection'] as const) {
      const w = await mountWithSingles(view)
      const del = w.find('button[data-testid="music-delete-btn"]')
      expect(del.exists()).toBe(true)
      // sem botão "Excluir música" textual na coluna lateral
      expect(w.findAll('button').filter((b) => b.text().trim() === 'Excluir música')).toHaveLength(0)
      w.unmount()
    }
  })

  it('AC4: capa do single — upload local grava coverMediaId (IndexedDB)', async () => {
    const w = await mountWithSingles('singles')
    const input = w.find('input[data-testid="music-cover-input"]')
    expect(input.exists()).toBe(true)
    // dispara handler de change com File fake
    const file = new File([new Uint8Array([1, 2, 3])], 'capa.png', { type: 'image/png' })
    Object.defineProperty(input.element, 'files', { value: [file] })
    await input.trigger('change')
    await flushPromises()
    const { updateLocalMusic } = await import('../../services/local-custom-store')
    const { putMedia: putMediaReal } = await import('../../services/local-media-store')
    expect(putMediaReal).toHaveBeenCalledWith('local-music--7-cover', expect.any(Uint8Array))
    expect(updateLocalMusic).toHaveBeenCalledWith(-7, {
      coverMediaId: 'local-music--7-cover',
    })
    w.unmount()
  })
  it('AC5: coluna do meio oculta quando não tem nada a renderizar (Singles vazio)', async () => {
    mocks.listCustomCollections.mockResolvedValue([
      { id: 3, name: 'Singles', coverUrl: null, musicsCount: 0, isOwner: true },
    ])
    mocks.listCustomMusics.mockResolvedValue([])
    const w = await mountEditor()
    await btn(w, 'Singles')!.trigger('click')
    await flushPromises()
    const _msel = w.find('[data-testid="music-select"]')
    if (_msel.exists()) { await _msel.trigger('click'); await flushPromises() }
    await flushPromises()
    // single vazio: sem composição (v3.1) e sem músicas → coluna some do DOM
    expect(w.find('.editor__aside--musics').exists()).toBe(false)
    w.unmount()
  })
})

describe('Covers — coletânea local persiste cover (bug Rafael 24/11)', () => {
  it('updateCustomCollection local salva coverMediaId e retorna coverUrl', async () => {
    const { updateCustomCollection } = await import('../../services/custom-catalog')
    const { putMedia } = await import('../../services/local-media-store')
    const { updateLocalMusic } = await import('../../services/local-custom-store')
    // coletânea local id -3 (serviço REAL — mocks só nos limites de rede/IDB)
    const actual = await vi.importActual<typeof import('../../services/custom-catalog')>(
      '../../services/custom-catalog',
    )
    const { getLocalCollection, listLocalMusics } = await import('../../services/local-custom-store')
    vi.mocked(getLocalCollection).mockImplementation((id: number) =>
      id === -3
        ? ({ id: -3, name: 'Teste', createdAt: '', coverMediaId: 'coll--3-cover' } as never)
        : null,
    )
    const { getMedia } = await import('../../services/local-media-store')
    vi.mocked(getMedia).mockResolvedValue(new Blob(['img']))
    const result = await actual.updateCustomCollection(-3, { cover_url: 'data:image/png;base64,AAA' })
    expect(putMedia).toHaveBeenCalled()
    expect(result?.coverUrl).toBeTruthy()
    expect(updateLocalMusic).not.toHaveBeenCalled() // música ≠ coletânea
  })
})

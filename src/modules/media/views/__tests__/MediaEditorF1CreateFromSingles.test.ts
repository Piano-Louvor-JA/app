// @vitest-environment jsdom
// F1 integração: onboarding/menu "+" → CreateCollectionDialog; criar coleção
// COM singles existentes copia cada um (copyCustomMusic) e seleciona a nova.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(() => null as null | { token: string }),
  createCustomCollection: vi.fn(async () => ({ id: 9 }) as { id: number } | null),
  createCustomMusic: vi.fn(async () => ({ id: 77 }) as { id: number } | null),
  copyCustomMusic: vi.fn(async () => ({ id: 500 }) as { id: number; existed?: boolean } | null),
  listCustomCollections: vi.fn(async () => [] as unknown[]),
  listAllCustomMusics: vi.fn(async () => [] as unknown[]),
}))

vi.mock('@modules/media/services/auth-client', () => ({
  getAuthSession: mocks.getSession,
  authHeaders: (token?: string | null) => (token ? { Authorization: `Bearer ${token}` } : {}),
}))
vi.mock('../../services/custom-catalog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/custom-catalog')>()
  return {
    ...actual,
    createCustomCollection: mocks.createCustomCollection,
    createCustomMusic: mocks.createCustomMusic,
    copyCustomMusic: mocks.copyCustomMusic,
    listCustomCollections: mocks.listCustomCollections,
    listAllCustomMusics: mocks.listAllCustomMusics,
    listCustomMusics: vi.fn(async () => []),
    listCustomLyrics: vi.fn(async () => []),
    updateCustomCollection: vi.fn(async () => null),
    deleteCustomCollection: vi.fn(),
    deleteCustomMusic: vi.fn(),
    deleteCustomLyric: vi.fn(),
    updateCustomMusic: vi.fn(),
    updateCustomLyric: vi.fn(),
    uploadCustomFile: vi.fn(),
    customFileUrl: vi.fn((p: string) => `/files/${p}`),
  }
})
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {}, params: {} }),
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  onBeforeRouteLeave: vi.fn(),
}))
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k),
    locale: { value: 'pt-BR' },
  }),
  createI18n: () => ({ global: { locale: 'pt-BR', t: (k: string) => k } }),
}))
vi.mock('../../components/MediaStageRenderer.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@shared/components/AppConfirm.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@modules/albums/services/album-music-search', () => ({
  filterAlbumMusicIndex: vi.fn(async () => []),
  loadAlbumMusicIndex: vi.fn(async () => []),
}))

import MediaEditorView from '../MediaEditorView.vue'

let wrapper: VueWrapper | undefined
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)

async function mountEditor() {
  wrapper = mount(MediaEditorView, {
    attachTo: document.body,
    global: { stubs: { 'v-snackbar': { name: 'VSnackbar', template: '<div><slot /></div>' } } },
  })
  await flushPromises()
  await flushPromises()
  return wrapper
}
async function type(id: string, value: string) {
  const el = q(id) as HTMLInputElement
  el.value = value
  el.dispatchEvent(new Event('input'))
  await flushPromises()
}

const EXISTING = [
  { id: 11, name: 'Missão', collectionName: 'Singles', collectionId: 1 },
  { id: 12, name: 'Amor Sem Fim', collectionName: 'Singles', collectionId: 1 },
  { id: 13, name: 'Grande é o Senhor', collectionName: 'Singles', collectionId: 1 },
]

beforeEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.replaceChildren()
  vi.clearAllMocks()
  mocks.createCustomCollection.mockResolvedValue({ id: 9 })
  mocks.copyCustomMusic.mockResolvedValue({ id: 500 })
  mocks.listCustomCollections.mockResolvedValue([])
  mocks.listAllCustomMusics.mockResolvedValue(EXISTING)
})

describe('F1 — criar coleção a partir de singles existentes (onboarding)', () => {
  it('"Criar coleção" abre o CreateCollectionDialog (não só foca input fantasma)', async () => {
    const w = await mountEditor()
    expect(q('create-collection-dialog')).toBeNull()
    await w.find('[data-testid="onboarding-collection"]').trigger('click')
    await flushPromises()
    expect(q('create-collection-dialog')).not.toBeNull()
  })

  it('o dialog oferece os singles que já existem', async () => {
    const w = await mountEditor()
    await w.find('[data-testid="onboarding-collection"]').trigger('click')
    await flushPromises()
    for (const id of [11, 12, 13]) expect(q(`singles-picker-row-${id}`)).not.toBeNull()
  })

  it('AC1: nome + 3 singles → cria 1 coleção e copia 3 músicas para ela', async () => {
    const w = await mountEditor()
    await w.find('[data-testid="onboarding-collection"]').trigger('click')
    await flushPromises()
    await type('create-collection-name', 'Louvores')
    for (const id of [11, 12, 13]) q(`singles-picker-row-${id}`)!.click()
    await flushPromises()
    q('create-collection-submit')!.click()
    await flushPromises()

    expect(mocks.createCustomCollection).toHaveBeenCalledTimes(1)
    const [name] = mocks.createCustomCollection.mock.calls[0] as unknown as [string]
    expect(name).toBe('Louvores')
    expect(mocks.copyCustomMusic).toHaveBeenCalledTimes(3)
    const calls = mocks.copyCustomMusic.mock.calls as unknown as Array<[number, number]>
    expect(calls.every(([dest]) => dest === 9)).toBe(true)
    expect(calls.map(([, src]) => src).sort()).toEqual([11, 12, 13])
    expect(q('create-collection-dialog')).toBeNull()
  })

  it('só nome (sem singles) cria coleção vazia, sem copiar nada', async () => {
    const w = await mountEditor()
    await w.find('[data-testid="onboarding-collection"]').trigger('click')
    await flushPromises()
    await type('create-collection-name', 'Vazia')
    q('create-collection-submit')!.click()
    await flushPromises()
    expect(mocks.createCustomCollection).toHaveBeenCalledTimes(1)
    expect(mocks.copyCustomMusic).not.toHaveBeenCalled()
    expect(q('create-collection-dialog')).toBeNull()
  })

  it('AC6: falha parcial (2 de 3) NÃO perde as copiadas e mantém o dialog aberto', async () => {
    mocks.copyCustomMusic
      .mockResolvedValueOnce({ id: 501 })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 503 })
    const w = await mountEditor()
    await w.find('[data-testid="onboarding-collection"]').trigger('click')
    await flushPromises()
    await type('create-collection-name', 'Parcial')
    for (const id of [11, 12, 13]) q(`singles-picker-row-${id}`)!.click()
    await flushPromises()
    q('create-collection-submit')!.click()
    await flushPromises()
    expect(mocks.copyCustomMusic).toHaveBeenCalledTimes(3)
    expect(mocks.createCustomCollection).toHaveBeenCalledTimes(1)
  })

  it('falha ao criar a coleção: não copia nada e mantém o dialog', async () => {
    mocks.createCustomCollection.mockResolvedValueOnce(null)
    const w = await mountEditor()
    await w.find('[data-testid="onboarding-collection"]').trigger('click')
    await flushPromises()
    await type('create-collection-name', 'Falha')
    q(`singles-picker-row-11`)!.click()
    await flushPromises()
    q('create-collection-submit')!.click()
    await flushPromises()
    expect(mocks.copyCustomMusic).not.toHaveBeenCalled()
    expect(q('create-collection-dialog')).not.toBeNull()
  })

  it('AC5 deslogado: fluxo roda sem tocar fetch/API', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const w = await mountEditor()
    await w.find('[data-testid="onboarding-collection"]').trigger('click')
    await flushPromises()
    await type('create-collection-name', 'Local')
    q('singles-picker-row-11')!.click()
    await flushPromises()
    q('create-collection-submit')!.click()
    await flushPromises()
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })
})

describe('F1 — review adversarial (regressões achadas na revisão)', () => {
  it('falha TOTAL na cópia: reenviar NÃO cria 2ª coleção (reusa a já criada)', async () => {
    mocks.copyCustomMusic.mockResolvedValue(null)
    const w = await mountEditor()
    await w.find('[data-testid="onboarding-collection"]').trigger('click')
    await flushPromises()
    await type('create-collection-name', 'Reenvio')
    q('singles-picker-row-11')!.click()
    await flushPromises()
    q('create-collection-submit')!.click()
    await flushPromises()
    expect(mocks.createCustomCollection).toHaveBeenCalledTimes(1)
    expect(q('create-collection-dialog')).not.toBeNull()

    // usuário tenta de novo (agora a cópia funciona)
    mocks.copyCustomMusic.mockResolvedValue({ id: 600 })
    q('create-collection-submit')!.click()
    await flushPromises()
    expect(mocks.createCustomCollection).toHaveBeenCalledTimes(1) // NÃO criou outra
    expect(mocks.copyCustomMusic).toHaveBeenCalledTimes(2)
    expect(q('create-collection-dialog')).toBeNull()
  })

  it('nome reservado "Singles" é recusado (não duplica o backing oculto)', async () => {
    const w = await mountEditor()
    await w.find('[data-testid="onboarding-collection"]').trigger('click')
    await flushPromises()
    await type('create-collection-name', '  singles ')
    q('create-collection-submit')!.click()
    await flushPromises()
    expect(mocks.createCustomCollection).not.toHaveBeenCalled()
    expect(q('create-collection-dialog')).not.toBeNull()
  })

  it('erro ao listar singles: dialog abre mesmo assim (coleção vazia continua possível)', async () => {
    mocks.listAllCustomMusics.mockRejectedValueOnce(new Error('offline'))
    const w = await mountEditor()
    await w.find('[data-testid="onboarding-collection"]').trigger('click')
    await flushPromises()
    expect(q('create-collection-dialog')).not.toBeNull()
    expect(q('singles-picker-none')).not.toBeNull()
  })
})

describe('F1 — achados do Architect (revisão independente §12b)', () => {
  it('listagem de singles usa timeout (API pendurada não trava o dialog)', async () => {
    const w = await mountEditor()
    await w.find('[data-testid="onboarding-collection"]').trigger('click')
    await flushPromises()
    const calls = mocks.listAllCustomMusics.mock.calls as unknown as Array<[{ timeoutMs?: number }?]>
    const opened = calls.at(-1)?.[0]
    expect(opened?.timeoutMs).toBeGreaterThan(0)
  })
})

describe('F1 — "Novo single" abre modal', () => {
  it('onboarding-single abre o modal e criar chama createCustomMusic', async () => {
    const w = await mountEditor()
    await w.find('[data-testid="onboarding-single"]').trigger('click')
    await flushPromises()
    expect(q('new-single-modal')).not.toBeNull()
    await type('modal-new-single-input', 'Minha Música')
    q('modal-new-single-submit')!.click()
    await flushPromises()
    expect(mocks.createCustomMusic).toHaveBeenCalled()
    expect(q('new-single-modal')).toBeNull()
  })
})

describe('F1 — AC3 dedupe informado (existed:true)', () => {
  async function submitWith(ids: number[]) {
    const w = await mountEditor()
    await w.find('[data-testid="onboarding-collection"]').trigger('click')
    await flushPromises()
    await type('create-collection-name', 'Dup')
    for (const id of ids) q(`singles-picker-row-${id}`)!.click()
    await flushPromises()
    q('create-collection-submit')!.click()
    await flushPromises()
  }

  it('todas já existiam: avisa "já existia" (não diz que copiou) e fecha o dialog', async () => {
    mocks.copyCustomMusic.mockResolvedValue({ id: 5, existed: true })
    await submitWith([11, 12])
    expect(document.body.textContent).toContain('media.editor.existedNotice')
    expect(document.body.textContent).toContain('"n":2')
    expect(q('create-collection-dialog')).toBeNull()
  })

  it('mistura (1 nova + 1 existente): avisa só a contagem das existentes', async () => {
    mocks.copyCustomMusic
      .mockResolvedValueOnce({ id: 600 })
      .mockResolvedValueOnce({ id: 5, existed: true })
    await submitWith([11, 12])
    expect(document.body.textContent).toContain('media.editor.existedNotice')
    expect(document.body.textContent).toContain('"n":1')
  })

  it('nenhuma existente: NÃO mostra aviso de dedupe', async () => {
    await submitWith([11])
    expect(document.body.textContent).not.toContain('media.editor.existedNotice')
  })
})

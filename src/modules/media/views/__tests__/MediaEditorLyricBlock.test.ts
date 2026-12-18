// @vitest-environment jsdom
// EDITOR-LETRA-BLOCO (SPEC editor-layouts v1.1.0 §11 D11): "Nova frase" e
// "Colar letra" vivem no cabeçalho da música; o modal abre PRÉ-PREENCHIDO com
// a letra toda e o confirmar faz DIFF (só cria/atualiza/exclui o que mudou,
// preservando time/timeEnd/fundo das frases inalteradas).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(() => null as null | { token: string }),
  createCustomLyric: vi.fn(async () => ({ id: 900 }) as { id: number } | null),
  updateCustomLyric: vi.fn(async () => true),
  deleteCustomLyric: vi.fn(async () => true),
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
  createCustomLyric: mocks.createCustomLyric,
  updateCustomLyric: mocks.updateCustomLyric,
  deleteCustomLyric: mocks.deleteCustomLyric,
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

interface RawState {
  lyrics: { value: Array<Record<string, unknown>> }
  selectedCollectionId: { value: number | null }
  selectedMusicId: { value: number | null }
  musicName: { value: string }
}

let wrapper: VueWrapper | undefined
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)

const ROWS = [
  { id: 11, lyric: 'Louvai a Deus', time: '00:01', time_end: '00:04', image_url: 'https://img/a.jpg', lyric_aux: 'Homens:' },
  { id: 12, lyric: 'Com alegria', time: '00:05', time_end: '00:08', image_url: 'https://img/b.jpg', lyric_aux: null },
  { id: 13, lyric: 'Cantai ao Senhor', time: '00:09', time_end: '00:12', image_url: null, lyric_aux: null },
  { id: 14, lyric: 'Aleluia', time: '00:13', time_end: null, image_url: null, lyric_aux: null },
  { id: 15, lyric: 'Amém', time: '00:17', time_end: null, image_url: null, lyric_aux: null },
]

async function mountWithMusic(): Promise<RawState> {
  wrapper = mount(MediaEditorView, {
    attachTo: document.body,
    global: { stubs: { 'v-snackbar': { name: 'VSnackbar', template: '<div><slot /></div>' } } },
  })
  await flushPromises()
  const st = wrapper.vm.$.devtoolsRawSetupState as unknown as RawState
  st.selectedCollectionId.value = 3
  st.selectedMusicId.value = 7
  st.musicName.value = 'Louvai a Deus'
  st.lyrics.value = ROWS.map((r) => ({
    id: r.id,
    lyric: r.lyric,
    auxLyric: r.lyric_aux ?? '',
    time: r.time,
    timeEnd: r.time_end ?? '',
    imageUrl: r.image_url ?? '',
  }))
  await flushPromises()
  return st
}

async function openModal(): Promise<HTMLTextAreaElement> {
  q('paste-lyric-btn')!.click()
  await flushPromises()
  return q('paste-lyric-textarea') as HTMLTextAreaElement
}

async function setText(ta: HTMLTextAreaElement, value: string) {
  ta.value = value
  ta.dispatchEvent(new Event('input'))
  await flushPromises()
}

async function confirm() {
  q('paste-lyric-confirm')!.click()
  await flushPromises()
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.createCustomLyric.mockResolvedValue({ id: 900 })
  mocks.updateCustomLyric.mockResolvedValue(true)
  mocks.deleteCustomLyric.mockResolvedValue(true)
  global.fetch = mocks.fetchMock as unknown as typeof fetch
  mocks.fetchMock.mockImplementation(async () => ({ ok: true, status: 200, json: async () => ({}) }))
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

describe('AC1 — botões no cabeçalho da música', () => {
  it('add-stanza-btn e paste-lyric-btn estão em .editor__music-head-actions e fora do rodapé', async () => {
    await mountWithMusic()
    const head = document.querySelector('.editor__music-head-actions')!
    expect(head).not.toBeNull()
    expect(head.querySelector('[data-testid="add-stanza-btn"]')).not.toBeNull()
    expect(head.querySelector('[data-testid="paste-lyric-btn"]')).not.toBeNull()
    expect(document.querySelectorAll('[data-testid="add-stanza-btn"]')).toHaveLength(1)
    expect(document.querySelectorAll('[data-testid="paste-lyric-btn"]')).toHaveLength(1)
  })

  it('Nova frase continua criando 1 frase (atalho/ShortcutBadge preservados)', async () => {
    await mountWithMusic()
    q('add-stanza-btn')!.click()
    await flushPromises()
    expect(mocks.createCustomLyric).toHaveBeenCalledTimes(1)
  })
})

describe('AC2 — modal pré-preenchido com a letra atual', () => {
  it('textarea abre com todas as frases (voz volta como prefixo) e contagem/preview refletem', async () => {
    await mountWithMusic()
    const ta = await openModal()
    expect(ta.value).toBe('Homens: Louvai a Deus\nCom alegria\nCantai ao Senhor\nAleluia\nAmém')
    expect(q('paste-lyric-count')!.textContent).toContain('5')
    expect(q('paste-lyric-preview')!.textContent).toContain('Com alegria')
  })
})

describe('AC3/AC4 — confirmar faz DIFF', () => {
  it('editar 1 frase de 5 → só 1 updateCustomLyric, sem create/delete', async () => {
    await mountWithMusic()
    const ta = await openModal()
    await setText(ta, ta.value.replace('Cantai ao Senhor', 'Cantai ao Rei'))
    await confirm()

    expect(mocks.updateCustomLyric).toHaveBeenCalledTimes(1)
    expect(mocks.updateCustomLyric).toHaveBeenCalledWith(13, { lyric: 'Cantai ao Rei' })
    expect(mocks.createCustomLyric).not.toHaveBeenCalled()
    expect(mocks.deleteCustomLyric).not.toHaveBeenCalled()
    expect(q('paste-lyric-modal')).toBeNull()
  })

  it('frases inalteradas preservam time/timeEnd/imageUrl/voz', async () => {
    const st = await mountWithMusic()
    const ta = await openModal()
    await setText(ta, ta.value.replace('Cantai ao Senhor', 'Cantai ao Rei'))
    await confirm()

    expect(st.lyrics.value).toHaveLength(5)
    expect(st.lyrics.value[0]).toMatchObject({
      id: 11, lyric: 'Louvai a Deus', auxLyric: 'Homens:', time: '00:01', timeEnd: '00:04', imageUrl: 'https://img/a.jpg',
    })
    expect(st.lyrics.value[1]).toMatchObject({ id: 12, time: '00:05', timeEnd: '00:08', imageUrl: 'https://img/b.jpg' })
    expect(st.lyrics.value[2]).toMatchObject({ id: 13, lyric: 'Cantai ao Rei', time: '00:09', timeEnd: '00:12' })
  })

  it('apagar 1 frase do fim → 1 deleteCustomLyric, nada mais', async () => {
    const st = await mountWithMusic()
    const ta = await openModal()
    await setText(ta, ta.value.replace('\nAmém', ''))
    await confirm()

    expect(mocks.deleteCustomLyric).toHaveBeenCalledTimes(1)
    expect(mocks.deleteCustomLyric).toHaveBeenCalledWith(15)
    expect(mocks.updateCustomLyric).not.toHaveBeenCalled()
    expect(mocks.createCustomLyric).not.toHaveBeenCalled()
    expect(st.lyrics.value.map((l) => l.id)).toEqual([11, 12, 13, 14])
  })

  it('adicionar frase no fim → 1 criação com time 00:00, nada mais', async () => {
    const st = await mountWithMusic()
    const ta = await openModal()
    await setText(ta, `${ta.value}\nGlória`)
    await confirm()

    expect(mocks.createCustomLyric).toHaveBeenCalledTimes(1)
    expect(mocks.createCustomLyric).toHaveBeenCalledWith(7, expect.objectContaining({ lyric: 'Glória', time: '00:00' }))
    expect(mocks.updateCustomLyric).not.toHaveBeenCalled()
    expect(mocks.deleteCustomLyric).not.toHaveBeenCalled()
    expect(st.lyrics.value).toHaveLength(6)
    expect(st.lyrics.value[5]).toMatchObject({ id: 900, lyric: 'Glória', time: '00:00' })
  })

  it('letra idêntica → zero chamadas, modal fecha', async () => {
    await mountWithMusic()
    await openModal()
    await confirm()
    expect(mocks.updateCustomLyric).not.toHaveBeenCalled()
    expect(mocks.createCustomLyric).not.toHaveBeenCalled()
    expect(mocks.deleteCustomLyric).not.toHaveBeenCalled()
    expect(q('paste-lyric-modal')).toBeNull()
  })

  it('mudar voz de uma frase manda aux_lyric junto com lyric', async () => {
    await mountWithMusic()
    const ta = await openModal()
    await setText(ta, ta.value.replace('Com alegria', 'Mulheres: Com alegria'))
    await confirm()
    expect(mocks.updateCustomLyric).toHaveBeenCalledTimes(1)
    expect(mocks.updateCustomLyric).toHaveBeenCalledWith(12, { lyric: 'Com alegria', aux_lyric: 'Mulheres:' })
  })
})

describe('AC5 — falha parcial', () => {
  it('update falha: mantém modal aberto, não perde o já gravado, avisa', async () => {
    const st = await mountWithMusic()
    mocks.updateCustomLyric.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    const ta = await openModal()
    await setText(
      ta,
      ta.value.replace('Com alegria', 'Com muita alegria').replace('Aleluia', 'Aleluia!'),
    )
    await confirm()

    expect(q('paste-lyric-modal')).not.toBeNull()
    // 1ª gravou → refletida local; 2ª falhou → mantém texto antigo
    expect(st.lyrics.value[1]!.lyric).toBe('Com muita alegria')
    expect(st.lyrics.value[3]!.lyric).toBe('Aleluia')
    expect(document.body.textContent).toContain('Falha')
  })

  it('reconfirmar após falha só reenvia o que ainda difere', async () => {
    await mountWithMusic()
    mocks.updateCustomLyric.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    const ta = await openModal()
    await setText(
      ta,
      ta.value.replace('Com alegria', 'Com muita alegria').replace('Aleluia', 'Aleluia!'),
    )
    await confirm()
    mocks.updateCustomLyric.mockClear()
    mocks.updateCustomLyric.mockResolvedValue(true)
    await confirm()
    expect(mocks.updateCustomLyric).toHaveBeenCalledTimes(1)
    expect(mocks.updateCustomLyric).toHaveBeenCalledWith(14, { lyric: 'Aleluia!' })
  })
})

describe('AC6 — música local, deslogado, sem rede', () => {
  it('id negativo não faz fetch (services mockados no limite local)', async () => {
    const st = await mountWithMusic()
    st.selectedMusicId.value = -5
    st.lyrics.value = st.lyrics.value.map((l, i) => ({ ...l, id: -(i + 1) }))
    await flushPromises()
    mocks.fetchMock.mockClear()
    const ta = await openModal()
    await setText(ta, ta.value.replace('Amém', 'Amém!'))
    await confirm()
    expect(mocks.updateCustomLyric).toHaveBeenCalledWith(-5, { lyric: 'Amém!' })
    expect(mocks.fetchMock).not.toHaveBeenCalled()
  })
})

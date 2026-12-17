// @vitest-environment jsdom
// Modo correção do catálogo oficial = Editor COMPLETO (SPEC-editor-catalogo RF-2..RF-5, AC-1/2/3).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { createPinia, setActivePinia } from 'pinia'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(() => ({ token: 'tok', user: { id_user: 7 } }) as null | { token: string; user: { id_user: number } }),
  resolveMediaTrack: vi.fn(),
  updateCustomLyric: vi.fn(async () => true),
  createCustomLyric: vi.fn(async () => ({ id: 99 })),
  deleteCustomLyric: vi.fn(async () => true),
  updateCustomMusic: vi.fn(async () => true),
  deleteCustomMusic: vi.fn(async () => true),
  uploadCustomFile: vi.fn(async () => null),
  publishEdit: vi.fn(async () => ({ published: true, clientUuid: 'u' })),
  push: vi.fn().mockResolvedValue(undefined),
  query: {} as Record<string, string>,
}))

vi.mock('@modules/auth/services/firebase-client', () => ({
  getAuthReadiness: vi.fn(async () => null),
  revalidateFirebaseSessionOnBoot: vi.fn(async () => null),
  subscribeFirebaseSession: vi.fn(() => () => {}),
}))
vi.mock('../../services/auth-client', () => ({
  getAuthSession: mocks.getSession,
  authTokenAsync: vi.fn(async () => 'tok'),
}))
vi.mock('../../services/custom-catalog', () => ({
  resolveMediaTrack: mocks.resolveMediaTrack,
  listCustomCollections: vi.fn(async () => []),
  listCustomMusics: vi.fn(async () => []),
  listAllCustomMusics: vi.fn(async () => []),
  createCustomCollection: vi.fn(),
  createCustomMusic: vi.fn(),
  createCustomLyric: mocks.createCustomLyric,
  updateCustomLyric: mocks.updateCustomLyric,
  updateCustomMusic: mocks.updateCustomMusic,
  updateCustomCollection: vi.fn(),
  deleteCustomCollection: vi.fn(),
  deleteCustomMusic: mocks.deleteCustomMusic,
  deleteCustomLyric: mocks.deleteCustomLyric,
  uploadCustomFile: mocks.uploadCustomFile,
  audioDataUrlFromBase64: (b: string) => `data:audio/mpeg;base64,${b}`,
  customApiUrl: vi.fn((p: string) => `https://api.test/v1/custom${p}`),
  customHeaders: vi.fn(() => ({})),
  customFileUrl: vi.fn((p: string) => `/files/${p}`),
  addOfficialMusicToCollection: vi.fn(),
  copyCustomMusic: vi.fn(),
}))
vi.mock('../../services/local-custom-store', () => ({
  getLocalMusic: vi.fn(() => null),
  isLocalId: vi.fn((id: number) => id < 0),
  updateLocalMusic: vi.fn(),
  publishLocalMusic: vi.fn(() => true),
}))
vi.mock('@modules/albums/services/album-music-search', () => ({
  loadAlbumMusicIndex: vi.fn(async () => []),
  filterAlbumMusicIndex: vi.fn(() => []),
}))
vi.mock('../../services/outbox-loop', () => ({ startOutboxLoop: vi.fn(), stopOutboxLoop: vi.fn() }))
vi.mock('../../services/media-catalog', () => ({ loadMediaTrack: vi.fn(async () => JSON.parse(JSON.stringify({ id: 42, name: 'Somos a igreja', audioUrl: 'https://cdn.test/a.mp3', lyrics: [
  { order: 1, lyric: 'Somos a igreja', time: '00:10.000', timeEnd: '00:14.000', imageUrl: null },
  { order: 2, lyric: 'do Senhor', time: '00:14.000', imageUrl: null },
  { order: 3, lyric: 'Amém', time: '00:20.000', imageUrl: null },
] }))) }))
vi.mock('@modules/community-edits/services/publish-edit', () => ({ publishEdit: mocks.publishEdit }))
vi.mock('../../../../shared/services/slja', () => ({ buildSlja: vi.fn(), parseSljaFile: vi.fn() }))
vi.mock('../../components/MediaStageRenderer.vue', () => ({ default: { template: '<div class="stage-stub" />' } }))
vi.mock('../../components/MediaAccountBar.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../../components/PublicationRulesCard.vue', () => ({ default: { template: '<div />' } }))
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push, back: vi.fn(), replace: vi.fn() }),
  useRoute: () => ({ name: 'media-editor', path: '/media/editor', query: mocks.query, params: {} }),
  onBeforeRouteLeave: vi.fn(),
}))

import MediaEditorView from '../MediaEditorView.vue'
import { getLocalEdit, saveLocalEdit } from '@modules/community-edits/services/local-edits-store'

const OFFICIAL = {
  id: 42,
  name: 'Somos a igreja',
  audioUrl: 'https://cdn.test/a.mp3',
  lyrics: [
    { order: 1, lyric: 'Somos a igreja', time: '00:10.000', timeEnd: '00:14.000', imageUrl: null },
    { order: 2, lyric: 'do Senhor', time: '00:14.000', imageUrl: null },
    { order: 3, lyric: 'Amém', time: '00:20.000', imageUrl: null },
  ],
}

const i18n = createI18n({
  legacy: false, locale: 'pt-BR', missingWarn: false, fallbackWarn: false,
  messages: { 'pt-BR': { media: { editor: { catalog: { banner: { draft: 'Corrigindo {name}' } } } } } },
})

async function mountCorrection() {
  mocks.query = { editOfficial: '42' }
  setActivePinia(createPinia())
  const w = mount(MediaEditorView, { global: { plugins: [i18n, createPinia()], stubs: { 'v-snackbar': true } }, attachTo: document.body })
  for (let i = 0; i < 8; i++) await flushPromises()
  return w
}

const fetchSpy = vi.fn()

beforeEach(() => {
  document.body.innerHTML = ''
  vi.clearAllMocks()
  window.localStorage.clear()
  mocks.getSession.mockReturnValue({ token: 'tok', user: { id_user: 7 } })
  mocks.resolveMediaTrack.mockResolvedValue(JSON.parse(JSON.stringify(OFFICIAL)))
  fetchSpy.mockRejectedValue(new Error('rede bloqueada'))
  vi.stubGlobal('fetch', fetchSpy)
  Element.prototype.scrollTo = (() => {}) as unknown as typeof Element.prototype.scrollTo
  HTMLMediaElement.prototype.pause = (() => {}) as never
  HTMLMediaElement.prototype.load = (() => {}) as never
})

const sel = (w: ReturnType<typeof mount>, id: string) => w.find(`[data-testid="${id}"]`)

describe('modo correção — Editor COMPLETO (AC-1)', () => {
  it('abre no editor completo: banner + player + estrofes editáveis; sem o painel reduzido', async () => {
    const w = await mountCorrection()
    expect(sel(w, 'edit-banner').exists()).toBe(true)
    expect(sel(w, 'edit-banner-context').text()).toContain('Somos a igreja')
    expect(sel(w, 'edit-official-panel').exists()).toBe(false) // modo reduzido aposentado
    expect(w.findAll('.editor__stanza').length).toBe(3)
    expect(w.find('audio').exists()).toBe(true) // áudio oficial toca p/ marcar sync
    expect(sel(w, 'editor-preview').exists()).toBe(true)
    w.unmount()
  })

  it('oculta nome/capa/áudio/fundo/excluir/voz e adicionar estrofe vazia', async () => {
    const w = await mountCorrection()
    expect(w.find('.editor__rename').exists()).toBe(false)
    for (const id of [
      'music-cover-btn', 'audio-add-btn', 'audio-remove-btn', 'music-delete-btn',
      'stanza-voice-input', 'stanza-bg-upload', 'stanza-bg-remove', 'add-stanza-btn', 'paste-lyric-btn',
    ]) expect(sel(w, id).exists(), id).toBe(false)
    // excluir estrofe (lixeira da estrofe) também some
    expect(w.findAll('.editor__stanza .ti-trash').length).toBe(0)
    w.unmount()
  })

  it('texto e tempo continuam editáveis', async () => {
    const w = await mountCorrection()
    const first = w.findAll('.editor__stanza')[0]!
    expect(first.find('textarea').exists()).toBe(true)
    expect(first.find('.editor__input--time').exists()).toBe(true)
    w.unmount()
  })
})

describe('Salvar rascunho + invariante de rede (AC-2)', () => {
  it('Salvar rascunho grava local com baseHash e ZERO escrita de rede', async () => {
    const w = await mountCorrection()
    await w.findAll('.editor__stanza')[1]!.find('textarea').setValue('do nosso Senhor')
    await sel(w, 'edit-save-draft').trigger('click')
    await flushPromises()
    const edit = getLocalEdit(42)!
    expect(edit.status).toBe('draft')
    expect(JSON.parse(edit.lyrics!)[1].lyric).toBe('do nosso Senhor')
    expect(edit.baseHash).toMatch(/^[0-9a-f]{64}$/)
    expect(fetchSpy).not.toHaveBeenCalled()
    for (const m of [mocks.updateCustomLyric, mocks.createCustomLyric, mocks.deleteCustomLyric, mocks.updateCustomMusic, mocks.deleteCustomMusic, mocks.uploadCustomFile])
      expect(m).not.toHaveBeenCalled()
    w.unmount()
  })

  it('Ctrl+S salva rascunho (mesmo com foco no textarea)', async () => {
    const w = await mountCorrection()
    const ta = w.findAll('.editor__stanza')[0]!.find('textarea')
    await ta.setValue('Somos a igreja!')
    ta.element.focus()
    ta.element.dispatchEvent(new KeyboardEvent('keydown', { key: 's', code: 'KeyS', ctrlKey: true, bubbles: true }))
    await flushPromises()
    expect(JSON.parse(getLocalEdit(42)!.lyrics!)[0].lyric).toBe('Somos a igreja!')
    w.unmount()
  })

  it('reabrir restaura o rascunho (AC-2)', async () => {
    saveLocalEdit(42, { lyrics: JSON.stringify([{ order: 1, lyric: 'MEU RASCUNHO', time: '00:10.000' }, { order: 2, lyric: 'x', time: '00:14.000' }, { order: 3, lyric: 'y', time: '00:20.000' }]), baseHash: 'a'.repeat(64) })
    const w = await mountCorrection()
    expect((w.findAll('.editor__stanza')[0]!.find('textarea').element as HTMLTextAreaElement).value).toBe('MEU RASCUNHO')
    w.unmount()
  })
})

describe('Enviar para avaliação (AC-3, RF-3)', () => {
  it('Enviar desabilitado com estrofe vazia e mostra o que falta', async () => {
    const w = await mountCorrection()
    await w.findAll('.editor__stanza')[1]!.find('textarea').setValue('   ')
    expect((sel(w, 'edit-submit').element as HTMLButtonElement).disabled).toBe(true)
    expect(sel(w, 'edit-submit-hint').text()).toContain('check.blank-lyric')
    w.unmount()
  })

  it('Enviar desabilitado com tempo não crescente', async () => {
    const w = await mountCorrection()
    await w.findAll('.editor__stanza')[1]!.find('.editor__input--time').setValue('00:05.000')
    expect((sel(w, 'edit-submit').element as HTMLButtonElement).disabled).toBe(true)
    expect(sel(w, 'edit-submit-hint').text()).toContain('check.time-order')
    w.unmount()
  })

  it('sem alterações: Enviar desabilitado; com alteração abre o resumo, confirmar chama publishEdit', async () => {
    const w = await mountCorrection()
    expect((sel(w, 'edit-submit').element as HTMLButtonElement).disabled).toBe(true)
    await w.findAll('.editor__stanza')[1]!.find('textarea').setValue('do nosso Senhor')
    expect((sel(w, 'edit-submit').element as HTMLButtonElement).disabled).toBe(false)
    await sel(w, 'edit-submit').trigger('click')
    await flushPromises()
    expect(document.querySelector('[data-testid="submit-dialog"]')).not.toBeNull()
    ;(document.querySelector('[data-testid="submit-confirm"]') as HTMLButtonElement).click()
    await flushPromises()
    expect(mocks.publishEdit).toHaveBeenCalledTimes(1)
    expect(mocks.publishEdit.mock.calls[0]![0]).toBe(42)
    w.unmount()
  })

  it('sem sessão: não envia, mantém rascunho e abre o login', async () => {
    mocks.getSession.mockReturnValue(null)
    const w = await mountCorrection()
    await w.findAll('.editor__stanza')[1]!.find('textarea').setValue('do nosso Senhor')
    await sel(w, 'edit-submit').trigger('click')
    await flushPromises()
    expect(mocks.publishEdit).not.toHaveBeenCalled()
    expect(getLocalEdit(42)?.status).toBe('draft')
    expect(mocks.push).toHaveBeenCalledWith(expect.objectContaining({ path: expect.stringContaining('/community') }))
    w.unmount()
  })
})

describe('Dividir / mesclar estrofes (RF-3)', () => {
  it('mesclar duas estrofes gera lista completa (3→2) e pode ser enviada', async () => {
    const w = await mountCorrection()
    await w.findAll('.editor__stanza')[0]!.find('[data-testid="stanza-merge"]').trigger('click')
    expect(w.findAll('.editor__stanza').length).toBe(2)
    expect((w.findAll('.editor__stanza')[0]!.find('textarea').element as HTMLTextAreaElement).value).toContain('Somos a igreja')
    expect((sel(w, 'edit-submit').element as HTMLButtonElement).disabled).toBe(false)
    w.unmount()
  })

  it('dividir no cursor gera 4 estrofes e preserva o texto', async () => {
    const w = await mountCorrection()
    const row = w.findAll('.editor__stanza')[0]!
    const ta = row.find('textarea').element as HTMLTextAreaElement
    ta.setSelectionRange(7, 7) // "Somos a| igreja"
    await row.find('[data-testid="stanza-split"]').trigger('click')
    const rows = w.findAll('.editor__stanza')
    expect(rows.length).toBe(4)
    const texts = rows.map((r) => (r.find('textarea').element as HTMLTextAreaElement).value)
    expect(texts.slice(0, 2).join(' ')).toBe('Somos a igreja')
    w.unmount()
  })

  it('última estrofe restante não pode ser mesclada nem excluída', async () => {
    const w = await mountCorrection()
    const last = w.findAll('.editor__stanza')[2]!
    expect(last.find('[data-testid="stanza-merge"]').exists()).toBe(false)
    w.unmount()
  })
})

describe('Descartar (RF-2)', () => {
  it('Voltar com mudanças pede confirmação; sem mudanças sai direto', async () => {
    const w = await mountCorrection()
    const s = w.vm.$.devtoolsRawSetupState as unknown as { onBack: () => void; editOfficialId: { value: number | null } }
    s.onBack()
    await flushPromises()
    expect(s.editOfficialId.value).toBeNull() // sem mudanças: saiu
    w.unmount()

    const w2 = await mountCorrection()
    await w2.findAll('.editor__stanza')[0]!.find('textarea').setValue('mudou')
    const s2 = w2.vm.$.devtoolsRawSetupState as unknown as { onBack: () => void; editOfficialId: { value: number | null } }
    s2.onBack()
    await flushPromises()
    expect(s2.editOfficialId.value).toBe(42) // ficou: pediu confirmação
    expect(document.querySelector('[data-testid="discard-dialog"]')).not.toBeNull()
    ;(document.querySelector('[data-testid="discard-confirm"]') as HTMLButtonElement).click()
    await flushPromises()
    expect(s2.editOfficialId.value).toBeNull()
    w2.unmount()
  })
})

describe('regressão: edição normal NÃO mostra o modo correção', () => {
  it('sem ?editOfficial: nenhum banner/botões de correção', async () => {
    mocks.query = {}
    const w = mount(MediaEditorView, { global: { plugins: [i18n, createPinia()], stubs: { 'v-snackbar': true } }, attachTo: document.body })
    for (let i = 0; i < 4; i++) await flushPromises()
    expect(sel(w, 'edit-banner').exists()).toBe(false)
    expect(sel(w, 'edit-submit').exists()).toBe(false)
    w.unmount()
  })
})

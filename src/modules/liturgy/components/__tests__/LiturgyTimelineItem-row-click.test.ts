// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createI18n } from 'vue-i18n'

import liturgyLocale from '../../locales/pt-BR'
import { DEFAULT_LITURGY_APPEARANCE } from '../../services/liturgy-appearance'
import { addPlaylistItem, createPlaylist, savePlaylists } from '@modules/albums/services/playlist-storage'

vi.mock('@shared/services/desktop-bridge', () => ({
  isElectronShell: vi.fn(() => false),
  isDesktopApp: vi.fn(() => true),
  getDesktopBridge: vi.fn(() => null),
}))

vi.mock('../../composables/useExternalPlayerChoices', async () => {
  const { ref: vueRef } = await import('vue')
  return {
    useExternalPlayerChoices: () => ({
      globalPlayer: vueRef('associated'),
      playerOptions: vueRef([]),
      loadPlayerChoices: vi.fn(async () => {}),
      selectedPlayerId: vi.fn((id?: string) => id ?? 'associated'),
    }),
  }
})

vi.mock('@shared/components/MusicTrackActions.vue', () => ({
  default: { name: 'MusicTrackActions', template: '<div />' },
}))

vi.mock('@shared/components/IndependentProjectionButton.vue', () => ({
  default: {
    name: 'IndependentProjectionButton',
    props: { moduleId: String, beforeProject: Function, obs: Boolean, claimed: Boolean, compact: Boolean },
    template: '<button data-testid="independent-stub" @click="beforeProject()" />',
  },
}))

const annotation = vi.hoisted(() => ({
  prepareAnnotationIndependent: vi.fn(() => true),
  refreshAnnotationProjection: vi.fn(),
}))
const projectingItemId = ref<string | null>(null)
const independentItemId = ref<string | null>(null)

vi.mock('../../../settings/components/StageCustomizationDialog.vue', () => ({
  default: {
    name: 'StageCustomizationDialog',
    props: { open: Boolean, scope: String, title: String },
    emits: ['close'],
    template: '<div v-if="open" :data-dialog="title"><slot /></div>',
  },
}))
vi.mock('../../services/annotation-projection', () => ({
  ANNOTATION_PROJECTION_MODULE: 'annotation',
  prepareAnnotationIndependent: annotation.prepareAnnotationIndependent,
  refreshAnnotationProjection: annotation.refreshAnnotationProjection,
  useAnnotationProjection: () => ({ projectingItemId, independentItemId }),
}))

import LiturgyTimelineItem from '../LiturgyTimelineItem.vue'
const i18n = createI18n({ legacy: false, locale: 'pt-BR', messages: { 'pt-BR': liturgyLocale } })

const music = {
  id: 'm-1',
  type: 'music',
  name: 'Digno',
  subtitle: 'Adoradores 5',
  durationMs: 0,
  accentColor: '#00E676',
  done: false,
  musicId: 42,
}

function mountItem(item: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return mount(LiturgyTimelineItem, {
    props: { item, index: 0, selected: false, startLabel: '10:00', durationLabel: '0:00', ...extra },
    global: { plugins: [i18n] },
  })
}

describe('LiturgyTimelineItem — clicar na linha abre como o ícone', () => {
  beforeEach(() => {
    projectingItemId.value = null
    independentItemId.value = null
  })

  it('clicar em qualquer parte da linha toca a música (como o play)', async () => {
    const wrapper = mountItem(music)
    expect(wrapper.classes()).toContain('liturgy-item--row-play')
    await wrapper.get('.liturgy-item__name').trigger('click')
    expect(wrapper.emitted('musicSung')).toHaveLength(1)
    await wrapper.get('.liturgy-item__card').trigger('click')
    expect(wrapper.emitted('musicSung')).toHaveLength(2)
  })

  it('botões da linha continuam fazendo só o que fazem', async () => {
    const wrapper = mountItem(music)
    const edit = wrapper.findAll('button').find((b) => b.attributes('title') === 'Editar')
    await edit!.trigger('click')
    expect(wrapper.emitted('edit')).toHaveLength(1)
    expect(wrapper.emitted('musicSung')).toBeUndefined()
  })

  it('site e YouTube: clicar na linha abre o controle do player, como o ícone', async () => {
    const site = mountItem({ id: 's-1', type: 'site', name: 'Site', subtitle: 'Site para testar', durationMs: 0, accentColor: '#AEEA00', done: false, url: 'https://example.com' })
    expect(site.classes()).toContain('liturgy-item--row-play')
    await site.get('.liturgy-item__name').trigger('click')
    expect(site.emitted('select')).toHaveLength(1)

    const youtube = mountItem({ id: 'y-1', type: 'online_video', name: 'Arautos do Rei', subtitle: '', durationMs: 0, accentColor: '#2979FF', done: false, url: 'https://www.youtube.com/watch?v=AAAAAAAAAAA' })
    await youtube.get('.liturgy-item__card').trigger('click')
    expect(youtube.emitted('select')).toHaveLength(1)

    // Concluído: nada pela linha.
    const done = mountItem({ id: 's-2', type: 'site', name: 'Site', subtitle: '', durationMs: 0, accentColor: '#AEEA00', done: true, url: 'https://example.com' })
    await done.get('.liturgy-item__card').trigger('click')
    expect(done.emitted('select')).toBeUndefined()
  })

  it('categoria não abre nada pela linha', async () => {
    const category = mountItem({ id: 'c-1', type: 'category', name: 'Escola Sabatina', subtitle: '', durationMs: 0, accentColor: '#FFD600', done: false })
    await category.get('.liturgy-item__card').trigger('click')
    expect(category.emitted('select')).toBeUndefined()
    expect(category.emitted('playScreens')).toBeUndefined()
  })

  it('anotação: clicar na linha projeta, como o ícone; concluída não', async () => {
    const note = mountItem({ id: 'n-1', type: 'annotation', name: 'Aviso', subtitle: 'Aviso', durationMs: 0, accentColor: '#FF6D00', done: false })
    expect(note.classes()).toContain('liturgy-item--row-play')
    await note.get('.liturgy-item__name').trigger('click')
    expect(note.emitted('playScreens')).toHaveLength(1)
    expect(note.emitted('select')).toBeUndefined()

    const done = mountItem({ id: 'n-2', type: 'annotation', name: 'Aviso', subtitle: '', durationMs: 0, accentColor: '#FF6D00', done: true })
    await done.get('.liturgy-item__card').trigger('click')
    expect(done.emitted('playScreens')).toBeUndefined()
  })

  it('música concluída não toca pela linha', async () => {
    const done = mountItem({ ...music, done: true })
    await done.get('.liturgy-item__card').trigger('click')
    expect(done.emitted('musicSung')).toBeUndefined()
    expect(done.classes()).not.toContain('liturgy-item--row-play')
  })

  it('áudio: a linha abre como o play dele (não como música)', async () => {
    const audio = mountItem({ ...music, id: 'a-1', type: 'audio', musicId: undefined })
    const play = audio.findAll('button').find((b) => b.find('.ti-player-play').exists())
    expect(play).toBeTruthy()
    await audio.get('.liturgy-item__card').trigger('click')
    expect(audio.emitted('musicSung')).toBeUndefined()
    expect(audio.emitted('select')).toHaveLength(1)
  })

  it('música sem hino do catálogo abre pela linha como no play dela', async () => {
    const wrapper = mountItem({ ...music, musicId: undefined, filePath: '/m/digno.mp3' })
    await wrapper.get('.liturgy-item__card').trigger('click')
    expect(wrapper.emitted('select')).toHaveLength(1)
  })

  it('vídeo: anotações reais na subtítulo; só o caminho completo na linha dedicada', () => {
    const base = { id: 'v-1', type: 'video', name: '8 HABITA EM MIM ADORADORES 4', durationMs: 0, accentColor: '#00B8D4', done: false, filePath: '/v/8 HABITA EM MIM ADORADORES 4_h8OcOlhlL00.mp4' }
    const auto = mountItem({ ...base, subtitle: '8 HABITA EM MIM ADORADORES 4_h8OcOlhlL00.mp4' })
    // subtítulo automático (nome do arquivo) continua oculto
    expect(auto.find('.liturgy-item__subtitle').exists()).toBe(false)
    // linha dedicada mostra só o nome do arquivo (SPEC liturgia v1 C1)
    expect(auto.get('[data-testid="liturgy-item-file"]').text()).toBe(
      'Arquivo: 8 HABITA EM MIM ADORADORES 4_h8OcOlhlL00.mp4',
    )
    const note = mountItem({ ...base, subtitle: 'Passar só até 3:00' })
    expect(note.text()).toContain('Passar só até 3:00')
    expect(note.find('[data-testid="liturgy-item-file"]').exists()).toBe(true)
  })

  it('música: a lista mostra só o título complementar (sem repetir o do catálogo)', () => {
    const w = mountItem({ ...music, name: '571 - Tu És Digno', complementaryTitle: '571 - Tu És Digno' })
    expect(w.get('.liturgy-item__name').text()).toBe('Título: 571 - Tu És Digno')
    expect(w.find('.liturgy-item__complementary').exists()).toBe(false)
    const custom = mountItem({ ...music, name: '571 - Tu És Digno', complementaryTitle: 'Louvor da abertura' })
    expect(custom.get('.liturgy-item__name').text()).toBe('Título: Louvor da abertura')
    const plain = mountItem({ ...music, name: '571 - Tu És Digno' })
    expect(plain.get('.liturgy-item__name').text()).toBe('Título: 571 - Tu És Digno')
  })

  it('áudio, imagens e PDF: subtítulo automático some; caminho completo na linha dedicada', () => {
    const audio = mountItem({ id: 'a-9', type: 'audio', name: 'sorteio-efeito SORTEIO', durationMs: 0, accentColor: '#D500F9', done: false, filePath: '/m/sorteio-efeito.mp3', subtitle: 'sorteio-efeito.mp3' })
    expect(audio.find('.liturgy-item__subtitle').exists()).toBe(false)
    expect(audio.get('[data-testid="liturgy-item-file"]').text()).toBe('Arquivo: sorteio-efeito.mp3')
    const images = mountItem({ id: 'i-9', type: 'images', name: '2 imagens selecionadas', durationMs: 0, accentColor: '#6D4C41', done: false, filePaths: ['/a.png', '/b.png'], subtitle: '2 imagens' })
    expect(images.find('.liturgy-item__subtitle').exists()).toBe(false)
    expect(images.find('[data-testid="liturgy-item-file"]').exists()).toBe(true)
    const pdf = mountItem({ id: 'p-9', type: 'pdf', name: 'CNH', durationMs: 0, accentColor: '#1A237E', done: false, filePath: '/d/CNH - Habilitação Atualizada.pdf', subtitle: 'CNH - Habilitação Atualizada.pdf' })
    expect(pdf.find('.liturgy-item__subtitle').exists()).toBe(false)
    expect(pdf.get('[data-testid="liturgy-item-file"]').text()).toBe('Arquivo: CNH - Habilitação Atualizada.pdf')
    const noted = mountItem({ id: 'p-10', type: 'pdf', name: 'CNH', durationMs: 0, accentColor: '#1A237E', done: false, filePath: '/d/x.pdf', subtitle: 'Mostrar página 2' })
    expect(noted.text()).toContain('Mostrar página 2')
    expect(noted.get('[data-testid="liturgy-item-file"]').text()).toBe('Arquivo: x.pdf')
  })
  it('YouTube/vídeo online: URL só na linha própria com etiqueta, não como anotação', () => {
    const url = 'https://www.youtube.com/watch?v=B4kXnads4eU&list=RDB4kXnads4eU&start_radio=1'
    const yt = mountItem({ id: 'y-9', type: 'online_video', name: 'INSTRUMENTAL Acoustic Worship', durationMs: 0, accentColor: '#2979FF', done: false, url, subtitle: url })
    expect(yt.find('.liturgy-item__subtitle').exists()).toBe(false)
    expect(yt.get('[data-testid="liturgy-item-url"]').text()).toBe(`URL: ${url}`)
    expect(yt.get('.liturgy-item__name').text()).toBe('Título: INSTRUMENTAL Acoustic Worship')
  })

  it('playlist: linha "Músicas" com a quantidade e os nomes no tooltip', () => {
    savePlaylists([])
    const list = createPlaylist('Culto jovem')
    addPlaylistItem(list.id, { musicId: 1, albumId: null, title: 'Tu És Digno' })
    addPlaylistItem(list.id, { musicId: 2, albumId: null, title: 'Jubilosos Te Adoramos' })
    const pl = mountItem({ id: 'pl-0', type: 'playlist', name: 'Culto jovem', durationMs: 0, accentColor: '#00BFA5', done: false, playlistId: list.id })
    const songs = pl.get('[data-testid="liturgy-item-playlist-songs"]')
    expect(songs.text()).toBe('Músicas: 2')
    expect(songs.attributes('title')).toBe('Tu És Digno\nJubilosos Te Adoramos')
    const none = mountItem({ id: 'pl-1', type: 'playlist', name: 'Culto jovem', durationMs: 0, accentColor: '#00BFA5', done: false, playlistId: 'nao-existe' })
    expect(none.find('[data-testid="liturgy-item-playlist-songs"]').exists()).toBe(false)
    expect(none.get('.liturgy-item__name').text()).toBe('Título: Culto jovem')
  })

  it('site: endereço só na linha "URL", não como anotação', () => {
    const url = 'https://vejariviera.com.br'
    const site = mountItem({ id: 's-9', type: 'site', name: 'Veja Consultoria Imobiliaria', durationMs: 0, accentColor: '#AEEA00', done: false, url, subtitle: url })
    expect(site.find('.liturgy-item__subtitle').exists()).toBe(false)
    expect(site.get('[data-testid="liturgy-item-url"]').text()).toBe(`URL: ${url}`)
  })

  it('categoria antiga: segue a global de antes, mas nunca em maiúsculas', () => {
    const appearance = { ...DEFAULT_LITURGY_APPEARANCE, category: { ...DEFAULT_LITURGY_APPEARANCE.category, uppercase: true, titleAlign: 'center' as const } }
    const old = mountItem({ id: 'c-0', type: 'category', name: 'Regência', durationMs: 0, accentColor: '#000', done: false }, { appearance })
    expect(old.get('.liturgy-item').classes()).toContain('liturgy-item--cat-center')
    expect(old.get('.liturgy-item').classes()).not.toContain('liturgy-item--cat-upper')
  })

  it('categoria: botão de paleta abre a personalização da própria linha; item herda fundo e título', async () => {
    const cat = mountItem({ id: 'c-1', type: 'category', name: 'Regência', durationMs: 0, accentColor: '#000', done: false })
    await cat.get('[data-testid="liturgy-category-look"]').trigger('click')
    expect(cat.emitted('select')).toBeUndefined()
    // Categoria antiga (sem configuração própria) usa a global; ligar a herança grava a cópia.
    await cat.get('[data-testid="appearance-inherit"]').setValue(true)
    expect(cat.emitted('setCategoryLook')?.[0]?.[0]).toMatchObject({ inherit: true, look: { titleAlign: 'left', uppercase: false } })
    await cat.get('[data-testid="appearance-align-center"]').trigger('click')
    expect(cat.emitted('setCategoryLook')?.[1]?.[0]).toMatchObject({ look: { titleAlign: 'center' } })

    const own = mountItem({ id: 'c-2', type: 'category', name: 'Louvor', durationMs: 0, accentColor: '#000', done: false,
      categoryLook: { background: '#1e3a5f', titleAlign: 'center', titleSize: 'xl', bold: true, uppercase: true, titleColor: '#ffd600', showTime: false, showSubtitle: true },
      inheritColor: true })
    expect(own.get('.liturgy-item').classes()).toContain('liturgy-item--cat-center')
    expect(own.get('.liturgy-item').classes()).toContain('liturgy-item--cat-upper')
    await own.get('[data-testid="liturgy-category-look"]').trigger('click')
    await own.get('[data-testid="appearance-inherit"]').setValue(false)
    expect(own.emitted('setCategoryLook')?.[0]?.[0]).toEqual({ inherit: false })

    const base = { id: 'a-1', type: 'audio', name: 'Efeito', durationMs: 0, accentColor: '#d500f9', done: false }
    const child = mountItem(base, { inheritedLook: { background: '#1e3a5f', titleColor: '#ffd600' } })
    expect(child.find('[data-testid="liturgy-category-look"]').exists()).toBe(false)
    expect(child.get('.liturgy-item').classes()).toEqual(expect.arrayContaining(['liturgy-item--item-bg', 'liturgy-item--item-text']))
    const childStyle = child.get('.liturgy-item').attributes('style')
    expect(childStyle).toContain('color-mix(in srgb, #1e3a5f 38%')
    expect(childStyle).toContain('--liturgy-item-text: #ffd600')
    expect(mountItem(base).get('.liturgy-item').classes()).not.toContain('liturgy-item--item-bg')
  })

  it('categoria: logo do departamento no lugar do ícone; falhou a imagem, volta o ícone', async () => {
    const base = { id: 'c-9', type: 'category', name: 'Escola Sabatina', durationMs: 0, accentColor: '#000', done: false }
    expect(mountItem(base).find('[data-testid="liturgy-category-logo"]').exists()).toBe(false)
    const cat = mountItem({ ...base, categoryLogo: 'escola-sabatina' })
    const img = cat.get('[data-testid="liturgy-category-logo"] img')
    expect(img.attributes('src')).toContain('modulos/liturgia/logos/logo-escola-sabatina.png')
    expect(img.attributes('alt')).toBe('Escola Sabatina')
    expect(cat.find('.liturgy-item__icon').exists()).toBe(false)
    await img.trigger('error')
    expect(cat.find('[data-testid="liturgy-category-logo"]').exists()).toBe(false)
    expect(cat.find('.liturgy-item__icon').exists()).toBe(true)

    await cat.get('[data-testid="liturgy-category-look"]').trigger('click')
    await cat.get('[data-testid="appearance-logo-choose"]').trigger('click')
    await cat.get('[data-testid="appearance-logo-adra"]').trigger('click')
    expect(cat.emitted('setCategoryLook')?.at(-1)).toEqual([{ logo: 'adra' }])

    // Item comum ignora categoryLogo.
    const item = mountItem({ ...base, id: 'a-9', type: 'audio', categoryLogo: 'adra' })
    expect(item.find('[data-testid="liturgy-category-logo"]').exists()).toBe(false)
  })

  it('item: cores próprias têm prioridade sobre as herdadas; botão abre o editor só de cores', async () => {
    const base = { id: 'a-2', type: 'audio', name: 'Efeito', durationMs: 0, accentColor: '#d500f9', done: false }
    const own = mountItem({ ...base, itemLook: { background: '#4a1f24', titleColor: '' } }, { inheritedLook: { background: '#1e3a5f', titleColor: '#ffd600' } })
    const style = own.get('.liturgy-item').attributes('style')
    expect(style).toContain('--liturgy-item-bg: #4a1f24')
    // Sem cor de texto própria, usa a herdada.
    expect(style).toContain('--liturgy-item-text: #ffd600')

    await own.get('[data-testid="liturgy-item-look"]').trigger('click')
    expect(own.emitted('select')).toBeUndefined()
    expect(own.find('[data-dialog="Personalizar item: Efeito"]').exists()).toBe(true)
    // Só cores: sem alinhamento, tamanho nem herança.
    expect(own.find('[data-testid="appearance-align-center"]').exists()).toBe(false)
    expect(own.find('[data-testid="appearance-inherit"]').exists()).toBe(false)
    expect(own.text()).toContain('Cores do item')
    await own.get('[data-testid="appearance-title-color"]').setValue('#66bb6a')
    expect(own.emitted('setItemLook')?.[0]).toEqual([{ background: '#4a1f24', titleColor: '#66bb6a' }])
    await own.get('[data-testid="appearance-category-reset"]').trigger('click')
    expect(own.emitted('setItemLook')?.[1]).toEqual([{ background: '', titleColor: '' }])

    expect(mountItem({ ...base, type: 'category', name: 'Cat' }).find('[data-testid="liturgy-item-look"]').exists()).toBe(false)
  })
})

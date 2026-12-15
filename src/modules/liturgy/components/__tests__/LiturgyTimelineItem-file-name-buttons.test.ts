// @vitest-environment jsdom
// SPEC piano-liturgia-ezequias-demanda-15-12 (A1–A5): nome do arquivo (basename)
// visível + caminho no title, tooltip com basenames, botões fixos, descrição
// (subtitle) e nome da coletânea/hinário só em MÚSICA.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createI18n } from 'vue-i18n'

import liturgyLocale from '../../locales/pt-BR'

vi.mock('@shared/services/desktop-bridge', () => ({
  isElectronShell: vi.fn(() => false),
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

const projectingItemId = ref<string | null>(null)
const independentItemId = ref<string | null>(null)

vi.mock('../../services/annotation-projection', () => ({
  ANNOTATION_PROJECTION_MODULE: 'annotation',
  prepareAnnotationIndependent: vi.fn(() => true),
  refreshAnnotationProjection: vi.fn(),
  useAnnotationProjection: () => ({ projectingItemId, independentItemId }),
}))

import LiturgyTimelineItem from '../LiturgyTimelineItem.vue'
const i18n = createI18n({ legacy: false, locale: 'pt-BR', messages: { 'pt-BR': liturgyLocale } })

function mountItem(item: Record<string, unknown>) {
  return mount(LiturgyTimelineItem, {
    props: { item, index: 0, selected: false, startLabel: '10:00', durationLabel: '0:00' },
    global: { plugins: [i18n] },
  })
}

describe('LiturgyTimelineItem — SPEC liturgia v1 (A1–A5)', () => {
  it('A1: mostra só o basename; caminho completo no title (tooltip)', () => {
    const fullPath = 'C:\\Users\\iasdn\\Downloads\\videoplayback (21).mp4'
    const wrapper = mountItem({
      id: 'v-1', type: 'video', name: 'Video', durationMs: 0,
      accentColor: '#00B8D4', done: false, filePath: fullPath,
      subtitle: 'videoplayback (21).mp4',
    })
    const file = wrapper.get('[data-testid="liturgy-item-file"]')
    expect(file.text()).toBe('videoplayback (21).mp4')
    expect(file.attributes('title')).toBe(fullPath)
  })

  it('A1 (posix): basename de caminho com barras normais', () => {
    const wrapper = mountItem({
      id: 'v-2', type: 'video', name: 'Video', durationMs: 0,
      accentColor: '#00B8D4', done: false, filePath: '/home/user/Downloads/filme sagrado.mp4',
    })
    expect(wrapper.get('[data-testid="liturgy-item-file"]').text()).toBe('filme sagrado.mp4')
    expect(wrapper.get('[data-testid="liturgy-item-file"]').attributes('title')).toBe('/home/user/Downloads/filme sagrado.mp4')
  })

  it('A2: múltiplos arquivos mantêm contador; tooltip lista basenames', () => {
    const filesCount = (liturgyLocale as { liturgy?: { fields?: { timelineFilesCount?: string } } })
      .liturgy?.fields?.timelineFilesCount
    const wrapper = mountItem({
      id: 'i-1', type: 'images', name: '2 imagens', durationMs: 0,
      accentColor: '#6D4C41', done: false,
      filePaths: ['/a/imagem-um.png', '/b/imagem-dois.png'],
    })
    const file = wrapper.get('[data-testid="liturgy-item-file"]')
    expect(file.text()).toBe(filesCount?.replace('{count}', '2') ?? '2 arquivos')
    expect(file.attributes('title')).toContain('imagem-um.png')
    expect(file.attributes('title')).toContain('imagem-dois.png')
    expect(file.attributes('title')).not.toContain('/a/')
  })

  it('A3: nome de 220 caracteres não muda o layout do bloco de ações (CSS fixo)', () => {
    const longName = `${'a'.repeat(215)}.mp4`
    const wrapper = mountItem({
      id: 'v-3', type: 'video', name: 'Video', durationMs: 0,
      accentColor: '#00B8D4', done: false,
      filePath: `C:\\Users\\iasdn\\Downloads\\${longName}`,
    })
    const file = wrapper.get('[data-testid="liturgy-item-file"]')
    expect(file.text()).toBe(longName)
    // Bloco de ações existe e fica fixo: o CSS do componente declara largura
    // fixa e flex: none (jsdom não calcula layout — a medição em pixels é do
    // QA no dev-tudo; aqui travamos o contrato do CSS).
    const actions = wrapper.get('.liturgy-item__actions')
    expect(actions.classes()).toContain('liturgy-item__actions--visible')
    const source = readFileSync(
      join(process.cwd(), 'src/modules/liturgy/components/LiturgyTimelineItem.vue'),
      'utf-8',
    )
    const block = source.slice(source.indexOf('.liturgy-item__actions {'))
    expect(block.slice(0, 400)).toMatch(/flex:\s*none/)
    expect(block.slice(0, 400)).toMatch(/min-width:/)
    // Linha do arquivo trunca com ellipsis
    const fileBlock = source.slice(source.indexOf('.liturgy-item__file {'))
    expect(fileBlock.slice(0, 400)).toMatch(/text-overflow:\s*ellipsis/)
    expect(fileBlock.slice(0, 400)).toMatch(/white-space:\s*nowrap/)
    // A3 (rework QA 15/12): .liturgy-item__card e grid item (coluna 1fr) com
    // min-width:auto por padrao -> o min-content do texto nowrap propaga e o
    // card estoura o container, clipando as actions (overflow-x hidden do
    // timeline). min-width:0 e o que faz o truncamento do __file acionar.
    const cardBlock = source.slice(source.indexOf('\n.liturgy-item__card {'))
    expect(cardBlock.slice(0, 400)).toMatch(/min-width:\s*0/)
  })

  it('A4: descrição (subtitle) preenchida aparece; vazia não gera linha', () => {
    const withDesc = mountItem({
      id: 'm-1', type: 'music', name: '571 - Tu És Digno', subtitle: 'Adoradores 5',
      durationMs: 0, accentColor: '#00E676', done: false, musicId: 42,
    })
    expect(withDesc.get('.liturgy-item__subtitle').text()).toBe('Adoradores 5')

    const withoutDesc = mountItem({
      id: 'm-2', type: 'music', name: '571 - Tu És Digno', subtitle: '',
      durationMs: 0, accentColor: '#00E676', done: false, musicId: 43,
    })
    expect(withoutDesc.find('.liturgy-item__subtitle').exists()).toBe(false)
  })

  it('A5: coletânea/hinário só em MÚSICA, em linha própria', () => {
    const wrapper = mountItem({
      id: 'm-3', type: 'music', name: '571 - Tu És Digno',
      complementaryTitle: 'Louvor da abertura', subtitle: 'Adoradores 5',
      durationMs: 0, accentColor: '#00E676', done: false, musicId: 42,
    })
    expect(wrapper.get('.liturgy-item__name').text()).toBe('Louvor da abertura')
    expect(wrapper.get('[data-testid="liturgy-item-music-name"]').text()).toBe('571 - Tu És Digno')

    // Sem título complementar: nada de linha extra
    const plain = mountItem({
      id: 'm-4', type: 'music', name: '571 - Tu És Digno', subtitle: 'Adoradores 5',
      durationMs: 0, accentColor: '#00E676', done: false, musicId: 42,
    })
    expect(plain.find('[data-testid="liturgy-item-music-name"]').exists()).toBe(false)

    // Outros tipos nunca ganham a linha
    const audio = mountItem({
      id: 'a-1', type: 'audio', name: 'Pregação', complementaryTitle: 'Estudo',
      durationMs: 0, accentColor: '#D500F9', done: false, filePath: '/m/preg.mp3',
    })
    expect(audio.find('[data-testid="liturgy-item-music-name"]').exists()).toBe(false)
  })
})

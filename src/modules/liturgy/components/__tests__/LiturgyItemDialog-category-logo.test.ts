// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'

const openFile = vi.hoisted(() => vi.fn())

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key, locale: { value: 'pt-BR' } }),
}))
vi.mock('@shared/services/desktop-bridge', () => ({
  getDesktopBridge: () => ({ dialog: { openFile } }),
  isDesktopApp: () => true,
}))
vi.mock('../../stores/useScheduledStore', () => ({
  useScheduledStore: () => ({ categories: [], items: [] }),
}))

import type { LiturgyItemDraft } from '../../types/liturgy'
import { DEFAULT_LITURGY_ITEM_DRAFT } from '../../types/liturgy'
import LiturgyItemDialog from '../LiturgyItemDialog.vue'

function mountDialog(partial: Partial<LiturgyItemDraft>) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const wrapper = mount(LiturgyItemDialog, {
    props: {
      open: true,
      draft: { ...DEFAULT_LITURGY_ITEM_DRAFT, ...partial },
      isEditing: true,
      isValid: true,
      categoryOptions: [],
      complementaryTitleSuggestions: [],
      musicOptions: [],
      musicQuery: '',
      musicCatalogEmpty: false,
      selectedMusic: null,
      'onUpdate:draft': (draft: LiturgyItemDraft) => wrapper.setProps({ draft }),
    },
    global: { plugins: [pinia], config: { globalProperties: { $t: (key: string) => key } } },
    attachTo: document.body,
  })
  return wrapper
}

const pick = () => document.body.querySelector('[data-testid="category-logo-pick"]') as HTMLButtonElement | null
const remove = () => document.body.querySelector('[data-testid="category-logo-remove"]') as HTMLButtonElement | null

describe('LiturgyItemDialog — logo do separador (L4)', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    openFile.mockReset()
  })

  it('separador mostra escolher; sem logo não mostra remover', async () => {
    mountDialog({ type: 'category', name: 'ES', startTime: '09:00' })
    await flushPromises()
    expect(pick()).not.toBeNull()
    expect(remove()).toBeNull()
  })

  it('escolher imagem grava logoUrl no rascunho (filtro de imagens)', async () => {
    openFile.mockResolvedValue('/home/u/es.png')
    const wrapper = mountDialog({ type: 'category', name: 'ES', startTime: '09:00' })
    await flushPromises()
    pick()!.click()
    await flushPromises()
    expect(openFile.mock.calls[0]![0].filters[0].extensions).toContain('png')
    expect((wrapper.props('draft') as LiturgyItemDraft).logoUrl).toBe('/home/u/es.png')
    expect(remove()).not.toBeNull()
  })

  it('cancelar o seletor não altera o logo', async () => {
    openFile.mockResolvedValue(null)
    const wrapper = mountDialog({ type: 'category', name: 'ES', startTime: '09:00', logoUrl: '/a.png' })
    await flushPromises()
    pick()!.click()
    await flushPromises()
    expect((wrapper.props('draft') as LiturgyItemDraft).logoUrl).toBe('/a.png')
  })

  it('remover limpa o logoUrl', async () => {
    const wrapper = mountDialog({ type: 'category', name: 'ES', startTime: '09:00', logoUrl: '/a.png' })
    await flushPromises()
    remove()!.click()
    await flushPromises()
    expect((wrapper.props('draft') as LiturgyItemDraft).logoUrl).toBe('')
  })

  it('outros tipos não têm o campo de logo (D4)', async () => {
    mountDialog({ type: 'annotation', name: 'N', categoryId: 'c1' })
    await flushPromises()
    expect(pick()).toBeNull()
  })

  it('trocar o tipo de category para outro zera o logoUrl', async () => {
    const wrapper = mountDialog({ type: 'category', name: 'ES', startTime: '09:00', logoUrl: '/a.png' })
    await flushPromises()
    ;(wrapper.vm as unknown as { $: { setupState: { selectType: (t: string) => void } } }).$.setupState.selectType('annotation')
    await flushPromises()
    expect((wrapper.props('draft') as LiturgyItemDraft).logoUrl).toBe('')
  })
})

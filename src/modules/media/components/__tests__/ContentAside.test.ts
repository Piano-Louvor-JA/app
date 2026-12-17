// @vitest-environment jsdom
// F2 — ContentAside: painel lateral premium de criações (busca + singles + coleções expansíveis).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import ContentAside from '../ContentAside.vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (k: string) => k }),
}))

const COLLECTIONS = [
  { id: 1, name: 'Hinos de Louvor', musicsCount: 5 },
  { id: 2, name: 'Especiais de Natal', musicsCount: 2 },
]

const SINGLES = [
  { id: 101, name: 'Missão', status: 'published' as const },
  { id: 102, name: 'Amor Sem Fim', status: 'draft' as const },
]

let w: VueWrapper | undefined
const mountAside = (props: Record<string, unknown> = {}) => {
  w = mount(ContentAside, {
    props: {
      collections: COLLECTIONS,
      singles: SINGLES,
      selectedCollectionId: null,
      selectedMusicId: null,
      ...props,
    },
  })
  return w
}

afterEach(() => w?.unmount())

describe('ContentAside', () => {
  it('títulos distinguem as seções Singles e Coleções, só quando há itens', async () => {
    const aside = mountAside()
    expect(aside.find('[data-testid="aside-title-singles"]').text()).toBe('media.editor.singlesTitle')
    expect(aside.find('[data-testid="aside-title-collections"]').text()).toBe('media.editor.collectionsTitle')
    await aside.setProps({ singles: [] })
    expect(aside.find('[data-testid="aside-title-singles"]').exists()).toBe(false)
    await aside.setProps({ singles: SINGLES, collections: [] })
    expect(aside.find('[data-testid="aside-title-collections"]').exists()).toBe(false)
  })

  it('busca esconde o título da seção sem resultados', async () => {
    const aside = mountAside()
    await aside.find('[data-testid="aside-search"]').setValue('missao')
    expect(aside.find('[data-testid="aside-title-singles"]').exists()).toBe(true)
    expect(aside.find('[data-testid="aside-title-collections"]').exists()).toBe(false)
  })

  it('renderiza UMA busca (sem botão de criar) e listas de singles e coleções', () => {
    const aside = mountAside()
    expect(aside.find('[data-testid="content-aside"]').exists()).toBe(true)
    expect(aside.findAll('input')).toHaveLength(1)
    expect(aside.find('[data-testid="aside-new"]').exists()).toBe(false)
    expect(aside.find('[data-testid="aside-music-101"]').exists()).toBe(true)
    expect(aside.find('[data-testid="aside-collection-1"]').exists()).toBe(true)
  })

  it('clicar em um single emite select-music', async () => {
    const aside = mountAside()
    await aside.find('[data-testid="aside-music-101"]').trigger('click')
    expect(aside.emitted('select-music')?.[0]).toEqual([101])
  })

  it('clicar em uma coleção emite select-collection', async () => {
    const aside = mountAside()
    await aside.find('[data-testid="aside-collection-2"]').trigger('click')
    expect(aside.emitted('select-collection')?.[0]).toEqual([2])
  })

  it('coleção expandida lista as músicas reais e busca preserva o contexto', async () => {
    const aside = mountAside({
      collectionMusics: { 1: [{ id: 201, name: 'Aleluia', status: 'published' }, { id: 202, name: 'Santo', status: 'published' }] },
    })
    expect(aside.find('[data-testid="aside-music-201"]').exists()).toBe(false)
    await aside.find('[data-testid="aside-collection-1"]').trigger('click')
    expect(aside.find('[data-testid="aside-music-201"]').exists()).toBe(true)
    await aside.find('[data-testid="aside-collection-1"]').trigger('click')
    expect(aside.find('[data-testid="aside-music-201"]').exists()).toBe(false)
    await aside.find('[data-testid="aside-search"]').setValue('SANTO')
    expect(aside.find('[data-testid="aside-collection-1"]').exists()).toBe(true)
    expect(aside.find('[data-testid="aside-music-202"]').exists()).toBe(true)
    expect(aside.find('[data-testid="aside-music-201"]').exists()).toBe(false)
  })

  it('distingue biblioteca vazia de busca sem resultado', async () => {
    const empty = mountAside({ collections: [], singles: [] })
    expect(empty.find('[data-testid="aside-empty"]').exists()).toBe(true)
    expect(empty.find('[data-testid="aside-no-results"]').exists()).toBe(false)
    await empty.find('[data-testid="aside-search"]').setValue('x')
    expect(empty.find('[data-testid="aside-no-results"]').exists()).toBe(true)
    expect(empty.find('[data-testid="aside-empty"]').exists()).toBe(false)
    empty.unmount()
  })

  it('busca filtra singles e coleções por nome (fold diacrítico)', async () => {
    const aside = mountAside()
    const input = aside.find('[data-testid="aside-search"]')
    await input.setValue('missao')
    expect(aside.find('[data-testid="aside-music-101"]').exists()).toBe(true)
    expect(aside.find('[data-testid="aside-music-102"]').exists()).toBe(false)
  })

  it('não possui botões de kebab (⋮) ou submenus aninhados', () => {
    const aside = mountAside()
    expect(aside.findAll('[data-testid*="kebab"]').length).toBe(0)
    expect(aside.findAll('button[title*="menu"]').length).toBe(0)
  })
})

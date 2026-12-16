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
  it('renderiza barra de busca, botão novo e listas de singles e coleções', () => {
    const aside = mountAside()
    expect(aside.find('[data-testid="content-aside"]').exists()).toBe(true)
    expect(aside.find('[data-testid="aside-search"]').exists()).toBe(true)
    expect(aside.find('[data-testid="aside-new"]').exists()).toBe(true)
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

  it('clicar no botão Novo emite open-create', async () => {
    const aside = mountAside()
    await aside.find('[data-testid="aside-new"]').trigger('click')
    expect(aside.emitted('open-create')).toHaveLength(1)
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

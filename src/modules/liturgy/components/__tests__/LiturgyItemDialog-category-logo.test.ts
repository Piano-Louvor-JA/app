// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const logos = vi.hoisted(() => ({
  local: new Set<string>(),
  ensure: vi.fn(),
  downloadAll: vi.fn(),
  refresh: vi.fn(async () => {}),
  localCount: 0,
  total: 8,
  active: false,
  desktop: true,
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key, locale: { value: 'pt-BR' } }),
}))
vi.mock('@shared/services/desktop-bridge', () => ({
  getDesktopBridge: () => ({}),
  isDesktopApp: () => logos.desktop,
}))
vi.mock('../../composables/useLiturgyLogos', () => ({
  useLiturgyLogos: () => ({
    isLocal: (id: string) => logos.local.has(id),
    ensure: logos.ensure,
    downloadAll: logos.downloadAll,
    refresh: logos.refresh,
    get localCount() { return { value: logos.localCount } },
    get total() { return { value: logos.total } },
    get active() { return { value: logos.active } },
    lastError: { value: '' },
    percentOf: () => null,
  }),
}))
vi.mock('../../stores/useScheduledStore', () => ({
  useScheduledStore: () => ({ categories: [], items: [] }),
}))

import type { LiturgyItemDraft } from '../../types/liturgy'
import { DEFAULT_LITURGY_ITEM_DRAFT } from '../../types/liturgy'
import { LITURGIA_LOGOS } from '../../services/liturgy-logos-manifest'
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

const q = (id: string) => document.body.querySelector(`[data-testid="${id}"]`) as HTMLElement | null
const option = (id: string) => q(`category-logo-option-${id}`)
const first = LITURGIA_LOGOS[0]!

describe('LiturgyItemDialog — logo do separador via manifesto (L4/L5/D6)', () => {
  beforeEach(() => {
    logos.local = new Set()
    logos.localCount = 0
    logos.active = false
    logos.desktop = true
    logos.ensure.mockClear()
    logos.downloadAll.mockClear()
    logos.refresh.mockClear()
  })
  afterEach(() => {
    // teste: limpa o DOM montado por attachTo (sem conteúdo externo)
    document.body.replaceChildren()
  })

  it('D6: separador lista todos os logos do manifesto + "Nenhum"; não há seletor de arquivo', async () => {
    mountDialog({ type: 'category', name: 'ES', startTime: '09:00' })
    await flushPromises()
    for (const l of LITURGIA_LOGOS) expect(option(l.id)).not.toBeNull()
    expect(q('category-logo-none')).not.toBeNull()
    expect(q('category-logo-pick')).toBeNull()
    expect(logos.refresh).toHaveBeenCalled()
  })

  it('miniatura só para o que já é local; nome sempre visível', async () => {
    logos.local.add(first.id)
    mountDialog({ type: 'category', name: 'ES', startTime: '09:00' })
    await flushPromises()
    expect(option(first.id)!.querySelector('img')).not.toBeNull()
    expect(option(first.id)!.textContent).toContain(first.title)
    const other = LITURGIA_LOGOS[1]!
    expect(option(other.id)!.querySelector('img')).toBeNull()
    expect(option(other.id)!.textContent).toContain(other.title)
  })

  it('selecionar grava logoId no rascunho e baixa se faltar', async () => {
    const wrapper = mountDialog({ type: 'category', name: 'ES', startTime: '09:00' })
    await flushPromises()
    option(first.id)!.click()
    await flushPromises()
    expect((wrapper.props('draft') as LiturgyItemDraft).logoId).toBe(first.id)
    expect(logos.ensure).toHaveBeenCalledWith(first.id)
  })

  it('"Nenhum" remove o logoId', async () => {
    const wrapper = mountDialog({ type: 'category', name: 'ES', startTime: '09:00', logoId: first.id })
    await flushPromises()
    q('category-logo-none')!.click()
    await flushPromises()
    expect((wrapper.props('draft') as LiturgyItemDraft).logoId).toBe('')
  })

  it('L5: "Baixar todos" mostra n/total e dispara downloadAll', async () => {
    logos.localCount = 3
    mountDialog({ type: 'category', name: 'ES', startTime: '09:00' })
    await flushPromises()
    const btn = q('category-logo-download-all')!
    expect(btn).not.toBeNull()
    expect(q('category-logo-progress')!.textContent).toContain('3/8')
    btn.click()
    expect(logos.downloadAll).toHaveBeenCalledTimes(1)
  })

  it('L5: tudo baixado esconde "Baixar todos"', async () => {
    logos.localCount = 8
    mountDialog({ type: 'category', name: 'ES', startTime: '09:00' })
    await flushPromises()
    expect(q('category-logo-download-all')).toBeNull()
  })

  it('D9: web não tem "Baixar todos" (sem Media local)', async () => {
    logos.desktop = false
    mountDialog({ type: 'category', name: 'ES', startTime: '09:00' })
    await flushPromises()
    expect(q('category-logo-download-all')).toBeNull()
    expect(option(first.id)).not.toBeNull()
  })

  it('outros tipos não têm o campo de logo (D1)', async () => {
    mountDialog({ type: 'annotation', name: 'N', categoryId: 'c1' })
    await flushPromises()
    expect(option(first.id)).toBeNull()
  })

  it('trocar o tipo de category para outro zera o logoId', async () => {
    const wrapper = mountDialog({ type: 'category', name: 'ES', startTime: '09:00', logoId: first.id })
    await flushPromises()
    ;(wrapper.vm as unknown as { $: { setupState: { selectType: (t: string) => void } } }).$.setupState.selectType('annotation')
    await flushPromises()
    expect((wrapper.props('draft') as LiturgyItemDraft).logoId).toBe('')
  })
})

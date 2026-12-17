// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key, locale: { value: 'pt-BR' } }),
}))

vi.mock('@shared/services/desktop-bridge', () => ({
  getDesktopBridge: () => null,
  isDesktopApp: () => false,
}))

vi.mock('../../stores/useScheduledStore', () => ({
  useScheduledStore: () => ({ categories: [], items: [] }),
}))

import type { LiturgyItemDraft } from '../../types/liturgy'
import { DEFAULT_LITURGY_ITEM_DRAFT } from '../../types/liturgy'
import LiturgyItemDialog from '../LiturgyItemDialog.vue'

function mountDialog(partial: Partial<LiturgyItemDraft>, isEditing = true) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const wrapper = mount(LiturgyItemDialog, {
    props: {
      open: true,
      draft: { ...DEFAULT_LITURGY_ITEM_DRAFT, ...partial },
      isEditing,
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


const prompt = () => document.body.querySelector('.moment-dialog__title-review')
const nameInput = () => document.body.querySelector('#moment-name') as HTMLInputElement
const promptButton = (key: string) =>
  [...document.body.querySelectorAll('.moment-dialog__title-review-btn')].find(
    (btn) => btn.textContent?.trim() === key,
  ) as HTMLButtonElement

describe('LiturgyItemDialog — aviso para revisar o título ao trocar o conteúdo', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('editar e trocar o arquivo mostra o aviso; Sim foca o título e esconde o aviso', async () => {
    const wrapper = mountDialog({ type: 'video', name: 'CLARAMENTE', filePath: '/v/a.mp4' })
    await flushPromises()
    expect(prompt()).toBeNull()
    await wrapper.setProps({ draft: { ...wrapper.props('draft'), filePath: '/v/b.mp4' } })
    await flushPromises()
    expect(prompt()?.textContent).toContain('liturgy.dialog.titleReviewPrompt')
    promptButton('liturgy.dialog.titleReviewYes').click()
    await flushPromises()
    expect(prompt()).toBeNull()
    expect(document.activeElement).toBe(nameInput())
  })

  it('Não só esconde o aviso; trocar de novo volta a avisar; voltar ao original some', async () => {
    const wrapper = mountDialog({ type: 'music', name: 'Regência', musicId: 1 })
    await flushPromises()
    await wrapper.setProps({ draft: { ...wrapper.props('draft'), musicId: 2 } })
    await flushPromises()
    promptButton('liturgy.dialog.titleReviewNo').click()
    await flushPromises()
    expect(prompt()).toBeNull()
    expect(document.activeElement).not.toBe(nameInput())
    await wrapper.setProps({ draft: { ...wrapper.props('draft'), musicId: 3 } })
    await flushPromises()
    expect(prompt()).not.toBeNull()
    await wrapper.setProps({ draft: { ...wrapper.props('draft'), musicId: 1 } })
    await flushPromises()
    expect(prompt()).toBeNull()
  })

  it('criar item ou mudar só o título não mostra o aviso', async () => {
    const created = mountDialog({ type: 'site', name: 'Site', url: 'https://a.org' }, false)
    await flushPromises()
    await created.setProps({ draft: { ...created.props('draft'), url: 'https://b.org' } })
    await flushPromises()
    expect(prompt()).toBeNull()
    created.unmount()
    const edited = mountDialog({ type: 'site', name: 'Site', url: 'https://a.org' })
    await flushPromises()
    await edited.setProps({ draft: { ...edited.props('draft'), name: 'Outro' } })
    await flushPromises()
    expect(prompt()).toBeNull()
  })

  it('anotação não tem conteúdo anexado: sem aviso', async () => {
    const wrapper = mountDialog({ type: 'annotation', name: 'Avisos' })
    await flushPromises()
    await wrapper.setProps({ draft: { ...wrapper.props('draft'), filePath: '/x' } })
    await flushPromises()
    expect(prompt()).toBeNull()
  })

  it('com anotações preenchidas também avisa nelas; Sim foca o campo de anotações', async () => {
    const wrapper = mountDialog({ type: 'video', name: 'CLARAMENTE', filePath: '/v/a.mp4', subtitle: 'EM CAIXA ALTA' })
    await flushPromises()
    await wrapper.setProps({ draft: { ...wrapper.props('draft'), filePath: '/v/b.mp4' } })
    await flushPromises()
    const notes = document.body.querySelector('.moment-dialog__title-review--notes')
    expect(notes?.textContent).toContain('liturgy.dialog.notesReviewPrompt')
    ;(notes!.querySelector('.moment-dialog__title-review-btn--yes') as HTMLButtonElement).click()
    await flushPromises()
    expect(document.body.querySelector('.moment-dialog__title-review--notes')).toBeNull()
    expect(document.activeElement).toBe(document.body.querySelector('#moment-details'))
    expect(prompt()).not.toBeNull()
  })

  it('anotações vazias: sem aviso nelas; Não esconde só o das anotações', async () => {
    const empty = mountDialog({ type: 'pdf', name: 'Doc', filePath: '/a.pdf' })
    await flushPromises()
    await empty.setProps({ draft: { ...empty.props('draft'), filePath: '/b.pdf' } })
    await flushPromises()
    expect(document.body.querySelector('.moment-dialog__title-review--notes')).toBeNull()
    empty.unmount()
    const filled = mountDialog({ type: 'pdf', name: 'Doc', filePath: '/a.pdf', subtitle: 'x' })
    await flushPromises()
    await filled.setProps({ draft: { ...filled.props('draft'), filePath: '/b.pdf' } })
    await flushPromises()
    const notes = document.body.querySelector('.moment-dialog__title-review--notes')!
    ;(notes.querySelectorAll('.moment-dialog__title-review-btn')[1] as HTMLButtonElement).click()
    await flushPromises()
    expect(document.body.querySelector('.moment-dialog__title-review--notes')).toBeNull()
    expect(prompt()).not.toBeNull()
  })
})

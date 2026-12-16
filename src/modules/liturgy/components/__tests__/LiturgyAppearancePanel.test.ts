// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { createI18n } from 'vue-i18n'

import liturgyLocale from '../../locales/pt-BR'
import { LITURGY_TYPE_GROUPS } from '../../types/liturgy'
import { loadLiturgyAppearance } from '../../services/liturgy-appearance'
import { useLiturgyAppearanceStore } from '../../stores/useLiturgyAppearanceStore'
import LiturgyAppearancePanel from '../LiturgyAppearancePanel.vue'

const i18n = createI18n({ legacy: false, locale: 'pt-BR', messages: { 'pt-BR': liturgyLocale } })

function mountPanel() {
  return mount(LiturgyAppearancePanel, { global: { plugins: [i18n] } })
}

describe('LiturgyAppearancePanel', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('a linha das categorias saiu do painel global (fica no botão de cada categoria)', () => {
    const wrapper = mountPanel()
    expect(wrapper.find('[data-testid="appearance-align-center"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="appearance-background"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Linha das categorias')
  })

  it('lista todos os tipos; a cor escolhida vale e pode voltar à original', async () => {
    const wrapper = mountPanel()
    const allTypes = LITURGY_TYPE_GROUPS.flatMap((group) => group.types)
    expect(wrapper.findAll('[data-testid^="appearance-type-color-"]').length).toBe(allTypes.length)
    expect(wrapper.text()).toContain('Música')

    await wrapper.get('[data-testid="appearance-type-color-music"]').setValue('#ff0000')
    expect(loadLiturgyAppearance().typeColors).toEqual({ music: '#ff0000' })
    await wrapper.get('[data-testid="appearance-type-reset-music"]').trigger('click')
    expect(loadLiturgyAppearance().typeColors).toEqual({})
  })

  it('restaurar padrão limpa tudo; o atalho do palco avisa quem abriu', async () => {
    const store = useLiturgyAppearanceStore()
    store.updateCategory({ titleAlign: 'center' })
    const wrapper = mountPanel()
    await wrapper.get('[data-testid="appearance-reset"]').trigger('click')
    expect(loadLiturgyAppearance().category.titleAlign).toBe('left')

    await wrapper.get('[data-testid="appearance-open-stage"]').trigger('click')
    expect(wrapper.emitted('openStage')).toHaveLength(1)
  })
})

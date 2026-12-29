import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createI18n } from 'vue-i18n'
import liturgyLocale from '../../locales/pt-BR'
import { defaultCategoryAppearance } from '../../services/liturgy-appearance'
import LiturgyCategoryLookEditor from '../LiturgyCategoryLookEditor.vue'

const bridge = vi.hoisted(() => ({ value: null as unknown }))
vi.mock('@shared/services/desktop-bridge', () => ({
  getDesktopBridge: () => bridge.value,
  isDesktopApp: () => true,
  isElectronShell: () => true,
}))
const confirmMock = vi.hoisted(() => vi.fn(async () => true))
vi.mock('@shared/composables/useAppConfirm', () => ({ appConfirm: confirmMock }))

afterEach(() => {
  bridge.value = null
  confirmMock.mockClear()
})

const i18n = createI18n({ legacy: false, locale: 'pt-BR', messages: { 'pt-BR': liturgyLocale } })

function mountEditor(look = defaultCategoryAppearance(), inherit = false, logo = '') {
  return mount(LiturgyCategoryLookEditor, { props: { look, inherit, logo }, global: { plugins: [i18n] } })
}

describe('LiturgyCategoryLookEditor', () => {
  it('cada opção devolve a aparência inteira com a mudança', async () => {
    const w = mountEditor()
    await w.get('[data-testid="appearance-align-center"]').trigger('click')
    await w.get('[data-testid="appearance-size-xl"]').trigger('click')
    await w.get('[data-testid="appearance-uppercase"]').setValue(true)
    await w.get('[data-testid="appearance-background"]').setValue('#1e3a5f')
    await w.get('[data-testid="appearance-title-color"]').setValue('#ffd600')
    const looks = w.emitted('update:look')!.map((args) => args[0])
    expect(looks[0]).toEqual({ ...defaultCategoryAppearance(), titleAlign: 'center' })
    expect(looks[1]).toMatchObject({ titleSize: 'xl' })
    expect(looks[2]).toMatchObject({ uppercase: true })
    expect(looks[3]).toMatchObject({ background: '#1e3a5f' })
    expect(looks[4]).toMatchObject({ titleColor: '#ffd600' })
  })

  it('"Padrão" das cores e "Restaurar padrão" da categoria', async () => {
    const w = mountEditor({ ...defaultCategoryAppearance(), background: '#1e3a5f', titleColor: '#ffd600', bold: false })
    await w.get('[data-testid="appearance-background-reset"]').trigger('click')
    await w.get('[data-testid="appearance-title-color-reset"]').trigger('click')
    await w.get('[data-testid="appearance-category-reset"]').trigger('click')
    const looks = w.emitted('update:look')!.map((args) => args[0])
    expect(looks[0]).toMatchObject({ background: '' })
    expect(looks[1]).toMatchObject({ titleColor: '' })
    expect(looks[2]).toEqual(defaultCategoryAppearance())
  })

  it('fundos prontos: um clique escolhe; o escolhido fica marcado', async () => {
    const w = mountEditor()
    expect(w.findAll('[data-testid^="appearance-background-preset-"]')).toHaveLength(5)
    await w.get('[data-testid="appearance-background-preset-1e3a5f"]').trigger('click')
    expect(w.emitted('update:look')?.[0]?.[0]).toMatchObject({ background: '#1e3a5f' })
    await w.setProps({ look: { ...defaultCategoryAppearance(), background: '#1e3a5f' } })
    expect(w.get('[data-testid="appearance-background-preset-1e3a5f"]').attributes('aria-pressed')).toBe('true')
    expect(w.get('[data-testid="appearance-background-reset"]').attributes('aria-pressed')).toBe('false')
    expect(w.get('[data-testid="appearance-background"]').classes()).not.toContain('is-active')
    // Cor fora dos prontos: o seletor "Personalizada" fica marcado.
    await w.setProps({ look: { ...defaultCategoryAppearance(), background: '#123456' } })
    expect(w.get('[data-testid="appearance-background"]').classes()).toContain('is-active')
    await w.setProps({ look: defaultCategoryAppearance() })
    expect(w.get('[data-testid="appearance-background-reset"]').attributes('aria-pressed')).toBe('true')
    expect(w.text()).toContain('Personalizada')
  })

  it('opção de herança dos itens', async () => {
    const w = mountEditor(defaultCategoryAppearance(), true)
    const inherit = w.get('[data-testid="appearance-inherit"]')
    expect((inherit.element as HTMLInputElement).checked).toBe(true)
    expect(w.text()).toContain('Itens herdam o fundo e a cor do título')
    await inherit.setValue(false)
    expect(w.emitted('update:inherit')?.[0]).toEqual([false])
  })

  it('logo: escolher na lista com busca, trocar e remover', async () => {
    const w = mountEditor()
    expect(w.find('[data-testid="appearance-logo-current"]').exists()).toBe(false)
    expect(w.find('[data-testid="appearance-logo-picker"]').exists()).toBe(false)
    await w.get('[data-testid="appearance-logo-choose"]').trigger('click')
    await w.get('[data-testid="appearance-logo-search"]').setValue('sabatina')
    expect(w.findAll('[role="option"]')).toHaveLength(1)
    await w.get('[data-testid="appearance-logo-escola-sabatina"]').trigger('click')
    expect(w.emitted('update:logo')?.[0]).toEqual(['escola-sabatina'])
    expect(w.find('[data-testid="appearance-logo-picker"]').exists()).toBe(false)

    await w.get('[data-testid="appearance-logo-choose"]').trigger('click')
    await w.get('[data-testid="appearance-logo-search"]').setValue('zzz')
    expect(w.text()).toContain('Nenhum logo encontrado')

    const chosen = mountEditor(defaultCategoryAppearance(), false, 'adra')
    expect(chosen.get('[data-testid="appearance-logo-current"]').attributes('alt')).toBe('ADRA')
    expect(chosen.get('[data-testid="appearance-logo-choose"]').text()).toBe('Trocar')
    await chosen.get('[data-testid="appearance-logo-remove"]').trigger('click')
    expect(chosen.emitted('update:logo')?.[0]).toEqual([''])
  })

  it('item não tem logo', () => {
    const w = mount(LiturgyCategoryLookEditor, {
      props: { look: defaultCategoryAppearance(), variant: 'item' },
      global: { plugins: [i18n] },
    })
    expect(w.find('[data-testid="appearance-logo-choose"]').exists()).toBe(false)
  })

  it('logo em bloco próprio; sem desktop não há envio', () => {
    const w = mountEditor()
    expect(w.find('[data-testid="appearance-logo-section"]').text()).toContain('Sem logo')
    expect(w.find('[data-testid="appearance-logo-upload"]').exists()).toBe(false)
  })

  it('enviar meu logo: importa, lista em "Meus logos", seleciona; exclui com confirmação', async () => {
    const files = [{ fileName: 'Igreja-Central.png', modifiedAt: 1 }]
    const api = {
      list: vi.fn(async () => ({ ok: true, files: [...files] })),
      importUser: vi.fn(async () => {
        files.unshift({ fileName: 'Novo.png', modifiedAt: 2 })
        return { ok: true as const, fileName: 'Novo.png' }
      }),
      deleteUser: vi.fn(async () => ({ ok: true })),
    }
    bridge.value = { liturgiaLogos: api }
    const w = mountEditor(defaultCategoryAppearance(), false, 'usuario/Igreja-Central.png')
    await flushPromises()
    expect(w.get('[data-testid="appearance-logo-current"]').attributes('src')).toContain('modulos/liturgia/logos/usuario/Igreja-Central.png')

    await w.get('[data-testid="appearance-logo-upload"]').trigger('click')
    await flushPromises()
    expect(w.emitted('update:logo')?.[0]).toEqual(['usuario/Novo.png'])

    await w.get('[data-testid="appearance-logo-choose"]').trigger('click')
    expect(w.text()).toContain('Meus logos')
    expect(w.find('[data-testid="appearance-logo-usuario/Novo.png"]').exists()).toBe(true)
    await w.get('[data-testid="appearance-logo-search"]').setValue('central')
    expect(w.find('[data-testid="appearance-logo-usuario/Novo.png"]').exists()).toBe(false)

    await w.get('[data-testid="appearance-logo-delete-Igreja-Central.png"]').trigger('click')
    await flushPromises()
    expect(confirmMock).toHaveBeenCalled()
    expect(api.deleteUser).toHaveBeenCalledWith('Igreja-Central.png')
    // Era o logo em uso: a categoria fica sem logo.
    expect(w.emitted('update:logo')?.at(-1)).toEqual([''])

    confirmMock.mockResolvedValueOnce(false)
    await w.get('[data-testid="appearance-logo-search"]').setValue('')
    await w.get('[data-testid="appearance-logo-delete-Novo.png"]').trigger('click')
    await flushPromises()
    expect(api.deleteUser).toHaveBeenCalledTimes(1)
  })

  it('envio cancelado não mostra erro; formato não suportado mostra', async () => {
    const api = {
      list: vi.fn(async () => ({ ok: true, files: [] })),
      importUser: vi.fn(async () => ({ ok: false as const, reason: 'cancelled' })),
      deleteUser: vi.fn(),
    }
    bridge.value = { liturgiaLogos: api }
    const w = mountEditor()
    await w.get('[data-testid="appearance-logo-upload"]').trigger('click')
    await flushPromises()
    expect(w.find('[role="alert"]').exists()).toBe(false)
    api.importUser.mockResolvedValueOnce({ ok: false, reason: 'unsupported' })
    await w.get('[data-testid="appearance-logo-upload"]').trigger('click')
    await flushPromises()
    expect(w.get('[role="alert"]').text()).toContain('PNG, JPG')
    expect(w.emitted('update:logo')).toBeUndefined()
  })
})

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'

vi.mock('@design-system/index', () => ({
  GlassCard: { template: '<div class="glass-card"><slot /></div>' },
}))

import LibrasAppearanceDialog from '../components/LibrasAppearanceDialog.vue'
import { DEFAULT_LIBRAS_APPEARANCE } from '../services/libras-preferences'
import settingsPt from '@modules/settings/locales/pt-BR'

const i18n = createI18n({
  legacy: false,
  locale: 'pt-BR',
  messages: { 'pt-BR': { ...settingsPt, common: { cancel: 'Cancelar' } } },
})

let wrapper: VueWrapper | null = null

function mountDialog(open = true, appearance = { ...DEFAULT_LIBRAS_APPEARANCE }) {
  wrapper = mount(LibrasAppearanceDialog, {
    props: { open, appearance },
    global: { plugins: [i18n] },
    attachTo: document.body,
  })
  return wrapper
}

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

function q(selector: string) {
  const el = document.body.querySelector(selector)
  if (!el) throw new Error(`missing ${selector}`)
  return el as HTMLElement
}

describe('LibrasAppearanceDialog', () => {
  it('não monta painel quando fechado', () => {
    mountDialog(false)
    expect(document.body.querySelector('[data-testid="libras-appearance-dialog"]')).toBeNull()
  })

  it('emite update ao escolher tamanho, canto e fundo', async () => {
    const dialog = mountDialog()
    q('[data-testid="libras-size-xl"]').click()
    expect(dialog.emitted('update:appearance')?.at(-1)?.[0]).toMatchObject({ size: 'xl' })

    q('[data-testid="libras-corner-top-left"]').click()
    expect(dialog.emitted('update:appearance')?.at(-1)?.[0]).toMatchObject({ corner: 'top-left' })

    q('[data-testid="libras-backdrop-soft"]').click()
    expect(dialog.emitted('update:appearance')?.at(-1)?.[0]).toMatchObject({ backdrop: 'soft' })
  })

  it('reset volta ao padrão e done/close fecham', async () => {
    const dialog = mountDialog(true, {
      size: 'xl',
      corner: 'top-left',
      backdrop: 'solid',
    })
    q('[data-testid="libras-appearance-reset"]').click()
    expect(dialog.emitted('update:appearance')?.at(-1)?.[0]).toEqual(DEFAULT_LIBRAS_APPEARANCE)

    q('[data-testid="libras-appearance-done"]').click()
    expect(dialog.emitted('close')).toBeTruthy()
  })
})

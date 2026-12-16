// @vitest-environment jsdom
// F1 — SinglesPicker: multi-seleção de singles existentes (busca + selecionar todos).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import SinglesPicker from '../SinglesPicker.vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k) }),
}))

const SINGLES = [
  { id: 1, name: 'Missão', collectionName: 'Hinos', status: 'published' as const },
  { id: 2, name: 'Amor Sem Fim', status: 'draft' as const },
  { id: 3, name: 'Grande é o Senhor' },
]

let w: VueWrapper | undefined
const mountPicker = (props: Record<string, unknown> = {}) => {
  w = mount(SinglesPicker, {
    props: { singles: SINGLES, modelValue: [], ...props },
  })
  return w
}
afterEach(() => w?.unmount())

const rows = (x: VueWrapper) => x.findAll('[data-testid^="singles-picker-row-"]')

describe('SinglesPicker', () => {
  it('lista todos os singles', () => {
    expect(rows(mountPicker())).toHaveLength(3)
  })

  it('marcar um single emite update:modelValue com o id', async () => {
    const x = mountPicker()
    await x.find('[data-testid="singles-picker-row-2"] input').setValue(true)
    expect(x.emitted('update:modelValue')?.at(-1)).toEqual([[2]])
  })

  it('desmarcar remove o id', async () => {
    const x = mountPicker({ modelValue: [1, 2] })
    await x.find('[data-testid="singles-picker-row-1"] input').setValue(false)
    expect(x.emitted('update:modelValue')?.at(-1)).toEqual([[2]])
  })

  it('clicar na LINHA inteira alterna (label clicável)', async () => {
    const x = mountPicker()
    await x.find('[data-testid="singles-picker-row-3"]').trigger('click')
    expect(x.emitted('update:modelValue')?.at(-1)).toEqual([[3]])
  })

  it('busca filtra com fold diacrítico ("missao" acha "Missão")', async () => {
    const x = mountPicker()
    await x.find('[data-testid="singles-picker-search"]').setValue('missao')
    expect(rows(x)).toHaveLength(1)
    expect(rows(x)[0]!.text()).toContain('Missão')
  })

  it('busca sem resultado mostra estado vazio', async () => {
    const x = mountPicker()
    await x.find('[data-testid="singles-picker-search"]').setValue('zzzz')
    expect(rows(x)).toHaveLength(0)
    expect(x.find('[data-testid="singles-picker-empty"]').exists()).toBe(true)
  })

  it('"selecionar todos" marca só os VISÍVEIS (respeita a busca)', async () => {
    const x = mountPicker()
    await x.find('[data-testid="singles-picker-search"]').setValue('a')
    const visible = rows(x).length
    await x.find('[data-testid="singles-picker-all"]').trigger('click')
    const ids = x.emitted('update:modelValue')!.at(-1)![0] as number[]
    expect(ids).toHaveLength(visible)
  })

  it('ids em `disabledIds` aparecem desabilitados e nunca são emitidos', async () => {
    const x = mountPicker({ disabledIds: [2] })
    const input = x.find('[data-testid="singles-picker-row-2"] input')
    expect((input.element as HTMLInputElement).disabled).toBe(true)
    await x.find('[data-testid="singles-picker-row-2"]').trigger('click')
    expect(x.emitted('update:modelValue')).toBeUndefined()
  })

  it('mostra contador de selecionados', () => {
    const x = mountPicker({ modelValue: [1, 3] })
    expect(x.find('[data-testid="singles-picker-count"]').text()).toContain('2')
  })

  it('lista vazia (sem singles) mostra dica, sem erro', () => {
    const x = mountPicker({ singles: [] })
    expect(rows(x)).toHaveLength(0)
    expect(x.find('[data-testid="singles-picker-none"]').exists()).toBe(true)
  })
  it('mutante M4: "selecionar todos" NÃO marca desabilitados nem os emite', async () => {
    const x = mountPicker({ disabledIds: [2] })
    await x.find('[data-testid="singles-picker-all"]').trigger('click')
    const ids = x.emitted('update:modelValue')!.at(-1)![0] as number[]
    expect(ids.sort()).toEqual([1, 3])
  })

  it('"selecionar todos" é no-op desabilitado quando só há desabilitados visíveis', async () => {
    const x = mountPicker({ disabledIds: [1, 2, 3] })
    expect((x.find('[data-testid="singles-picker-all"]').element as HTMLButtonElement).disabled).toBe(true)
  })
})

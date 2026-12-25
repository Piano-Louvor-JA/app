// @vitest-environment jsdom
// F1 — CreateCollectionDialog: nome + marcar singles existentes → emite `submit`.
// Componente burro: NÃO faz I/O; o pai (MediaEditorView) cria e copia.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import CreateCollectionDialog from '../CreateCollectionDialog.vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k) }),
}))

const SINGLES = [
  { id: 1, name: 'Missão' },
  { id: 2, name: 'Amor Sem Fim' },
  { id: 3, name: 'Grande é o Senhor' },
]

let w: VueWrapper | undefined
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)

function mountDlg(props: Record<string, unknown> = {}) {
  w = mount(CreateCollectionDialog, {
    props: { open: true, singles: SINGLES, busy: false, ...props },
    attachTo: document.body,
  })
  return w
}
async function typeName(v: string) {
  const el = q('create-collection-name') as HTMLInputElement
  el.value = v
  el.dispatchEvent(new Event('input'))
  await w!.vm.$nextTick()
}
async function check(id: number) {
  ;(q(`singles-picker-row-${id}`) as HTMLElement).click()
  await w!.vm.$nextTick()
}

afterEach(() => {
  w?.unmount()
  w = undefined
  document.body.replaceChildren()
})

describe('CreateCollectionDialog', () => {
  it('fechado: não renderiza', () => {
    mountDlg({ open: false })
    expect(q('create-collection-dialog')).toBeNull()
  })

  it('aberto: renderiza com role=dialog e o picker de singles', () => {
    mountDlg()
    const d = q('create-collection-dialog')!
    expect(d.getAttribute('role')).toBe('dialog')
    expect(d.getAttribute('aria-modal')).toBe('true')
    expect(q('singles-picker-row-1')).not.toBeNull()
  })

  it('Criar desabilitado sem nome', () => {
    mountDlg()
    expect((q('create-collection-submit') as HTMLButtonElement).disabled).toBe(true)
  })

  it('só nome (sem singles) = coleção vazia: emite submit com ids=[]', async () => {
    const x = mountDlg()
    await typeName('  Hinos de Natal  ')
    ;(q('create-collection-submit') as HTMLButtonElement).click()
    expect(x.emitted('submit')?.[0]).toEqual([{ name: 'Hinos de Natal', singleIds: [] }])
  })

  it('AC1: nome + 3 singles marcados → submit com os 3 ids', async () => {
    const x = mountDlg()
    await typeName('Louvores')
    await check(1)
    await check(2)
    await check(3)
    ;(q('create-collection-submit') as HTMLButtonElement).click()
    const payload = x.emitted('submit')![0]![0] as { name: string; singleIds: number[] }
    expect(payload.name).toBe('Louvores')
    expect([...payload.singleIds].sort()).toEqual([1, 2, 3])
  })

  it('rótulo do submit informa quantos singles serão copiados', async () => {
    mountDlg()
    await typeName('X')
    await check(1)
    await check(2)
    expect(q('create-collection-submit')!.textContent).toContain('"n":2')
  })

  it('Enter no nome envia (form submit)', async () => {
    const x = mountDlg()
    await typeName('Via Enter')
    q('create-collection-form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    expect(x.emitted('submit')).toHaveLength(1)
  })

  it('busy: submit desabilitado e não emite (anti duplo clique)', async () => {
    const x = mountDlg({ busy: true })
    await typeName('X')
    expect((q('create-collection-submit') as HTMLButtonElement).disabled).toBe(true)
    q('create-collection-form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    expect(x.emitted('submit')).toBeUndefined()
  })

  it('Cancelar e backdrop emitem close', async () => {
    const x = mountDlg()
    ;(q('create-collection-cancel') as HTMLButtonElement).click()
    ;(document.querySelector('.create-collection__backdrop') as HTMLElement).click()
    expect(x.emitted('close')).toHaveLength(2)
  })

  it('Esc emite close', async () => {
    const x = mountDlg()
    q('create-collection-dialog')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(x.emitted('close')).toHaveLength(1)
  })

  it('reabrir limpa nome e seleção (sem lixo da vez anterior)', async () => {
    const x = mountDlg()
    await typeName('Antigo')
    await check(1)
    await x.setProps({ open: false })
    await x.setProps({ open: true })
    expect((q('create-collection-name') as HTMLInputElement).value).toBe('')
    expect((q('create-collection-submit') as HTMLButtonElement).disabled).toBe(true)
  })

  it('aviso honesto: informa que singles serão COPIADOS (não movidos)', async () => {
    mountDlg()
    await check(1)
    expect(q('create-collection-copy-note')).not.toBeNull()
  })
})

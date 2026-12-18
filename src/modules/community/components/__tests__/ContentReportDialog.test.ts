// @vitest-environment jsdom
/**
 * F5 RF-1.2 / RF-1.5 — Reportar conteúdo: categoria leve/grave, texto resumido
 * do CoC, motivo (obrigatório em "outro", mín. 10). Erros mapeados; nunca
 * sucesso falso. Cobre coletâneas, músicas e correções.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const m = vi.hoisted(() => ({ reportContent: vi.fn() }))
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${Object.values(p).join(' ')}` : k),
    locale: { value: 'pt-BR' },
  }),
}))
vi.mock('../../services/moderation-api', async (orig) => {
  const real = await orig<typeof import('../../services/moderation-api')>()
  return { ...real, reportContent: m.reportContent }
})

import ContentReportDialog from '../ContentReportDialog.vue'
import { ModerationApiError } from '../../services/moderation-api'

const q = <T extends Element>(sel: string) => document.body.querySelector(sel) as T | null
async function open(props: Record<string, unknown> = {}) {
  const w = mount(ContentReportDialog, {
    props: { open: true, targetType: 'collection', targetId: 9, targetName: 'Coletânea X', ...props },
    attachTo: document.body,
  })
  await flushPromises()
  return w
}
async function pick(w: Awaited<ReturnType<typeof open>>, cat: string) {
  const r = q<HTMLInputElement>(`[data-testid="report-cat-${cat}"]`)!
  r.checked = true
  r.dispatchEvent(new Event('change', { bubbles: true }))
  await w.vm.$nextTick()
}
async function type(w: Awaited<ReturnType<typeof open>>, text: string) {
  const t = q<HTMLTextAreaElement>('[data-testid="report-reason"]')!
  t.value = text
  t.dispatchEvent(new Event('input', { bubbles: true }))
  await w.vm.$nextTick()
}
const submit = () => q<HTMLButtonElement>('[data-testid="report-submit"]')!

beforeEach(() => {
  vi.clearAllMocks()
  document.body.innerHTML = ''
})

describe('estrutura', () => {
  it('fechado não renderiza nada', async () => {
    await open({ open: false })
    expect(q('[data-testid="report-dialog"]')).toBeNull()
  })
  it('é dialog modal com nome do alvo e resumo do CoC', async () => {
    await open()
    const d = q('[data-testid="report-dialog"]')!
    expect(d.getAttribute('role')).toBe('dialog')
    expect(d.getAttribute('aria-modal')).toBe('true')
    expect(d.textContent).toContain('Coletânea X')
    expect(q('[data-testid="report-coc-summary"]')!.textContent).toContain('moderation.report.cocSummary')
  })
  it('5 categorias, agrupadas em leves (spam, outro) e graves (doutrina, improprio, copyright) com rótulo', async () => {
    await open()
    for (const c of ['spam', 'outro', 'doutrina', 'improprio', 'copyright']) expect(q(`[data-testid="report-cat-${c}"]`), c).not.toBeNull()
    expect(q('[data-testid="report-group-light"]')!.textContent).toContain('moderation.report.groupLight')
    expect(q('[data-testid="report-group-grave"]')!.textContent).toContain('moderation.report.groupGrave')
    expect(q('[data-testid="report-group-grave"] [data-testid="report-cat-doutrina"]')).not.toBeNull()
  })
})

describe('validação (RF-1.2)', () => {
  it('sem categoria: desabilitado', async () => {
    await open()
    expect(submit().disabled).toBe(true)
  })
  it('categoria leve "spam" sem motivo: habilita (motivo opcional)', async () => {
    const w = await open()
    await pick(w, 'spam')
    expect(submit().disabled).toBe(false)
  })
  it('"outro" exige motivo de pelo menos 10 caracteres', async () => {
    const w = await open()
    await pick(w, 'outro')
    expect(submit().disabled).toBe(true)
    await type(w, 'curto')
    expect(submit().disabled).toBe(true)
    await type(w, 'motivo com mais de dez')
    expect(submit().disabled).toBe(false)
  })
})

describe('envio', () => {
  it('chama reportContent com alvo, categoria e motivo (trim) e emite done', async () => {
    m.reportContent.mockResolvedValue({ ok: true })
    const w = await open({ targetType: 'edit', targetId: 4 })
    await pick(w, 'doutrina')
    await type(w, '  contradiz a doutrina  ')
    submit().click()
    await flushPromises()
    expect(m.reportContent).toHaveBeenCalledWith({ targetType: 'edit', targetId: 4, category: 'doutrina', reason: 'contradiz a doutrina' })
    expect(w.emitted('done')).toHaveLength(1)
  })
  it('duplicado (já reportou) também fecha com aviso próprio, não erro', async () => {
    m.reportContent.mockResolvedValue({ ok: true, duplicate: true })
    const w = await open()
    await pick(w, 'spam')
    submit().click()
    await flushPromises()
    expect(w.emitted('done')?.[0]).toEqual([{ duplicate: true }])
  })
  it.each([
    [403, 'account-too-new', 'moderation.error.account-too-new'],
    [403, 'own-content', 'moderation.error.own-content'],
    [429, 'rate-limit', 'moderation.error.rate-limit'],
    [404, 'not-found', 'moderation.error.not-found'],
    [0, 'network', 'moderation.error.network'],
  ])('erro %i %s mostra mensagem e NÃO emite done', async (s, c, key) => {
    m.reportContent.mockRejectedValue(new ModerationApiError(s, c))
    const w = await open()
    await pick(w, 'spam')
    submit().click()
    await flushPromises()
    expect(q('[data-testid="report-error"]')!.textContent).toContain(key)
    expect(w.emitted('done')).toBeUndefined()
  })
  it('código desconhecido cai na mensagem genérica (nunca chave crua)', async () => {
    m.reportContent.mockRejectedValue(new ModerationApiError(500, 'http-500'))
    const w = await open()
    await pick(w, 'spam')
    submit().click()
    await flushPromises()
    expect(q('[data-testid="report-error"]')!.textContent).toContain('moderation.error.generic')
  })
  it('reabrir limpa categoria, motivo e erro', async () => {
    m.reportContent.mockRejectedValue(new ModerationApiError(429, 'rate-limit'))
    const w = await open()
    await pick(w, 'spam')
    submit().click()
    await flushPromises()
    await w.setProps({ open: false })
    await w.setProps({ open: true })
    await flushPromises()
    expect(q('[data-testid="report-error"]')).toBeNull()
    expect(submit().disabled).toBe(true)
  })
})

describe('teclado', () => {
  it('Esc fecha', async () => {
    const w = await open()
    q('[data-testid="report-dialog"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(w.emitted('close')).toHaveLength(1)
  })
})

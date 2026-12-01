// @vitest-environment jsdom
// ReportProblemCard — SPEC-B1.2 RF-02: report de problema com diagnóstico anexado
// → POST /v1/tickets-intake; mostra protocolo de retorno.
import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createI18n } from 'vue-i18n'

const bridgeMock = vi.hoisted(() => ({
  diagnostics: {
    run: vi.fn(),
    send: vi.fn(),
    openFolder: vi.fn(),
  },
}))

vi.mock('@shared/services/desktop-bridge', () => ({
  getDesktopBridge: () => bridgeMock,
}))

vi.mock('@shared/services/api-env', () => ({
  defaultApiOrigin: () => 'https://api.test.local',
}))

import ReportProblemCard from '../ReportProblemCard.vue'

const i18n = createI18n({
  legacy: false,
  locale: 'pt',
  messages: {
    pt: {
      tickets: {
        report: {
          title: 'Reportar problema',
          hint: 'Descreva o problema.',
          placeholder: 'O que aconteceu?',
          send: 'Enviar relatório',
          sending: 'Enviando…',
          collecting: 'Coletando diagnóstico…',
          ok: 'Recebido! Protocolo: {protocol}',
          errorShort: 'Descreva o problema (mínimo 3 caracteres).',
          errorSend: 'Falha ao enviar:',
          noDiagnostics: 'Diagnóstico indisponível.',
          requesterName: 'Usuário do app PIANO (desktop)',
        },
      },
    },
  },
})

function mountCard() {
  return mount(ReportProblemCard, { global: { plugins: [i18n] } })
}

const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)

describe('ReportProblemCard (SPEC-B1.2)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    fetchMock.mockReset()
  })

  it('envia descrição + diagnóstico sanitizado e mostra protocolo', async () => {
    bridgeMock.diagnostics.run.mockResolvedValue({
      report: { meta: { versao: '1.17.0' } },
      jsonPath: '/tmp/r.json',
      txtPath: '/tmp/r.txt',
    })
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ protocol: 'ABC-1234' }), { status: 201 }),
    )

    const wrapper = mountCard()
    await wrapper.find('textarea').setValue('App travou ao abrir palco')
    await wrapper.find('button.general-settings__btn--primary').trigger('click')
    await flushPromises()
    await flushPromises()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://api.test.local/v1/tickets-intake')
    const body = JSON.parse(init.body as string) as Record<string, unknown>
    expect(body.consent_lgpd).toBe(true)
    expect(body.subject).toBe('App travou ao abrir palco')
    expect(body.diagnostics).toEqual({ meta: { versao: '1.17.0' } })
    expect(wrapper.text()).toContain('ABC-1234')
    // campo limpo após envio
    expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe('')
  })

  it('falha no run() do diagnóstico ainda envia (marker report_error)', async () => {
    bridgeMock.diagnostics.run.mockRejectedValue(new Error('boom'))
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ protocol: 'DEF-5678' }), { status: 201 }),
    )

    const wrapper = mountCard()
    await wrapper.find('textarea').setValue('Erro grave')
    await wrapper.find('button.general-settings__btn--primary').trigger('click')
    await flushPromises()
    await flushPromises()

    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string) as Record<string, unknown>
    expect(body.diagnostics).toEqual({ report_error: '__diagnostico_indisponivel__' })
    expect(wrapper.text()).toContain('DEF-5678')
  })

  it('descrição curta → botão desabilitado, sem fetch', async () => {
    const wrapper = mountCard()
    await wrapper.find('textarea').setValue('ab')

    const btn = wrapper.find('button.general-settings__btn--primary')
    expect((btn.element as HTMLButtonElement).disabled).toBe(true)
    await btn.trigger('click')
    await flushPromises()

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('HTTP 500 → mensagem de falha com status', async () => {
    fetchMock.mockResolvedValueOnce(new Response('erro', { status: 500 }))

    const wrapper = mountCard()
    await wrapper.find('textarea').setValue('Problema real')
    await wrapper.find('button.general-settings__btn--primary').trigger('click')
    await flushPromises()
    await flushPromises()

    expect(wrapper.text()).toContain('Falha ao enviar:')
    expect(wrapper.text()).toContain('500')
  })
})

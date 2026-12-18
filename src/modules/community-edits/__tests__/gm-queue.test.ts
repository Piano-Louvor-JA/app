import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (k: string, p?: Record<string, unknown>) => (p ? `${k}|${JSON.stringify(p)}` : k), locale: { value: 'pt-BR' } }),
}))

vi.mock('../components/ListenPreview.vue', () => ({ default: { props: ['musicId', 'proposed'], emits: ['stop'], template: '<div data-testid="listen-stub" :data-music="musicId" @click="$emit(\'stop\')" />' } }))
const api = vi.hoisted(() => ({ listQueue: vi.fn(), decideEdit: vi.fn(), getPublicEdit: vi.fn() }))
vi.mock('../services/edits-api', () => api)

import GmQueuePanel from '../components/GmQueuePanel.vue'

const q = (id: number, musicId: number, over: Record<string, unknown> = {}) => ({
  id, musicId, displayName: `Autor ${id}`, authorId: id, status: 'published',
  lyrics: JSON.stringify([{ lyric: 'a', time: 1 }]), timing: null, createdAt: '2026-12-01T00:00:00Z', stale: false, ...over,
})
const detail = (id: number, musicId = 100) => ({
  id, musicId, displayName: 'A', createdAt: '2026-12-01T00:00:00Z', status: 'published', stale: false,
  official: [{ lyric: 'a', time: 1 }], proposed: [{ lyric: 'a2', time: 1.5 }],
})
const mk = (props: Record<string, unknown> = {}) =>
  mount(GmQueuePanel, { props: { token: 'tok', resolveName: (id: number) => `Música ${id}`, ...props }, attachTo: document.body })

beforeEach(() => {
  document.body.innerHTML = ''
  vi.clearAllMocks()
  api.listQueue.mockResolvedValue({ ok: true, edits: [q(1, 100), q(2, 100), q(3, 200)] })
  api.getPublicEdit.mockImplementation(async (id: number) => detail(id, id === 3 ? 200 : 100))
  api.decideEdit.mockResolvedValue({ ok: true })
})

describe('GmQueuePanel (RF-9) — estado DESATIVADO primeiro (B7)', () => {
  it('403 (sem is_gm): painel INVISÍVEL e sem nenhum controle de decisão', async () => {
    api.listQueue.mockResolvedValueOnce({ ok: false, forbidden: true, edits: [] })
    const w = mk()
    await flushPromises()
    expect(w.find('[data-testid="gm-queue"]').exists()).toBe(false)
    expect(w.find('[data-testid="gm-approve"]').exists()).toBe(false)
    expect(w.emitted('visible')?.at(-1)).toEqual([false])
  })

  it('sem token: não consulta a API e fica invisível', async () => {
    const w = mk({ token: null })
    await flushPromises()
    expect(api.listQueue).not.toHaveBeenCalled()
    expect(w.find('[data-testid="gm-queue"]').exists()).toBe(false)
  })

  it('erro de rede (não-403) não revela o painel como GM', async () => {
    api.listQueue.mockResolvedValueOnce({ ok: false, edits: [], error: 'offline' })
    const w = mk()
    await flushPromises()
    expect(w.find('[data-testid="gm-approve"]').exists()).toBe(false)
  })
})

describe('GmQueuePanel — GM', () => {
  it('lista agrupada por música com concorrentes e idade da mais antiga', async () => {
    const w = mk()
    await flushPromises()
    expect(w.emitted('visible')?.at(-1)).toEqual([true])
    expect(w.findAll('[data-testid^="gm-group-"]')).toHaveLength(2)
    expect(w.find('[data-testid="gm-group-100"]').text()).toContain('gm.conflict|{"n":2}')
    expect(w.find('[data-testid="gm-oldest"]').exists()).toBe(true)
  })

  it('fila vazia mostra mensagem', async () => {
    api.listQueue.mockResolvedValueOnce({ ok: true, edits: [] })
    const w = mk()
    await flushPromises()
    expect(w.find('[data-testid="gm-empty"]').exists()).toBe(true)
  })

  it('abrir um edit mostra o diff', async () => {
    const w = mk()
    await flushPromises()
    await w.find('[data-testid="gm-open-1"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="lyric-edit-diff"]').exists()).toBe(true)
  })

  it('Rejeitar com motivo <10 caracteres é bloqueado no cliente (não chama a API)', async () => {
    const w = mk()
    await flushPromises()
    await w.find('[data-testid="gm-open-1"]').trigger('click')
    await flushPromises()
    await w.find('[data-testid="gm-reason"]').setValue('curto')
    expect((w.find('[data-testid="gm-reject"]').element as HTMLButtonElement).disabled).toBe(true)
    await w.find('[data-testid="gm-reject"]').trigger('click')
    expect(api.decideEdit).not.toHaveBeenCalled()
    expect(w.find('[data-testid="gm-reason-hint"]').text()).toContain('gm.reasonMin')
  })

  it('Rejeitar com motivo válido chama decide(rejected) e recarrega a fila', async () => {
    const w = mk()
    await flushPromises()
    await w.find('[data-testid="gm-open-1"]').trigger('click')
    await flushPromises()
    await w.find('[data-testid="gm-reason"]').setValue('letra diverge da fonte oficial')
    await w.find('[data-testid="gm-reject"]').trigger('click')
    await flushPromises()
    expect(api.decideEdit).toHaveBeenCalledWith('tok', 1, { decision: 'rejected', reason: 'letra diverge da fonte oficial' })
    expect(api.listQueue).toHaveBeenCalledTimes(2)
  })

  it('Aprovar exige confirmação; confirmado chama decide(approved)', async () => {
    const w = mk()
    await flushPromises()
    await w.find('[data-testid="gm-open-3"]').trigger('click')
    await flushPromises()
    await w.find('[data-testid="gm-approve"]').trigger('click')
    expect(api.decideEdit).not.toHaveBeenCalled()
    expect(w.find('[data-testid="gm-approve-confirm-text"]').exists()).toBe(true)
    await w.find('[data-testid="gm-approve-confirm"]').trigger('click')
    await flushPromises()
    expect(api.decideEdit).toHaveBeenCalledWith('tok', 3, { decision: 'approved' })
  })

  it('aprovar edit desatualizado (stale) exige confirmação extra com aviso', async () => {
    api.listQueue.mockResolvedValueOnce({ ok: true, edits: [q(5, 300, { stale: true })] })
    api.getPublicEdit.mockResolvedValueOnce({ ...detail(5, 300), stale: true })
    const w = mk()
    await flushPromises()
    await w.find('[data-testid="gm-open-5"]').trigger('click')
    await flushPromises()
    await w.find('[data-testid="gm-approve"]').trigger('click')
    expect(w.find('[data-testid="gm-stale-warn"]').exists()).toBe(true)
  })

  it('falha da API na decisão mostra erro e NÃO finge sucesso', async () => {
    api.decideEdit.mockResolvedValueOnce({ ok: false, status: 403 })
    const w = mk()
    await flushPromises()
    await w.find('[data-testid="gm-open-3"]').trigger('click')
    await flushPromises()
    await w.find('[data-testid="gm-approve"]').trigger('click')
    await w.find('[data-testid="gm-approve-confirm"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="gm-error"]').exists()).toBe(true)
    expect(api.listQueue).toHaveBeenCalledTimes(1)
  })

  it('"Ouvir com a correção" monta o preview em memória e NÃO persiste nem decide', async () => {
    const w = mk()
    await flushPromises()
    await w.find('[data-testid="gm-open-1"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="listen-stub"]').exists()).toBe(false)
    await w.find('[data-testid="gm-listen"]').trigger('click')
    expect(w.find('[data-testid="listen-stub"]').attributes('data-music')).toBe('100')
    expect(window.localStorage.getItem('louvorja.local-edits.v1')).toBeNull()
    expect(api.decideEdit).not.toHaveBeenCalled()
  })

  it('abrir outro edit encerra a audição anterior', async () => {
    const w = mk()
    await flushPromises()
    await w.find('[data-testid="gm-open-1"]').trigger('click')
    await flushPromises()
    await w.find('[data-testid="gm-listen"]').trigger('click')
    await w.find('[data-testid="gm-open-3"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="listen-stub"]').exists()).toBe(false)
  })
})

describe('GmQueuePanel — bordas', () => {
  it('token que aparece depois (login tardio) carrega a fila; sem createdAt não quebra', async () => {
    api.listQueue.mockResolvedValue({ ok: true, edits: [q(9, 900, { createdAt: undefined })] });
    const w = mk({ token: null });
    await flushPromises();
    expect(api.listQueue).not.toHaveBeenCalled();
    await w.setProps({ token: 'tok2' });
    await flushPromises();
    expect(api.listQueue).toHaveBeenCalledWith('tok2');
    expect(w.find('[data-testid="gm-group-900"]').exists()).toBe(true);
  });

  it('sem resolveName usa o rótulo i18n; edit não-stale não mostra aviso extra ao aprovar', async () => {
    const w = mount(GmQueuePanel, { props: { token: 'tok' }, attachTo: document.body });
    await flushPromises();
    expect(w.find('[data-testid="gm-group-100"]').text()).toContain('unknownMusic');
    await w.find('[data-testid="gm-open-3"]').trigger('click');
    await flushPromises();
    await w.find('[data-testid="gm-approve"]').trigger('click');
    expect(w.find('[data-testid="gm-stale-warn"]').exists()).toBe(false);
    await w.find('button.gm__btn:not([data-testid])').trigger('click'); // Cancelar
    expect(w.find('[data-testid="gm-approve-confirm-text"]').exists()).toBe(false);
  });

  it('detalhe indisponível (404) não monta o painel de decisão; listen sem detalhe não faz nada', async () => {
    api.getPublicEdit.mockResolvedValueOnce(null);
    const w = mk();
    await flushPromises();
    await w.find('[data-testid="gm-open-1"]').trigger('click');
    await flushPromises();
    expect(w.find('[data-testid="gm-detail"]').exists()).toBe(false);
  });

  it('duplo clique em decidir não envia duas vezes (busy)', async () => {
    let resolve!: (v: { ok: true }) => void;
    api.decideEdit.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const w = mk();
    await flushPromises();
    await w.find('[data-testid="gm-open-3"]').trigger('click');
    await flushPromises();
    await w.find('[data-testid="gm-approve"]').trigger('click');
    await w.find('[data-testid="gm-approve-confirm"]').trigger('click');
    await w.find('[data-testid="gm-approve-confirm"]').trigger('click');
    expect(api.decideEdit).toHaveBeenCalledTimes(1);
    resolve({ ok: true });
    await flushPromises();
  });

  it('rejeitar sem motivo válido nunca chama a API nem por fora do botão (guarda no método)', async () => {
    const w = mk();
    await flushPromises();
    await w.find('[data-testid="gm-open-1"]').trigger('click');
    await flushPromises();
    (w.vm as unknown as { $: { setupState: { decide: (k: string) => Promise<void> } } }).$.setupState.decide('rejected');
    await flushPromises();
    expect(api.decideEdit).not.toHaveBeenCalled(); // defesa em profundidade: o método também recusa motivo <10 (servidor valida 422 de novo)
  });
});

describe('GmQueuePanel — parar a audição', () => {
  it('stop do preview desmonta o player', async () => {
    const w = mk();
    await flushPromises();
    await w.find('[data-testid="gm-open-1"]').trigger('click');
    await flushPromises();
    await w.find('[data-testid="gm-listen"]').trigger('click');
    await w.find('[data-testid="listen-stub"]').trigger('click');
    expect(w.find('[data-testid="listen-stub"]').exists()).toBe(false);
  });
});

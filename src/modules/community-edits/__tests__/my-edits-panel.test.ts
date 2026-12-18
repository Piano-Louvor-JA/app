/**
 * UI "Minhas Edições" (PLAN §1.2) — componente puro, lista localEdits com
 * status e motivo de rejeição. TDD: componente testado isolado da view.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';

import MyEditsPanel from '../views/MyEditsPanel.vue';

const localStorage = (() => {
  let map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
  };
})();
vi.stubGlobal('localStorage', localStorage);

// lição app tests: mock de vue-i18n SEM locale quebra computed no mount
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: unknown) => (params && typeof params === 'object' ? `${key}|${JSON.stringify(params)}` : (params as string | undefined) ?? key),
    locale: { value: 'pt' },
  }),
}));

beforeEach(() => localStorage.clear());

const names = { 42: 'Somos a igreja', 7: 'Hino Sete' } as Record<number, string>;

describe('MyEditsPanel — reformado (RF-7)', () => {
  const seed = (map: Record<string, unknown>) => localStorage.setItem('louvorja.local-edits.v1', JSON.stringify(map));
  const edit = (id: number, status = 'draft') => ({ musicId: id, lyrics: '[{"lyric":"x"}]', timing: null, status, updatedAtMs: 1 });

  it('mostra o NOME da música (não #id) via resolveName', () => {
    seed({ '42': edit(42) });
    const w = mount(MyEditsPanel, { props: { serverStatuses: [], resolveName: (id: number) => names[id] } });
    expect(w.find('[data-testid="edit-item-42"]').text()).toContain('Somos a igreja');
    expect(w.find('[data-testid="edit-item-42"]').text()).not.toContain('#42');
  });

  it('sem nome resolvido cai em rótulo i18n, nunca #id cru', () => {
    seed({ '9': edit(9) });
    const w = mount(MyEditsPanel, { props: { serverStatuses: [], resolveName: () => undefined } });
    expect(w.find('[data-testid="edit-item-9"]').text()).toContain('media.editor.catalog.mine.unknownMusic');
  });

  it('rótulo de estado é i18n (nunca draft/published cru)', () => {
    seed({ '42': edit(42) });
    const w = mount(MyEditsPanel, { props: { serverStatuses: [], resolveName: (id: number) => names[id] } });
    const t = w.find('[data-testid="edit-item-42"]').text();
    expect(t).toContain('media.editor.catalog.state.draft');
    expect(t).not.toMatch(/\bdraft\b(?!\.)/);
  });

  it('ações: Abrir (sempre), Enviar e Descartar (só rascunho)', async () => {
    seed({ '42': edit(42), '7': edit(7, 'published') });
    const w = mount(MyEditsPanel, { props: { serverStatuses: [], resolveName: (id: number) => names[id] } });
    expect(w.find('[data-testid="edit-open-42"]').exists()).toBe(true);
    expect(w.find('[data-testid="edit-publish-42"]').exists()).toBe(true);
    expect(w.find('[data-testid="edit-discard-42"]').exists()).toBe(true);
    expect(w.find('[data-testid="edit-open-7"]').exists()).toBe(true);
    expect(w.find('[data-testid="edit-publish-7"]').exists()).toBe(false);
    expect(w.find('[data-testid="edit-discard-7"]').exists()).toBe(false);
    await w.find('[data-testid="edit-open-42"]').trigger('click');
    await w.find('[data-testid="edit-discard-42"]').trigger('click');
    expect(w.emitted('open')?.[0]).toEqual([42]);
    expect(w.emitted('discard')?.[0]).toEqual([42]);
  });

  it('mescla local + servidor: edit só no servidor (outro computador) também aparece', () => {
    const w = mount(MyEditsPanel, {
      props: { serverStatuses: [{ musicId: 7, status: 'approved' }], resolveName: (id: number) => names[id] },
    });
    expect(w.find('[data-testid="edit-item-7"]').text()).toContain('media.editor.catalog.state.approved');
  });

  it('desatualizada (stale) mostra aviso', () => {
    seed({ '42': edit(42, 'published') });
    const w = mount(MyEditsPanel, {
      props: { serverStatuses: [{ musicId: 42, status: 'published', stale: true }], resolveName: (id: number) => names[id] },
    });
    expect(w.find('[data-testid="edit-stale-42"]').exists()).toBe(true);
  });
});

describe('MyEditsPanel', () => {
  it('lista vazia → estado vazio', () => {
    const w = mount(MyEditsPanel, { props: { serverStatuses: [] } });
    expect(w.find('[data-testid="edits-empty"]').exists()).toBe(true);
  });

  it('lista edits locais com status draft', async () => {
    localStorage.setItem('louvorja.local-edits.v1', JSON.stringify({
      '42': { musicId: 42, lyrics: '[{"lyric":"x"}]', timing: null, status: 'draft', updatedAtMs: 1 },
    }));
    const w = mount(MyEditsPanel, { props: { serverStatuses: [] } });
    const item = w.find('[data-testid="edit-item-42"]');
    expect(item.exists()).toBe(true);
    expect(item.text()).toContain('state.draft');
  });

  it('status do servidor (approved/rejected+motivo) vence o local quando existe', () => {
    localStorage.setItem('louvorja.local-edits.v1', JSON.stringify({
      '7': { musicId: 7, lyrics: null, timing: '[0,1]', status: 'published', updatedAtMs: 2 },
    }));
    const w = mount(MyEditsPanel, {
      props: { serverStatuses: [{ musicId: 7, status: 'rejected', reason: 'letra diverge da fonte' }] },
    });
    const item = w.find('[data-testid="edit-item-7"]');
    expect(item.text()).toContain('state.rejected');
    expect(item.text()).toContain('letra diverge da fonte');
  });

  it('emite publish ao clicar no botão', async () => {
    localStorage.setItem('louvorja.local-edits.v1', JSON.stringify({
      '42': { musicId: 42, lyrics: '[{"lyric":"x"}]', timing: null, status: 'draft', updatedAtMs: 1 },
    }));
    const w = mount(MyEditsPanel, { props: { serverStatuses: [] } });
    await w.find('[data-testid="edit-publish-42"]').trigger('click');
    expect(w.emitted('publish')?.[0]).toEqual([42]);
  });
});

describe('MyEditsPanel — bordas', () => {
  const seed = (map: Record<string, unknown>) => localStorage.setItem('louvorja.local-edits.v1', JSON.stringify(map));
  it('decidida no servidor sem reason → reason null; status desconhecido usa ícone padrão', () => {
    seed({ '7': { musicId: 7, lyrics: null, timing: null, status: 'published', updatedAtMs: 1 } });
    const w = mount(MyEditsPanel, { props: { serverStatuses: [{ musicId: 7, status: 'approved' }, { musicId: 8, status: 'weird' }] } });
    expect(w.find('[data-testid="edit-item-7"]').text()).toContain('state.approved');
    expect(w.find('[data-testid="edit-item-7"] .my-edits__reason').exists()).toBe(false);
    expect(w.find('[data-testid="edit-item-8"] .ti-edit').exists()).toBe(true);
  });
  it('só-servidor com motivo e stale mostra ambos', () => {
    const w = mount(MyEditsPanel, { props: { serverStatuses: [{ musicId: 9, status: 'rejected', reason: 'sem fonte', stale: true }] } });
    expect(w.find('[data-testid="edit-item-9"]').text()).toContain('sem fonte');
    expect(w.find('[data-testid="edit-stale-9"]').exists()).toBe(true);
  });
  it('sem resolveName usa o rótulo i18n', () => {
    seed({ '3': { musicId: 3, lyrics: '[]', timing: null, status: 'draft', updatedAtMs: 1 } });
    const w = mount(MyEditsPanel, { props: { serverStatuses: [] } });
    expect(w.find('[data-testid="edit-item-3"]').text()).toContain('unknownMusic');
  });
});

/**
 * Hub /community — aba "Correções em avaliação", Minhas Edições reformado e fila GM
 * (SPEC-editor-catalogo RF-7/8/9). Estado DESATIVADO (B7): sem is_gm nada de GM aparece.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter } from 'vue-router';
import { createPinia } from 'pinia';

const mocks = vi.hoisted(() => ({
  listQueue: vi.fn(),
  listPublicEdits: vi.fn(),
  getPublicEdit: vi.fn(),
  decideEdit: vi.fn(),
}));

vi.mock('@modules/media/services/auth-client', () => ({
  getAuthSession: vi.fn(() => ({ token: 'tok', user: { id_user: 7 } })),
  authTokenAsync: vi.fn(async () => 'tok'),
  getAuthReadiness: vi.fn(async () => undefined),
}));
vi.mock('../services/community-catalog', () => ({
  listCommunityCollectionsPage: vi.fn(async () => ({ items: [], total: 0, page: 1, lastPage: 1 })),
}));
vi.mock('../services/ranking', () => ({ registerUse: vi.fn(), reportCollection: vi.fn() }));
vi.mock('../services/seasonal-event', () => ({ getSeasonalEvent: vi.fn(async () => null) }));
vi.mock('../services/weekly-tasks', () => ({ getWeeklyTasks: vi.fn(async () => []) }));
vi.mock('../services/notifications', () => ({ getNotifications: vi.fn(async () => []) }));
vi.mock('@modules/community-edits/services/edits-api', () => mocks);
vi.mock('@modules/community-edits/services/publish-edit', () => ({
  publishEdit: vi.fn(async () => ({ published: true, clientUuid: 'x'.padEnd(64, '0') })),
}));
vi.mock('@modules/albums/services/album-music-search', () => ({
  loadAlbumMusicIndex: vi.fn(async () => [{ musicId: 42, name: 'Somos a igreja', albumNames: 'Hinário' }]),
  filterAlbumMusicIndex: vi.fn(() => []),
}));

import CommunityView from '../views/CommunityView.vue';

const i18n = createI18n({
  legacy: false,
  locale: 'pt-BR',
  missingWarn: false,
  fallbackWarn: false,
  messages: { 'pt-BR': { community: { title: 'Comunidade', subtitle: 's', back: 'b', ranking: 'r', conductLink: 'c', createCollection: 'cc' } } },
});

let router: ReturnType<typeof createRouter>;
const mountView = async () => {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div/>' } }],
  });
  await router.push('/');
  const push = vi.spyOn(router, 'push');
  const w = mount(CommunityView, {
    global: { plugins: [i18n, router, createPinia()], stubs: { PageBackStack: true } },
    attachTo: document.body,
  });
  for (let i = 0; i < 6; i++) await flushPromises();
  return { w, push };
};

const draft = { '42': { musicId: 42, lyrics: '[{"lyric":"x"}]', timing: null, status: 'draft', updatedAtMs: 1 } };

beforeEach(() => {
  document.body.innerHTML = '';
  window.localStorage.clear();
  vi.clearAllMocks();
  mocks.listQueue.mockResolvedValue({ ok: false, forbidden: true, edits: [] });
  mocks.listPublicEdits.mockResolvedValue({ edits: [], nextCursor: null });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }));
});

describe('Minhas Edições no hub', () => {
  it('mostra o nome da música resolvido pelo índice local (não #id)', async () => {
    window.localStorage.setItem('louvorja.local-edits.v1', JSON.stringify(draft));
    const { w } = await mountView();
    expect(w.find('[data-testid="edit-item-42"]').text()).toContain('Somos a igreja');
  });

  it('Abrir leva ao Editor em modo correção (?editOfficial=)', async () => {
    window.localStorage.setItem('louvorja.local-edits.v1', JSON.stringify(draft));
    const { w, push } = await mountView();
    await w.find('[data-testid="edit-open-42"]').trigger('click');
    expect(push).toHaveBeenCalledWith({ path: '/media/editor', query: { editOfficial: '42' } });
  });

  it('Descartar remove o rascunho local depois de confirmar', async () => {
    window.localStorage.setItem('louvorja.local-edits.v1', JSON.stringify(draft));
    const { w } = await mountView();
    await w.find('[data-testid="edit-discard-42"]').trigger('click');
    await flushPromises();
    const confirm = document.querySelector('[data-testid="discard-draft-confirm"]') as HTMLButtonElement | null;
    expect(confirm).not.toBeNull();
    expect(window.localStorage.getItem('louvorja.local-edits.v1')).toContain('"42"'); // ainda não
    confirm!.click();
    await flushPromises();
    expect(JSON.parse(window.localStorage.getItem('louvorja.local-edits.v1') ?? '{}')['42']).toBeUndefined();
  });
});

describe('aba "Correções em avaliação" (RF-8)', () => {
  it('existe para qualquer usuário e carrega a lista pública sem token', async () => {
    const { w } = await mountView();
    expect(w.find('[data-testid="community-tab-edits"]').exists()).toBe(true);
    await w.find('[data-testid="community-tab-edits"]').trigger('click');
    await flushPromises();
    expect(w.find('[data-testid="public-edits-tab"]').exists()).toBe(true);
    expect(mocks.listPublicEdits).toHaveBeenCalled();
  });

  it('só carrega a lista ao abrir a aba (não pesa o hub)', async () => {
    await mountView();
    expect(mocks.listPublicEdits).not.toHaveBeenCalled();
  });

  it('a aba padrão continua sendo as coletâneas', async () => {
    const { w } = await mountView();
    expect(w.find('[data-testid="public-edits-tab"]').exists()).toBe(false);
  });
});

describe('fila do GM no hub (RF-9) — estado desativado primeiro', () => {
  it('sem is_gm (403): nenhuma aba, painel ou botão de decisão', async () => {
    const { w } = await mountView();
    expect(w.find('[data-testid="community-tab-gm"]').exists()).toBe(false);
    expect(w.find('[data-testid="gm-queue"]').exists()).toBe(false);
    expect(w.find('[data-testid="gm-approve"]').exists()).toBe(false);
  });

  it('deslogado: nem consulta a fila', async () => {
    const auth = await import('@modules/media/services/auth-client');
    vi.mocked(auth.getAuthSession).mockReturnValue(null);
    vi.mocked(auth.authTokenAsync).mockResolvedValue(null as never);
    await mountView();
    expect(mocks.listQueue).not.toHaveBeenCalled();
    vi.mocked(auth.getAuthSession).mockReturnValue({ token: 'tok', user: { id_user: 7 } });
    vi.mocked(auth.authTokenAsync).mockResolvedValue('tok');
  });

  it('GM (fila 200): aba de avaliação aparece e abre a fila', async () => {
    mocks.listQueue.mockResolvedValue({ ok: true, edits: [] });
    const { w } = await mountView();
    expect(w.find('[data-testid="community-tab-gm"]').exists()).toBe(true);
    await w.find('[data-testid="community-tab-gm"]').trigger('click');
    await flushPromises();
    expect(w.find('[data-testid="gm-queue"]').exists()).toBe(true);
  });
});

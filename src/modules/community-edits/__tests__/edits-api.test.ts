import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../media/services/custom-catalog', () => ({
  customApiUrl: (p: string) => `https://api.test${p}`,
  customHeaders: () => ({ 'x-tenant': 't' }),
}));

import { decideEdit, getPublicEdit, listPublicEdits, listQueue } from '../services/edits-api';

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;
const fail = (status: number) => ({ ok: false, status, json: async () => ({}) }) as Response;

afterEach(() => vi.unstubAllGlobals());

describe('edits-api', () => {
  it('listPublicEdits: GET sem auth com cursor/limit/musicId', async () => {
    const f = vi.fn().mockResolvedValue(ok({ edits: [], nextCursor: null }));
    vi.stubGlobal('fetch', f);
    await listPublicEdits({ cursor: 'abc', limit: 20, musicId: 7 });
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe('https://api.test/edits/public?cursor=abc&limit=20&musicId=7');
    expect((init as RequestInit).method ?? 'GET').toBe('GET');
    expect(JSON.stringify((init as RequestInit).headers)).not.toMatch(/authorization/i);
  });

  it('getPublicEdit: GET /edits/:id/public', async () => {
    const f = vi.fn().mockResolvedValue(ok({ id: 5 }));
    vi.stubGlobal('fetch', f);
    expect(await getPublicEdit(5)).toEqual({ id: 5 });
    expect(f.mock.calls[0]![0]).toBe('https://api.test/edits/5/public');
  });

  it('listQueue: Bearer; 403 vira { forbidden: true } (não-GM, fail-closed)', async () => {
    const f = vi.fn().mockResolvedValue(fail(403));
    vi.stubGlobal('fetch', f);
    const r = await listQueue('tok');
    expect(r).toEqual({ ok: false, forbidden: true, edits: [] });
    expect((f.mock.calls[0]![1] as RequestInit).headers).toMatchObject({ authorization: 'Bearer tok' });
  });

  it('decideEdit: POST /edits/:id/decide com corpo; erro nunca vira ok', async () => {
    const f = vi.fn().mockResolvedValueOnce(ok({ ok: true })).mockResolvedValueOnce(fail(422));
    vi.stubGlobal('fetch', f);
    expect(await decideEdit('tok', 9, { decision: 'rejected', reason: 'letra diverge da fonte' })).toEqual({ ok: true });
    expect(JSON.parse((f.mock.calls[0]![1] as RequestInit).body as string)).toEqual({ decision: 'rejected', reason: 'letra diverge da fonte' });
    expect(await decideEdit('tok', 9, { decision: 'rejected', reason: 'curto' })).toEqual({ ok: false, status: 422 });
  });

  it('rede caída: devolve erro, não lança', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect(await listPublicEdits({})).toEqual({ edits: [], nextCursor: null, error: 'offline' });
  });
});

describe('edits-api — ramos de erro', () => {
  it('listPublicEdits: HTTP não-ok vira erro explícito', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(fail(500)));
    expect(await listPublicEdits({})).toEqual({ edits: [], nextCursor: null, error: 'api error 500' });
  });
  it('listPublicEdits: erro não-Error vira "network error"', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue('boom'));
    expect(await listPublicEdits({})).toEqual({ edits: [], nextCursor: null, error: 'network error' });
  });
  it('getPublicEdit: 404 → null; rede caída → null', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(fail(404)).mockRejectedValueOnce(new Error('x')));
    expect(await getPublicEdit(1)).toBeNull();
    expect(await getPublicEdit(1)).toBeNull();
  });
  it('listQueue: 200 com array cru, com {edits}, sem edits; 500; rede', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(ok([{ id: 1 }]))
      .mockResolvedValueOnce(ok({ edits: [{ id: 2 }] }))
      .mockResolvedValueOnce(ok({}))
      .mockResolvedValueOnce(fail(500))
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce('x'));
    expect(await listQueue('t')).toEqual({ ok: true, edits: [{ id: 1 }] });
    expect(await listQueue('t')).toEqual({ ok: true, edits: [{ id: 2 }] });
    expect(await listQueue('t')).toEqual({ ok: true, edits: [] });
    expect(await listQueue('t')).toEqual({ ok: false, edits: [], error: 'api error 500' });
    expect(await listQueue('t')).toEqual({ ok: false, edits: [], error: 'offline' });
    expect(await listQueue('t')).toEqual({ ok: false, edits: [], error: 'network error' });
  });
  it('decideEdit: rede caída → erro (Error e não-Error)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce('x'));
    expect(await decideEdit('t', 1, { decision: 'approved' })).toEqual({ ok: false, error: 'offline' });
    expect(await decideEdit('t', 1, { decision: 'approved' })).toEqual({ ok: false, error: 'network error' });
  });
});

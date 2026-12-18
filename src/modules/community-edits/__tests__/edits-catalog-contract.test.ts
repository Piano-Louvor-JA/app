/**
 * Catálogo v1.0 (PLAN §1 R1): baseHash no store, envio com baseHash,
 * regra `stale` do resolver. Complementa local-edits/publish-edit sem alterá-los.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { resolveEditOverride } from '../services/edit-resolver';
import { getLocalEdit, saveLocalEdit } from '../services/local-edits-store';
import { publishEdit } from '../services/publish-edit';

vi.mock('../../media/services/custom-catalog', () => ({
  customApiUrl: (p: string) => `https://api.test/v1/custom${p}`,
  customHeaders: () => ({}),
}));

const ls = (() => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
  };
})();
vi.stubGlobal('localStorage', ls);
const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);
beforeEach(() => {
  ls.clear();
  fetchMock.mockReset();
});

const HASH = 'a'.repeat(64);

describe('local-edits-store baseHash', () => {
  it('persiste baseHash e o preserva em saves seguintes', () => {
    saveLocalEdit(1, { lyrics: '[]', baseHash: HASH });
    saveLocalEdit(1, { status: 'draft' });
    expect(getLocalEdit(1)?.baseHash).toBe(HASH);
  });
  it('edit antigo sem baseHash continua lendo (compat)', () => {
    ls.setItem('louvorja.local-edits.v1', JSON.stringify({ '2': { musicId: 2, lyrics: '[]', timing: null, status: 'draft', updatedAtMs: 1 } }));
    expect(getLocalEdit(2)?.baseHash ?? null).toBeNull();
  });
});

describe('publishEdit envia baseHash', () => {
  it('corpo inclui baseHash quando há; omite quando não há', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 201 }));
    saveLocalEdit(3, { lyrics: '[{"lyric":"x"}]', baseHash: HASH });
    await publishEdit(3, { getToken: () => 't' });
    saveLocalEdit(4, { lyrics: '[{"lyric":"y"}]' });
    await publishEdit(4, { getToken: () => 't' });
    const b3 = JSON.parse(String((fetchMock.mock.calls[0]![1] as RequestInit).body));
    const b4 = JSON.parse(String((fetchMock.mock.calls[1]![1] as RequestInit).body));
    expect(b3.baseHash).toBe(HASH);
    expect('baseHash' in b4).toBe(false);
  });
});

describe('resolver: regra stale (PLAN §1)', () => {
  const official = { id: 9, name: 'O', lyrics: [{ order: 1, lyric: 'a' }, { order: 2, lyric: 'b' }] } as never;
  const applied = (slides: number, stale?: boolean | null) => async () => ({
    lyrics: JSON.stringify(Array.from({ length: slides }, (_, i) => ({ order: i + 1, lyric: `n${i}` }))),
    timing: null,
    stale,
  });

  it('stale:false aplica', async () => {
    const r = await resolveEditOverride(9, official, applied(2, false));
    expect((r as { lyrics: { lyric: string }[] }).lyrics[0]!.lyric).toBe('n0');
  });
  it('stale:true ignora o edit aprovado (mostra oficial)', async () => {
    const r = await resolveEditOverride(9, official, applied(2, true));
    expect(r).toBe(official);
  });
  it('stale:null com mesma contagem aplica; com contagem diferente ignora', async () => {
    expect(await resolveEditOverride(9, official, applied(2, null))).not.toBe(official);
    expect(await resolveEditOverride(9, official, applied(3, null))).toBe(official);
  });
  it('compat: servidor antigo sem campo stale segue a regra da contagem', async () => {
    expect(await resolveEditOverride(9, official, applied(2))).not.toBe(official);
    expect(await resolveEditOverride(9, official, applied(5))).toBe(official);
  });
  it('edit LOCAL do autor continua vencendo mesmo sem checagem', async () => {
    saveLocalEdit(9, { lyrics: JSON.stringify([{ order: 1, lyric: 'meu' }]) });
    const r = await resolveEditOverride(9, official, applied(2, true));
    expect((r as { lyrics: { lyric: string }[] }).lyrics[0]!.lyric).toBe('meu');
  });
});

describe('cobertura de bordas (resolver / publish)', () => {
  it('lyrics do applied corrompido (JSON inválido) cai no ramo sem contagem e aplica só timing', async () => {
    const official = { id: 9, name: 'O', lyrics: [{ order: 1, lyric: 'a' }] } as never;
    const r = await resolveEditOverride(9, official, async () => ({ lyrics: '{nao-json', timing: '[0]', stale: null }));
    expect(r).not.toBeNull();
  });
  it('lyrics do applied não-array é ignorado (oficial intacto na letra)', async () => {
    const official = { id: 9, name: 'O', lyrics: [{ order: 1, lyric: 'a' }] } as never;
    const r = (await resolveEditOverride(9, official, async () => ({ lyrics: '{"x":1}', timing: '[0]', stale: null }))) as { lyrics: { lyric: string }[] };
    expect(r.lyrics[0]!.lyric).toBe('a');
  });
  it('oficial sem letra: applied com estrofes (stale:null) é ignorado', async () => {
    const official = { id: 9, name: 'O' } as never;
    const r = await resolveEditOverride(9, official, async () => ({ lyrics: JSON.stringify([{ order: 1, lyric: 'x' }]), timing: null, stale: null }));
    expect(r).toBe(official);
  });
  it('publishEdit: sem edit local → erro; rede caída (Error e não-Error) mantém rascunho', async () => {
    expect(await publishEdit(404, { getToken: () => 't' })).toEqual({ published: false, error: 'no local edit for this music' });
    saveLocalEdit(5, { lyrics: '[{"lyric":"x"}]' });
    fetchMock.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce('x');
    expect(await publishEdit(5, { getToken: () => 't' })).toEqual({ published: false, error: 'offline' });
    expect(await publishEdit(5, { getToken: () => 't' })).toEqual({ published: false, error: 'network error' });
    expect(getLocalEdit(5)?.status).toBe('draft');
  });
});

describe('resolver — applied vazio/nulo', () => {
  const official = { id: 9, name: 'O', lyrics: [{ order: 1, lyric: 'a' }] } as never;
  it('applied null e applied sem letra/timing → oficial intacto', async () => {
    expect(await resolveEditOverride(9, official, async () => null)).toBe(official);
    expect(await resolveEditOverride(9, official, async () => ({ lyrics: null, timing: null }))).toBe(official);
  });
});

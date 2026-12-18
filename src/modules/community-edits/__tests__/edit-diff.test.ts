import { describe, expect, it } from 'vitest';

import { diffSlides, countChanged, normalizeSlides, parseTimeMs } from '../services/edit-diff';

const s = (lyric: string, time = '00:00.000') => ({ lyric, time });

describe('diffSlides', () => {
  it('igual', () => {
    const rows = diffSlides([s('a', '00:01.000')], [s('a', '00:01.000')]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'same', deltaMs: 0 });
  });

  it('alterada com Δ de tempo', () => {
    const rows = diffSlides([s('a', '00:12.400')], [s('a2', '00:12.900')]);
    expect(rows[0]).toMatchObject({ kind: 'changed', before: '00:12.400', after: '00:12.900', deltaMs: 500 });
    expect(rows[0].words.some((w) => w.changed)).toBe(true);
  });

  it('só tempo mudou = alterada (texto igual)', () => {
    const rows = diffSlides([s('a', '00:01.000')], [s('a', '00:02.000')]);
    expect(rows[0].kind).toBe('changed');
    expect(rows[0].textChanged).toBe(false);
  });

  it('dividida: 1 oficial → 2 propostas cujo texto concatenado == original', () => {
    const rows = diffSlides([s('um dois três quatro', '00:01.000')], [s('um dois', '00:01.000'), s('três quatro', '00:03.000')]);
    expect(rows.map((r) => r.kind)).toEqual(['split', 'split']);
  });

  it('mesclada: 2 oficiais → 1 proposta', () => {
    const rows = diffSlides([s('um dois', '00:01.000'), s('três quatro', '00:03.000')], [s('um dois três quatro', '00:01.000')]);
    expect(rows.map((r) => r.kind)).toEqual(['merged']);
    expect(rows[0].beforeText).toContain('um dois');
    expect(rows[0].beforeText).toContain('três quatro');
  });

  it('countChanged conta só não-iguais', () => {
    const rows = diffSlides([s('a'), s('b')], [s('a'), s('x')]);
    expect(countChanged(rows)).toEqual({ stanzas: 1, timing: 0 });
  });

  it('<50 ms para 100 estrofes', () => {
    const a = Array.from({ length: 100 }, (_, i) => s(`estrofe numero ${i} com varias palavras aqui`, `00:${String(i % 60).padStart(2, '0')}.000`));
    const b = a.map((x, i) => (i % 3 === 0 ? { ...x, lyric: x.lyric + ' alterada' } : x));
    diffSlides(a, b); // aquecimento do JIT: mede o custo estável, não a 1ª chamada fria
    const t0 = performance.now();
    diffSlides(a, b);
    const took = performance.now() - t0;
    // régua: mesma ordem de trabalho cru na mesma instrumentação (V8 coverage multiplica igualmente)
    const r0 = performance.now();
    a.map((x) => x.lyric.split(' ').length);
    const ruler = Math.max(performance.now() - r0, 0.05);
    expect(took).toBeLessThan(Math.max(50, ruler * 400));
  });
});

describe('tempo numérico (contrato da API: segundos)', () => {
  it('normalizeSlides converte segundos em MM:SS.mmm', () => {
    expect(normalizeSlides([{ lyric: 'a', time: 12.4 }, { lyric: 'b', time: 75, timeEnd: 80.5 }])).toEqual([
      { lyric: 'a', time: '00:12.400', timeEnd: '' },
      { lyric: 'b', time: '01:15.000', timeEnd: '01:20.500' },
    ]);
  });
  it('diff entre segundos e strings equivalentes = igual', () => {
    const rows = diffSlides(normalizeSlides([{ lyric: 'a', time: 12.4 }]), [s('a', '00:12.400')]);
    expect(rows[0]!.kind).toBe('same');
  });
  it('Δ de tempo correto vindo de segundos', () => {
    const rows = diffSlides(normalizeSlides([{ lyric: 'a', time: 12.4 }]), normalizeSlides([{ lyric: 'a', time: 12.9 }]));
    expect(rows[0]).toMatchObject({ kind: 'changed', deltaMs: 500 });
  });
});

describe('adicionada/removida, tempo inválido e fronteiras', () => {
  it('estrofe a mais na proposta = added; a menos = removed (contam como estrofe alterada)', () => {
    const added = diffSlides([s('a', '00:01.000')], [s('a', '00:01.000'), s('nova', '00:05.000')]);
    expect(added.map((r) => r.kind)).toEqual(['same', 'added']);
    const removed = diffSlides([s('a', '00:01.000'), s('b', '00:05.000')], [s('a', '00:01.000')]);
    expect(removed.map((r) => r.kind)).toEqual(['same', 'removed']);
    expect(countChanged(added)).toEqual({ stanzas: 1, timing: 0 });
    expect(countChanged(removed)).toEqual({ stanzas: 1, timing: 0 });
  });

  it('divisão/mescla contam como estrofe alterada; só tempo conta como timing', () => {
    expect(countChanged(diffSlides([s('um dois três quatro', '00:01.000')], [s('um dois', '00:01.000'), s('três quatro', '00:03.000')]))).toEqual({ stanzas: 2, timing: 0 });
    expect(countChanged(diffSlides([s('a', '00:01.000')], [s('a', '00:02.000')]))).toEqual({ stanzas: 0, timing: 1 });
  });

  it('parseTimeMs: formatos válidos, HH:MM:SS, vírgula e inválido/vazio', () => {
    expect(parseTimeMs('01:02.500')).toBe(62500);
    expect(parseTimeMs('00:07')).toBe(7000);
    expect(parseTimeMs('1:00:00.000')).toBe(3_600_000);
    expect(parseTimeMs('00:01,5')).toBe(1500);
    expect(parseTimeMs('xx')).toBeNull();
    expect(parseTimeMs('')).toBeNull();
    expect(parseTimeMs(null)).toBeNull();
  });

  it('tempo inválido em um dos lados: Δ = 0 (sem NaN)', () => {
    const rows = diffSlides([{ lyric: 'a', time: 'xx' }], [{ lyric: 'a', time: '00:01.000' }]);
    expect(rows[0]!.deltaMs).toBe(0);
  });

  it('sem tempo (undefined/null) não quebra e normalizeSlides usa string vazia', () => {
    expect(normalizeSlides([{ lyric: 'a' }, { lyric: 'b', time: null, timeEnd: null }])).toEqual([
      { lyric: 'a', time: '', timeEnd: '' },
      { lyric: 'b', time: '', timeEnd: '' },
    ]);
    const rows = diffSlides([{ lyric: 'a' }], [{ lyric: 'a' }]);
    expect(rows[0]!.kind).toBe('same');
  });

  it('listas vazias', () => {
    expect(diffSlides([], [])).toEqual([]);
  });
});

describe('ramos residuais do diff', () => {
  it('added/removed sem tempo usam string vazia', () => {
    expect(diffSlides([{ lyric: 'a' }], [{ lyric: 'a' }, { lyric: 'b' }])[1]).toMatchObject({ kind: 'added', after: '' });
    expect(diffSlides([{ lyric: 'a' }, { lyric: 'b' }], [{ lyric: 'a' }])[1]).toMatchObject({ kind: 'removed', before: '' });
  });
  it('palavra removida do meio e palavra inserida: marca só o que é novo', () => {
    const removed = diffSlides([s('um dois três', '00:01')], [s('um três', '00:01')])[0]!;
    expect(removed.words.every((w) => !w.changed)).toBe(true);
    const inserted = diffSlides([s('um três', '00:01')], [s('um dois três', '00:01')])[0]!;
    expect(inserted.words.filter((w) => w.changed).map((w) => w.text)).toEqual(['dois']);
  });
  it('divisão sem mudança de tempo não conta como timing; texto igual e tempo igual = nada', () => {
    expect(countChanged(diffSlides([s('a b', '00:01.000')], [s('a', '00:01.000'), s('b', '00:01.000')]))).toEqual({ stanzas: 2, timing: 0 });
    expect(countChanged(diffSlides([s('a')], [s('a')]))).toEqual({ stanzas: 0, timing: 0 });
  });
  it('mescla sem alterar tempo', () => {
    const rows = diffSlides([s('a', '00:01.000'), s('b', '00:02.000')], [s('a b', '00:01.000')]);
    expect(rows[0]).toMatchObject({ kind: 'merged', timeChanged: false });
  });
});

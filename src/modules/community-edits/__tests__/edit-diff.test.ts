import { describe, expect, it } from 'vitest';

import { diffSlides, countChanged } from '../services/edit-diff';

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
    const t0 = performance.now();
    diffSlides(a, b);
    expect(performance.now() - t0).toBeLessThan(50);
  });
});

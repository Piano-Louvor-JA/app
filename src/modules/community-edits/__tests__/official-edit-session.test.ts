import { describe, expect, it } from 'vitest';

import {
  toApiSlides,
  canSubmit,
  isDirty,
  mergeWithNext,
  splitStanza,
  type SessionStanza,
} from '../services/official-edit-session';

const st = (lyric: string, time: string, timeEnd = ''): SessionStanza => ({ lyric, time, timeEnd });

describe('canSubmit (RF-3)', () => {
  it('válido: ≥1 estrofe, lyric não vazio, time crescente', () => {
    expect(canSubmit([st('a', '00:01.000'), st('b', '00:05.000')])).toEqual({ ok: true });
  });
  it('vazio → bloqueia', () => {
    expect(canSubmit([])).toMatchObject({ ok: false, reason: 'empty' });
  });
  it('estrofe sem letra → bloqueia e informa índice', () => {
    expect(canSubmit([st('a', '00:01'), st('  ', '00:05')])).toMatchObject({ ok: false, reason: 'blank-lyric', index: 1 });
  });
  it('time não crescente → bloqueia', () => {
    expect(canSubmit([st('a', '00:05'), st('b', '00:05')])).toMatchObject({ ok: false, reason: 'time-order', index: 1 });
    expect(canSubmit([st('a', '00:05'), st('b', '00:02')])).toMatchObject({ ok: false, reason: 'time-order', index: 1 });
  });
  it('time inválido → bloqueia', () => {
    expect(canSubmit([st('a', 'xx')])).toMatchObject({ ok: false, reason: 'time-invalid', index: 0 });
  });
});

describe('splitStanza / mergeWithNext (RF-3)', () => {
  it('divide no offset: texto concatenado preservado, 2º herda time entre o início e o próximo', () => {
    const out = splitStanza([st('um dois três quatro', '00:10.000'), st('fim', '00:20.000')], 0, 7);
    expect(out.map((s) => s.lyric)).toEqual(['um dois', 'três quatro', 'fim']);
    expect(out[0]!.time).toBe('00:10.000');
    expect(out[1]!.time > '00:10.000' && out[1]!.time < '00:20.000').toBe(true);
  });
  it('divisão em offset 0 ou no fim não faz nada', () => {
    const base = [st('abc', '00:01.000')];
    expect(splitStanza(base, 0, 0)).toEqual(base);
    expect(splitStanza(base, 0, 3)).toEqual(base);
  });
  it('mescla com a próxima: mantém o time da 1ª e junta o texto', () => {
    const out = mergeWithNext([st('um dois', '00:01.000'), st('três', '00:03.000'), st('x', '00:09.000')], 0);
    expect(out.map((s) => s.lyric)).toEqual(['um dois\ntrês', 'x']);
    expect(out[0]!.time).toBe('00:01.000');
  });
  it('mesclar a última não faz nada', () => {
    const base = [st('a', '00:01'), st('b', '00:02')];
    expect(mergeWithNext(base, 1)).toEqual(base);
  });
});

describe('isDirty', () => {
  it('compara texto e tempo', () => {
    const a = [st('a', '00:01.000')];
    expect(isDirty(a, [st('a', '00:01.000')])).toBe(false);
    expect(isDirty(a, [st('a', '00:02.000')])).toBe(true);
    expect(isDirty(a, [st('b', '00:01.000')])).toBe(true);
    expect(isDirty(a, [...a, st('c', '00:09')])).toBe(true);
  });
});

describe('toApiSlides — payload que a API valida (time crescente; timeEnd > time ou ausente)', () => {
  it('omite timeEnd vazio; mantém só chaves do contrato', () => {
    expect(toApiSlides([st('a', '00:01.000'), st('b', '00:05.000', '00:08.000')])).toEqual([
      { order: 1, lyric: 'a', time: '00:01.000' },
      { order: 2, lyric: 'b', time: '00:05.000', timeEnd: '00:08.000' },
    ]);
  });
  it('timeEnd <= time é descartado (API rejeitaria o envio inteiro)', () => {
    expect(toApiSlides([st('a', '00:05.000', '00:05.000'), st('b', '00:09.000', '00:02.000')])).toEqual([
      { order: 1, lyric: 'a', time: '00:05.000' },
      { order: 2, lyric: 'b', time: '00:09.000' },
    ]);
  });
});

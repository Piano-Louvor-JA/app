import { describe, expect, it } from 'vitest';

import { baseHash } from '../services/base-hash';

// Vetor congelado no PLAN §1 (R1) — idêntico ao da API (edits-validate.test.ts).
const VECTOR_AB = '74e4c61495838f5ddd021c6893ebe874d19458f55c091e75ee4acb96359c75a3';

describe('baseHash (R1)', () => {
  it('vetor fixo ["a","b"] bate com a constante do contrato', async () => {
    expect(await baseHash([{ lyric: 'a' }, { lyric: 'b' }])).toBe(VECTOR_AB);
  });

  it('normaliza NFC e faz trim', async () => {
    const nfd = 'a\u0301'; // á decomposto
    const nfc = '\u00e1';
    expect(await baseHash([{ lyric: ` ${nfd} ` }])).toBe(await baseHash([{ lyric: nfc }]));
  });

  it('ignora timing (só texto + contagem)', async () => {
    expect(await baseHash([{ lyric: 'a', time: '00:01' }, { lyric: 'b', time: '00:02' }])).toBe(VECTOR_AB);
  });

  it('contagem entra no hash', async () => {
    expect(await baseHash([{ lyric: 'a' }])).not.toBe(await baseHash([{ lyric: 'a' }, { lyric: '' }]));
  });
});

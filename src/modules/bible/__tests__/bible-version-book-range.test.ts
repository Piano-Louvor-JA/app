import { describe, expect, it } from 'vitest'

import { versionIdForBook } from '../services/bible-catalog'

describe('versionIdForBook (SPEC-v2 §4.1/4.3)', () => {
  it('livros das versões v2 (faixa 2000 + (v-200)*100) resolvem a versão nova', () => {
    expect(versionIdForBook(2000)).toBe(200) // WPB Gn
    expect(versionIdForBook(2065)).toBe(200) // WPB Ap
    expect(versionIdForBook(2100)).toBe(201) // KJV Gn
    expect(versionIdForBook(2165)).toBe(201) // KJV Ap
    expect(versionIdForBook(2700)).toBe(207) // Segond Gn
    expect(versionIdForBook(3365)).toBe(213) // Dutch Ap
  })

  it('ids fora das faixas v2 pertencem à versão v1 do idioma (null = não é v2)', () => {
    expect(versionIdForBook(132)).toBeNull() // pt v1
    expect(versionIdForBook(200)).toBeNull() // en v1
    expect(versionIdForBook(992)).toBeNull() // hi v1
    expect(versionIdForBook(1)).toBeNull()
    expect(versionIdForBook(3400)).toBeNull() // acima da última faixa
  })
})

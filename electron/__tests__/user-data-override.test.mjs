import { describe, it, expect } from 'vitest'
import { resolveUserDataOverride } from '../user-data-path.mjs'


/**
 * Lane 1c (AC4): testes de integração precisam de userData isolado para nunca
 * tocar /var/lib/LouvorJA-PIANO. Override só vale fora do perfil release.
 */
describe('resolveUserDataOverride', () => {
  it('sem env → null', () => {
    expect(resolveUserDataOverride({}, 'homologation')).toBeNull()
  })
  it('caminho absoluto em perfil não-release → usado', () => {
    expect(resolveUserDataOverride({ LOUVORJA_USER_DATA_DIR: '/tmp/ud-x' }, 'homologation')).toBe('/tmp/ud-x')
    expect(resolveUserDataOverride({ LOUVORJA_USER_DATA_DIR: '/tmp/ud-x' }, 'test')).toBe('/tmp/ud-x')
  })
  it('perfil release IGNORA o override (usuário final nunca é redirecionado)', () => {
    expect(resolveUserDataOverride({ LOUVORJA_USER_DATA_DIR: '/tmp/ud-x' }, 'release')).toBeNull()
  })
  it('caminho relativo ou vazio é rejeitado', () => {
    expect(resolveUserDataOverride({ LOUVORJA_USER_DATA_DIR: 'rel/dir' }, 'test')).toBeNull()
    expect(resolveUserDataOverride({ LOUVORJA_USER_DATA_DIR: '  ' }, 'test')).toBeNull()
  })
})

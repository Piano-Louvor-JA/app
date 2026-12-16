import { describe, expect, it, vi } from 'vitest'

vi.mock('@shared/services/workspace-api', () => ({
  resolveMediaUrl: (path: string) => `local://media/${path}`,
}))

import {
  findLiturgyLogo,
  isUserLiturgyLogo,
  LITURGY_LOGOS,
  liturgyLogoUrl,
  normalizeLiturgyLogoId,
  searchLiturgyLogos,
  userLiturgyLogoId,
} from '../liturgy-logos'

describe('logos dos departamentos (liturgia)', () => {
  it('lista com ids únicos e arquivos em modulos/liturgia/logos', () => {
    const ids = LITURGY_LOGOS.map((logo) => logo.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toContain('escola-sabatina')
    for (const logo of LITURGY_LOGOS) {
      expect(normalizeLiturgyLogoId(logo.id)).toBe(logo.id)
      expect(logo.fileName).toBe(`logo-${logo.id}.png`)
    }
    expect(liturgyLogoUrl('escola-sabatina')).toBe('local://media/modulos/liturgia/logos/logo-escola-sabatina.png')
  })

  it('id inválido não vira caminho de arquivo', () => {
    expect(normalizeLiturgyLogoId('../segredo')).toBe('')
    expect(normalizeLiturgyLogoId('Escola Sabatina')).toBe('')
    expect(normalizeLiturgyLogoId(42)).toBe('')
    expect(liturgyLogoUrl('../x')).toBeNull()
    expect(liturgyLogoUrl('')).toBeNull()
    expect(liturgyLogoUrl(undefined)).toBeNull()
    // Id futuro (logo novo na VPS) continua válido.
    expect(normalizeLiturgyLogoId('ministerio-novo')).toBe('ministerio-novo')
    expect(findLiturgyLogo('ministerio-novo')).toBeNull()
    expect(findLiturgyLogo(null)).toBeNull()
    expect(findLiturgyLogo('adra')?.title).toBe('ADRA')
  })

  it('busca sem acento, todos os termos', () => {
    expect(searchLiturgyLogos('')).toBe(LITURGY_LOGOS)
    expect(searchLiturgyLogos('escola sabatina').map((logo) => logo.id)).toEqual(['escola-sabatina'])
    expect(searchLiturgyLogos('MUSICA').map((logo) => logo.id)).toEqual(['ministerio-da-musica'])
    expect(searchLiturgyLogos('xyz inexistente')).toEqual([])
  })

  it('logo do usuário: usuario/<arquivo> em modulos/liturgia/logos/usuario', () => {
    const id = userLiturgyLogoId('Minha-Igreja.png')
    expect(id).toBe('usuario/Minha-Igreja.png')
    expect(isUserLiturgyLogo(id)).toBe(true)
    expect(isUserLiturgyLogo('adra')).toBe(false)
    expect(isUserLiturgyLogo(null)).toBe(false)
    expect(liturgyLogoUrl(id)).toBe('local://media/modulos/liturgia/logos/usuario/Minha-Igreja.png')
    expect(findLiturgyLogo(id)).toEqual({ id, title: 'Minha Igreja', fileName: 'Minha-Igreja.png' })
    expect(userLiturgyLogoId('../x.png')).toBe('')
    expect(normalizeLiturgyLogoId('usuario/a b.png')).toBe('')
    expect(normalizeLiturgyLogoId('usuario/logo.svg')).toBe('')
    expect(normalizeLiturgyLogoId('usuario/../../x.png')).toBe('')
  })
})

import { describe, expect, it } from 'vitest'
import { LITURGIA_LOGOS, findLiturgiaLogo, liturgiaLogoLocalSrc, liturgiaLogoRemoteSrc } from '../liturgy-logos-manifest'

describe('liturgy-logos-manifest (SPEC v1.2.0 D3)', () => {
  it('é constante não vazia, ids únicos, só png/jpg/jpeg/webp, remotePath sob modulos/liturgia/logos/', () => {
    expect(LITURGIA_LOGOS.length).toBeGreaterThan(0)
    expect(new Set(LITURGIA_LOGOS.map((l) => l.id)).size).toBe(LITURGIA_LOGOS.length)
    for (const l of LITURGIA_LOGOS) {
      expect(l.fileName).toMatch(/^[a-z0-9-]+\.(png|jpe?g|webp)$/)
      expect(l.remotePath).toBe(`modulos/liturgia/logos/${l.fileName}`)
    }
  })

  it('findLiturgiaLogo resolve por id; desconhecido/vazio = undefined', () => {
    const first = LITURGIA_LOGOS[0]!
    expect(findLiturgiaLogo(first.id)).toBe(first)
    expect(findLiturgiaLogo('nao-existe')).toBeUndefined()
    expect(findLiturgiaLogo(undefined)).toBeUndefined()
    expect(findLiturgiaLogo('')).toBeUndefined()
  })

  it('src local usa local://media/modulos/liturgia/logos; remoto usa /file da API (web D9)', () => {
    const l = LITURGIA_LOGOS[0]!
    expect(liturgiaLogoLocalSrc(l)).toBe(`local://media/modulos/liturgia/logos/${l.fileName}`)
    expect(liturgiaLogoRemoteSrc(l)).toMatch(new RegExp(`^https?://.+/modulos/liturgia/logos/${l.fileName}$`))
  })

  it('L7: nenhum arquivo de imagem no repo sob o módulo (nada embutido)', async () => {
    const { readdirSync } = await import('node:fs')
    const dir = `${process.cwd()}/src/modules/liturgy`
    const walk = (d: string): string[] =>
      readdirSync(d, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`],
      )
    expect(walk(dir).filter((f) => /\.(png|jpe?g|webp|gif|svg|ico)$/i.test(f))).toEqual([])
  })
})

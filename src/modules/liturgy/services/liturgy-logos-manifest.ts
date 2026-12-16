import { resolveMediaUrl } from '@shared/services/workspace-api'

export type LiturgiaLogo = {
  id: string
  title: string
  fileName: string
  remotePath: string
}

/**
 * Path local e remoto: Media/modulos/liturgia/logos/<arquivo> (mesma estrutura da API).
 * Só o MANIFESTO vive no app (SPEC v1.2.0 D3); as imagens são baixadas sob demanda
 * e NUNCA entram no instalador (L7). Logo novo = release do app + upload do arquivo.
 */
const BASE = 'modulos/liturgia/logos'

const logo = (id: string, title: string, ext = 'png'): LiturgiaLogo => ({
  id,
  title,
  fileName: `${id}.${ext}`,
  remotePath: `${BASE}/${id}.${ext}`,
})

export const LITURGIA_LOGOS: LiturgiaLogo[] = [
  logo('escola-sabatina', 'Escola Sabatina'),
  logo('culto-divino', 'Culto Divino'),
  logo('ministerio-jovem', 'Ministério Jovem'),
  logo('ministerio-crianca', 'Ministério da Criança'),
  logo('ministerio-musica', 'Ministério de Música'),
  logo('ministerio-mulher', 'Ministério da Mulher'),
  logo('desbravadores', 'Desbravadores'),
  logo('aventureiros', 'Aventureiros'),
]

export function findLiturgiaLogo(id: string | undefined | null): LiturgiaLogo | undefined {
  if (!id) return undefined
  return LITURGIA_LOGOS.find((l) => l.id === id)
}

/** Desktop: arquivo já baixado, via protocolo do módulo de mídia (D7). */
export function liturgiaLogoLocalSrc(logo: LiturgiaLogo): string {
  return `local://media/${logo.remotePath}`
}

/** Web/PWA (D9): direto da API de arquivos (mesma base do `resolveMediaUrl`), sem cópia local. */
export function liturgiaLogoRemoteSrc(logo: LiturgiaLogo): string {
  return resolveMediaUrl(logo.remotePath)
}

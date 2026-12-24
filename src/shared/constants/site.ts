/** Site institucional PIANO (SSG em Hostinger). */
export const PIANO_SITE_ORIGIN = 'https://pianolouvorja.com.br'

/** JSON estático com a URL do pacote de mídias (pré-renderizado no build do site). */
export const MEDIA_PACK_API_URL = `${PIANO_SITE_ORIGIN}/api/media-pack`

/** Página pública com o botão de download das mídias (Drive / R2). */
export const MEDIA_PACK_PAGE_URL = `${PIANO_SITE_ORIGIN}/midias`

/**
 * Botão “Baixar do site e importar” no desktop.
 * Desligado enquanto o pacote estiver só no Drive (cota). Ligar de novo
 * quando `/api/media-pack` apontar para URL direta (ex.: Cloudflare R2).
 */
export const MEDIA_PACK_SITE_DOWNLOAD_ENABLED = false

/**
 * URL do Código de Conduta publicado no site, DIRECIONADA pelo idioma da
 * interface (UX Rafael 13/12 — o CDC não pode ser fixo: cada usuário lê o
 * código de conduta no idioma falado). O site usa i18n `prefix_except_default`
 * com os MESMOS 15 códigos do app: pt-BR sem prefixo, demais `/{locale}/conduta`.
 */
export function buildCocUrl(locale: string): string {
  const prefix = locale && locale !== 'pt-BR' ? `/${locale}` : ''
  return `${PIANO_SITE_ORIGIN}${prefix}/conduta`
}

/**
 * Guia oficial do Editor de Letras no site (SPEC-editor-tour-guia D7): slug ASCII único
 * em todos os locales; mesmo prefixo i18n do `buildCocUrl` (pt-BR sem prefixo).
 */
export function buildEditorGuideUrl(locale: string): string {
  const prefix = locale && locale !== 'pt-BR' ? `/${locale}` : ''
  return `${PIANO_SITE_ORIGIN}${prefix}/docs/lyrics-editor`
}

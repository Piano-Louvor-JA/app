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
 * Guia oficial do Editor de Letras no site (SPEC-editor-tour-guia D7): slug ASCII único
 * em todos os locales; mesmo prefixo i18n do `buildCocUrl` (pt-BR sem prefixo).
 */
export function buildEditorGuideUrl(locale: string): string {
  const prefix = locale && locale !== 'pt-BR' ? `/${locale}` : ''
  return `${PIANO_SITE_ORIGIN}${prefix}/docs/lyrics-editor`
}

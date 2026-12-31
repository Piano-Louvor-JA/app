// SPEC v1.1.0 D14/RF-24 — carrega SÓ o md do idioma ativo (chunk dinâmico, sem eager) e resolve as imagens
// embutidas. Sem fallback silencioso: idioma sem arquivo = erro tratado pelo chamador.
const MD = import.meta.glob<string>('./content/*.md', { query: '?raw', import: 'default' })
const IMG = import.meta.glob<string>('./assets/*.png', { query: '?url', import: 'default', eager: true })

export interface LoadedGuide {
  md: string
  /** editor-fundo.png -> URL resolvida pelo bundler (data:/arquivo local; nunca rede). */
  assets: Record<string, string>
}

const assets = (): Record<string, string> =>
  Object.fromEntries(Object.entries(IMG).map(([p, url]) => [p.slice(p.lastIndexOf('/') + 1), url]))

export function hasGuide(locale: string): boolean {
  return `./content/${locale}.md` in MD
}

export async function loadGuide(locale: string): Promise<LoadedGuide> {
  const loader = MD[`./content/${locale}.md`]
  if (!loader) throw new Error(`guia do editor indisponível no idioma "${locale}"`)
  return { md: await loader(), assets: assets() }
}

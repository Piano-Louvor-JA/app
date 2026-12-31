// SPEC editor-tour-guia v1.1.0 D13 — renderizador do guia.
// ponytail: cobre só o subconjunto de markdown do guia (h1/h2, p, ul/ol, tabela pipe, citação, hr,
// **, `, [t](https://), <img> do guia). Teto = md de guia; upgrade = lib de markdown se o conteúdo crescer
// (o teste de subconjunto falha antes). Todo texto é escapado ANTES de formatar; saída passa por DOMPurify.
import DOMPurify from 'dompurify'

export interface GuideToc {
  id: string
  text: string
}
export interface RenderedGuide {
  title: string
  toc: GuideToc[]
  html: string
}
export interface RenderOptions {
  /** nome do arquivo (editor-fundo.png) -> URL resolvida pelo bundler. */
  assets: Record<string, string>
}

const ALLOWED_TAGS = [
  'h1', 'h2', 'h3', 'p', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'blockquote', 'hr', 'strong', 'em', 'code', 'a', 'img', 'br',
]
const ALLOWED_ATTR = ['id', 'class', 'href', 'src', 'alt', 'width', 'height', 'loading', 'dir', 'rel']

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Inline: escapa tudo e só então reconhece `código`, **negrito**, *itálico* e [txt](https://…|#âncora). */
function inline(raw: string): string {
  let s = esc(raw)
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>')
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, text: string, href: string) => {
    const url = href.replace(/&amp;/g, '&')
    if (url.startsWith('https://')) return `<a href="${esc(url)}" rel="noopener noreferrer">${text}</a>`
    if (url.startsWith('#')) return `<a href="${esc(url)}">${text}</a>`
    return text
  })
  return s
}

function image(line: string, assets: Record<string, string>): string {
  const src = /\ssrc="([^"]*)"/.exec(line)?.[1] ?? ''
  const file = /^\/img\/docs-editor\/([a-z0-9-]+\.png)$/.exec(src)?.[1]
  const url = file ? assets[file] : undefined
  if (!url) return '' // fora da lista de assets embutidos: descartada
  const alt = /\salt="([^"]*)"/.exec(line)?.[1] ?? ''
  const w = /\swidth="(\d{1,5})"/.exec(line)?.[1]
  const h = /\sheight="(\d{1,5})"/.exec(line)?.[1]
  return `<img src="${esc(url)}" alt="${esc(alt)}"${w ? ` width="${w}"` : ''}${h ? ` height="${h}"` : ''} loading="lazy">`
}

const cells = (row: string): string[] =>
  row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())

export function renderGuide(md: string, opts: RenderOptions): RenderedGuide {
  // nota técnica do site: produção corta o bloco (com o separador); dev corta só os marcadores
  const devNote = import.meta.env.DEV
    ? /<!-- piano-dev-note-(?:start|end) -->/g
    : /<!-- piano-dev-note-start -->[\s\S]*?<!-- piano-dev-note-end -->/g
  let src = md.replace(/^<!--[\s\S]*?-->\n/, '').replace(devNote, '')
  let title = ''
  const fm = /^---\n([\s\S]*?)\n---\n?/.exec(src)
  if (fm) {
    title = /^title:\s*(.+)$/m.exec(fm[1]!)?.[1]?.trim() ?? ''
    src = src.slice(fm[0].length)
  }
  const lines = src.split('\n')
  const out: string[] = []
  const toc: GuideToc[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]!
    const s = line.trim()
    if (!s) {
      i++
    } else if (s === '---') {
      out.push('<hr>')
      i++
    } else if (s.startsWith('<img ')) {
      out.push(image(s, opts.assets))
      i++
    } else if (/^# /.test(s)) {
      if (!title) title = s.slice(2).trim()
      out.push(`<h1>${inline(s.slice(2))}</h1>`)
      i++
    } else if (/^## /.test(s)) {
      const id = `sec-${toc.length + 1}`
      const text = s.slice(3).trim()
      toc.push({ id, text })
      out.push(`<h2 id="${id}">${inline(text)}</h2>`)
      i++
    } else if (s.startsWith('>')) {
      const body: string[] = []
      while (i < lines.length && lines[i]!.trim().startsWith('>')) body.push(lines[i++]!.trim().replace(/^>\s?/, ''))
      out.push(`<blockquote><p>${inline(body.join(' '))}</p></blockquote>`)
    } else if (s.startsWith('|')) {
      const rows: string[] = []
      while (i < lines.length && lines[i]!.trim().startsWith('|')) rows.push(lines[i++]!)
      const [head, , ...body] = rows
      const th = cells(head!).map((c) => `<th>${inline(c)}</th>`).join('')
      const trs = body.map((r) => `<tr>${cells(r).map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')
      out.push(`<table><thead><tr>${th}</tr></thead><tbody>${trs}</tbody></table>`)
    } else if (/^[-*] /.test(s) || /^\d+\. /.test(s)) {
      const ordered = /^\d+\. /.test(s)
      const items: string[] = []
      const re = ordered ? /^\d+\.\s+/ : /^[-*]\s+/
      while (i < lines.length && re.test(lines[i]!.trim())) items.push(`<li>${inline(lines[i++]!.trim().replace(re, ''))}</li>`)
      out.push(`<${ordered ? 'ol' : 'ul'}>${items.join('')}</${ordered ? 'ol' : 'ul'}>`)
    } else {
      const para: string[] = []
      while (
        i < lines.length &&
        lines[i]!.trim() &&
        !/^(#{1,3} |>|\||[-*] |\d+\. |<img |---$)/.test(lines[i]!.trim())
      )
        para.push(lines[i++]!.trim())
      out.push(`<p>${inline(para.join(' '))}</p>`)
    }
  }
  // defesa em profundidade: allowlist explícita, sem URIs fora de https/âncora/asset
  const html = DOMPurify.sanitize(out.join(''), {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
  })
  return { title, toc, html }
}

// @vitest-environment jsdom
// SPEC v1.1.0 D13/RF-26: renderizador próprio, subconjunto fechado de markdown, saída sanitizada.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderGuide } from '../renderGuide'

const ASSETS = { 'editor-fundo.png': '/assets/editor-fundo.png' }
const r = (md: string) => renderGuide(md, { assets: ASSETS })

describe('renderGuide — subconjunto', () => {
  it('extrai título do frontmatter e ignora o resto', () => {
    const out = r('---\ntitle: Meu Guia\nnav_order: 7\n---\n\n# Meu Guia\n')
    expect(out.title).toBe('Meu Guia')
    expect(out.html).not.toContain('nav_order')
  })

  it('h2 vira seção com âncora sec-<n> por posição e entra no índice', () => {
    const out = r('---\ntitle: T\n---\n# T\n\n## Um\n\ntexto\n\n## 字 dois\n\nx\n')
    expect(out.toc).toEqual([
      { id: 'sec-1', text: 'Um' },
      { id: 'sec-2', text: '字 dois' },
    ])
    expect(out.html).toContain('<h2 id="sec-1">Um</h2>')
    expect(out.html).toContain('<h2 id="sec-2">字 dois</h2>')
  })

  it('listas ordenada e não ordenada, negrito, código, citação, hr', () => {
    const out = r('1. um **b**\n2. dois `c`\n\n- a\n- b\n\n> nota\n\n---\n')
    expect(out.html).toContain('<ol><li>um <strong>b</strong></li><li>dois <code>c</code></li></ol>')
    expect(out.html).toContain('<ul><li>a</li><li>b</li></ul>')
    expect(out.html).toContain('<blockquote><p>nota</p></blockquote>')
    expect(out.html).toContain('<hr>')
  })

  it('tabela pipe com cabeçalho', () => {
    const out = r('| A | B |\n| - | - |\n| `x` | y |\n')
    expect(out.html).toContain('<table>')
    expect(out.html).toContain('<th>A</th><th>B</th>')
    expect(out.html).toContain('<td><code>x</code></td><td>y</td>')
  })

  it('imagem do guia resolve para o asset embutido; width/height/alt/lazy preservados', () => {
    const out = r('<img src="/img/docs-editor/editor-fundo.png" alt="Fundo" width="1280" height="800" loading="lazy">')
    expect(out.html).toContain('src="/assets/editor-fundo.png"')
    expect(out.html).toContain('alt="Fundo"')
    expect(out.html).toContain('width="1280"')
    expect(out.html).toContain('height="800"')
    expect(out.html).toContain('loading="lazy"')
  })

  it('imagem fora da lista de assets é descartada', () => {
    const out = r('<img src="https://evil.example/x.png" alt="x">')
    expect(out.html).not.toContain('img')
    expect(out.html).not.toContain('evil')
    expect(r('<img src="/img/docs-editor/outra.png" alt="x">').html).not.toContain('<img')
  })

  it('link só https ou âncora; rel=noopener noreferrer', () => {
    const out = r('[ok](https://pianolouvorja.com.br/x) [ruim](javascript:alert(1)) [ancora](#sec-1)')
    expect(out.html).toContain('href="https://pianolouvorja.com.br/x"')
    expect(out.html).toContain('rel="noopener noreferrer"')
    expect(out.html).toContain('href="#sec-1"')
    expect(out.html).not.toMatch(/javascript:/i)
  })
})

describe('renderGuide — XSS (RF-26)', () => {
  const cases: Array<[string, string]> = [
    ['script', '<script>alert(1)</script>'],
    ['img onerror', '<img src=x onerror="alert(1)">'],
    ['img onerror com asset válido', '<img src="/img/docs-editor/editor-fundo.png" alt="a" onerror="alert(1)">'],
    ['javascript: link', '[x](javascript:alert(1))'],
    ['iframe', '<iframe src="https://evil.example"></iframe>'],
    ['svg onload', '<svg onload=alert(1)>'],
    ['html em item de lista', '- <b onclick="x()">negrito</b>'],
    ['html em tabela', '| a |\n| - |\n| <img src=x onerror=alert(1)> |'],
    ['atributo no título', '## <img src=x onerror=alert(1)>'],
    ['entidade', '&lt;script&gt;alert(1)&lt;/script&gt;'],
  ]
  it.each(cases)('%s não vira HTML executável', (_n, md) => {
    // oráculo = DOM real: texto escapado (&lt;svg onload=…) é inerte; o que não pode existir é ELEMENTO/ATRIBUTO perigoso.
    const box = document.createElement('div')
    box.innerHTML = r(md).html
    expect(box.querySelector('script, iframe, svg, object, embed, style, link, form')).toBeNull()
    for (const el of box.querySelectorAll('*')) {
      for (const a of el.getAttributeNames()) expect(a, `${el.tagName} ${a}`).not.toMatch(/^on/i)
      const url = el.getAttribute('href') ?? el.getAttribute('src') ?? ''
      expect(url).not.toMatch(/^\s*javascript:/i)
      if (el.tagName === 'IMG') expect(url).toMatch(/^\/assets\//) // só asset embutido
    }
  })

  it('HTML não permitido é escapado como texto (visível, inofensivo)', () => {
    expect(r('<b>oi</b>').html).toContain('&lt;b&gt;oi&lt;/b&gt;')
  })
})

describe('guia embutido usa só o subconjunto D13 (RF-26)', () => {
  const dir = resolve(import.meta.dirname, '../content')
  const files = readdirSync(dir).filter((f) => f.endsWith('.md'))
  it('tem os 15 arquivos', () => expect(files).toHaveLength(15))
  it.each(files)('%s: nenhuma construção fora do subconjunto (arquivo:linha)', (f) => {
    const body = readFileSync(resolve(dir, f), 'utf8')
      .replace(/^<!--.*-->\n/, '')
      .replace(/^---\n[\s\S]*?\n---\n/, '')
    const bad: string[] = []
    body.split('\n').forEach((line, i) => {
      const s = line.trim()
      if (!s) return
      if (s.startsWith('<img ')) {
        if (!/^<img src="\/img\/docs-editor\/[a-z-]+\.png" alt="[^"]+" width="\d+" height="\d+" loading="lazy">$/.test(s))
          bad.push(`${f}:${i + 1} img fora do formato: ${s.slice(0, 60)}`)
      } else if (/<\/?[a-z]/i.test(s)) bad.push(`${f}:${i + 1} HTML cru: ${s.slice(0, 60)}`)
      if (/^#{3,}\s/.test(s)) bad.push(`${f}:${i + 1} título nível 3+`)
      if (s.startsWith('```')) bad.push(`${f}:${i + 1} bloco de código`)
      if (/^(\s{2,})[-*]|^\s{2,}\d+\./.test(line)) bad.push(`${f}:${i + 1} lista aninhada`)
    })
    expect(bad).toEqual([])
  })

  it('todos os 15 renderizam: título, toc >= 5 seções, 8 imagens, 0 <script', () => {
    const assets: Record<string, string> = {}
    for (const a of readdirSync(resolve(dir, '../assets'))) assets[a] = `/a/${a}`
    for (const f of files) {
      const out = renderGuide(readFileSync(resolve(dir, f), 'utf8'), { assets })
      expect(out.title, f).toBeTruthy()
      expect(out.toc.length, f).toBeGreaterThanOrEqual(5)
      expect((out.html.match(/<img /g) ?? []).length, f).toBe(8)
      expect(out.html, f).not.toMatch(/<script/i)
    }
  })
})

describe('nota técnica nos 15 .md reais', () => {
  const dir = resolve(import.meta.dirname, '../content')
  const files = readdirSync(dir).filter((f) => f.endsWith('.md'))
  const render = (f: string) => r(readFileSync(resolve(dir, f), 'utf8')).html
  afterEach(() => vi.unstubAllEnvs())

  it('são 15', () => expect(files).toHaveLength(15))

  it.each(files)('%s produção: sem nota, sem separador solto, sem marcador', (f) => {
    vi.stubEnv('DEV', false)
    const html = render(f)
    expect(html).not.toContain('3afa58f1')
    expect(html).not.toContain('piano-dev-note')
    expect(html).not.toContain('<hr>')
    expect(html).toContain('</table>')
  })

  it.each(files)('%s dev: mantém a nota e não mostra o marcador', (f) => {
    vi.stubEnv('DEV', true)
    const html = render(f)
    expect(html).toContain('3afa58f1')
    expect(html).toContain('<hr>')
    expect(html).not.toContain('piano-dev-note')
  })
})

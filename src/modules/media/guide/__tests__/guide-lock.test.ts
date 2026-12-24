// SPEC editor-tour-guia v1.1.0 RF-30/RF-22/RF-24: o guia embutido é snapshot do site, fixado por lock (sha256).
// Edição manual, cópia incompleta ou arquivo extra = falha.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const GUIDE = resolve(import.meta.dirname, '..')
const LOCALES = ['ar', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'ko', 'nl', 'pl', 'pt-BR', 'ru', 'tr', 'uk', 'zh']
const HEADER = /^<!-- GERADO[^\n]*-->\n/
const sha = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex')
/** Hash do conteúdo do SITE: o md embutido = cabeçalho GERADO + arquivo do site, byte a byte. */
const shaMd = (f: string) =>
  createHash('sha256').update(readFileSync(f, 'utf8').replace(HEADER, '')).digest('hex')
const lock = JSON.parse(readFileSync(resolve(GUIDE, 'guide.lock.json'), 'utf8')) as {
  siteRepo: string
  siteSha: string
  files: Record<string, string>
}

describe('guide.lock.json', () => {
  it('aponta repo e SHA do site', () => {
    expect(lock.siteRepo).toBe('Piano-Louvor-JA/site')
    expect(lock.siteSha).toMatch(/^[0-9a-f]{40}$/)
  })

  it('cobre os 15 idiomas', () => {
    const got = Object.keys(lock.files).filter((k) => !k.startsWith('assets/')).sort()
    expect(got).toEqual([...LOCALES].sort())
  })

  it.each(LOCALES)('%s: md existe e o hash bate com o lock', (l) => {
    const f = resolve(GUIDE, 'content', `${l}.md`)
    expect(existsSync(f), `falta ${l}.md`).toBe(true)
    expect(shaMd(f), `${l}.md divergiu do lock (edição manual?)`).toBe(lock.files[l])
  })

  it('assets: hash bate, sem arquivo extra nem faltando', () => {
    const dir = resolve(GUIDE, 'assets')
    const onDisk = readdirSync(dir).filter((f) => f.endsWith('.png')).sort()
    const inLock = Object.keys(lock.files).filter((k) => k.startsWith('assets/')).map((k) => k.slice(7)).sort()
    expect(onDisk).toEqual(inLock)
    for (const f of onDisk) expect(sha(resolve(dir, f)), f).toBe(lock.files[`assets/${f}`])
  })

  it('orçamento de imagens (RF-22): <= 8 arquivos, <= 1,25 MB, cada <= 200 KB', () => {
    const dir = resolve(GUIDE, 'assets')
    const sizes = readdirSync(dir).filter((f) => f.endsWith('.png')).map((f) => statSync(resolve(dir, f)).size)
    expect(sizes.length).toBeLessThanOrEqual(8)
    expect(sizes.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(1.25 * 1024 * 1024)
    for (const s of sizes) expect(s).toBeLessThanOrEqual(200 * 1024)
  })

  it('todo md embutido tem cabeçalho de arquivo gerado', () => {
    for (const l of LOCALES) expect(readFileSync(resolve(GUIDE, 'content', `${l}.md`), 'utf8')).toMatch(/^<!-- GERADO/)
  })
})

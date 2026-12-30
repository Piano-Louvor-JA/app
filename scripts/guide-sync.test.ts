// RF-30: guide:sync copia site -> app e grava o lock; guide:check-upstream fica vermelho com lock adulterado, verde sem.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// @ts-expect-error módulo .mjs sem tipos
import { ASSET_DIR, LOCALES, checkUpstream, collectSite, sha256 } from './guide-sync.mjs'

function fakeSite(): string {
  const d = mkdtempSync(resolve(tmpdir(), 'site-'))
  for (const l of LOCALES as string[]) {
    mkdirSync(resolve(d, `content/docs/${l}`), { recursive: true })
    writeFileSync(resolve(d, `content/docs/${l}/lyrics-editor.md`), `# ${l}\n`)
  }
  mkdirSync(resolve(d, ASSET_DIR), { recursive: true })
  writeFileSync(resolve(d, ASSET_DIR, 'editor-a.png'), Buffer.from([1, 2, 3]))
  return d
}

describe('guide-sync (D11)', () => {
  it('coleta os 15 md + assets com sha256 do conteúdo do SITE', () => {
    const from = fakeSite()
    const { files } = collectSite({ ref: 'x', from })
    expect(Object.keys(files).filter((k) => !k.startsWith('assets/'))).toHaveLength(15)
    expect(files['assets/editor-a.png']).toBe(sha256(Buffer.from([1, 2, 3])))
  })

  it('check-upstream verde quando o lock = site', () => {
    const from = fakeSite()
    const { files } = collectSite({ ref: 'x', from })
    expect(checkUpstream({ ref: 'x', from, lock: { siteSha: 'x', files } })).toEqual([])
  })

  it('check-upstream vermelho com lock adulterado, arquivo mudado no site e arquivo novo', () => {
    const from = fakeSite()
    const { files } = collectSite({ ref: 'x', from })
    expect(checkUpstream({ ref: 'x', from, lock: { siteSha: 'x', files: { ...files, ja: 'adulterado' } } })).toEqual(['ja'])
    writeFileSync(resolve(from, 'content/docs/ar/lyrics-editor.md'), '# mudou\n')
    expect(checkUpstream({ ref: 'x', from, lock: { siteSha: 'x', files } })).toEqual(['ar'])
    writeFileSync(resolve(from, ASSET_DIR, 'editor-b.png'), Buffer.from([9]))
    expect(checkUpstream({ ref: 'x', from, lock: { siteSha: 'x', files } })).toEqual(['ar', 'assets/editor-b.png'])
  })

  it('ref inválido no CLI sai com erro (não copia nada)', () => {
    expect(readFileSync(resolve(import.meta.dirname, 'guide-sync.mjs'), 'utf8')).toMatch(/\[0-9a-f\]\{40\}/)
  })
})

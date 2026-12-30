#!/usr/bin/env node
// SPEC editor-tour-guia v1.1.0 D11/D12/RF-30 — fonte única do guia = site (Piano-Louvor-JA/site).
//   node scripts/guide-sync.mjs --ref <sha> [--from <dir-local-do-site>]   copia site -> app + grava o lock
//   node scripts/guide-sync.mjs --check [--ref <ref>]                      compara o lock com o site (guide:check-upstream)
// Sem dependência nova; busca via `gh api` (raw) ou diretório local. Direção única: site -> app.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SITE_REPO = 'Piano-Louvor-JA/site'
export const LOCALES = ['ar', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'ko', 'nl', 'pl', 'pt-BR', 'ru', 'tr', 'uk', 'zh']
export const ASSET_DIR = 'public/img/docs-editor'
export const HEADER = (sha) =>
  `<!-- GERADO por scripts/guide-sync.mjs a partir de ${SITE_REPO}@${sha.slice(0, 8)} — NÃO EDITAR (edição manual = teste falha) -->\n`
const HEADER_RE = /^<!-- GERADO[^\n]*-->\n/

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const GUIDE = resolve(ROOT, 'src/modules/media/guide')

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')

/** Lê arquivo do site: de um checkout local (--from) ou do GitHub no SHA/ref pedido. */
export function readSiteFile(path, { ref, from }) {
  if (from) return readFileSync(resolve(from, path))
  // base64 via JSON: robusto p/ binário (o modo raw do gh falha em PNG com "short source buffer")
  const b64 = execFileSync('gh', ['api', `repos/${SITE_REPO}/contents/${path}?ref=${ref}`, '--jq', '.content'], {
    encoding: 'utf8',
    maxBuffer: 50 * 1024 * 1024,
  })
  return Buffer.from(b64.replace(/\s/g, ''), 'base64')
}

function listSiteAssets({ ref, from }) {
  if (from) return readdirSync(resolve(from, ASSET_DIR)).filter((f) => f.endsWith('.png')).sort()
  const out = execFileSync('gh', ['api', `repos/${SITE_REPO}/contents/${ASSET_DIR}?ref=${ref}`, '--jq', '.[].name'], {
    encoding: 'utf8',
  })
  return out.split('\n').filter((f) => f.endsWith('.png')).sort()
}

/** Reúne os 15 md + PNG do site e devolve { files: {chave: sha256 do conteúdo do SITE}, blobs }. */
export function collectSite(opts) {
  const files = {}
  const blobs = {}
  for (const l of LOCALES) {
    const buf = readSiteFile(`content/docs/${l}/lyrics-editor.md`, opts)
    files[l] = sha256(buf)
    blobs[`content/${l}.md`] = buf
  }
  for (const f of listSiteAssets(opts)) {
    const buf = readSiteFile(`${ASSET_DIR}/${f}`, opts)
    files[`assets/${f}`] = sha256(buf)
    blobs[`assets/${f}`] = buf
  }
  return { files, blobs }
}

export function sync({ ref, from }) {
  const { files, blobs } = collectSite({ ref, from })
  rmSync(resolve(GUIDE, 'content'), { recursive: true, force: true })
  rmSync(resolve(GUIDE, 'assets'), { recursive: true, force: true })
  mkdirSync(resolve(GUIDE, 'content'), { recursive: true })
  mkdirSync(resolve(GUIDE, 'assets'), { recursive: true })
  for (const [rel, buf] of Object.entries(blobs)) {
    const dest = resolve(GUIDE, rel)
    writeFileSync(dest, rel.startsWith('content/') ? HEADER(ref) + buf.toString('utf8') : buf)
  }
  writeFileSync(
    resolve(GUIDE, 'guide.lock.json'),
    JSON.stringify({ siteRepo: SITE_REPO, siteSha: ref, files }, null, 2) + '\n',
  )
  return files
}

/** Compara o lock com o site; devolve a lista de divergências (vazia = ok). */
export function checkUpstream({ ref, from, lock }) {
  const { files } = collectSite({ ref: ref ?? lock.siteSha, from })
  const diffs = []
  for (const k of new Set([...Object.keys(files), ...Object.keys(lock.files)])) {
    if (files[k] !== lock.files[k]) diffs.push(k)
  }
  return diffs.sort()
}

export function readLock() {
  const f = resolve(GUIDE, 'guide.lock.json')
  if (!existsSync(f)) throw new Error('guide.lock.json ausente — rode guide:sync')
  return JSON.parse(readFileSync(f, 'utf8'))
}

export { HEADER_RE }

function arg(name) {
  const i = process.argv.indexOf(name)
  return i >= 0 ? process.argv[i + 1] : undefined
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const from = arg('--from')
  if (process.argv.includes('--check')) {
    const lock = readLock()
    const diffs = checkUpstream({ ref: arg('--ref'), from, lock })
    if (diffs.length) {
      console.error(`guide:check-upstream — divergência com ${SITE_REPO}@${arg('--ref') ?? lock.siteSha}:\n  ` + diffs.join('\n  '))
      process.exit(1)
    }
    console.log(`guide:check-upstream ok (${Object.keys(lock.files).length} arquivos, ${lock.siteSha.slice(0, 8)})`)
  } else {
    const ref = arg('--ref')
    if (!ref || !/^[0-9a-f]{40}$/.test(ref)) {
      console.error('uso: guide-sync.mjs --ref <sha de 40 hex> [--from <checkout local do site>]')
      process.exit(2)
    }
    const files = sync({ ref, from })
    console.log(`guide:sync ok — ${Object.keys(files).length} arquivos @ ${ref.slice(0, 8)}`)
  }
}

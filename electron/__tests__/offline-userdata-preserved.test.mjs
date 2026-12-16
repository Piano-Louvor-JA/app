import { describe, it, expect, afterEach } from 'vitest'
import { join, relative } from 'node:path'
import { mkdtemp, mkdir, writeFile, rm, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { startRendererServer } from '../renderer-server.mjs'

/**
 * Lane 1b — abertura offline com instalação existente.
 * Dados do usuário (catálogo, mídia, configuração) vivem em userData;
 * subir o renderer loopback offline NÃO pode tocá-los.
 */

const silent = { error() {}, log() {} }
let roots = []
let servers = []

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'offline-udata-'))
  roots.push(root)
  const dist = join(root, 'dist')
  const userData = join(root, 'userData')
  await mkdir(join(dist, 'assets'), { recursive: true })
  await writeFile(join(dist, 'index.html'), '<div id="app"></div>')
  await writeFile(join(dist, 'assets/app.js'), 'ok')
  await mkdir(join(userData, 'catalog'), { recursive: true })
  await mkdir(join(userData, 'media'), { recursive: true })
  await writeFile(join(userData, 'catalog', 'music_1.json'), '{"id":1}')
  await writeFile(join(userData, 'media', 'cover.png'), 'PNGDATA')
  await writeFile(join(userData, 'config.json'), '{"lang":"pt-BR"}')
  return { dist, userData }
}

async function snapshot(dir) {
  const out = {}
  // Dirent (withFileTypes) evita o par stat→readFile no mesmo path —
  // CodeQL js/file-system-race (high): TOCTOU check-then-use.
  for (const e of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue
    const full = join(e.parentPath ?? e.path, e.name)
    out[relative(dir, full)] = await readFile(full, 'utf8')
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)))
}

afterEach(async () => {
  for (const s of servers) await new Promise(r => s.close(() => r()))
  servers = []
  for (const r of roots) await rm(r, { recursive: true, force: true })
  roots = []
})

describe('offline com instalação existente', () => {
  it('sobe offline (sem rede externa) e serve a UI do dist', async () => {
    const { dist } = await setup()
    const h = await startRendererServer(dist, silent)
    servers.push(h.server)
    const res = await fetch(h.url + '/')
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('id="app"')
  })

  it('não altera catálogo, mídia nem configuração do userData', async () => {
    const { dist, userData } = await setup()
    const before = await snapshot(userData)
    const h = await startRendererServer(dist, silent)
    servers.push(h.server)
    await fetch(h.url + '/')
    await fetch(h.url + '/inexistente')
    const after = await snapshot(userData)
    expect(after).toEqual(before)
    expect(Object.keys(after)).toEqual(
      ['catalog/music_1.json', 'config.json', 'media/cover.png'],
    )
  })
})

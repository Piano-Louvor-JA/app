import { describe, it, expect, afterEach } from 'vitest'
import net from 'node:net'
import { join } from 'node:path'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { startRendererServer } from '../renderer-server.mjs'

/**
 * Lane 1c — P0 Windows. Origem Chromium = esquema+host+porta.
 * Porta 43000 ocupada NÃO pode mudar a origem (senão IndexedDB/localStorage
 * do catálogo e preferências ficam invisíveis). Mantém http://localhost:<preferida>
 * servindo in-process (sem bind TCP) — hostname segue `localhost` p/ Firebase.
 */
const silent = { error() {}, log() {} }
let cleanup = []
afterEach(async () => {
  for (const fn of cleanup.reverse()) await fn()
  cleanup = []
})

async function makeDist() {
  const d = await mkdtemp(join(tmpdir(), 'origin-cont-'))
  await mkdir(join(d, 'assets'))
  await writeFile(join(d, 'index.html'), '<div id="app"></div>')
  await writeFile(join(d, 'assets/app.js'), 'console.log(1)')
  cleanup.push(() => rm(d, { recursive: true, force: true }))
  return d
}

async function occupy() {
  const blocker = net.createServer()
  await new Promise((res, rej) => {
    blocker.once('error', rej)
    // MESMO host que a produção (listen('localhost')) — em runners onde localhost
    // resolve ::1, ocupar 127.0.0.1 não colide e o fallback in-process nunca dispara.
    blocker.listen(0, 'localhost', res)
  })
  cleanup.push(() => new Promise((r) => blocker.close(() => r())))
  return blocker.address().port
}

async function withPort(port, fn) {
  const prev = process.env.LOUVORJA_RENDERER_PORT
  process.env.LOUVORJA_RENDERER_PORT = String(port)
  try {
    return await fn()
  } finally {
    if (prev === undefined) delete process.env.LOUVORJA_RENDERER_PORT
    else process.env.LOUVORJA_RENDERER_PORT = prev
  }
}

describe('renderer-server — continuidade de origem (lane 1c)', () => {
  it('porta preferida ocupada mantém a MESMA origem http://localhost:<preferida>', async () => {
    const dist = await makeDist()
    const busy = await occupy()
    const h = await withPort(busy, () => startRendererServer(dist, silent))
    cleanup.push(() => new Promise((r) => h.server.close(() => r())))
    expect(h.url).toBe(`http://localhost:${busy}`)
    expect(h.inProcess).toBe(true)
  })

  it('handler in-process serve index, asset, SPA fallback e bloqueia traversal', async () => {
    const dist = await makeDist()
    const busy = await occupy()
    const h = await withPort(busy, () => startRendererServer(dist, silent))
    cleanup.push(() => new Promise((r) => h.server.close(() => r())))
    const idx = await h.handle(new Request(`${h.url}/?lang=pt-BR`))
    expect(idx.status).toBe(200)
    expect(await idx.text()).toContain('id="app"')
    const js = await h.handle(new Request(`${h.url}/assets/app.js`))
    expect(js.headers.get('content-type')).toContain('text/javascript')
    const spa = await h.handle(new Request(`${h.url}/rota/sem/arquivo`))
    expect(await spa.text()).toContain('id="app"')
    const trav = await h.handle(new Request(`${h.url}/%2e%2e/%2e%2e/etc/passwd`))
    expect(await trav.text()).not.toContain('root:')
  })

  it('porta livre continua usando TCP (sem in-process)', async () => {
    const dist = await makeDist()
    const h = await withPort(0, () => startRendererServer(dist, silent))
    cleanup.push(() => new Promise((r) => h.server.close(() => r())))
    expect(h.inProcess).toBeFalsy()
    expect((await fetch(h.url + '/')).status).toBe(200)
  })
})

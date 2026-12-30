import { describe, it, expect, afterEach, vi } from 'vitest'
import net from 'node:net'
import { join } from 'node:path'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import http from 'node:http'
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

// G16: o blocker usa endereço EXPLÍCITO (nunca hostname) — independe da ordem
// de resolução de `localhost` do SO. Sem skip silencioso: se a família não
// existir no ambiente, o teste FALHA com mensagem explícita.
async function occupy(host = '127.0.0.1', port = 0) {
  const blocker = net.createServer()
  await new Promise((res, rej) => {
    blocker.once('error', rej)
    blocker.listen(port, host, res)
  }).catch((err) => {
    throw new Error(`ambiente não valida G16 (bind ${host}:${port}): ${err.message}`)
  })
  cleanup.push(() => new Promise((r) => blocker.close(() => r())))
  return blocker.address().port
}

/** Porta livre em AMBAS as famílias (probe fechado antes do uso). */
async function freeDualPort() {
  for (let i = 0; i < 20; i++) {
    const a = net.createServer()
    const port = await new Promise((res, rej) => {
      a.once('error', rej)
      a.listen(0, '127.0.0.1', () => res(a.address().port))
    })
    const b = net.createServer()
    const okB = await new Promise((res) => {
      b.once('error', () => res(false))
      b.listen(port, '::1', () => res(true))
    })
    await new Promise((r) => a.close(() => r()))
    if (okB) await new Promise((r) => b.close(() => r()))
    if (okB) return port
  }
  throw new Error('sem porta livre dual-family')
}

/** Prova que NINGUÉM escuta em host:port (bind TCP efetivamente fechado). */
async function expectNoListener(host, port) {
  const err = await new Promise((res) => {
    const c = net.connect({ host, port })
    c.once('connect', () => { c.destroy(); res(null) })
    c.once('error', (e) => res(e))
  })
  expect(err?.code).toBe('ECONNREFUSED')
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

describe('renderer-server — continuidade de origem (lane 1c / G16)', () => {
  for (const family of [
    ['IPv4', '127.0.0.1'],
    ['IPv6', '::1'],
  ]) {
    const [label, host] = family
    const other = host === '::1' ? '127.0.0.1' : '::1'

    it(`porta preferida ocupada só em ${label} (${host}) mantém a MESMA origem http://localhost:<porta> in-process`, async () => {
      const dist = await makeDist()
      const busy = await occupy(host)
      const h = await withPort(busy, () => startRendererServer(dist, silent))
      cleanup.push(() => new Promise((r) => h.server.close(() => r())))
      expect(h.url).toBe(`http://localhost:${busy}`)
      expect(h.inProcess).toBe(true)
    })

    it(`ocupada só em ${label}: nenhum bind parcial remanescente na família oposta (${other})`, async () => {
      const dist = await makeDist()
      const busy = await occupy(host)
      const h = await withPort(busy, () => startRendererServer(dist, silent))
      cleanup.push(() => new Promise((r) => h.server.close(() => r())))
      expect(h.inProcess).toBe(true)
      // invariante G15: sem bind TCP — a família livre NÃO pode ter listener
      await expectNoListener(other, busy)
    })
  }

  it('handler in-process serve index, asset, SPA fallback e bloqueia traversal', async () => {
    const dist = await makeDist()
    const busy = await occupy('::1')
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

  it('ambas as famílias livres: escuta TCP em 127.0.0.1 E ::1, URL localhost, close fecha ambos', async () => {
    const dist = await makeDist()
    const port = await freeDualPort()
    const h = await withPort(port, () => startRendererServer(dist, silent))
    expect(h.inProcess).toBeFalsy()
    expect(h.handle).toBeUndefined()
    expect(h.url).toBe(`http://localhost:${port}`)
    expect(h.server.address().port).toBe(port)
    expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(200)
    expect((await fetch(`http://[::1]:${port}/`)).status).toBe(200)
    await new Promise((r) => h.server.close(() => r()))
    await expectNoListener('127.0.0.1', port)
    await expectNoListener('::1', port)
  })

  it('::1 indisponível (EAFNOSUPPORT/EADDRNOTAVAIL): sobe só IPv4 sem falhar', async () => {
    for (const code of ['EAFNOSUPPORT', 'EADDRNOTAVAIL']) {
      const dist = await makeDist()
      const port = await freeDualPort()
      const real = http.Server.prototype.listen
      const spy = vi.spyOn(http.Server.prototype, 'listen').mockImplementation(function (...args) {
        if (args[1] === '::1') {
          queueMicrotask(() => this.emit('error', Object.assign(new Error('sim'), { code })))
          return this
        }
        return real.apply(this, args)
      })
      try {
        const h = await withPort(port, () => startRendererServer(dist, silent))
        expect(h.inProcess).toBeFalsy()
        expect(h.url).toBe(`http://localhost:${port}`)
        expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(200)
        await new Promise((r) => h.server.close(() => r()))
        await expectNoListener('127.0.0.1', port)
      } finally {
        spy.mockRestore()
      }
    }
  })

  it('erro de bind IPv4 que não é EADDRINUSE rejeita (semântica atual)', async () => {
    const dist = await makeDist()
    const real = http.Server.prototype.listen
    const spy = vi.spyOn(http.Server.prototype, 'listen').mockImplementation(function (...args) {
      queueMicrotask(() => this.emit('error', Object.assign(new Error('perm'), { code: 'EACCES' })))
      return this
    })
    try {
      await expect(withPort(43999, () => startRendererServer(dist, silent))).rejects.toThrow('perm')
    } finally {
      spy.mockRestore()
      void real
    }
  })

  it('porta 0 (efêmera/teste): só 127.0.0.1, porta vem de server.address()', async () => {
    const dist = await makeDist()
    const h = await withPort(0, () => startRendererServer(dist, silent))
    cleanup.push(() => new Promise((r) => h.server.close(() => r())))
    expect(h.inProcess).toBeFalsy()
    const { port } = h.server.address()
    expect(port).toBeGreaterThan(0)
    expect(h.url).toBe(`http://localhost:${port}`)
    expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(200)
  })
})

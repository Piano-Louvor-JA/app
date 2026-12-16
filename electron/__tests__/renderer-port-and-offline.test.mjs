import { describe, it, expect, afterEach } from 'vitest'
import net from 'node:net'
import { join } from 'node:path'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { startRendererServer } from '../renderer-server.mjs'

/**
 * Lane 1b — P0 Windows.
 * 1) Porta 43000 ocupada → app sobe em porta alternativa e serve a UI.
 * 2) Abertura offline com instalação existente → UI do dist carrega
 *    via loopback sem depender de rede, e não apaga nada do userData.
 */

const PREFERRED = 43000

let dist
let openServers = []

async function makeDist() {
  const d = await mkdtemp(join(tmpdir(), 'renderer-port-test-'))
  await mkdir(join(d, 'assets'))
  await writeFile(join(d, 'index.html'), '<div id="app"></div><script src="./assets/app.js"></script>')
  await writeFile(join(d, 'assets/app.js'), 'console.log("ok")')
  return d
}

afterEach(async () => {
  for (const s of openServers) {
    await new Promise(r => s.close(() => r()))
  }
  openServers = []
  if (dist) await rm(dist, { recursive: true, force: true })
  dist = undefined
})

describe('renderer-server — porta preferida ocupada', () => {
  it('RED→GREEN: porta preferida ocupada preserva a origem e serve a UI in-process', async () => {
    dist = await makeDist()
    // Não ocupamos 43000 real (pode pertencer a outra instância do PIANO do usuário).
    // Usamos LOUVORJA_RENDERER_PORT (lido em startRendererServer) apontando para uma
    // porta livre que nós mesmos ocupamos.
    const blocker = net.createServer()
    await new Promise((res, rej) => {
      blocker.once('error', rej)
      // MESMO host que a produção (listen('localhost')) — em runners onde localhost
      // resolve ::1, ocupar 127.0.0.1 não colide e o fallback in-process nunca dispara.
      blocker.listen(0, 'localhost', res)
    })
    openServers.push(blocker)
    const busy = blocker.address().port
    const prev = process.env.LOUVORJA_RENDERER_PORT
    process.env.LOUVORJA_RENDERER_PORT = String(busy)
    let handle
    try {
      handle = await startRendererServer(dist, { error() {}, log() {} })
    } finally {
      if (prev === undefined) delete process.env.LOUVORJA_RENDERER_PORT
      else process.env.LOUVORJA_RENDERER_PORT = prev
    }
    openServers.push(handle.server)

    // Lane 1c: a origem é preservada (mesma porta preferida) e servida in-process —
    // outra porta criaria IndexedDB/localStorage novos (dados invisíveis).
    expect(handle.url).toBe(`http://localhost:${busy}`)
    expect(handle.inProcess).toBe(true)

    const res = await handle.handle(new Request(handle.url + '/'))
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('id="app"')
  })
})

describe('renderer-server — abertura offline com instalação existente', () => {
  // porta própria (0 = efêmera): evita disputar a 43000 padrão com outros arquivos
  // rodando em paralelo (colisão → in-process sem TCP → fetch ECONNREFUSED).
  const withOwnPort = async (fn) => {
    const prev = process.env.LOUVORJA_RENDERER_PORT
    process.env.LOUVORJA_RENDERER_PORT = '0'
    try { return await fn() } finally {
      if (prev === undefined) delete process.env.LOUVORJA_RENDERER_PORT
      else process.env.LOUVORJA_RENDERER_PORT = prev
    }
  }
  it('RED→GREEN: sobe e serve UI do dist sem qualquer rede externa', async () => {
    dist = await makeDist()
    const handle = await withOwnPort(() => startRendererServer(dist, { error() {}, log() {} }))
    openServers.push(handle.server)

    // loopback only: o host do renderer nunca é externo, então não há dependência de rede
    expect(new URL(handle.url).hostname).toBe('localhost')
    const res = await fetch(handle.url + '/assets/app.js')
    expect(res.status).toBe(200)
  })

  it('não apaga conteúdo do dist ao subir (instalação existente preservada)', async () => {
    dist = await makeDist()
    const handle = await withOwnPort(() => startRendererServer(dist, { error() {}, log() {} }))
    openServers.push(handle.server)
    const { readdir } = await import('node:fs/promises')
    const entries = await readdir(dist)
    expect(entries).toContain('index.html')
    expect(entries).toContain('assets')
  })
})

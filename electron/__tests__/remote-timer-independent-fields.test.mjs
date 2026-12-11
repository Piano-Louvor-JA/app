// @vitest-environment node
/**
 * Projeção independente dos temporizadores pelo celular: o servidor do remoto
 * repassa ao renderer o formato no palco (`layout`), o destino e o modo.
 * Sem o `layout`, o celular escolhia o formato e o desktop não mudava.
 */
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { getPath: vi.fn(() => '/tmp/userData') },
  ipcMain: { handle: vi.fn(), on: vi.fn(), removeListener: vi.fn(), removeHandler: vi.fn() },
}))

const serverUrl = pathToFileURL(path.resolve(process.cwd(), 'electron/remote-server.mjs')).href
const { startRemoteServer } = await import(serverUrl)

const TOKEN = 'TESTTOKEN'

async function connect() {
  const handlers = {}
  const wss = { on: (ev, fn) => { handlers[ev] = fn }, address: () => ({ port: 48080 }), close: vi.fn() }
  const forwarded = []
  const contents = { isDestroyed: () => false, send: (channel, payload) => forwarded.push({ channel, payload }) }
  await startRemoteServer(wss, contents, { token: TOKEN })
  const listeners = {}
  const ws = {
    readyState: 1,
    OPEN: 1,
    send: vi.fn(),
    close: vi.fn(),
    terminate: vi.fn(),
    on: (ev, fn) => { listeners[ev] = fn },
    _socket: { remoteAddress: '192.168.0.50' },
  }
  handlers.connection(ws)
  const message = (msg) => listeners.message(JSON.stringify(msg))
  message({ v: 1, type: 'hello', device: 'Pixel', token: TOKEN })
  return { message, forwarded }
}

it('repassa o formato no palco escolhido no celular', async () => {
  const { message, forwarded } = await connect()
  message({ v: 1, type: 'command', id: 'l1', action: 'timer.setIndependentLayout', token: TOKEN, layout: 'footer' })
  const command = forwarded.find((item) => item.channel === 'remote:command')
  expect(command?.payload).toMatchObject({ action: 'timer.setIndependentLayout', layout: 'footer' })
})

it('repassa destino e modo; layout que não é texto não passa', async () => {
  const { message, forwarded } = await connect()
  message({ v: 1, type: 'command', id: 't1', action: 'clock.setIndependentTarget', token: TOKEN, targetId: 'monitor:2', enabled: true })
  message({ v: 1, type: 'command', id: 'm1', action: 'clock.setIndependentMode', token: TOKEN, mode: 'share' })
  message({ v: 1, type: 'command', id: 'l2', action: 'clock.setIndependentLayout', token: TOKEN, layout: 7 })
  const payloads = forwarded.filter((item) => item.channel === 'remote:command').map((item) => item.payload)
  expect(payloads[0]).toMatchObject({ targetId: 'monitor:2', enabled: true })
  expect(payloads[1]).toMatchObject({ mode: 'share' })
  expect(payloads[2].layout).toBeUndefined()
})

it('repassa a anotação escolhida (itemId)', async () => {
  const { message, forwarded } = await connect()
  message({ v: 1, type: 'command', id: 'a1', action: 'annotation.setIndependentTarget', token: TOKEN, itemId: 'liturgy:3', targetId: 'monitor:2', enabled: true })
  message({ v: 1, type: 'command', id: 'a2', action: 'annotation.stopIndependent', token: TOKEN, itemId: 5 })
  const payloads = forwarded.filter((item) => item.channel === 'remote:command').map((item) => item.payload)
  expect(payloads[0]).toMatchObject({ itemId: 'liturgy:3', targetId: 'monitor:2' })
  expect(payloads[1].itemId).toBeUndefined()
})

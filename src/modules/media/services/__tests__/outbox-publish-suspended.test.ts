/**
 * F5 AC-9 / RF-4.2 — usuário suspenso (2º strike = 7 dias, 3º = ban de
 * publicar): POST /sync devolve 403 {error:'publish-suspended', until, level}.
 * O outbox NÃO perde nada: a fila fica intacta e o resultado carrega o motivo
 * `suspended` + prazo para o aviso. Pull/consumo seguem livres (não passa
 * por aqui). Os testes de 5xx/401 existentes continuam valendo.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { countPending, enqueue, flushOutbox } from '../outbox'
import { getPublishSuspension, clearPublishSuspension } from '../publish-suspension'

type Row = Record<string, unknown> & { id?: number }
let store: Row[]
let nextId: number

vi.stubGlobal('crypto', { randomUUID: () => 'u', getRandomValues: (b: Uint8Array) => b })
class MiniReq<T> {
  result: T
  onsuccess: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor(result: T) {
    this.result = result
    queueMicrotask(() => this.onsuccess?.())
  }
}
vi.stubGlobal('indexedDB', {
  open: () =>
    new MiniReq({
      close: () => {},
      objectStoreNames: { contains: () => true },
      createObjectStore: () => ({ createIndex: () => {} }),
      transaction: () => {
        const tx = {
          oncomplete: null as (() => void) | null,
          objectStore: () => ({
            add: (op: Row) => { op.id = nextId++; store.push(op); return new MiniReq(op.id) },
            getAll: () => new MiniReq([...store]),
            delete: (id: number) => { store = store.filter((r) => r.id !== id); return new MiniReq(undefined) },
            clear: () => { store = []; return new MiniReq(undefined) },
            count: () => new MiniReq(store.length),
          }),
        }
        queueMicrotask(() => tx.oncomplete?.())
        return tx
      },
    }),
})

const mem = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
})

const H = { authorization: 'Bearer tok' }
async function seed() {
  await enqueue({ entity: 'collection', client_uuid: 'c1', action: 'upsert', payload: { name: 'A', updated_at: 1 }, updated_at: 1, owner_email: 'a@t.l' })
  await enqueue({ entity: 'music', client_uuid: 'm1', action: 'upsert', payload: { collection_uuid: 'c1', name: 'M', updated_at: 2 }, updated_at: 2, owner_email: 'a@t.l' })
}

beforeEach(() => {
  store = []
  nextId = 1
  mem.clear()
  clearPublishSuspension()
})

describe('outbox × publish-suspended (AC-9)', () => {
  it('403 publish-suspended: ok=false, reason=suspended, fila INTACTA (nada apagado)', async () => {
    await seed()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'publish-suspended', until: '2026-12-25T12:00:00.000Z', level: 2 }), { status: 403 })))
    const r = await flushOutbox('https://api.test/v1/custom', H)
    expect(r).toMatchObject({ ok: false, reason: 'suspended' })
    expect(await countPending()).toBe(2)
  })
  it('guarda prazo e nível para o banner (persistido, sobrevive a reinício)', async () => {
    await seed()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'publish-suspended', until: '2026-12-25T12:00:00.000Z', level: 2 }), { status: 403 })))
    await flushOutbox('https://api.test/v1/custom', H)
    expect(getPublishSuspension()).toEqual({ until: '2026-12-25T12:00:00.000Z', level: 2 })
  })
  it('3º strike (ban) vem com until=null e fica registrado sem prazo', async () => {
    await seed()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'publish-suspended', until: null, level: 3 }), { status: 403 })))
    await flushOutbox('https://api.test/v1/custom', H)
    expect(getPublishSuspension()).toEqual({ until: null, level: 3 })
    expect(await countPending()).toBe(2)
  })
  it('403 que NÃO é publish-suspended continua {ok:false} sem reason e sem registrar suspensão', async () => {
    await seed()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'forbidden' }), { status: 403 })))
    const r = await flushOutbox('https://api.test/v1/custom', H)
    expect(r).toEqual({ ok: false })
    expect(getPublishSuspension()).toBeNull()
    expect(await countPending()).toBe(2)
  })
  it('403 com corpo não-JSON não explode: {ok:false}, fila intacta', async () => {
    await seed()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 403 })))
    const r = await flushOutbox('https://api.test/v1/custom', H)
    expect(r.ok).toBe(false)
    expect(await countPending()).toBe(2)
  })
  it('sucesso posterior (suspensão acabou) limpa o registro e esvazia a fila', async () => {
    await seed()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'publish-suspended', until: 'x', level: 2 }), { status: 403 })))
    await flushOutbox('https://api.test/v1/custom', H)
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ applied: { created: 2, updated: 0 }, conflicts: [], collections: [] }), { status: 200 })))
    const r = await flushOutbox('https://api.test/v1/custom', H)
    expect(r.ok).toBe(true)
    expect(getPublishSuspension()).toBeNull()
    expect(await countPending()).toBe(0)
  })
  it('5xx continua {ok:false} simples (regressão: comportamento anterior)', async () => {
    await seed()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x', { status: 500 })))
    expect(await flushOutbox('https://api.test/v1/custom', H)).toEqual({ ok: false })
    expect(await countPending()).toBe(2)
  })
})

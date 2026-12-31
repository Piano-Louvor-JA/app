import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { mergeChanges } from '../services/random-online-entries'
import { useRandomOnlineStore } from '../stores/useRandomOnlineStore'
import { useRandomStore } from '../stores/useRandomStore'

const change = (id: number, name: string, last4: string, extra = {}) =>
  ({ id, name, last4, holderId: null, removed: false, ...extra })

describe('sorteio online — junção na lista', () => {
  it('homônimos entram com o final do celular e a mesma página não duplica', () => {
    const page = [change(1, 'José Silva', '1111'), change(2, 'José Silva', '2222'), change(3, 'José Silva', '2222')]
    const first = mergeChanges([], page, ['Ana'])
    expect(first.added).toEqual(['José Silva', 'José Silva (2222)', 'José Silva (2222 · 2)'])
    const again = mergeChanges(first.entries, page, ['Ana', ...first.added])
    expect(again.added).toEqual([])
    expect(again.entries).toHaveLength(3)
  })
})

describe('sorteio online — sessão', () => {
  let changes: ReturnType<typeof change>[]
  let online: boolean
  let calls: string[]

  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    setActivePinia(createPinia())
    changes = []
    online = true
    calls = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (!online) throw new TypeError('Failed to fetch')
      const path = url.replace(/^https?:\/\/[^/]+/, '')
      calls.push(`${init.method} ${path}`)
      if (init.method === 'POST') {
        return Response.json({ code: 'ABCD2345', hostToken: 'chave', joinPath: '/sorteio/ABCD2345', expiresAt: '' })
      }
      if (init.method === 'GET') {
        const after = Number(new URL(url).searchParams.get('after'))
        return Response.json({
          status: 'open', total: changes.length, entries: changes.slice(after), cursor: changes.length, more: false,
        })
      }
      return Response.json({ ok: true })
    }))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const options = { title: 'JA', onePerDevice: true, maxCompanions: 5 }

  it('retoma ao reabrir o app sem repetir nomes', async () => {
    const store = useRandomOnlineStore()
    store.start()
    expect(await store.open(options)).toBe(true)
    changes = [change(1, 'Ana Souza', '1234')]
    await vi.advanceTimersByTimeAsync(3_100)
    expect(useRandomStore().namesPool.available).toEqual(['Ana Souza'])
    store.$dispose()
    vi.clearAllTimers()

    setActivePinia(createPinia())
    const reopened = useRandomOnlineStore()
    reopened.start()
    changes = [...changes, change(2, 'Leo Lima', '5678')]
    await vi.advanceTimersByTimeAsync(100)
    expect(reopened.session?.code).toBe('ABCD2345')
    expect(useRandomStore().namesPool.available).toEqual(['Ana Souza', 'Leo Lima'])
  })

  it('remoção e encerramento sem internet chegam à API quando ela volta', async () => {
    const store = useRandomOnlineStore()
    const random = useRandomStore()
    store.start()
    await store.open(options)
    changes = [change(1, 'Ana Souza', '1234'), change(2, 'Bia Souza', '1234', { holderId: 1 })]
    await vi.advanceTimersByTimeAsync(3_100)

    online = false
    random.removeAvailable(1)
    await vi.advanceTimersByTimeAsync(3_100)
    expect(store.offline).toBe(true)
    expect(random.namesPool.available).toEqual(['Ana Souza'])
    online = true
    await vi.advanceTimersByTimeAsync(3_100)
    expect(calls).toContain('DELETE /v1/raffles/ABCD2345/entries/2')
    expect(store.offline).toBe(false)

    online = false
    random.resetAll()
    expect(store.session).toBeNull()
    await vi.advanceTimersByTimeAsync(3_100)
    online = true
    await vi.advanceTimersByTimeAsync(3_100)
    expect(calls).toContain('DELETE /v1/raffles/ABCD2345')
  })
})

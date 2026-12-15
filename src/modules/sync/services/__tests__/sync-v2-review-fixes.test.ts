import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Fixes da re-review t_fa05e62a (PR #682):
 * - F1 (CRÍTICO): ciclo enqueue→flush(echo)→apply NÃO degrada o estado
 *   local rico (filePath preservado) — meta LWW de liturgia stampado por
 *   key real (liturgy::<idioma>), não 'liturgy::week' (que nunca casa).
 * - F2 (ALTO): troca de uid limpa o cursor global ⇒ próximo flush é full
 *   pull (sem since) — RF-006/C-11.
 * - F3 (ALTO): entry 'downloading' órfã (kill mid-download) é resetada e
 *   processada — O8/C-10.
 */

const lsStore = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => lsStore.get(k) ?? null,
  setItem: (k: string, v: string) => void lsStore.set(k, v),
  removeItem: (k: string) => void lsStore.delete(k),
})

const sessionState = { token: 'tok-review' as string | null, uid: 42 }
vi.doMock('@modules/media/services/auth-client', () => ({
  getAuthSession: () =>
    sessionState.token
      ? { token: sessionState.token, user: { id_user: sessionState.uid, displayName: 'R', email: 'r@x' } }
      : null,
}))

const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)

const CURSOR_KEY = 'pianolouvorja:sync:cursor'
const MEDIA_DL_KEY = 'pianolouvorja:sync:media-downloads:v2'

let enqueueOperatorState: (ns: string, key: string, value: unknown, options?: { mediaResolver?: (p: string) => unknown }) => void
let flushOutbox: () => Promise<unknown[] | null>
let shouldPullForSession: (s: { token: string; user: { id_user: number } } | null, now: number) => boolean
let processMediaDownloads: (deps?: { fetchImpl?: typeof fetch; saveBlob?: (sha: string, bytes: Uint8Array) => Promise<void> | void }) => Promise<{ done: number; failed: number }>
let clearOutbox: () => void

beforeAll(async () => {
  const outbox = await import('../sync-outbox-service')
  ;({ enqueueOperatorState, flushOutbox, shouldPullForSession, clearOutbox } = outbox)
  ;({ processMediaDownloads } = await import('../media-download-queue'))
})

beforeEach(() => {
  lsStore.clear()
  fetchMock.mockReset()
  sessionState.token = 'tok-review'
  sessionState.uid = 42
  clearOutbox()
})

describe('F1: meta LWW de liturgia por key real — echo do push não re-aplica (RF-007/§6)', () => {
  it('flush devolve echo sanitizado e o estado local rico preserva filePath', async () => {
    // estado local rico, como o useLiturgyStore persiste
    const richState = {
      weekdays: {
        sexta: [
          { type: 'music', name: 'Hino 100', filePath: '/home/usuario/Musicas/hino-100.mp3' },
        ],
      },
      dayNotes: {},
    }
    lsStore.set('user_data', JSON.stringify({ 'liturgy.state.pt': richState }))

    enqueueOperatorState('liturgy', 'pt', richState)

    // servidor faz LWW e devolve o ECHO do que foi enviado (pull acoplado)
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string) as {
        operator_state: Array<{ client_uuid: string; namespace: string; key: string; value_json: string; updated_at: number }>
      }
      const echo = body.operator_state.map((e) => ({
        ...e,
        updated_at_ms: e.updated_at,
        deleted_at: null,
      }))
      return new Response(JSON.stringify({ operator_state: echo, cursor: '7' }), { status: 200 })
    })
    await flushOutbox()

    // meta LWW stampado com a key REAL (liturgy::pt), não 'liturgy::week'
    expect(lsStore.get('pianolouvorja:sync:liturgy:pt:updatedAt')).not.toBeNull()

    // PROVA: estado local preserva as bindings de mídia
    const userData = JSON.parse(lsStore.get('user_data') ?? '{}')
    const applied = userData['liturgy.state.pt']
    expect(applied?.weekdays?.sexta?.[0]?.filePath).toBe('/home/usuario/Musicas/hino-100.mp3')
  })

  it('flush com múltiplas keys de liturgia (pt + en) stampa meta de cada uma', async () => {
    const state = { weekdays: {}, dayNotes: {} }
    enqueueOperatorState('liturgy', 'pt', state)
    enqueueOperatorState('liturgy', 'en', state)
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ operator_state: [], cursor: '7' }), { status: 200 }))
    await flushOutbox()
    expect(lsStore.get('pianolouvorja:sync:liturgy:pt:updatedAt')).not.toBeNull()
    expect(lsStore.get('pianolouvorja:sync:liturgy:en:updatedAt')).not.toBeNull()
  })
})

describe('F2: troca de conta limpa o cursor global (RF-006/C-11)', () => {
  it('uidChanged ⇒ cursor removido e próximo flush SEM since (full pull)', async () => {
    lsStore.set(CURSOR_KEY, 'cursor-conta-a')

    // sessão da conta A observada primeiro (now fora da janela inicial de 60s)
    expect(shouldPullForSession({ token: 'tokA', user: { id_user: 1 } }, 120_000)).toBe(true)
    expect(lsStore.has(CURSOR_KEY)).toBe(true) // login normal não mexe no cursor

    // troca para conta B: cursor da conta A é descartado
    expect(shouldPullForSession({ token: 'tokB', user: { id_user: 2 } }, 240_000)).toBe(true)
    expect(lsStore.has(CURSOR_KEY)).toBe(false)

    // próximo flush vai SEM since — a conta nova recebe estado completo
    enqueueOperatorState('liturgy', 'pt', { weekdays: {}, dayNotes: {} })
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ operator_state: [], cursor: '9' }), { status: 200 }))
    await flushOutbox()
    const body = JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string)
    expect('since' in body).toBe(false)
  })
})

describe('F3: download órfão em estado downloading é recuperado (O8/C-10)', () => {
  it('entry downloading pré-existente (kill mid-download) é processada', async () => {
    // fila persistida de uma sessão morta no meio do download
    const realSha = '5f78c33274e43fa9de5659265c1d917e25c03722dcb0b8d27db8d5feaa813953'
    lsStore.set(MEDIA_DL_KEY, JSON.stringify({
      [realSha]: {
        sha256: realSha,
        kind: 'music',
        name: 'hino-100.mp3',
        url: 'https://x/media/' + realSha,
        status: 'downloading',
        attempts: 1,
      },
    }))
    const bytes = new Uint8Array([0xde, 0xad, 0xbe, 0xef])
    const saveBlob = vi.fn()
    fetchMock.mockResolvedValue(new Response(bytes, { status: 200 }))
    const result = await processMediaDownloads({ fetchImpl: fetchMock as unknown as typeof fetch, saveBlob })
    expect(result.done).toBe(1)
    expect(result.failed).toBe(0)
    expect(saveBlob).toHaveBeenCalledWith(realSha, bytes)
    expect(lsStore.get(MEDIA_DL_KEY)).toBe('{}')
  })
})

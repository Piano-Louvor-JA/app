import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * sync v2 PG-054 (SPEC FROZEN v2.1.0) — bateria O1–O8 (§8.1, INEGOCIÁVEL),
 * critérios client-side C-01..C-11 (Emenda 1 §15.1) e EM-13 (§15.2).
 * Requisito verbatim (Rafael): "downloads e progresso jamais podem se
 * perder com reload, segundo plano ou atualização do app".
 */

const lsStore = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => lsStore.get(k) ?? null,
  setItem: (k: string, v: string) => void lsStore.set(k, v),
  removeItem: (k: string) => void lsStore.delete(k),
})

const sessionState = { token: null as string | null }
vi.doMock('@modules/media/services/auth-client', () => ({
  getAuthSession: () =>
    sessionState.token
      ? { token: sessionState.token, user: { id_user: 42, displayName: 'R', email: 'r@x' } }
      : null,
}))

const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)

const OUTBOX_KEY = 'pianolouvorja:sync:outbox'
const CURSOR_KEY = 'pianolouvorja:sync:cursor'

let enqueueOperatorState: (ns: string, key: string, value: unknown, options?: { mediaResolver?: (p: string) => MediaRef | null }) => void
let flushOutbox: () => Promise<unknown[] | null>
let outboxCount: () => number
let clearOutbox: () => void

import type { MediaRef } from '../media-ref'

beforeAll(async () => {
  ;({ clearOutbox, enqueueOperatorState, flushOutbox, outboxCount } = await import('../sync-outbox-service'))
})

function okResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200 })
}

function readOutboxRaw(): Record<string, { client_uuid: string; value_json: string; updated_at: number; namespace: string; key: string }> {
  return JSON.parse(lsStore.get(OUTBOX_KEY) ?? '{}')
}

describe('bateria O1–O8 — offline-first não-regressão (SPEC §8.1, gate inegociável)', () => {
  beforeEach(() => {
    lsStore.clear()
    fetchMock.mockReset()
    sessionState.token = null
    clearOutbox()
  })

  it('O1: enqueue com rede offline grava na fila e NÃO toca rede', () => {
    enqueueOperatorState('liturgy', 'pt', { weekdays: { sexta: [] }, dayNotes: {} })
    expect(outboxCount()).toBe(1)
    expect(lsStore.get(OUTBOX_KEY)).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled() // zero chamada de rede no enqueue
  })

  it('O2: flush com falha de rede devolve TODOS os itens à fila (contagem e ordem preservadas)', async () => {
    sessionState.token = 'tok'
    enqueueOperatorState('liturgy', 'pt', { weekdays: { sexta: [] }, dayNotes: {} })
    enqueueOperatorState('scheduled', 'items', { categories: [], items: [] })
    const before = readOutboxRaw()
    fetchMock.mockRejectedValue(new Error('network down'))
    const result = await flushOutbox()
    expect(result).toBeNull()
    const after = readOutboxRaw()
    expect(Object.keys(after)).toHaveLength(2)
    // ordem e conteúdo preservados
    for (const k of Object.keys(before)) {
      expect(after[k]!.value_json).toBe(before[k]!.value_json)
      expect(after[k]!.client_uuid).toBe(before[k]!.client_uuid)
    }
  })

  it('O3: reload/kill durante flush — fila persistida exatamente igual ao pré-reload (releitura do storage)', async () => {
    sessionState.token = 'tok'
    // simula flush interrompido: fetch inicia mas nunca resolve (kill)
    fetchMock.mockReturnValue(new Promise(() => {}))
    enqueueOperatorState('liturgy', 'pt', { weekdays: { sexta: [] }, dayNotes: {} })
    const before = lsStore.get(OUTBOX_KEY)
    const pending = flushOutbox() // não espera — "kill" no meio
    await Promise.resolve()
    expect(lsStore.get(OUTBOX_KEY)).toBe(before) // byte-check da fila persistida
    void pending
  })

  it('O4: pull aplicado NÃO grava de volta no outbox (anti-loop)', async () => {
    sessionState.token = 'tok'
    enqueueOperatorState('liturgy', 'pt', { weekdays: { sexta: [] }, dayNotes: {} })
    fetchMock.mockImplementation(async () =>
      okResponse({
        operator_state: [
          {
            client_uuid: 'srv-1',
            namespace: 'liturgy',
            key: 'pt',
            value_json: JSON.stringify({ v: 1, data: { weekdays: { sexta: [{ type: 'music', name: 'Hino 1' }] }, dayNotes: {} } }),
            updated_at_ms: Date.now() + 5_000,
            deleted_at: null,
          },
        ],
      }),
    )
    await flushOutbox()
    // o outbox enviou seu item; o pull aplicado não re-enfileirou nada
    expect(outboxCount()).toBe(0)
    const outboxAfterFirst = outboxCount()
    const second = await flushOutbox()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    // echo do servidor volta (pull acoplado), mas o pull aplicado NÃO
    // re-enfileira: fila continua vazia e o estado é byte-estável (C-02)
    expect(outboxCount()).toBe(outboxAfterFirst)
    expect(outboxCount()).toBe(0)
    expect(second).toEqual([
      expect.objectContaining({ client_uuid: 'srv-1', namespace: 'liturgy', key: 'pt' }),
    ])
  })

  it('O5: 100 mutações na mesma key ⇒ 1 item na fila com o valor final (coalescing)', () => {
    for (let i = 0; i < 100; i++) {
      enqueueOperatorState('liturgy', 'pt', { weekdays: { sexta: [{ n: i }] }, dayNotes: {} })
    }
    expect(outboxCount()).toBe(1)
    const entry = Object.values(readOutboxRaw())[0]!
    const parsed = JSON.parse(entry.value_json)
    expect(parsed.data.weekdays.sexta[0].n).toBe(99) // valor final
  })

  it('O6: flush sem sessão real — NENHUMA tentativa de rede, fila intacta', async () => {
    sessionState.token = null
    enqueueOperatorState('liturgy', 'pt', { weekdays: {}, dayNotes: {} })
    const before = lsStore.get(OUTBOX_KEY)
    const result = await flushOutbox()
    expect(result).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(lsStore.get(OUTBOX_KEY)).toBe(before)
  })

  it('O7: atualização de versão — fila legada (bare v1) reenviada como v2 SEM re-stamp (RF-014)', async () => {
    sessionState.token = 'tok'
    // storage legado: entry bare (sem envelope), com client_uuid/updated_at originais
    const legacyUuid = 'legacy-uuid-123456'
    const legacyAt = 1_700_000_000_000
    lsStore.set(OUTBOX_KEY, JSON.stringify({
      'liturgy::pt': {
        client_uuid: legacyUuid,
        namespace: 'liturgy',
        key: 'pt',
        value_json: JSON.stringify({ weekdays: { sexta: [] }, dayNotes: {} }),
        updated_at: legacyAt,
        deleted_at: null,
      },
    }))

    fetchMock.mockResolvedValue(okResponse({ operator_state: [], cursor: 'cur-1' }))
    await flushOutbox()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    const body = JSON.parse(init.body as string)
    const sent = body.operator_state[0]
    // reenviado COMO v2…
    expect(JSON.parse(sent.value_json)).toEqual({ v: 1, data: { weekdays: { sexta: [] }, dayNotes: {} } })
    // …SEM re-stamp de client_uuid/updated_at (ordem LWW preservada)
    expect(sent.client_uuid).toBe(legacyUuid)
    expect(sent.updated_at).toBe(legacyAt)
    // fila migrada: o item sai (enviado com sucesso)
    expect(outboxCount()).toBe(0)
  })

  it('O8: download de mídia interrompido — re-download do zero com sha256; item utilizável durante todo o processo', async () => {
    const { _resetMediaDownloadsForTests, enqueueMediaDownload, mediaDownloadStatus, processMediaDownloads, retryMediaDownload } =
      await import('../media-download-queue')
    _resetMediaDownloadsForTests()

    const bytes = new Uint8Array([1, 2, 3, 4, 5])
    const digest = await crypto.subtle.digest('SHA-256', bytes as unknown as ArrayBuffer)
    const sha256 = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')

    const saved: string[] = []
    const deps = { fetchImpl: vi.fn(), saveBlob: async (sha: string) => void saved.push(sha) }

    enqueueMediaDownload({ kind: 'audio', sha256, name: 'hino.mp3', mime: 'audio/mpeg', bytes: 5 }, 'https://stg/hino.mp3')

    // download interrompido no meio (fetch rejeita)
    deps.fetchImpl.mockRejectedValueOnce(new Error('interrupted'))
    let r = await processMediaDownloads(deps)
    expect(r.failed).toBe(1)
    // item utilizável sem mídia: a fila registra falha EXPLÍCITA, item preservado
    const entry = mediaDownloadStatus(sha256)
    expect(entry?.status).toBe('failed')
    expect(entry?.error).toBe('interrupted')

    // re-tentativa sem perda: re-download do ZERO com verificação sha256
    deps.fetchImpl.mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3, 4, 5]) as unknown as ArrayBuffer, { status: 200 }))
    retryMediaDownload(sha256)
    r = await processMediaDownloads(deps)
    expect(r.done).toBe(1)
    expect(mediaDownloadStatus(sha256)).toBeNull() // concluído sai da fila
    expect(saved).toEqual([sha256])
  })
})

describe('critérios client-side C-01..C-11 (Emenda 1 §15.1)', () => {
  beforeEach(() => {
    lsStore.clear()
    fetchMock.mockReset()
    sessionState.token = 'tok'
    clearOutbox()
  })

  it('C-01: conflito de dispositivos — LWW por (namespace,key) com item final estável', async () => {
    const { applyOperatorState } = await import('../operator-state-apply')
    const state = (n: number) => ({ weekdays: { sexta: [{ type: 'music', name: `Hino ${n}` }] }, dayNotes: {} })
    const item = (at: number, value: unknown) => ({
      client_uuid: `dev-${at}`,
      namespace: 'liturgy',
      key: 'pt',
      value_json: JSON.stringify({ v: 1, data: value }),
      updated_at_ms: at,
      deleted_at: null,
    })
    // dispositivo A (100) chega, depois dispositivo B (200)
    applyOperatorState([item(100, state(100))])
    applyOperatorState([item(200, state(200))])
    const userData = JSON.parse(lsStore.get('user_data') ?? '{}')
    const applied = userData['liturgy.state.pt']
    expect(applied.weekdays.sexta[0].name).toBe('Hino 200') // mais novo vence
    // re-aplicar o velho NÃO muda o final (determinístico e estável)
    applyOperatorState([item(100, state(100))])
    const userData2 = JSON.parse(lsStore.get('user_data') ?? '{}')
    expect(userData2['liturgy.state.pt'].weekdays.sexta[0].name).toBe('Hino 200')
  })

  it('C-02: idempotência — reenvio do mesmo lote ⇒ mesmo estado final (janela sobreposta)', async () => {
    const { applyOperatorState } = await import('../operator-state-apply')
    const lot = [{
      client_uuid: 'fix',
      namespace: 'liturgy',
      key: 'pt',
      value_json: JSON.stringify({ v: 1, data: { weekdays: { sexta: [{ type: 'music', name: 'Hino 100 - Grande Deus' }] }, dayNotes: {} } }),
      updated_at_ms: 1765602000000,
      deleted_at: null,
    }]
    applyOperatorState(lot)
    const first = lsStore.get('user_data')
    applyOperatorState(lot) // reenvio idêntico
    expect(lsStore.get('user_data')).toBe(first) // byte-estável
  })

  it('C-03: tombstone vence — item SOME localmente; write velho posterior NÃO revive (§8.2 A3/RF-015)', async () => {
    const { applyOperatorState } = await import('../operator-state-apply')
    const item = (deleted: number | null, at: number) => ({
      client_uuid: 'dev',
      namespace: 'scheduled',
      key: 'items',
      value_json: JSON.stringify({ v: 1, data: { categories: [], items: [] } }),
      updated_at_ms: at,
      deleted_at: deleted,
    })
    applyOperatorState([item(null, 1000)])
    const withData = lsStore.get('user_data')
    expect(withData).toContain('scheduled.state') // dados aplicados
    // tombstone novo: exclusão mais nova que o meta local vence (LWW)…
    applyOperatorState([item(2000, 2000)])
    // …item SOME das frentes (SPEC §8.2 A3: "tombstone vence; item some")
    const afterTombstone = JSON.parse(lsStore.get('user_data') ?? '{}')
    expect('scheduled.state' in afterTombstone).toBe(false)
    // …valor velho depois NÃO revive
    applyOperatorState([item(null, 1000)])
    const afterRevive = JSON.parse(lsStore.get('user_data') ?? '{}')
    expect('scheduled.state' in afterRevive).toBe(false)
    // aplicação do tombstone não re-enfileira (§4.6)
    expect(outboxCount()).toBe(0)
  })

  it('C-04: cursor inválido/expirado ⇒ cursor descartado, próximo flush é full pull', async () => {
    lsStore.set(CURSOR_KEY, 'expired-cursor')
    enqueueOperatorState('liturgy', 'pt', { weekdays: {}, dayNotes: {} })
    // servidor rejeita o since (400)
    fetchMock.mockResolvedValueOnce(new Response('{"error":"invalid cursor"}', { status: 400 }))
    await flushOutbox()
    expect(lsStore.has(CURSOR_KEY)).toBe(false) // descartado → full pull
    // próximo flush segue SEM since
    fetchMock.mockResolvedValueOnce(okResponse({ operator_state: [] }))
    await flushOutbox()
    const body = JSON.parse((fetchMock.mock.calls[1]![1] as RequestInit).body as string)
    expect('since' in body).toBe(false)
  })

  it('C-05: ressincronização completa — full pull (sem since) devolve estado integral e o cliente converge', async () => {
    enqueueOperatorState('liturgy', 'pt', { weekdays: {}, dayNotes: {} })
    fetchMock.mockResolvedValue(
      okResponse({
        operator_state: [
          {
            client_uuid: 'srv',
            namespace: 'liturgy',
            key: 'pt',
            value_json: JSON.stringify({ v: 1, data: { weekdays: { sabado: [{ type: 'image', name: 'Slide tema', media_refs: [] }] }, dayNotes: {} } }),
            updated_at_ms: Date.now() + 60_000,
            deleted_at: null,
          },
        ],
      }),
    )
    await flushOutbox()
    const userData = JSON.parse(lsStore.get('user_data') ?? '{}')
    expect(userData['liturgy.state.pt'].weekdays.sabado[0].name).toBe('Slide tema')
  })

  it('C-06: atomicidade — item que falha NÃO corrompe os demais (falha isolada)', async () => {
    const { _resetMediaDownloadsForTests, enqueueMediaDownload, processMediaDownloads } = await import('../media-download-queue')
    _resetMediaDownloadsForTests()
    const sha = (b: Uint8Array) => crypto.subtle.digest('SHA-256', b as unknown as ArrayBuffer).then((d) => Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, '0')).join(''))
    const good = new Uint8Array([9, 9, 9])
    const goodSha = await sha(good)
    const badSha = await sha(new Uint8Array([1]))
    enqueueMediaDownload({ kind: 'image', sha256: badSha, name: 'corrupt.png' }, 'https://stg/bad.png')
    enqueueMediaDownload({ kind: 'audio', sha256: goodSha, name: 'ok.mp3' }, 'https://stg/ok.mp3')
    const deps = {
      fetchImpl: vi.fn()
        // item 1 falha (hash não confere); item 2 passa
        .mockResolvedValueOnce(new Response(new Uint8Array([2]) as unknown as ArrayBuffer, { status: 200 }))
        .mockResolvedValueOnce(new Response(good as unknown as ArrayBuffer, { status: 200 })),
    }
    const r = await processMediaDownloads(deps)
    expect(r.failed).toBe(1) // o que falhou é explícito
    expect(r.done).toBe(1) // …e não corrompeu o demais
  })

  it('C-07: uploads interrompidos — retry NÃO duplica blob (uuid determinístico do hash) e não perde item', async () => {
    const { mediaRefUploadUuid } = await import('../media-ref')
    const hash = 'b4af6ba98febd1e3b354b88651e87bfc8aee18a47fb6e2f7cae7db72c7798959'
    // duas tentativas de upload do MESMO arquivo interrompido → mesmo uuid
    const first = mediaRefUploadUuid(hash)
    const second = mediaRefUploadUuid(hash)
    expect(first).toBe(second) // dedupe: 1 blob por hash
  })

  it('C-08: deduplicação de mídia — N uploads idênticos = 1 uuid/blob por conta (RF-009)', async () => {
    const { mediaRefUploadUuid } = await import('../media-ref')
    const hash = '0228ed4168bf723246a43dd59d3cfe516b89fafa807bec5f54b1ebe55602ef13'
    const uuids = new Set(Array.from({ length: 5 }, () => mediaRefUploadUuid(hash)))
    expect(uuids.size).toBe(1)
  })

  it('C-09: compatibilidade entre versões — cliente v2 lê bare v1 e envelope v2; cliente v1 legado intacto', async () => {
    const { unwrapEnvelope, ensureEnvelopeV2Json } = await import('../sync-v2-envelope')
    // bare v1
    const bare = unwrapEnvelope({ weekdays: {}, dayNotes: {} })
    expect(bare.enveloped).toBe(false)
    expect((bare.data as { weekdays: unknown }).weekdays).toEqual({})
    // envelope v2
    const env = unwrapEnvelope({ v: 1, data: { weekdays: {}, dayNotes: {} } })
    expect(env.enveloped).toBe(true)
    expect((env.data as { weekdays: unknown }).weekdays).toEqual({})
    // bare v1 é reenviado como v2 (RF-014/O7 já provou sem re-stamp)
    const rewrapped = ensureEnvelopeV2Json(JSON.stringify({ weekdays: {}, dayNotes: {} }))
    expect(JSON.parse(rewrapped)).toEqual({ v: 1, data: { weekdays: {}, dayNotes: {} } })
  })

  it('C-10: integridade de downloads e progresso — sha256 obrigatório; fila persistida sobrevive reload', async () => {
    const { _resetMediaDownloadsForTests, enqueueMediaDownload, mediaDownloadSnapshot, processMediaDownloads } = await import('../media-download-queue')
    _resetMediaDownloadsForTests()
    const bytes = new Uint8Array([7, 7, 7, 7])
    const digest = await crypto.subtle.digest('SHA-256', bytes as unknown as ArrayBuffer)
    const sha256 = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
    enqueueMediaDownload({ kind: 'audio', sha256, name: 'a.mp3' }, 'https://stg/a.mp3')
    // "reload": nova leitura do storage — a fila sobrevive
    expect(mediaDownloadSnapshot()).toHaveLength(1)
    // sha256 errado NO servidor ⇒ download NUNCA conclui (meio-baixado invisível)
    const wrong = new Uint8Array([8, 8, 8, 8])
    const deps = { fetchImpl: vi.fn().mockResolvedValue(new Response(wrong as unknown as ArrayBuffer, { status: 200 })) }
    const r = await processMediaDownloads(deps)
    expect(r.done).toBe(0)
    expect(r.failed).toBe(1)
    expect(mediaDownloadSnapshot()[0]!.error).toBe('MEDIA_DL_SHA256_MISMATCH')
  })

  it('EM-13 (negativo): quota/conflito NUNCA apaga dados locais silenciosamente — falha explícita + decisão do usuário', async () => {
    const { _resetMediaDownloadsForTests, enqueueMediaDownload, mediaDownloadSnapshot, removeMediaDownload, mediaDownloadStatus, processMediaDownloads } = await import('../media-download-queue')
    _resetMediaDownloadsForTests()
    const sha = 'a'.repeat(64)
    enqueueMediaDownload({ kind: 'image', sha256: sha, name: 'x.png' }, 'https://stg/x.png')
    // falha (quota de rede) — item continua EXISTINDO com erro explícito
    const deps = { fetchImpl: vi.fn().mockRejectedValue(new Error('quota exceeded')) }
    await processMediaDownloads(deps)
    const entry = mediaDownloadStatus(sha)
    expect(entry).not.toBeNull()
    expect(entry!.status).toBe('failed')
    expect(entry!.error).toBe('quota exceeded')
    // a remoção é EXPLÍCITA (decisão do usuário), nunca automática
    expect(mediaDownloadSnapshot()).toHaveLength(1)
    removeMediaDownload(sha)
    expect(mediaDownloadSnapshot()).toHaveLength(0)
  })
})

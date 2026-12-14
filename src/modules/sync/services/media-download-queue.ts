import { isMediaRef, type MediaRef } from './media-ref'

/**
 * sync v2 (PG-054, SPEC §5.4/RF-008): downloads de mídia VERIFICÁVEIS e
 * PERSISTIDOS.
 *
 * Regra verbatim do Rafael (SPEC §4.1): "downloads e progresso jamais
 * podem se perder com reload, segundo plano ou atualização do app".
 *
 * - fila persistida (localStorage) sobrevive a reload/kill/atualização;
 * - sha256 OBRIGATÓRIO antes de considerar o download concluído;
 * - nenhum estado "meio-baixado" visível: 'done' só existe após verify;
 * - falha de download NÃO corrompe o item: mídia fica pendente e o item
 *   permanece utilizável; re-tentativa sem perda (O8/C-10);
 * - EM-13: nunca apagar silenciosamente — falha é EXPLÍCITA e registrada;
 *   a decisão de descartar é do usuário (removeMediaDownload).
 */

const MEDIA_DL_KEY = 'pianolouvorja:sync:media-downloads:v2'

export type MediaDownloadStatus = 'pending' | 'downloading' | 'failed'

export interface MediaDownloadEntry {
  sha256: string
  kind: string
  name: string
  mime?: string
  bytes?: number
  url: string
  status: MediaDownloadStatus
  attempts: number
  error?: string
}

/** Fila persistida (read-through; quota ⇒ em memória da sessão — B21). */
function readQueue(): Record<string, MediaDownloadEntry> {
  try {
    return JSON.parse(localStorage.getItem(MEDIA_DL_KEY) ?? '{}') as Record<string, MediaDownloadEntry>
  } catch {
    return {}
  }
}

function writeQueue(queue: Record<string, MediaDownloadEntry>): void {
  try {
    localStorage.setItem(MEDIA_DL_KEY, JSON.stringify(queue))
  } catch {
    // quota — estado continua em memória da sessão (padrão B21)
  }
}

/**
 * Enfileira o download de um media_ref (idempotente por sha256 — o hash
 * É o endereço). Enqueue NUNCA toca rede (offline-first §4.2).
 */
export function enqueueMediaDownload(ref: MediaRef, url: string): void {
  if (!isMediaRef(ref)) return
  const queue = readQueue()
  const existing = queue[ref.sha256]
  if (existing) {
    // re-request não duplica; falho volta a pending (re-tentativa sem perda)
    if (existing.status === 'failed') {
      existing.status = 'pending'
      existing.error = undefined
    }
    existing.url = url
    writeQueue(queue)
    return
  }
  queue[ref.sha256] = {
    sha256: ref.sha256,
    kind: ref.kind,
    name: ref.name,
    mime: ref.mime,
    bytes: ref.bytes,
    url,
    status: 'pending',
    attempts: 0,
  }
  writeQueue(queue)
}

/** Remove EXPLÍCITO (decisão do usuário — EM-13). Sem silêncio. */
export function removeMediaDownload(sha256: string): void {
  const queue = readQueue()
  delete queue[sha256]
  writeQueue(queue)
}

export function mediaDownloadSnapshot(): MediaDownloadEntry[] {
  return Object.values(readQueue()).map((e) => ({ ...e }))
}

export function mediaDownloadStatus(sha256: string): MediaDownloadEntry | null {
  const entry = readQueue()[sha256]
  return entry ? { ...entry } : null
}

/** Re-tentativa explícita (O8: re-download do zero, sem perda). */
export function retryMediaDownload(sha256: string): void {
  const queue = readQueue()
  const entry = queue[sha256]
  if (!entry || entry.status === 'downloading') return
  entry.status = 'pending'
  entry.error = undefined
  writeQueue(queue)
}

/** Testes: esvazia a fila. */
export function _resetMediaDownloadsForTests(): void {
  localStorage.removeItem(MEDIA_DL_KEY)
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as unknown as ArrayBuffer)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

export interface MediaDownloadDeps {
  fetchImpl?: typeof fetch
  /** Persiste o blob verificado no cache content-addressed (media/<sha256>). */
  saveBlob?: (sha256: string, bytes: Uint8Array) => Promise<void> | void
  /** URL base p/ resolver refs relativas (default: URL absoluta exigida). */
}

/**
 * Processa a fila pendente. Cada item:
 * 1. download do zero (nunca retoma "meio-baixado");
 * 2. sha256 obrigatório — mismatch ⇒ falha EXPLÍCITA (item preservado);
 * 3. só após verify + persistência o status sai da fila.
 * Item que falha NÃO bloqueia os demais (C-06: falha isolada).
 */
export async function processMediaDownloads(deps: MediaDownloadDeps = {}): Promise<{
  done: number
  failed: number
}> {
  const fetchImpl = deps.fetchImpl ?? (globalThis.fetch?.bind(globalThis) as typeof fetch | undefined)
  const queue = readQueue()
  const result = { done: 0, failed: 0 }

  // F3 (t_fa05e62a, O8/C-10): 'downloading' persistido é stale POR DEFINIÇÃO
  // (kill mid-download / sessão anterior) — sem reset, a entry ficava presa
  // para sempre (process só pega 'pending', retry pula 'downloading').
  let unstaled = false
  for (const entry of Object.values(queue)) {
    if (entry.status === 'downloading') {
      entry.status = 'pending'
      unstaled = true
    }
  }
  if (unstaled) writeQueue(queue)

  for (const entry of Object.values(queue)) {
    if (entry.status !== 'pending') continue
    if (!fetchImpl) {
      entry.status = 'failed'
      entry.error = 'MEDIA_DL_NO_FETCH'
      continue
    }

    entry.status = 'downloading'
    entry.attempts += 1
    writeQueue(queue)

    try {
      const response = await fetchImpl(entry.url)
      if (!response.ok) throw new Error(`MEDIA_DL_HTTP_${response.status}`)
      const buffer = new Uint8Array(await response.arrayBuffer())
      const hash = await sha256Hex(buffer)
      if (hash !== entry.sha256) throw new Error('MEDIA_DL_SHA256_MISMATCH')

      // cache content-addressed: só existe em disco o que passou na verify
      await deps.saveBlob?.(entry.sha256, buffer)

      delete queue[entry.sha256]
      writeQueue(queue)
      result.done += 1
    } catch (error) {
      // falha EXPLÍCITA (EM-13): mídia pendente, item preservado, retry ok
      entry.status = 'failed'
      entry.error = error instanceof Error ? error.message : String(error)
      writeQueue(queue)
      result.failed += 1
    }
  }

  return result
}

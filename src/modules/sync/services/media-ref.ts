/**
 * sync v2 (PG-054, SPEC §5.4/RF-007): mídia do estado viaja como referência
 * content-addressed — NUNCA como path absoluto de máquina.
 *
 * media_ref = {kind, sha256, name, mime?, bytes?}
 * - blob NUNCA entra em value_json (RF-007; upload é o pipeline existente
 *   com dedupe por hash — B17/D4);
 * - escrita v2 remove `filePath`/`filePaths` absolutos do estado;
 * - estado legado com path absoluto (leitura) ⇒ mídia PENDENTE e o item
 *   é preservado — nunca descartar item por causa de mídia (SPEC §5.4).
 */

export type MediaRefKind = 'video' | 'audio' | 'image'

export interface MediaRef {
  kind: MediaRefKind
  sha256: string
  name: string
  mime?: string
  bytes?: number
}

const SHA256_RE = /^[a-f0-9]{64}$/
const MEDIA_REF_KINDS: ReadonlySet<string> = new Set(['video', 'audio', 'image'])

/** Guard do contrato §5.4. */
export function isMediaRef(value: unknown): value is MediaRef {
  if (typeof value !== 'object' || value === null) return false
  const r = value as Record<string, unknown>
  return (
    typeof r.kind === 'string' &&
    MEDIA_REF_KINDS.has(r.kind) &&
    typeof r.sha256 === 'string' &&
    SHA256_RE.test(r.sha256) &&
    typeof r.name === 'string' &&
    r.name.length >= 1 &&
    r.name.length <= 200 &&
    (r.mime === undefined || typeof r.mime === 'string') &&
    (r.bytes === undefined || (typeof r.bytes === 'number' && Number.isInteger(r.bytes) && r.bytes >= 0))
  )
}

/**
 * RF-009 (dedupe, padrão B17 já provado): uuid determinístico do sha256 —
 * N uploads idênticos = 1 blob por conta (dedupe server-side por hash).
 */
export function mediaRefUploadUuid(sha256: string): string {
  const h = sha256.replace(/-/g, '').padEnd(32, '0').slice(0, 32)
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20, 32)].join('-')
}

/** Path absoluto de máquina (o que JAMAIS entra em value_json v2). */
export function isAbsoluteMachinePath(path: unknown): path is string {
  return (
    typeof path === 'string' &&
    path.length > 0 &&
    (/^([a-zA-Z]:[\\/]|\/|\\\\)/.test(path) || /^file:\/\//i.test(path))
  )
}

/** Resolve o kind a partir do mime/nome (paridade com o pipeline existente). */
export function mediaRefKind(mime?: string, name?: string): MediaRefKind {
  const m = (mime ?? '').toLowerCase()
  if (m.startsWith('audio/')) return 'audio'
  if (m.startsWith('video/')) return 'video'
  if (m.startsWith('image/')) return 'image'
  const n = (name ?? '').toLowerCase()
  if (/\.(mp3|wav|ogg|m4a|aac|flac)$/.test(n)) return 'audio'
  if (/\.(mp4|webm|mkv|avi|mov)$/.test(n)) return 'video'
  return 'image'
}

/**
 * Resolver de mídia local: dado um path do estado, devolve o MediaRef
 * content-addressed (sha256 do arquivo local) ou null quando não dá para
 * resolver (o path é descartado e a mídia fica pendente do lado receptor).
 */
export type MediaRefResolver = (path: string) => MediaRef | null

/**
 * Escrita v2 (RF-007): clona o estado removendo TODO path absoluto de
 * máquina; onde o resolver resolve o arquivo local, entra media_ref.
 * O item é SEMPRE preservado (nunca descartado por causa de mídia).
 */
export function stateForV2Write(value: unknown, resolver: MediaRefResolver = () => null): unknown {
  if (Array.isArray(value)) return value.map((v) => stateForV2Write(v, resolver))
  if (typeof value !== 'object' || value === null) return value

  const obj = value as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) out[k] = stateForV2Write(v, resolver)

  const hasPathFields = 'filePath' in out || 'filePaths' in out
  if (hasPathFields) {
    const refs: MediaRef[] = Array.isArray(out.media_refs) ? (out.media_refs as MediaRef[]).filter(isMediaRef) : []

    const single = out.filePath
    if (typeof single === 'string' && single.length > 0) {
      const ref = resolver(single)
      if (ref) refs.push(ref)
    }
    const many = out.filePaths
    if (Array.isArray(many)) {
      for (const p of many) {
        if (typeof p === 'string' && p.length > 0) {
          const ref = resolver(p)
          if (ref) refs.push(ref)
        }
      }
    }

    // path absoluto de máquina JAMAIS entra em value_json (escrita v2)
    delete out.filePath
    delete out.filePaths
    if (out.isRelativePath === true) delete out.isRelativePath
    if (hasPathFields) out.media_refs = refs
  }

  return out
}

/**
 * Leitura de estado legado (RF-007): coleta os paths absolutos que
 * sobraram num estado aplicado — cada um vira mídia PENDENTE (o item
 * permanece utilizável: letra/texto). Retorna os paths para registro
 * na fila de pendências, sem descartar nada.
 */
export function legacyAbsoluteMediaPaths(value: unknown): string[] {
  const found: string[] = []
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) {
      v.forEach(walk)
      return
    }
    if (typeof v !== 'object' || v === null) return
    const obj = v as Record<string, unknown>
    if (isAbsoluteMachinePath(obj.filePath)) found.push(obj.filePath)
    if (Array.isArray(obj.filePaths)) {
      for (const p of obj.filePaths) if (isAbsoluteMachinePath(p)) found.push(p)
    }
    Object.values(obj).forEach(walk)
  }
  walk(value)
  return found
}

/**
 * Coleta TODOS os media_refs de um estado (aplicado do servidor) — cada
 * um sem arquivo local vira download pendente (RF-008: sha256 é o endereço).
 */
export function collectMediaRefs(value: unknown): MediaRef[] {
  const found: MediaRef[] = []
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) {
      v.forEach(walk)
      return
    }
    if (typeof v !== 'object' || v === null) return
    const obj = v as Record<string, unknown>
    if (Array.isArray(obj.media_refs)) {
      for (const r of obj.media_refs) if (isMediaRef(r)) found.push(r)
    }
    Object.values(obj).forEach(walk)
  }
  walk(value)
  return found
}

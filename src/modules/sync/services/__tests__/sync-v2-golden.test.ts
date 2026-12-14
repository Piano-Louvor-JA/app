import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import envelopeV1Bare from '../../fixtures/sync-v2/envelope-v1-bare.json?raw'
import envelopeV2 from '../../fixtures/sync-v2/envelope-v2.json?raw'
import liturgyPt from '../../fixtures/sync-v2/liturgy-pt.json?raw'
import prefs from '../../fixtures/sync-v2/prefs.json?raw'
import scheduled from '../../fixtures/sync-v2/scheduled.json?raw'
import tombstone from '../../fixtures/sync-v2/tombstone.json?raw'
import manifest from '../../fixtures/sync-v2/MANIFEST.sha256?raw'
import { unwrapEnvelope, ensureEnvelopeV2Json, isSyncEnvelope } from '../sync-v2-envelope'
import { isMediaRef, collectMediaRefs, legacyAbsoluteMediaPaths, stateForV2Write } from '../media-ref'

/**
 * sync v2 PG-054 §8.3 / RF-012: paridade tri-frente por GOLDEN FILES.
 * Fixtures canônicos do repo docs (PR docs#29 — fonte canônica D10);
 * cópia golden versionada AQUI, e o CI compara o wire produzido pelo
 * pipeline do app contra o golden. Divergência = falha (antídoto ao
 * bug 'week'×idioma e à divergência de whitelist).
 */

const RAW: Record<string, string> = {
  'envelope-v1-bare.json': envelopeV1Bare,
  'envelope-v2.json': envelopeV2,
  'liturgy-pt.json': liturgyPt,
  'prefs.json': prefs,
  'scheduled.json': scheduled,
  'tombstone.json': tombstone,
}

describe('golden files tri-frente (SPEC §8.3, RF-012)', () => {
  it('manifest sha256 dos fixtures golden confere (cópia íntegra do docs)', () => {
    for (const line of (manifest as string).trim().split('\n')) {
      const [expected, name] = line.split(/\s+/)
      const actual = createHash('sha256').update(RAW[name!]!, 'utf8').digest('hex')
      expect(actual, `golden divergente: ${name}`).toBe(expected)
    }
  })

  it('todos os fixtures parseiam como itens de lote válidos (B3/B1)', () => {
    for (const [name, raw] of Object.entries(RAW)) {
      const item = JSON.parse(raw) as {
        client_uuid: string
        key: string
        value_json: string
      }
      expect(item.client_uuid.length, name).toBeGreaterThanOrEqual(8)
      expect(item.client_uuid.length, name).toBeLessThanOrEqual(64)
      expect(item.key.length, name).toBeGreaterThanOrEqual(1)
      expect(item.key.length, name).toBeLessThanOrEqual(200)
      expect(item.value_json.length, name).toBeLessThanOrEqual(1_000_000)
      expect(() => JSON.parse(item.value_json), name).not.toThrow()
    }
  })

  it('RF-003: fixtures v2 passam pelo pipeline do app e o wire sai BYTE-idêntico ao golden', () => {
    for (const name of ['envelope-v2.json', 'liturgy-pt.json', 'prefs.json', 'scheduled.json', 'tombstone.json']) {
      const item = JSON.parse(RAW[name]!) as { value_json: string }
      // pipeline de escrita v2 do app: ensureEnvelopeV2 (idêntico ao enqueue→flush)
      const wire = ensureEnvelopeV2Json(item.value_json)
      expect(wire, `wire divergente do golden: ${name}`).toBe(item.value_json)
    }
  })

  it('RF-003/RF-016: fixture bare v1 é lido tolerante e reenviado como v2 (zero perda)', () => {
    const item = JSON.parse(envelopeV1Bare) as { value_json: string }
    const bare = JSON.parse(item.value_json)
    const unwrapped = unwrapEnvelope(bare)
    expect(unwrapped.enveloped).toBe(false)
    const v2 = JSON.parse(ensureEnvelopeV2Json(item.value_json))
    expect(isSyncEnvelope(v2)).toBe(true)
    expect(v2.data).toEqual(bare)
  })

  it('RF-002: key de liturgia é código de idioma (nunca "week" em escrita v2)', () => {
    const liturgy = JSON.parse(liturgyPt) as { key: string }
    expect(liturgy.key).toBe('pt')
    // 'week' só existe como alias legado no fixture v1 bare
    const legacy = JSON.parse(envelopeV1Bare) as { key: string }
    expect(legacy.key).toBe('week')
  })

  it('RF-007: liturgy golden usa media_refs content-addressed (sem path absoluto)', () => {
    const item = JSON.parse(liturgyPt) as { value_json: string }
    const value = JSON.parse(item.value_json)
    const refs = collectMediaRefs(value)
    expect(refs.length).toBe(2)
    for (const ref of refs) expect(isMediaRef(ref)).toBe(true)
    expect(legacyAbsoluteMediaPaths(value)).toEqual([])
  })

  it('RF-012: escrita v2 do app sobre estado com path absoluto remove o path e preserva o item', () => {
    const state = {
      weekdays: {
        sexta: [
          { type: 'music', name: 'Hino 100', filePath: '/home/user/Músicas/hino-100.mp3', filePaths: ['/home/user/Músicas/hino-100.mp3'] },
        ],
      },
      dayNotes: {},
    }
    const v2 = stateForV2Write(state) as typeof state
    const item = v2.weekdays.sexta[0] as Record<string, unknown>
    expect(item.name).toBe('Hino 100') // item PRESERVADO
    expect(item.filePath).toBeUndefined() // path absoluto JAMAIS entra
    expect(item.filePaths).toBeUndefined()
    expect(item.media_refs).toEqual([]) // resolver não resolveu ⇒ mídia pendente no receptor
  })
})

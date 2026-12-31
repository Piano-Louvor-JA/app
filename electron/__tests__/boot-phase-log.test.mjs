// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { createMainLogger } from '../main-log.mjs'
import { BOOT_PHASES, createBootPhaseReporter, normalizeBootPhase } from '../boot-phase-log.mjs'

const roots = []
function tempRoot() {
  const dir = mkdtempSync(path.join(tmpdir(), 'boot-phase-test-'))
  roots.push(dir)
  return dir
}
afterEach(() => {
  while (roots.length) rmSync(roots.pop(), { recursive: true, force: true })
})

describe('boot phase log', () => {
  it('registra as 5 fases obrigatórias no main.log', () => {
    const root = tempRoot()
    const logger = createMainLogger(() => root)
    const report = createBootPhaseReporter(logger)

    expect(BOOT_PHASES).toEqual(['main', 'preload', 'renderer', 'first-paint', 'vue-mount'])
    for (const phase of BOOT_PHASES) report(phase, { t: 12 })

    const text = readFileSync(path.join(root, 'logs', 'main.log'), 'utf8')
    for (const phase of BOOT_PHASES) expect(text).toContain(`boot-phase ${phase}`)
  })

  it('rejeita fase fora da allowlist e campos fora do contrato', () => {
    const root = tempRoot()
    const report = createBootPhaseReporter(createMainLogger(() => root))

    report('evil\nINFO injected', { t: 1 })
    report('preload', { t: 1, token: 'secret-token-value', url: 'https://u:p@x.test/a?token=q1' })

    const text = readFileSync(path.join(root, 'logs', 'main.log'), 'utf8')
    expect(text).not.toContain('injected')
    expect(text).toContain('boot-phase preload t=1')
    expect(text).not.toContain('secret-token-value')
    expect(text).not.toContain('u:p')
    expect(text).not.toContain('q1')
  })

  it('normalizeBootPhase devolve null para fase desconhecida ou tipo errado', () => {
    expect(normalizeBootPhase('renderer')).toBe('renderer')
    expect(normalizeBootPhase('nope')).toBeNull()
    expect(normalizeBootPhase(42)).toBeNull()
  })
})

import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  BUDGETS,
  dirSizeBytes,
  fmtBytes,
  measureBackgrounds,
  measureInitialJs,
  evaluateStaticBudgets,
  evaluateRuntimeBudgets,
} from './perf-budget-gate.mjs'

function distFixture(files) {
  const dir = mkdtempSync(join(tmpdir(), 'perf-gate-'))
  mkdirSync(join(dir, 'assets'), { recursive: true })
  for (const [name, size] of Object.entries(files ?? {})) {
    writeFileSync(join(dir, 'assets', name), Buffer.alloc(size))
  }
  return dir
}

test('dirSizeBytes soma assets recursivamente e tolera diretório ausente', () => {
  const dir = distFixture({ 'a.js': 10, 'b.css': 5 })
  assert.equal(dirSizeBytes(join(dir, 'assets')), 15)
  assert.equal(dirSizeBytes(join(dir, 'nao-existe')), 0)
})

test('measureInitialJs conta entries + vendor eager, ignora chunks lazy', () => {
  const dir = distFixture({
    'index-abc123.js': 100,
    'popup-def456.js': 50,
    'vendor-vue-abc.js': 30,
    'liturgia-hash123.js': 999, // lazy: fora do JS inicial
    'style.css': 10,
  })
  const { bytes } = measureInitialJs(dir)
  assert.equal(bytes, 180)
})

test('measureBackgrounds conta apenas bg-*.webp', () => {
  const dir = distFixture({ 'bg-aurora.webp': 40, 'outra.png': 999, 'bg-x.jpg': 999 })
  assert.equal(measureBackgrounds(dir), 40)
})

test('evaluateStaticBudgets reprova quando um orçamento estoura', () => {
  const ok = evaluateStaticBudgets({
    assetsTotalBytes: 1024,
    backgroundsBytes: 1024,
    initialJsBytes: 1024,
  })
  assert.equal(ok.ok, true)
  assert.deepEqual(ok.failures, [])

  const violated = evaluateStaticBudgets({
    assetsTotalBytes: BUDGETS.assetsTotalBytes + 1,
    backgroundsBytes: 0,
    initialJsBytes: 0,
  })
  assert.equal(violated.ok, false)
  assert.equal(violated.failures.length, 1)
  assert.equal(violated.failures[0].budget, 'assetsTotalBytes')
})

test('evaluateStaticBudgets reprova medição indisponível (null)', () => {
  const result = evaluateStaticBudgets({ assetsTotalBytes: null, backgroundsBytes: 1, initialJsBytes: 1 })
  assert.equal(result.ok, false)
  assert.ok(result.failures.some((f) => f.budget === 'assetsTotalBytes'))
})

test('evaluateRuntimeBudgets: popup heap acima do teto reprova; campos ausentes são skip', () => {
  const skip = evaluateRuntimeBudgets({})
  assert.equal(skip.ok, true)
  assert.deepEqual(skip.checked, [])

  const ok = evaluateRuntimeBudgets({ popupHeapBytes: 20 * 1024 * 1024, rendererHeaps: [30 * 1024 * 1024], maxSessionStorageBytes: 500 })
  assert.equal(ok.ok, true)

  const violated = evaluateRuntimeBudgets({ popupHeapBytes: BUDGETS.popupHeapBytes + 1 })
  assert.equal(violated.ok, false)
  assert.equal(violated.failures[0].budget, 'popupHeapBytes')
})

test('evaluateRuntimeBudgets reprova renderer acima de 100MB e session storage acima de 10KB', () => {
  const result = evaluateRuntimeBudgets({ rendererHeaps: [50 * 1024 * 1024, 120 * 1024 * 1024], maxSessionStorageBytes: 11 * 1024 })
  assert.equal(result.ok, false)
  assert.deepEqual(result.failures.map((f) => f.budget), ['rendererHeapBytes', 'sessionStorageBytes'])
})

test('fmtBytes formata MB/KB/B', () => {
  assert.equal(fmtBytes(3 * 1024 * 1024), '3.00MB')
  assert.equal(fmtBytes(2048), '2.0KB')
  assert.equal(fmtBytes(10), '10B')
  assert.equal(fmtBytes(null), 'n/a')
})

test('runCli --self-test-violation sai com exitCode 1 (evidência do gate vermelho)', async () => {
  const { runCli } = await import('./perf-budget-gate.mjs')
  const dir = distFixture({ 'index-x.js': 100 })
  const report = await runCli(['--dist', dir, '--self-test-violation'])
  assert.equal(report.ok, false)
  assert.equal(report.runtimeResult.failures[0].budget, 'popupHeapBytes')
  assert.equal(process.exitCode, 1)
  process.exitCode = 0
  rmSync(dir, { recursive: true, force: true })
})

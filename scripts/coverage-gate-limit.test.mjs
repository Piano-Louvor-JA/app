import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  coverageMinimumPercent,
  evaluateCoverage,
} from './coverage-gate-limit.mjs'

function summary(pct) {
  const metric = { pct, covered: pct, total: 100 }
  return {
    total: {
      statements: metric,
      branches: metric,
      functions: metric,
      lines: metric,
    },
    'src/example.vue': {
      statements: metric,
      branches: metric,
      functions: metric,
      lines: metric,
    },
  }
}

test('PR para staging usa 50% e os demais caminhos de PR permanecem em 100%', () => {
  assert.equal(
    coverageMinimumPercent({ eventName: 'pull_request', baseRef: 'staging' }),
    50,
  )
  assert.equal(
    coverageMinimumPercent({ eventName: 'pull_request', baseRef: 'main' }),
    100,
  )
  assert.equal(coverageMinimumPercent({ eventName: 'pull_request' }), 100)
  // Em PR o ref é refs/pull/N/merge; só a base decide, nunca a branch de origem.
  assert.equal(
    coverageMinimumPercent({
      eventName: 'pull_request',
      baseRef: 'main',
      ref: 'refs/heads/staging',
    }),
    100,
  )
})

test('push/dispatch na staging usa 50%; main, tags e outras refs ficam em 100%', () => {
  assert.equal(
    coverageMinimumPercent({ eventName: 'push', ref: 'refs/heads/staging' }),
    50,
  )
  assert.equal(
    coverageMinimumPercent({ eventName: 'workflow_dispatch', ref: 'refs/heads/staging' }),
    50,
  )
  assert.equal(
    coverageMinimumPercent({ eventName: 'push', ref: 'refs/heads/main' }),
    100,
  )
  assert.equal(
    coverageMinimumPercent({ eventName: 'workflow_dispatch', ref: 'refs/heads/main' }),
    100,
  )
  assert.equal(
    coverageMinimumPercent({ eventName: 'push', ref: 'refs/tags/staging' }),
    100,
  )
  assert.equal(
    coverageMinimumPercent({ eventName: 'push', ref: 'refs/heads/feat/staging' }),
    100,
  )
  // A base de PR não vaza para push: sem ref de staging, 100%.
  assert.equal(
    coverageMinimumPercent({ eventName: 'push', baseRef: 'staging' }),
    100,
  )
  assert.equal(
    coverageMinimumPercent({ eventName: 'workflow_dispatch', baseRef: '' }),
    100,
  )
  assert.equal(coverageMinimumPercent(), 100)
})

test('medição de 50% passa na staging e falha no caminho de 100%', () => {
  const atFloor = evaluateCoverage(summary(50), 50)
  const belowFloor = evaluateCoverage(summary(49.99), 50)
  const onMain = evaluateCoverage(summary(50), 100)
  const full = evaluateCoverage(summary(100), 100)

  assert.deepEqual(atFloor.failures, [])
  assert.equal(belowFloor.failures.length, 4)
  assert.equal(onMain.failures.length, 4)
  assert.deepEqual(full.failures, [])
})

test('o comando aplica 50% na staging e a exceção 70% da versão 1.32.2 em main', () => {
  const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)))
  const dir = mkdtempSync(join(tmpdir(), 'coverage-gate-'))
  mkdirSync(join(dir, 'scripts'))
  const scriptPath = join(dir, 'scripts', 'coverage-gate-limit.mjs')
  copyFileSync(join(repoRoot, 'scripts/coverage-gate-limit.mjs'), scriptPath)
  writeFileSync(join(dir, 'package.json'), JSON.stringify({version:'1.32.2'}))
  const file = join(dir, 'summary.json')
  writeFileSync(file, JSON.stringify(summary(50)))

  const staging = spawnSync(
    process.execPath,
    [scriptPath, file],
    {
      cwd: repoRoot,
      env: { ...process.env, GITHUB_EVENT_NAME: 'pull_request', PR_BASE_REF: 'staging' },
      encoding: 'utf8',
    },
  )
  assert.equal(staging.status, 0, staging.stderr)
  assert.match(staging.stdout, /Limite de cobertura: 50%/)

  const main = spawnSync(
    process.execPath,
    [scriptPath, file],
    {
      cwd: repoRoot,
      env: { ...process.env, GITHUB_EVENT_NAME: 'pull_request', PR_BASE_REF: 'main' },
      encoding: 'utf8',
    },
  )
  assert.equal(main.status, 1)
  assert.match(main.stdout, /Limite de cobertura: 70%/)
  assert.match(main.stderr, /COBERTURA < 70/)

  const run = (env) =>
    spawnSync(process.execPath, [scriptPath, file], {
      cwd: repoRoot,
      env: { ...process.env, PR_BASE_REF: '', ...env },
      encoding: 'utf8',
    })

  const pushStaging = run({ GITHUB_EVENT_NAME: 'push', EVENT_REF: 'refs/heads/staging' })
  assert.equal(pushStaging.status, 0, pushStaging.stderr)
  assert.match(pushStaging.stdout, /Limite de cobertura: 50%/)
  assert.match(pushStaging.stdout, /ref=refs\/heads\/staging/)

  const pushMain = run({ GITHUB_EVENT_NAME: 'push', EVENT_REF: 'refs/heads/main' })
  assert.equal(pushMain.status, 1)
  assert.match(pushMain.stdout, /Limite de cobertura: 70%/)
  assert.match(pushMain.stderr, /COBERTURA < 70/)
  writeFileSync(file, JSON.stringify(summary(70)))
  const release = run({ GITHUB_EVENT_NAME:'push', EVENT_REF:'refs/heads/main' })
  assert.equal(release.status,0,release.stderr)
  writeFileSync(join(dir,'package.json'),JSON.stringify({version:'1.32.3'}))
  const nextRelease = run({ GITHUB_EVENT_NAME:'push', EVENT_REF:'refs/heads/main' })
  assert.equal(nextRelease.status,1)
  assert.match(nextRelease.stdout,/Limite de cobertura: 100%/)
  const minimum = spawnSync(process.execPath,[scriptPath,'--minimum'],{
    cwd:repoRoot,env:{...process.env,GITHUB_EVENT_NAME:'push',EVENT_REF:'refs/heads/main',PR_BASE_REF:''},encoding:'utf8',
  })
  assert.equal(minimum.status,0,minimum.stderr)
  assert.equal(minimum.stdout.trim(),'100')

})

test('exceção humana de 70% vale somente para v1.32.2 nos caminhos de produção', () => {
  for (const context of [
    {eventName:'pull_request',baseRef:'main'},
    {eventName:'push',ref:'refs/heads/main'},
    {eventName:'workflow_dispatch',ref:'refs/heads/main'},
    {eventName:'push',ref:'refs/tags/v1.32.2'},
    {eventName:'release',ref:'refs/tags/v1.32.2'},
  ]) {
    assert.equal(coverageMinimumPercent({...context,version:'1.32.2'}),70)
    for(const version of ['1.32.1','1.32.3','1.33.1',undefined]) assert.equal(coverageMinimumPercent({...context,version}),100)
  }
  assert.equal(coverageMinimumPercent({eventName:'pull_request',baseRef:'staging',version:'1.32.2'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/tags/v1.32.3',version:'1.32.2'}),100)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/feature',version:'1.32.2'}),100)
  assert.equal(coverageMinimumPercent({eventName:'pull_request',baseRef:'other',version:'1.32.2'}),100)
  assert.deepEqual(evaluateCoverage(summary(70),70).failures,[])
  assert.equal(evaluateCoverage(summary(69.99),70).failures.length,4)
})

test('exceção humana de 30% vale somente para v1.33.0 nos caminhos de produção', () => {
  for (const context of [
    {eventName:'pull_request',baseRef:'main'},
    {eventName:'push',ref:'refs/heads/main'},
    {eventName:'workflow_dispatch',ref:'refs/heads/main'},
    {eventName:'push',ref:'refs/tags/v1.33.0'},
    {eventName:'release',ref:'refs/tags/v1.33.0'},
  ]) {
    assert.equal(coverageMinimumPercent({...context,version:'1.33.0'}),30)
    for(const version of ['1.32.3','1.33.1','1.36.1']) assert.equal(coverageMinimumPercent({...context,version}),100)
  }
  // Staging continua em 50%; tag de outra versão não herda a exceção.
  assert.equal(coverageMinimumPercent({eventName:'pull_request',baseRef:'staging',version:'1.33.0'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/staging',version:'1.33.0'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/tags/v1.32.2',version:'1.33.0'}),100)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/tags/v1.33.0',version:'1.32.2'}),100)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/feature',version:'1.33.0'}),100)
})

test('exceção humana de 50% vale somente para v1.34.0 nos caminhos de produção', () => {
  for (const context of [
    {eventName:'pull_request',baseRef:'main'},
    {eventName:'push',ref:'refs/heads/main'},
    {eventName:'workflow_dispatch',ref:'refs/heads/main'},
    {eventName:'push',ref:'refs/tags/v1.34.0'},
    {eventName:'release',ref:'refs/tags/v1.34.0'},
  ]) {
    assert.equal(coverageMinimumPercent({...context,version:'1.34.0'}),50)
    for(const version of ['1.33.1','1.34.1','1.36.1',undefined]) assert.equal(coverageMinimumPercent({...context,version}),100)
  }
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/tags/v1.33.0',version:'1.34.0'}),100)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/tags/v1.34.0',version:'1.33.0'}),100)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/feature',version:'1.34.0'}),100)
  assert.deepEqual(evaluateCoverage(summary(50),50).failures,[])
  assert.equal(evaluateCoverage(summary(49.99),50).failures.length,4)
})


test('exceção humana v1.35.0: produção 70%, staging 50% e próximas versões 100%', () => {
  for (const context of [
    {eventName:'pull_request',baseRef:'main'},
    {eventName:'push',ref:'refs/heads/main'},
    {eventName:'workflow_dispatch',ref:'refs/heads/main'},
    {eventName:'push',ref:'refs/tags/v1.35.0'},
    {eventName:'release',ref:'refs/tags/v1.35.0'},
  ]) {
    assert.equal(coverageMinimumPercent({...context,version:'1.35.0'}),70)
    for (const version of ['1.35.2','1.36.1','2.0.1',undefined]) {
      assert.equal(coverageMinimumPercent({...context,version}),100)
    }
  }
  assert.equal(coverageMinimumPercent({eventName:'pull_request',baseRef:'staging',version:'1.35.0'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/staging',version:'1.35.0'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/tags/v1.35.1',version:'1.35.0'}),100)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/feature',version:'1.35.0'}),100)
  assert.deepEqual(evaluateCoverage(summary(70),70).failures,[])
  assert.equal(evaluateCoverage(summary(69.99),70).failures.length,4)
})

test('exceção humana v1.35.1: produção 70%, staging 50% e próximas versões 100%', () => {
  for (const context of [
    {eventName:'pull_request',baseRef:'main'},
    {eventName:'push',ref:'refs/heads/main'},
    {eventName:'workflow_dispatch',ref:'refs/heads/main'},
    {eventName:'push',ref:'refs/tags/v1.35.1'},
    {eventName:'release',ref:'refs/tags/v1.35.1'},
  ]) {
    assert.equal(coverageMinimumPercent({...context,version:'1.35.1'}),70)
    for (const version of ['1.35.2','1.36.1','2.0.1',undefined]) {
      assert.equal(coverageMinimumPercent({...context,version}),100)
    }
  }
  assert.equal(coverageMinimumPercent({eventName:'pull_request',baseRef:'staging',version:'1.35.1'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/staging',version:'1.35.1'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/tags/v1.35.2',version:'1.35.1'}),100)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/feature',version:'1.35.1'}),100)
})

test('exceção humana v1.36.0: produção 95%, staging 50% e próximas versões 100%', () => {
  for (const context of [
    {eventName:'pull_request',baseRef:'main'},
    {eventName:'push',ref:'refs/heads/main'},
    {eventName:'workflow_dispatch',ref:'refs/heads/main'},
    {eventName:'push',ref:'refs/tags/v1.36.0'},
    {eventName:'release',ref:'refs/tags/v1.36.0'},
  ]) {
    assert.equal(coverageMinimumPercent({...context,version:'1.36.0'}),95)
    for (const version of ['1.36.1','1.37.3','2.0.1',undefined]) {
      assert.equal(coverageMinimumPercent({...context,version}),100)
    }
  }
  assert.equal(coverageMinimumPercent({eventName:'pull_request',baseRef:'staging',version:'1.36.0'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/staging',version:'1.36.0'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/tags/v1.36.1',version:'1.36.0'}),100)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/feature',version:'1.36.0'}),100)
  assert.deepEqual(evaluateCoverage(summary(95),95).failures,[])
  assert.equal(evaluateCoverage(summary(94.99),95).failures.length,4)
})

test('exceção humana v1.37.0: produção 94%, staging 50% e próximas versões 100%', () => {
  for (const context of [
    {eventName:'pull_request',baseRef:'main'},
    {eventName:'push',ref:'refs/heads/main'},
    {eventName:'workflow_dispatch',ref:'refs/heads/main'},
    {eventName:'push',ref:'refs/tags/v1.37.0'},
    {eventName:'release',ref:'refs/tags/v1.37.0'},
  ]) {
    assert.equal(coverageMinimumPercent({...context,version:'1.37.0'}),94)
    for (const version of ['1.37.3','1.38.2','2.0.1',undefined]) {
      assert.equal(coverageMinimumPercent({...context,version}),100)
    }
  }
  assert.equal(coverageMinimumPercent({eventName:'pull_request',baseRef:'staging',version:'1.37.0'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/staging',version:'1.37.0'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/tags/v1.37.3',version:'1.37.0'}),100)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/feature',version:'1.37.0'}),100)
  assert.deepEqual(evaluateCoverage(summary(94),94).failures,[])
  assert.equal(evaluateCoverage(summary(93.99),94).failures.length,4)
})

test('exceção humana v1.37.1: produção 94%, staging 50% e próximas versões 100%', () => {
  for (const context of [
    {eventName:'pull_request',baseRef:'main'},
    {eventName:'push',ref:'refs/heads/main'},
    {eventName:'workflow_dispatch',ref:'refs/heads/main'},
    {eventName:'push',ref:'refs/tags/v1.37.1'},
    {eventName:'release',ref:'refs/tags/v1.37.1'},
  ]) {
    assert.equal(coverageMinimumPercent({...context,version:'1.37.1'}),94)
    for (const version of ['1.37.3','1.38.2','2.0.1',undefined]) {
      assert.equal(coverageMinimumPercent({...context,version}),100)
    }
  }
  assert.equal(coverageMinimumPercent({eventName:'pull_request',baseRef:'staging',version:'1.37.1'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/staging',version:'1.37.1'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/tags/v1.37.3',version:'1.37.1'}),100)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/feature',version:'1.37.1'}),100)
  assert.deepEqual(evaluateCoverage(summary(94),94).failures,[])
  assert.equal(evaluateCoverage(summary(93.99),94).failures.length,4)
})

test('exceção humana v1.37.2: produção 90%, staging 50% e próximas versões 100%', () => {
  for (const context of [
    {eventName:'pull_request',baseRef:'main'},
    {eventName:'push',ref:'refs/heads/main'},
    {eventName:'workflow_dispatch',ref:'refs/heads/main'},
    {eventName:'push',ref:'refs/tags/v1.37.2'},
    {eventName:'release',ref:'refs/tags/v1.37.2'},
  ]) {
    assert.equal(coverageMinimumPercent({...context,version:'1.37.2'}),90)
    for (const version of ['1.37.3','1.38.2','2.0.1',undefined]) {
      assert.equal(coverageMinimumPercent({...context,version}),100)
    }
  }
  assert.equal(coverageMinimumPercent({eventName:'pull_request',baseRef:'staging',version:'1.37.2'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/staging',version:'1.37.2'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/tags/v1.37.3',version:'1.37.2'}),100)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/feature',version:'1.37.2'}),100)
  assert.deepEqual(evaluateCoverage(summary(90),90).failures,[])
  assert.equal(evaluateCoverage(summary(89.99),90).failures.length,4)
})

test('exceção humana v1.38.0: produção 90%, staging 50% e próximas versões 100%', () => {
  for (const context of [
    {eventName:'pull_request',baseRef:'main'},
    {eventName:'push',ref:'refs/heads/main'},
    {eventName:'workflow_dispatch',ref:'refs/heads/main'},
    {eventName:'push',ref:'refs/tags/v1.38.0'},
    {eventName:'release',ref:'refs/tags/v1.38.0'},
  ]) {
    assert.equal(coverageMinimumPercent({...context,version:'1.38.0'}),90)
    for (const version of ['1.38.2','1.39.0','2.0.1',undefined]) {
      assert.equal(coverageMinimumPercent({...context,version}),100)
    }
  }
  assert.equal(coverageMinimumPercent({eventName:'pull_request',baseRef:'staging',version:'1.38.0'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/staging',version:'1.38.0'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/tags/v1.38.2',version:'1.38.0'}),100)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/feature',version:'1.38.0'}),100)
  assert.deepEqual(evaluateCoverage(summary(90),90).failures,[])
  assert.equal(evaluateCoverage(summary(89.99),90).failures.length,4)
})

test('exceção humana v1.38.1: produção 90%, staging 50% e próximas versões 100%', () => {
  for (const context of [
    {eventName:'pull_request',baseRef:'main'},
    {eventName:'push',ref:'refs/heads/main'},
    {eventName:'workflow_dispatch',ref:'refs/heads/main'},
    {eventName:'push',ref:'refs/tags/v1.38.1'},
    {eventName:'release',ref:'refs/tags/v1.38.1'},
  ]) {
    assert.equal(coverageMinimumPercent({...context,version:'1.38.1'}),90)
    for (const version of ['1.38.2','1.39.0','2.0.1',undefined]) {
      assert.equal(coverageMinimumPercent({...context,version}),100)
    }
  }
  assert.equal(coverageMinimumPercent({eventName:'pull_request',baseRef:'staging',version:'1.38.1'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/staging',version:'1.38.1'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/tags/v1.38.2',version:'1.38.1'}),100)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/feature',version:'1.38.1'}),100)
  assert.deepEqual(evaluateCoverage(summary(90),90).failures,[])
  assert.equal(evaluateCoverage(summary(89.99),90).failures.length,4)
})

test('exceção humana v2.0.0: produção 83%, staging 50% e próximas versões 100%', () => {
  for (const context of [
    {eventName:'pull_request',baseRef:'main'},
    {eventName:'push',ref:'refs/heads/main'},
    {eventName:'workflow_dispatch',ref:'refs/heads/main'},
    {eventName:'push',ref:'refs/tags/v2.0.0'},
    {eventName:'release',ref:'refs/tags/v2.0.0'},
  ]) {
    assert.equal(coverageMinimumPercent({...context,version:'2.0.0'}),83)
    for (const version of ['2.0.1','2.1.1','3.0.0',undefined]) {
      assert.equal(coverageMinimumPercent({...context,version}),100)
    }
  }
  assert.equal(coverageMinimumPercent({eventName:'pull_request',baseRef:'staging',version:'2.0.0'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/staging',version:'2.0.0'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/tags/v2.0.1',version:'2.0.0'}),100)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/feature',version:'2.0.0'}),100)
  assert.deepEqual(evaluateCoverage(summary(83),83).failures,[])
  assert.equal(evaluateCoverage(summary(82.99),83).failures.length,4)
})

test('exceção humana v2.1.0: produção 83%, staging 50% e próximas versões 100%', () => {
  for (const context of [
    {eventName:'pull_request',baseRef:'main'},
    {eventName:'push',ref:'refs/heads/main'},
    {eventName:'workflow_dispatch',ref:'refs/heads/main'},
    {eventName:'push',ref:'refs/tags/v2.1.0'},
    {eventName:'release',ref:'refs/tags/v2.1.0'},
  ]) {
    assert.equal(coverageMinimumPercent({...context,version:'2.1.0'}),83)
    for (const version of ['2.1.1','2.2.0','3.0.0',undefined]) {
      assert.equal(coverageMinimumPercent({...context,version}),100)
    }
  }
  assert.equal(coverageMinimumPercent({eventName:'pull_request',baseRef:'staging',version:'2.1.0'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/staging',version:'2.1.0'}),50)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/tags/v2.1.1',version:'2.1.0'}),100)
  assert.equal(coverageMinimumPercent({eventName:'push',ref:'refs/heads/feature',version:'2.1.0'}),100)
  assert.deepEqual(evaluateCoverage(summary(83),83).failures,[])
  assert.equal(evaluateCoverage(summary(82.99),83).failures.length,4)
})

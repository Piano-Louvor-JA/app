#!/usr/bin/env node
/**
 * S5 — Performance Budget Gate.
 *
 * Mede em um build/árvore PR e reprova quando um orçamento é estourado:
 *  - `dist/` estático: assets totais, backgrounds (bg) e JS inicial (bundle init)
 *  - runtime (opcional, exige app Electron com CDP em --cdp-port): heap pós-GC
 *    da janela popup, RSS/heap por renderer, Session Storage por janela
 *
 * Usage:
 *   node scripts/perf-budget-gate.mjs [--dist dist] [--report out.json]
 *   PERF_CDP_URL=http://127.0.0.1:9222 node scripts/perf-budget-gate.mjs ...
 *   node scripts/perf-budget-gate.mjs --self-test-violation   (evidência de gate vermelho)
 *
 * Baselines linux congeladas nos cards S1-S4 (29-30/11). Execuções em win/mac
 * sem baseline ficam warn-only até a primeira coleta (flag --enforce).
 */
import { readdirSync, statSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

/** Orçamentos em bytes (S5, comentários de 30/11 do Rafael). */
export const BUDGETS = Object.freeze({
  /** dist/assets total ≤ 30MB (S3). */
  assetsTotalBytes: 30 * 1024 * 1024,
  /** Backgrounds (WebP, S3) ≤ 2MB. */
  backgroundsBytes: 2 * 1024 * 1024,
  /** JS inicial (entry + chunks eager; S4) ≤ 1,8MB. */
  initialJsBytes: 1.8 * 1024 * 1024,
  /** Heap popup pós-GC warm (S2) ≤ 40MB. */
  popupHeapBytes: 40 * 1024 * 1024,
  /** Heap por renderer (evidência 29/11 alvo < 90MB; margem card S5 100MB) ≤ 100MB. */
  rendererHeapBytes: 100 * 1024 * 1024,
  /** Session Storage por janela (S1) ≤ 10KB. */
  sessionStorageBytes: 10 * 1024,
  /** Teto do disk cache do Chromium no userData (main.mjs S5) = 256MB. */
  diskCacheCeilingBytes: 256 * 1024 * 1024,
})

const MB = 1024 * 1024
const KB = 1024

export function fmtBytes(bytes) {
  if (bytes == null || !Number.isFinite(bytes)) return 'n/a'
  if (bytes >= MB) return `${(bytes / MB).toFixed(2)}MB`
  if (bytes >= KB) return `${(bytes / KB).toFixed(1)}KB`
  return `${Math.max(0, Math.round(bytes))}B`
}

/** Soma recursiva de bytes de um diretório (arquivos somem no meio: ignora). */
export function dirSizeBytes(dir) {
  let total = 0
  let stack = [dir]
  while (stack.length) {
    const current = stack.pop()
    let entries
    try {
      entries = readdirSync(current, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const full = join(current, entry.name)
      if (entry.isDirectory()) stack.push(full)
      else {
        try { total += statSync(full).size } catch { /* arquivo sumiu: ignora */ }
      }
    }
  }
  return total
}

/**
 * JS inicial: entry chunks do index/popup (não lazy). Heurística do Vite:
 * entry = `index-*.js`/`popup-*.js`; lazy = demais `*.js` com hash de rota.
 * Vendor chunks eager (manualChunks do S4) contam porque são carregados no boot.
 */
export function measureInitialJs(distDir) {
  const assets = safeList(join(distDir, 'assets'))
  let initial = 0
  const files = []
  for (const name of assets) {
    if (!name.endsWith('.js')) continue
    // Entradas têm prefixo index-/popup-; vendors eager têm prefixo vendor-.
    if (/^(index|popup)-[\w-]*\.js$/.test(name) || /^vendor-[\w-]*\.js$/.test(name)) {
      const size = statSync(join(distDir, 'assets', name)).size
      initial += size
      files.push({ name, size })
    }
  }
  return { bytes: initial, files }
}

export function measureBackgrounds(distDir) {
  // S3: backgrounds ficam em assets com prefixo bg- (WebP).
  const assets = safeList(join(distDir, 'assets'))
  let bytes = 0
  for (const name of assets) {
    if (/^bg-.*\.webp$/i.test(name)) {
      try { bytes += statSync(join(distDir, 'assets', name)).size } catch { /* ignora */ }
    }
  }
  return bytes
}

function safeList(dir) {
  try { return readdirSync(dir) } catch { return [] }
}

/**
 * Avalia as medições estáticas contra os orçamentos.
 * @returns {{ ok: boolean, failures: Array<{budget: string, value: number, limit: number}>, measurements: object }}
 */
export function evaluateStaticBudgets(measurements) {
  const checks = [
    ['assetsTotalBytes', measurements.assetsTotalBytes, 'assets totais (dist/assets)'],
    ['backgroundsBytes', measurements.backgroundsBytes, 'backgrounds'],
    ['initialJsBytes', measurements.initialJsBytes, 'JS inicial'],
  ]
  const failures = []
  for (const [budget, value, label] of checks) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      failures.push({ budget, value: null, limit: BUDGETS[budget], label: `${label} — medição indisponível` })
      continue
    }
    if (value > BUDGETS[budget]) {
      failures.push({ budget, value, limit: BUDGETS[budget], label: `${label} ${fmtBytes(value)} > ${fmtBytes(BUDGETS[budget])}` })
    }
  }
  return { ok: failures.length === 0, failures, measurements }
}

/** Avalia probes de runtime (CDP). Campos ausentes = skip (warn). */
export function evaluateRuntimeBudgets(probes) {
  const failures = []
  const checked = []
  if (typeof probes?.popupHeapBytes === 'number') {
    checked.push('popupHeapBytes')
    if (probes.popupHeapBytes > BUDGETS.popupHeapBytes) {
      failures.push({ budget: 'popupHeapBytes', value: probes.popupHeapBytes, limit: BUDGETS.popupHeapBytes, label: `heap popup pós-GC ${fmtBytes(probes.popupHeapBytes)} > ${fmtBytes(BUDGETS.popupHeapBytes)}` })
    }
  }
  for (const [i, heap] of (probes?.rendererHeaps ?? []).entries()) {
    if (typeof heap !== 'number') continue
    checked.push(`rendererHeapBytes[${i}]`)
    if (heap > BUDGETS.rendererHeapBytes) {
      failures.push({ budget: 'rendererHeapBytes', value: heap, limit: BUDGETS.rendererHeapBytes, label: `renderer #${i + 1} heap ${fmtBytes(heap)} > ${fmtBytes(BUDGETS.rendererHeapBytes)}` })
    }
  }
  if (typeof probes?.maxSessionStorageBytes === 'number') {
    checked.push('maxSessionStorageBytes')
    if (probes.maxSessionStorageBytes > BUDGETS.sessionStorageBytes) {
      failures.push({ budget: 'sessionStorageBytes', value: probes.maxSessionStorageBytes, limit: BUDGETS.sessionStorageBytes, label: `session storage ${fmtBytes(probes.maxSessionStorageBytes)} > ${fmtBytes(BUDGETS.sessionStorageBytes)}` })
    }
  }
  return { ok: failures.length === 0, failures, checked }
}

// ---------------------------------------------------------------------------
// Probes CDP (runtime) — falham soft quando o app não está com CDP aberto.
// ---------------------------------------------------------------------------
const CDP_DEFAULT = process.env.PERF_CDP_URL ?? 'http://127.0.0.1:9222'

async function fetchJson(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status} em ${url}`)
  return res.json()
}

/** Conecta no CDP, varre páginas, coleta heap pós-GC + session storage por janela. */
export async function collectCdpProbes(cdpUrl = CDP_DEFAULT) {
  const pages = await fetchJson(`${cdpUrl}/json/list`)
  const pageTargets = pages.filter((t) => t.type === 'page')
  const WS = globalThis.WebSocket
  if (!WS) throw new Error('WebSocket global indisponível (Node >= 22 requerido)')

  const send = (ws, id, method, params = {}) => new Promise((resolve, reject) => {
    const onMessage = (ev) => {
      // Node (undici) entrega MessageEvent: payload JSON vem em ev.data.
      if (typeof ev.data !== 'string') return
      let msg
      try { msg = JSON.parse(ev.data) } catch { return }
      if (msg.id === id) {
        ws.removeEventListener('message', onMessage)
        if (msg.error) reject(new Error(JSON.stringify(msg.error)))
        else resolve(msg.result)
      }
    }
    ws.addEventListener('message', onMessage)
    ws.send(JSON.stringify({ id, method, params }))
  })

  const results = []
  for (const target of pageTargets) {
    const ws = new WS(target.webSocketDebuggerUrl)
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error(`CDP connect fail: ${target.url}`)) })
    try {
      await send(ws, 1, 'Runtime.enable')
      await send(ws, 2, 'HeapProfiler.collectGarbage')
      const heap = await send(ws, 3, 'Runtime.evaluate', {
        expression: 'performance.memory ? performance.memory.usedJSHeapSize : null',
        returnByValue: true,
      })
      const storage = await send(ws, 4, 'Runtime.evaluate', {
        expression: '(() => { try { let b = 0; for (let i = 0; i < sessionStorage.length; i++) { const k = sessionStorage.key(i); b += (k.length + (sessionStorage.getItem(k) ?? "").length) * 2 } return b } catch { return null } })()',
        returnByValue: true,
      })
      results.push({
        url: target.url,
        heapBytes: heap.result?.value ?? null,
        sessionStorageBytes: storage.result?.value ?? null,
      })
    } finally {
      ws.close()
    }
  }

  const popup = results.find((r) => /popup\.html/.test(r.url ?? ''))
  const rendererHeaps = results.map((r) => r.heapBytes).filter((v) => typeof v === 'number')
  const storageValues = results.map((r) => r.sessionStorageBytes).filter((v) => typeof v === 'number')
  return {
    pages: results,
    popupHeapBytes: popup?.heapBytes ?? null,
    rendererHeaps,
    maxSessionStorageBytes: storageValues.length ? Math.max(...storageValues) : null,
  }
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const args = { dist: 'dist', report: null, enforce: process.env.PERF_ENFORCE === '1', selfTestViolation: false }
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--dist') args.dist = argv[i + 1] ?? 'dist'
    else if (argv[i] === '--report') args.report = argv[i + 1] ?? null
    else if (argv[i] === '--enforce') args.enforce = true
    else if (argv[i] === '--self-test-violation') args.selfTestViolation = true
  }
  return args
}

export async function runCli(argv = process.argv.slice(2)) {
  const args = parseArgs(argv)
  const assetsDir = join(args.dist, 'assets')
  const measurements = {
    assetsTotalBytes: existsSync(assetsDir) ? dirSizeBytes(assetsDir) : null,
    backgroundsBytes: existsSync(assetsDir) ? measureBackgrounds(args.dist) : null,
    initialJsBytes: existsSync(assetsDir) ? measureInitialJs(args.dist).bytes : null,
  }
  const staticResult = evaluateStaticBudgets(measurements)

  let runtimeResult = null
  if (args.selfTestViolation) {
    // Evidência do gate vermelho: injeta violação artificial (usada no CI para
    // provar que a reprovação funciona — ace #2 do card S5).
    runtimeResult = evaluateRuntimeBudgets({ popupHeapBytes: BUDGETS.popupHeapBytes + 1 })
  } else {
    try {
      const probes = await collectCdpProbes()
      runtimeResult = evaluateRuntimeBudgets(probes)
    } catch (error) {
      console.warn(`[perf-gate] probes CDP indisponíveis (${error.message}) — gate estático only`)
    }
  }

  const ok = staticResult.ok && (runtimeResult ? runtimeResult.ok : true)
  const report = { ok, budgets: BUDGETS, staticResult, runtimeResult, generatedAt: new Date().toISOString() }

  console.log(`[perf-gate] dist=${args.dist}`)
  console.log(`  assets totais: ${fmtBytes(measurements.assetsTotalBytes)} (≤ ${fmtBytes(BUDGETS.assetsTotalBytes)})`)
  console.log(`  backgrounds:   ${fmtBytes(measurements.backgroundsBytes)} (≤ ${fmtBytes(BUDGETS.backgroundsBytes)})`)
  console.log(`  JS inicial:    ${fmtBytes(measurements.initialJsBytes)} (≤ ${fmtBytes(BUDGETS.initialJsBytes)})`)
  if (runtimeResult) {
    for (const f of runtimeResult.failures) console.log(`  ✗ ${f.label}`)
  }
  for (const f of staticResult.failures) console.log(`  ✗ ${f.label}`)

  if (args.report) writeFileSync(args.report, JSON.stringify(report, null, 2), 'utf8')

  if (!ok) {
    console.error('[perf-gate] FALHOU — orçamento de performance estourado')
    process.exitCode = 1
  } else {
    console.log('[perf-gate] PASSOU')
  }
  return report
}

const __isMain = (() => {
  try {
    const selfPath = new URL(import.meta.url).pathname
    const argv1 = process.argv[1] ? new URL(`file://${process.argv[1]}`).pathname : null
    return argv1 === selfPath
  } catch {
    return false
  }
})()

if (__isMain) {
  runCli().catch((error) => {
    console.error('[perf-gate] erro fatal:', error)
    process.exit(1)
  })
}

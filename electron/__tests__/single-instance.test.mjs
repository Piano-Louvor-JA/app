// @vitest-environment node
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

import {
  FOCUS_MESSAGE,
  GLOBAL_LOCK_ID,
  MULTI_INSTANCE_ENV,
  SINGLE_INSTANCE_EXIT_CODE,
  acquireGlobalLock,
  isPidAlive,
  lockFilePath,
  requestFocusFromSecondInstance,
  shouldBypassGlobalLock,
} from '../single-instance.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const childPath = path.join(here, 'single-instance-child.mjs')
const scratch = []

function tmpdir() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'si-test-'))
  scratch.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** PID de um processo que JÁ morreu (pid real, não inventado). */
function deadPid() {
  const child = spawnSync(process.execPath, ['-e', 'process.exit(0)'])
  return child.pid
}

describe('shouldBypassGlobalLock', () => {
  it('bypass apenas com valor "1"', () => {
    expect(shouldBypassGlobalLock({ [MULTI_INSTANCE_ENV]: '1' })).toBe(true)
    expect(shouldBypassGlobalLock({ [MULTI_INSTANCE_ENV]: '0' })).toBe(false)
    expect(shouldBypassGlobalLock({})).toBe(false)
    expect(shouldBypassGlobalLock()).toBe(false)
  })
})

describe('isPidAlive', () => {
  it('processo atual vive; PID morto não', () => {
    expect(isPidAlive(process.pid)).toBe(true)
    expect(isPidAlive(deadPid())).toBe(false)
  })
})

describe('lockFilePath', () => {
  it('arquivo do lock no tmpdir com id global', () => {
    expect(lockFilePath('/tmp/x')).toBe(path.join('/tmp/x', `${GLOBAL_LOCK_ID}.lock`))
  })
})

describe('acquireGlobalLock — linux (socket abstrato real)', () => {
  it.skipIf(process.platform !== 'linux')('primeira adquire, segunda falha, re-adquire após release', async () => {
    const first = await acquireGlobalLock({ platform: 'linux', retryCount: 1, retryMs: 1 })
    expect(first.ok).toBe(true)
    const second = await acquireGlobalLock({ platform: 'linux', retryCount: 1, retryMs: 1 })
    expect(second.ok).toBe(false)
    first.release()
    const third = await acquireGlobalLock({ platform: 'linux', retryCount: 1, retryMs: 1 })
    expect(third.ok).toBe(true)
    third.release()
  })

  it.skipIf(process.platform !== 'linux')('requestFocusFromSecondInstance dispara onFocus da 1ª instância', async () => {
    const first = await acquireGlobalLock({ platform: 'linux' })
    expect(first.ok).toBe(true)
    let focused = 0
    first.onFocus(() => { focused += 1 })
    await expect(requestFocusFromSecondInstance({ platform: 'linux', timeoutMs: 1_000 })).resolves.toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(focused).toBe(1)
    first.release()
  })
})

describe('acquireGlobalLock — arquivo+PID (win32/darwin)', () => {
  it('dono vivo bloqueia; PID morto (lock órfão) é roubado', async () => {
    const dir = tmpdir()
    const file = lockFilePath(dir)

    const first = await acquireGlobalLock({ platform: 'win32', tmpdir: dir, pid: process.pid, retryCount: 1, retryMs: 1 })
    expect(first.ok).toBe(true)
    expect(readFileSync(file, 'utf8').trim()).toBe(String(process.pid))

    const second = await acquireGlobalLock({ platform: 'win32', tmpdir: dir, pid: process.pid + 1, retryCount: 1, retryMs: 1 })
    expect(second.ok).toBe(false) // dono (nós) vivo

    first.release()
    expect(existsSync(file)).toBe(false)

    // Lock órfão: dono morto → nova instância rouba. (dir vem de mkdtempSync;
    // write→read sequencial no mesmo teste, sem concorrência real.)
    // lgtm[js/insecure-temporary-file] lgtm[js/file-system-race]
    writeFileSync(file, String(deadPid()))
    const stolen = await acquireGlobalLock({ platform: 'darwin', tmpdir: dir, pid: process.pid, retryCount: 1, retryMs: 1 })
    expect(stolen.ok).toBe(true)
    expect(readFileSync(file, 'utf8').trim()).toBe(String(process.pid))
    stolen.release()
    expect(existsSync(file)).toBe(false)
  })

  it('release não remove lock roubado por outra instância', async () => {
    const dir = tmpdir()
    const file = lockFilePath(dir)
    const otherPid = process.pid + 10
    const first = await acquireGlobalLock({ platform: 'win32', tmpdir: dir, pid: process.pid, retryCount: 1, retryMs: 1 })
    expect(first.ok).toBe(true)
    // Outra instância roubou (simulado: lock órfão + nova escrita). (dir de
    // mkdtempSync; fixture de teste, sem dado sensível.)
    // lgtm[js/insecure-temporary-file]
    writeFileSync(file, String(otherPid))
    first.release()
    expect(readFileSync(file, 'utf8').trim()).toBe(String(otherPid))
  })

  it('onFocus é no-op em arquivo (Electron cobre mesmo user-data)', async () => {
    const dir = tmpdir()
    const lock = await acquireGlobalLock({ platform: 'win32', tmpdir: dir, retryCount: 1, retryMs: 1 })
    expect(lock.ok).toBe(true)
    expect(() => lock.onFocus(() => {})).not.toThrow()
    lock.release()
  })
})

describe('requestFocusFromSecondInstance fora do Linux', () => {
  it('resolve false (sem canal de foco por arquivo)', async () => {
    await expect(requestFocusFromSecondInstance({ platform: 'win32' })).resolves.toBe(false)
    await expect(requestFocusFromSecondInstance({ platform: 'darwin' })).resolves.toBe(false)
  })
})

describe('multi-processo real (Linux): 2ª instância sai com exit 23 e foca a 1ª', () => {
  it.skipIf(process.platform !== 'linux')('hold → second: exit code 23 + focus-received no hold', async () => {
    const dir = tmpdir()
    const hold = spawn(process.execPath, [childPath, 'hold', dir], { stdio: ['ignore', 'pipe', 'inherit'] })
    let holdLog = ''
    hold.stdout.on('data', (chunk) => { holdLog += String(chunk) })
    // Exit promises no spawn: anexar 'exit' DEPOIS pode perder o evento (race).
    const holdExit = new Promise((resolve) => hold.on('exit', resolve))
    await new Promise((resolve, reject) => {
      const timer = setInterval(() => {
        if (holdLog.includes('hold-acquired')) { clearInterval(timer); resolve() }
      }, 50)
      setTimeout(() => { clearInterval(timer); reject(new Error(`hold não adquiriu lock: ${holdLog}`)) }, 5_000)
    })

    const second = spawn(process.execPath, [childPath, 'second', dir], { stdio: 'ignore' })
    const secondCode = await new Promise((resolve) => second.on('exit', resolve))
    expect(secondCode).toBe(SINGLE_INSTANCE_EXIT_CODE)

    await new Promise((resolve, reject) => {
      const timer = setInterval(() => {
        if (holdLog.includes('focus-received')) { clearInterval(timer); resolve() }
      }, 50)
      setTimeout(() => { clearInterval(timer); reject(new Error(`foco não recebido: ${holdLog}`)) }, 5_000)
    })
    const holdCode = await holdExit
    expect(holdCode).toBe(0)
  }, 20_000)
})

describe('constantes de contrato', () => {
  it('exit code e mensagem documentados', () => {
    expect(SINGLE_INSTANCE_EXIT_CODE).toBe(23)
    expect(FOCUS_MESSAGE).toBe('focus')
  })
})

// Lock global de instância única — INDEPENDENTE de user-data-dir.
//
// O requestSingleInstanceLock() do Electron é por user-data-dir: builds com
// --user-data-dir diferente (dev, snap, flatpak, NSIS) contornam. Este lock é
// por usuário no sistema inteiro:
//   - Linux: socket ABSTRATO (namespace \0) — morre com o processo, sem arquivo.
//   - win32/darwin: arquivo + PID em tmpdir (por usuário), com reaproveitamento
//     de lock órfão (PID morto). Mutex Win32 nativo exigiria FFI nativo —
//     desproporcional; o arquivo+cobertura de PID cobre o mesmo caso de uso.
//
// Bypass consciente (dev multi-janela, CI): PIANO_MULTI_INSTANCE=1.
// O socket também serve de canal de foco: a 2ª instância manda "focus" e a
// 1ª foca a janela principal (no Electron, "second-instance" só dispara com
// o MESMO user-data-dir; com user-data diferente este canal é o único).

import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'

/** Exit code exclusivo: "outra instância está rodando". Documentado em packaging/COEXISTENCIA.md. */
export const SINGLE_INSTANCE_EXIT_CODE = 23
/** Env de bypass consciente (dev/CI). Qualquer valor "1". */
export const MULTI_INSTANCE_ENV = 'PIANO_MULTI_INSTANCE'
/** Identificador do lock global (nome do socket abstrato / do arquivo). */
export const GLOBAL_LOCK_ID = 'louvorja-piano-global'
/** Mensagem enviada pela 2ª instância para a 1ª focar a janela. */
export const FOCUS_MESSAGE = 'focus'
/** Retentativas: janela para um processo antigo (relançamento X11) liberar o lock. */
export const LOCK_RETRY_COUNT = 14
export const LOCK_RETRY_MS = 150

export function shouldBypassGlobalLock(env = process.env) {
  return env?.[MULTI_INSTANCE_ENV] === '1'
}

export function isPidAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    // EPERM: processo existe mas é de outro dono (não mata) → vivo.
    return error?.code === 'EPERM'
  }
}

export function lockFilePath(tmpdir = os.tmpdir()) {
  return path.join(tmpdir, `${GLOBAL_LOCK_ID}.lock`)
}

function listenAbstract(netImpl) {
  return new Promise((resolve) => {
    const server = netImpl.createServer()
    // Socket abstrato: sem arquivo, morre com o processo (sem lock órfão).
    server.once('error', () => resolve(null))
    server.listen(`\0${GLOBAL_LOCK_ID}`, () => resolve(server))
  })
}

function readLockOwner(fsImpl, file) {
  try {
    return fsImpl.readFileSync(file, 'utf8').trim()
  } catch {
    return ''
  }
}

/** Tenta pegar o lock via arquivo+PID. Retorna true se esta instância o possui. */
function tryFileLock(fsImpl, file, pid, killCheck = isPidAlive) {
  const owner = readLockOwner(fsImpl, file)
  const ownerPid = Number(owner)
  if (owner && Number.isInteger(ownerPid) && ownerPid > 0 && killCheck(ownerPid)) {
    return false // dono vivo
  }
  // Lock órfão ou ausente: escreve atômico (tmp+rename) e confere posse.
  // Nome fixo é INTENCIONAL: o lock precisa ser previsível para coordenar
  // processos distintos. Conteúdo = apenas PID (não sensível); escrita 0600
  // e rename atômico mitigam ataque de symlink no tmpdir.
  const tmp = `${file}.${pid}.tmp` // lgtm[js/insecure-temporary-file]
  fsImpl.mkdirSync(path.dirname(file), { recursive: true })
  fsImpl.writeFileSync(tmp, String(pid), { mode: 0o600 })
  fsImpl.renameSync(tmp, file)
  return readLockOwner(fsImpl, file) === String(pid)
}

/**
 * Adquire o lock global de instância única.
 * @returns {Promise<{ok: true, release: () => void, onFocus: (cb: () => void) => void} | {ok: false}>}
 *   `{ ok: false }` → outra instância vive: focá-la (requestFocusFromSecondInstance)
 *   e sair com SINGLE_INSTANCE_EXIT_CODE.
 */
export async function acquireGlobalLock({
  platform = process.platform,
  tmpdir = os.tmpdir(),
  netImpl = net,
  fsImpl = fs,
  pid = process.pid,
  killCheck = isPidAlive,
  retryCount = LOCK_RETRY_COUNT,
  retryMs = LOCK_RETRY_MS,
} = {}) {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  if (platform === 'linux') {
    for (let attempt = 0; attempt < Math.max(1, retryCount); attempt += 1) {
      const server = await listenAbstract(netImpl)
      if (server) {
        let focusHandler = () => {}
        /** Conexões vivas — destruídas no release para desocupar o nome. */
        const sockets = new Set()
        server.on('connection', (socket) => {
          sockets.add(socket)
          socket.on('close', () => sockets.delete(socket))
          socket.on('data', (data) => {
            if (String(data).trim() === FOCUS_MESSAGE) {
              focusHandler()
              // Ack: cliente resolve o envio pelo 'data' de volta.
              socket.end('ok\n')
            }
          })
          socket.on('error', () => {})
        })
        return {
          ok: true,
          release() {
            for (const socket of sockets) socket.destroy()
            if (server.listening) server.close()
          },
          onFocus(callback) {
            focusHandler = callback
          },
        }
      }
      if (attempt === retryCount - 1) return { ok: false }
      await sleep(retryMs)
    }
    return { ok: false }
  }

  // win32 / darwin: arquivo + PID em tmpdir (por usuário, não por user-data).
  const file = lockFilePath(tmpdir)
  for (let attempt = 0; attempt < Math.max(1, retryCount); attempt += 1) {
    if (tryFileLock(fsImpl, file, pid, killCheck)) {
      return {
        ok: true,
        release() {
          // Só remove se ainda é nosso (2ª instância pode ter roubado lock órfão).
          if (readLockOwner(fsImpl, file) === String(pid)) {
            try { fsImpl.rmSync(file, { force: true }) } catch { /* best-effort */ }
          }
        },
        // Canal de foco por arquivo não existe: Electron cobre o caso
        // same-user-data; caso cross-user-data só sai (documentado).
        onFocus() {},
      }
    }
    if (attempt === retryCount - 1) return { ok: false }
    await sleep(retryMs)
  }
  return { ok: false }
}

/**
 * Best-effort: pede à instância que detém o lock para focar a janela.
 * Só há canal no Linux (socket abstrato). Resolve true se entregue.
 */
export function requestFocusFromSecondInstance({ platform = process.platform, netImpl = net, timeoutMs = 2_000 } = {}) {
  if (platform !== 'linux') return Promise.resolve(false)
  return new Promise((resolve) => {
    const socket = netImpl.connect(`\0${GLOBAL_LOCK_ID}`)
    const finish = (ok) => {
      socket.destroy()
      resolve(ok)
    }
    socket.setTimeout(timeoutMs, () => finish(false))
    socket.once('connect', () => socket.write(`${FOCUS_MESSAGE}\n`))
    socket.once('data', () => finish(true))
    socket.once('error', () => finish(false))
    socket.once('close', () => finish(false))
  })
}

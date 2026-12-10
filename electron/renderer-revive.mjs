/**
 * Revive renderers mortos (crash/OOM do processo) sem janela zumbi.
 *
 * Caso real 06/12: renderer caiu (pressão de memória/swap 100%), o Electron
 * main não recarregou a webContents e as 4 janelas ficaram congeladas —
 * usuário viu "app travado". Sem este watcher, qualquer morte de renderer
 * é permanente até reiniciar o app.
 *
 * Guarda anti crash-loop: máx REVIVE_LIMIT reloads por webContents em
 * REVIVE_WINDOW_MS; acima disso desiste (log) para não virar loop
 * crash-reload infinito.
 */

const REVIVE_LIMIT = 5
const REVIVE_WINDOW_MS = 120_000

const reviveByContents = new Map()

/** Testável: decide se esta webContents pode ser revivida agora. */
export function shouldReviveRenderer(key, now = Date.now()) {
  const cutoff = now - REVIVE_WINDOW_MS
  const stamps = (reviveByContents.get(key) ?? []).filter((t) => t > cutoff)
  if (stamps.length >= REVIVE_LIMIT) return false
  stamps.push(now)
  reviveByContents.set(key, stamps)
  return true
}

/** Registra o watcher global. `emitter` = app (Electron); `log` opcional. */
export function watchRendererRevive(emitter, log = () => {}) {
  emitter.on('web-contents-created', (_event, contents) => {
    if (!contents || typeof contents.on !== 'function') return
    contents.on('render-process-gone', (_ev, details) => {
      try {
        if (contents.isDestroyed?.()) return
        const key = contents.id ?? 0
        const reason = details?.reason ?? 'unknown'
        if (!shouldReviveRenderer(key)) {
          log(`renderer-revive: crash-loop detectado (id=${key}, reason=${reason}); não recarregando`)
          return
        }
        log(`renderer-revive: renderer caiu (id=${key}, reason=${reason}); recarregando`)
        contents.reload()
      } catch (error) {
        log(`renderer-revive: falha ao recarregar: ${error}`)
      }
    })
  })
}

/* v8 ignore next -- test hook */
export function resetReviveStateForTests() {
  reviveByContents.clear()
}

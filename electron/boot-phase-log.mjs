// Fases de boot persistidas no main.log (sanitizado via createMainLogger).
// Allowlist estrita: nada que não seja fase conhecida + número t inteiro é escrito.
export const BOOT_PHASES = Object.freeze(['main', 'preload', 'renderer', 'first-paint', 'vue-mount'])

export function normalizeBootPhase(phase) {
  return typeof phase === 'string' && BOOT_PHASES.includes(phase) ? phase : null
}

function normalizeT(t) {
  return Number.isSafeInteger(t) && t >= 0 && t < 1e9 ? t : null
}

export function createBootPhaseReporter(logger) {
  return function report(phase, detail = {}) {
    const name = normalizeBootPhase(phase)
    if (!name) return false
    const t = normalizeT(detail?.t)
    logger.info(`boot-phase ${name}${t === null ? '' : ` t=${t}`}`)
    return true
  }
}

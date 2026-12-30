// Watchdog de boot do renderer. Não destrói janela nem dados.
// - Enquanto houver progresso (progress()) dentro de progressMs, nada acontece.
// - Sem progresso por stallMs desde o início/último progresso: onSlow (aviso, janela segue).
// - Sem progresso por mais progressMs após onSlow: onStalled + onReload (até maxReloads).
// - Esgotou maxReloads: onFatal UMA vez e para. Nunca destrói a janela.
// ponytail: thresholds fixos; upgrade = ler de config quando houver telemetria de Windows lento.
export function createBootWatchdog({
  now,
  setTimeout: setT,
  clearTimeout: clearT,
  stallMs = 30_000,
  progressMs = 15_000,
  maxReloads = 2,
  onSlow = () => {},
  onStalled = () => {},
  onReload = () => {},
  onFatal = () => {},
}) {
  let timer = null
  let reloads = 0
  let done = false
  let slowNotified = false

  const arm = (ms) => {
    clearT(timer)
    timer = setT(tick, ms)
  }

  function tick() {
    if (done) return
    if (!slowNotified) {
      slowNotified = true
      onSlow()
      arm(progressMs)
      return
    }
    onStalled()
    if (reloads < maxReloads) {
      reloads += 1
      onReload(reloads)
      slowNotified = false
      arm(stallMs)
      return
    }
    done = true
    onFatal()
  }

  return {
    start() {
      if (!done) arm(stallMs)
    },
    progress() {
      if (done) return
      slowNotified = false
      arm(stallMs)
    },
    ready() {
      done = true
      clearT(timer)
    },
  }
}

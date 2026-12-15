// Recuperação do renderer em falha real. Nunca destrói a janela nem apaga dados.
// - did-fail-load (falha real, não ABORTED): recarrega até maxReloads; depois onSafeMode.
// - render-process-gone por GPU: onSafeMode direto (relançar com --disable-gpu).
// ponytail: teto fixo de recargas; upgrade = ler de config se telemetria mostrar outro padrão.
export function createRendererRecovery({ maxReloads = 2, onReload = () => {}, onSafeMode = () => {} }) {
  let reloads = 0
  let safeModeRequested = false

  const requestSafeMode = (info) => {
    if (safeModeRequested) return
    safeModeRequested = true
    onSafeMode(info)
  }

  return {
    onFailLoad({ errorCode, errorDescription } = {}) {
      if (safeModeRequested) return
      if (reloads < maxReloads) {
        reloads += 1
        onReload(reloads)
        return
      }
      requestSafeMode({ reason: 'did-fail-load', errorCode, errorDescription })
    },
    onGpuGone(details = {}) {
      requestSafeMode({ reason: 'gpu-process-gone', detail: details.reason })
    },
  }
}

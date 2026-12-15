import { storeToRefs } from 'pinia'
import type { RouteLocationNormalized, Router } from 'vue-router'

import type { HistoryEntry } from '@shared/services/navigation-history'
import {
  loadNavigationHistory,
  saveNavigationHistory,
} from '@shared/services/navigation-history-storage'
import { useNavigationHistoryStore } from '@shared/stores/useNavigationHistoryStore'

interface Installation {
  router: Router
  uninstall: () => void
}

let installation: Installation | null = null

function toEntry(route: RouteLocationNormalized): HistoryEntry {
  const { navKey } = route.meta
  return {
    fullPath: route.fullPath,
    name: typeof route.name === 'string' ? route.name : null,
    navKey: typeof navKey === 'string' ? navKey : 'home',
  }
}

/**
 * Liga o router ao histórico da sessão. Chamar uma vez, na janela principal,
 * antes do mount (para registrar a navegação inicial).
 *
 * - `history.listen` só dispara em pop (voltar/avançar/`go`, inclusive os
 *   `router.back()` das views) e chega ANTES do `afterEach`.
 * - Push × replace vem de `history.state.replaced`.
 * - `history.state.position` (history web/hash) é a fonte da verdade do
 *   índice em pops; sem ela (memory history) usa o `delta`.
 * - O registro vai para o sessionStorage a cada navegação e volta no
 *   install: recarregar a página não perde o histórico (fechar o app, sim).
 */
export function installNavigationHistory({ router }: { router: Router }): () => void {
  if (installation?.router === router) return installation.uninstall
  installation?.uninstall()

  const store = useNavigationHistoryStore()
  let pendingPopDelta: number | null = null
  /** `position` do navegador que corresponde ao índice 0 do registro. */
  let basePosition: number | null = null

  const saved = loadNavigationHistory()
  if (saved) {
    store.hydrate(saved.state)
    basePosition = saved.basePosition
  }

  const stopListen = router.options.history.listen((_to, _from, info) => {
    pendingPopDelta = info.delta
  })

  const stopAfterEach = router.afterEach((to, _from, failure) => {
    const popDelta = pendingPopDelta
    pendingPopDelta = null
    if (failure || to.meta.projection) return

    const entry = toEntry(to)
    // vue-router ≥5.7 tipa `options.history` como EXPERIMENTAL_RouterHistory
    // (sem `state`); em runtime o history HTML5/hash ainda expõe position/replaced.
    const state = (router.options.history as unknown as { state: { position?: unknown; replaced?: unknown } }).state
    const position = typeof state.position === 'number' ? state.position : null

    if (popDelta !== null) {
      store.moveTo(
        position !== null && basePosition !== null
          ? position - basePosition
          : store.index + popDelta,
      )
      // Pop "fantasma" (hash alterado por fora, delta 0) ou entrada que já
      // saiu pelo limite: o que está na tela passa a ser a atual.
      if (store.current?.fullPath !== entry.fullPath) store.replace(entry)
    } else if (state.replaced === true) {
      // Replace não muda a posição; depois de um reload é ela que diz em
      // qual entrada salva o operador está.
      if (position !== null && basePosition !== null) store.moveTo(position - basePosition)
      store.replace(entry)
    } else {
      store.push(entry)
    }

    if (position !== null) basePosition = position - store.index
    saveNavigationHistory({ entries: store.entries, index: store.index }, basePosition)
  })

  const current: Installation = {
    router,
    uninstall: () => {
      stopListen()
      stopAfterEach()
      if (installation === current) installation = null
    },
  }
  installation = current
  return current.uninstall
}

/** Estado e ações do histórico para a UI (setas, pontos, atalhos). */
export function useNavigationHistory() {
  const store = useNavigationHistoryStore()
  const { entries, canGoBack, canGoForward, dots } = storeToRefs(store)

  function goTo(target: number) {
    const delta = target - store.index
    if (!installation || delta === 0 || target < 0 || target >= store.entries.length) return
    installation.router.go(delta)
  }

  return {
    entries,
    canGoBack,
    canGoForward,
    dots,
    back: () => goTo(store.index - 1),
    forward: () => goTo(store.index + 1),
    goTo,
  }
}

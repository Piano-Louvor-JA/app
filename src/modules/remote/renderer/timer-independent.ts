/**
 * Projeção independente dos temporizadores (relógio, cronômetro e contagem
 * regressiva) pelo Controle Remoto. Mesmas regras do botão do desktop
 * (`IndependentProjectionButton`): Sobrepor ou Compartilhar, formato no palco
 * no Compartilhar, e destinos em monitores, conexões OBS e TVs do Palco.
 *
 * Comandos: `<módulo>.setIndependentMode`, `<módulo>.setIndependentLayout`,
 * `<módulo>.setIndependentTarget` e `<módulo>.stopIndependent`.
 */
import { ref } from 'vue'
import {
  DEFAULT_SHARE_LAYOUT,
  isShareLayoutId,
  SHARE_LAYOUT_IDS,
  type ShareLayoutId,
} from '@shared/services/share-layout'

export const TIMER_INDEPENDENT_MODULES = ['timer', 'countdown', 'clock'] as const
export type TimerIndependentModule = (typeof TIMER_INDEPENDENT_MODULES)[number]
/** Anotações (liturgia e textos dos anúncios): mesmo botão, com o item escolhido. */
export const ANNOTATION_INDEPENDENT_MODULE = 'annotation' as const
export type IndependentRemoteModule = TimerIndependentModule | typeof ANNOTATION_INDEPENDENT_MODULE
const REMOTE_MODULES: readonly string[] = [...TIMER_INDEPENDENT_MODULES, ANNOTATION_INDEPENDENT_MODULE]
export type IndependentMode = 'overlay' | 'share'

const MODES: readonly IndependentMode[] = ['overlay', 'share']
const ACTIONS = new Set(['setIndependentMode', 'setIndependentLayout', 'setIndependentTarget', 'stopIndependent'])

export type IndependentDisplay = {
  id: number
  isPrimary: boolean
  bounds: { width: number; height: number }
}

export type IndependentObsOutput = { id: string; label: string }

export type IndependentTv = { uid: string; name: string; slotLabel: string }

/**
 * Conteúdo escolhido no celular (anotação): `claimed` diz se ele já é o que está
 * na projeção independente; `prepare` troca o conteúdo antes de projetar.
 */
export type IndependentScope = {
  claimed: boolean
  prepare(): boolean | Promise<boolean>
}

export interface TimerIndependentDeps<Tv extends IndependentTv = IndependentTv> {
  listDisplays(): Promise<IndependentDisplay[]>
  subscribeDisplays?(callback: (displays: IndependentDisplay[]) => void): () => void
  /** Monitores ligados em "Telas" (os outros ficam desativados). */
  enabledMonitorIds(): number[]
  activeMonitors(module: string): number[]
  activeMode(module: string): IndependentMode | null
  activeLayout(module: string): ShareLayoutId | null
  project(module: string, monitorId: number, mode: IndependentMode, layout: ShareLayoutId): Promise<boolean>
  unproject(module: string, monitorId: number): void
  stop(module: string): void
  /** Conexões OBS no ar. */
  listObsOutputs(): Promise<IndependentObsOutput[]>
  obsAssignment(id: string): string | undefined
  obsMode(id: string): IndependentMode | undefined
  assignObs(id: string, module: string | null, mode: IndependentMode): void
  clearObs(module: string): void
  /** TVs do Palco; vazio quando o Palco não está disponível. */
  listTvs(): Promise<Tv[]>
  tvKey(tv: Tv): string
  tvAssignment(key: string): string | undefined
  tvMode(key: string): IndependentMode | undefined
  assignTv(tv: Tv, module: string | null, mode: IndependentMode): Promise<void>
  clearTvs(module: string, tvs: Tv[]): Promise<void>
  /** Atualiza as saídas OBS antes de publicar. */
  detectObs(): Promise<void>
  /** Prepara o módulo antes de projetar (contagem regressiva: assume a saída). */
  beforeProject?(module: string): boolean | Promise<boolean>
  /** Conteúdo do comando (anotação); null recusa o comando. Sem isto, o módulo é o conteúdo. */
  scope?(module: string, msg: Record<string, unknown>): IndependentScope | null | undefined
  /** Módulos sem OBS (anotações, como no desktop). */
  obsEnabled?(module: string): boolean
  onTvsChanged?(callback: () => void): () => void
}

export type IndependentTargetSnapshot = {
  id: string
  label: string
  detail: string
  selected: boolean
  onAir: boolean
  enabled: boolean
}

export type TimerIndependentSnapshot = {
  mode: IndependentMode
  layout: ShareLayoutId
  layouts: readonly ShareLayoutId[]
  live: boolean
  armed: boolean
  monitors: IndependentTargetSnapshot[]
  remotes: IndependentTargetSnapshot[]
}

function isModule(value: string): value is IndependentRemoteModule {
  return REMOTE_MODULES.includes(value)
}

/** Ação de projeção independente (`clock.setIndependentMode`, `annotation.stopIndependent`…). */
export function isTimerIndependentAction(action: string): boolean {
  const [namespace, name] = action.split('.')
  return isModule(namespace ?? '') && ACTIONS.has(name ?? '')
}

export function createTimerIndependentRemote<Tv extends IndependentTv>(deps: TimerIndependentDeps<Tv>) {
  const displays = ref<IndependentDisplay[]>([])
  const obsOutputs = ref<IndependentObsOutput[]>([])
  const tvs = ref<Tv[]>([]) as { value: Tv[] }
  /** Escolhas feitas pelo celular antes de marcar um destino. */
  const pendingMode = ref<Partial<Record<IndependentRemoteModule, IndependentMode>>>({})
  const pendingLayout = ref<Partial<Record<IndependentRemoteModule, ShareLayoutId>>>({})
  let busy = false

  async function refresh() {
    const [nextDisplays, nextObs, nextTvs] = await Promise.all([
      deps.listDisplays().catch(() => displays.value),
      deps.listObsOutputs().catch(() => obsOutputs.value),
      deps.listTvs().catch(() => tvs.value),
    ])
    displays.value = nextDisplays
    obsOutputs.value = nextObs
    tvs.value = nextTvs
  }

  const unsubscribeDisplays = deps.subscribeDisplays?.((next) => {
    displays.value = next
  })
  const unsubscribeTvs = deps.onTvsChanged?.(() => void refresh())
  void refresh()

  function modeOf(module: IndependentRemoteModule): IndependentMode {
    const pending = pendingMode.value[module]
    if (pending) return pending
    const obsId = obsOutputs.value.find((output) => deps.obsAssignment(output.id) === module)?.id
    const tv = tvs.value.find((item) => deps.tvAssignment(deps.tvKey(item)) === module)
    return (obsId ? deps.obsMode(obsId) : undefined)
      ?? (tv ? deps.tvMode(deps.tvKey(tv)) : undefined)
      ?? deps.activeMode(module)
      ?? 'overlay'
  }

  function layoutOf(module: IndependentRemoteModule): ShareLayoutId {
    return pendingLayout.value[module] ?? deps.activeLayout(module) ?? DEFAULT_SHARE_LAYOUT
  }

  function snapshot(module: IndependentRemoteModule): TimerIndependentSnapshot {
    const active = deps.activeMonitors(module)
    const enabled = deps.enabledMonitorIds()
    const monitors = displays.value.flatMap((display, position) => {
      if (display.isPrimary) return []
      const onAir = active.includes(display.id)
      return [{
        id: `monitor:${display.id}`,
        label: `Monitor ${position + 1}`,
        detail: `${display.bounds.width} × ${display.bounds.height}`,
        selected: onAir,
        onAir,
        enabled: onAir || enabled.includes(display.id),
      }]
    })
    const obsEnabled = deps.obsEnabled?.(module) ?? true
    const remotes = [
      ...(obsEnabled ? obsOutputs.value : []).map((output) => {
        const onAir = deps.obsAssignment(output.id) === module
        return { id: `obs:${output.id}`, label: output.label, detail: 'OBS', selected: onAir, onAir, enabled: true }
      }),
      ...tvs.value.map((tv) => {
        const onAir = deps.tvAssignment(deps.tvKey(tv)) === module
        return { id: `tv:${tv.uid}`, label: tv.name, detail: tv.slotLabel, selected: onAir, onAir, enabled: true }
      }),
    ]
    const live = monitors.some((item) => item.onAir) || remotes.some((item) => item.onAir)
    return {
      mode: modeOf(module),
      layout: layoutOf(module),
      layouts: SHARE_LAYOUT_IDS,
      live,
      armed: live,
      monitors,
      remotes,
    }
  }

  async function prepare(module: IndependentRemoteModule, scope?: IndependentScope): Promise<boolean> {
    if (scope && (await scope.prepare()) === false) return false
    return deps.beforeProject ? (await deps.beforeProject(module)) !== false : true
  }

  async function setTarget(
    module: IndependentRemoteModule,
    targetId: string,
    enabled: boolean,
    scope?: IndependentScope,
  ): Promise<boolean> {
    // Outro conteúdo no ar (outra anotação): os destinos contam como livres.
    const claimed = scope?.claimed ?? true
    const split = targetId.indexOf(':')
    const kind = targetId.slice(0, split)
    const rawId = targetId.slice(split + 1)
    if (split <= 0 || !rawId) return false
    const mode = modeOf(module)

    if (kind === 'monitor') {
      const monitorId = Number(rawId)
      if (!Number.isFinite(monitorId)) return false
      const active = claimed && deps.activeMonitors(module).includes(monitorId)
      if (!enabled) {
        if (active) deps.unproject(module, monitorId)
        return true
      }
      if (active && deps.activeMode(module) === mode) return true
      if (!active && !deps.enabledMonitorIds().includes(monitorId)) return false
      await deps.detectObs()
      if (!(await prepare(module, scope))) return false
      return deps.project(module, monitorId, mode, mode === 'share' ? layoutOf(module) : DEFAULT_SHARE_LAYOUT)
    }

    if (kind === 'obs') {
      if (deps.obsEnabled?.(module) === false) return false
      if (!obsOutputs.value.some((output) => output.id === rawId)) return false
      if (!enabled) {
        if (claimed && deps.obsAssignment(rawId) === module) deps.assignObs(rawId, null, mode)
        return true
      }
      await deps.detectObs()
      if (!(await prepare(module, scope))) return false
      deps.assignObs(rawId, module, mode)
      return true
    }

    if (kind === 'tv') {
      const tv = tvs.value.find((item) => item.uid === rawId)
      if (!tv) return false
      if (!enabled) {
        if (claimed && deps.tvAssignment(deps.tvKey(tv)) === module) await deps.assignTv(tv, null, mode)
        return true
      }
      if (!(await prepare(module, scope))) return false
      await deps.assignTv(tv, module, mode)
      return true
    }
    return false
  }

  /** Trocar o formato com monitores no ar reaplica o compartilhamento (como no desktop). */
  async function setLayout(module: IndependentRemoteModule, layout: ShareLayoutId, claimed = true): Promise<boolean> {
    const previous = layoutOf(module)
    pendingLayout.value = { ...pendingLayout.value, [module]: layout }
    if (!claimed || modeOf(module) !== 'share' || layout === previous) return true
    for (const monitorId of [...deps.activeMonitors(module)]) {
      await deps.project(module, monitorId, 'share', layout)
    }
    return true
  }

  async function execute(action: string, msg: Record<string, unknown>): Promise<boolean> {
    const [namespace, name] = action.split('.')
    if (!namespace || !isModule(namespace)) return false
    if (busy) return false
    const scope = deps.scope?.(namespace, msg)
    if (scope === null) return false
    busy = true
    try {
      // Lista de destinos fresca: o celular pode ter visto uma TV que já saiu.
      await refresh()
      switch (name) {
        case 'setIndependentMode': {
          const mode = msg.mode
          if (typeof mode !== 'string' || !MODES.includes(mode as IndependentMode)) return false
          pendingMode.value = { ...pendingMode.value, [namespace]: mode as IndependentMode }
          return true
        }
        case 'setIndependentLayout':
          if (!isShareLayoutId(msg.layout)) return false
          return await setLayout(namespace, msg.layout, scope?.claimed ?? true)
        case 'setIndependentTarget':
          if (typeof msg.targetId !== 'string' || typeof msg.enabled !== 'boolean') return false
          return await setTarget(namespace, msg.targetId, msg.enabled, scope ?? undefined)
        case 'stopIndependent':
          // Só quem está no ar encerra (o desktop não oferece encerrar a outro conteúdo).
          if (scope && !scope.claimed) return true
          deps.clearObs(namespace)
          await deps.clearTvs(namespace, tvs.value)
          deps.stop(namespace)
          return true
        default:
          return false
      }
    } finally {
      busy = false
    }
  }

  return {
    execute,
    snapshot,
    refresh,
    dispose() {
      unsubscribeDisplays?.()
      unsubscribeTvs?.()
    },
  }
}

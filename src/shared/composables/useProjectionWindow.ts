import {
  listExtendedDisplays,
  listSystemDisplays,
} from '@modules/settings/services/display-service'
import {
  loadProjectionSettings,
  pruneReturnDisplay,
  reconcileTargetDisplays,
  resolveSelectedReturnMonitorId,
  saveProjectionSettings,
} from '@modules/settings/services/projection-preferences'
import { getDesktopBridge } from '@shared/services/desktop-bridge'
import { restorePresentationControllerFocus } from '@shared/services/presentation-controller-focus'
import { isProjectionPopupLocation } from '@shared/services/projection-window-location'

type ProjectionLayout = 'audience' | 'return'

type ProjectionWindow = Window & {
  monitorId?: number
  layout?: ProjectionLayout
}

type MonitorTargets = {
  monitorIds: number[]
  fullscreen: boolean
  returnId: number | null
  networkTargets?: boolean
}

let openWindows: ProjectionWindow[] = []
/** Camada base: permanece aberta por baixo do conteúdo (bíblia, mídia…). */
let wallpaperWindows: ProjectionWindow[] = []
let activeModule: string | null = null
let networkOnlyModule: string | null = null
/** Último módulo projetado — permite reabrir após close acidental no reapply. */
let lastProjectedModule: string | null = null
/** Evita que o watch trate o fechamento temporário do reapply como “parou de projetar”. */
let reapplyingTargets = false
/** Nome único a cada open — reusar o mesmo nome após close falha no Chromium/Electron. */
let projectionWindowSeq = 0
/** Janelas de mídia carregadas em segundo plano, prontas para aparecer juntas. */
let warmWindows: ProjectionWindow[] = []
let prewarmTask: Promise<void> | null = null

const WALLPAPER_MODULE = 'wallpaper'

function pruneWindows() {
  openWindows = openWindows.filter((win) => win && !win.closed)
  if (openWindows.length === 0 && !reapplyingTargets && !networkOnlyModule) {
    activeModule = null
    lastProjectedModule = null
  }
}

function pruneWallpaperWindows() {
  wallpaperWindows = wallpaperWindows.filter((win) => win && !win.closed)
}

function delay(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

function buildPopupUrl(
  moduleId: string,
  options?: {
    monitorId?: number | null
    fullscreen?: boolean
    layout?: ProjectionLayout
    independent?: boolean
    share?: boolean
    /** Camada base (papel de parede): fora do fechar-conteúdo, fica por baixo. */
    base?: boolean
    /** Janela Electron transparente (overlay de avisos). */
    transparent?: boolean
    /** Modalidade de compartilhar (split/footer/cantos…). */
    shareLayout?: string
  },
): string {
  const params = new URLSearchParams()
  params.set('module', moduleId)
  /* v8 ignore next 3 -- openOnMonitor só é chamado com monitorId != null */
  if (options?.monitorId != null) {
    params.set('monitorId', String(options.monitorId))
  }
  /* v8 ignore next 3 -- fullscreen=true em todos os callers */
  if (options?.fullscreen) {
    // Canal confiável para o main process (além do features do window.open)
    params.set('fs', '1')
  }
  if (options?.layout === 'return') {
    params.set('layout', 'return')
  }
  if (options?.independent) {
    // Main: fora do "fechar tudo" e sempre acima da projeção principal.
    params.set('independent', '1')
  }
  if (options?.share) {
    // Main: divide o monitor com o que já está projetado nele.
    params.set('share', '1')
  }
  if (options?.share && options.shareLayout) {
    params.set('shareLayout', options.shareLayout)
  }
  if (options?.base || moduleId === WALLPAPER_MODULE) {
    params.set('base', '1')
  }
  if (options?.transparent) {
    params.set('transparent', '1')
  }
  const query = params.toString()
  // Entrada leve (S2): popup de projeção carrega popup.html — runtime de
  // projeção isolado (sem router/Vuetify/bootstrap). Mesma origem, arquivo
  // irmão do index.html: funciona em dev (vite), web (history mode) e
  // Electron (loopback http e file://).
  const dir = window.location.href.split('#')[0].replace(/[^/]*$/, '')
  return `${dir}popup.html?${query}`
}

async function resolveMonitorTargets(
  moduleId: string | null,
  preferredIds?: number[] | null,
): Promise<MonitorTargets> {
  const displays = await listSystemDisplays()
  const extended = listExtendedDisplays(displays)
  const extendedIds = new Set(extended.map((display) => display.id))
  const primary = displays.find((display) => display.isPrimary) ?? null
  const settings = loadProjectionSettings()
  const displayIds = displays.map((display) => display.id)
  const selectedIds =
    preferredIds != null ? preferredIds : settings.targetDisplayIds
  const returnId =
    moduleId === 'media'
      ? resolveSelectedReturnMonitorId(settings, displayIds, selectedIds)
      : null

  const excludeReturn = (id: number) => returnId == null || id !== returnId

  const { refreshObsConnections, hasSelectedObsTargets } = await import('@modules/settings/composables/useObsConnections')
  await refreshObsConnections()
  const networkTargets = hasSelectedObsTargets(moduleId ?? undefined)

  // null/undefined = ler settings; array (mesmo vazio) = seleção explícita (como YouTube/site).
  if (preferredIds != null) {
    const selected = preferredIds.filter(
      (id) => extendedIds.has(id) && excludeReturn(id),
    )
    if (selected.length > 0) {
      return { monitorIds: selected, fullscreen: true, returnId }
    }
    return { monitorIds: [], fullscreen: false, returnId, networkTargets }
  }

  const selected = settings.targetDisplayIds.filter(
    (id) => extendedIds.has(id) && excludeReturn(id),
  )

  if (selected.length > 0) {
    return { monitorIds: selected, fullscreen: true, returnId }
  }

  if (networkTargets) return { monitorIds: [], fullscreen: false, returnId, networkTargets }

  // Sem alvos estendidos: só abre no primário se a setting permitir e
  // (não há estendidos) OU (disablePrimaryWhenExtended está desligado).
  const hasExtended = extended.length > 0
  const openOnPrimary = settings.openFullscreenOnPrimary !== false
  const primaryBlockedByExtended =
    hasExtended && settings.disablePrimaryWhenExtended !== false

  if (
    openOnPrimary &&
    !primaryBlockedByExtended &&
    primary &&
    excludeReturn(primary.id)
  ) {
    return { monitorIds: [primary.id], fullscreen: true, returnId }
  }

  return { monitorIds: [], fullscreen: false, returnId, networkTargets }
}

function canPrewarmMediaProjection(): boolean {
  if (typeof window === 'undefined' || !window.location) return false
  if (isProjectionPopupLocation()) return false
  if (!window.louvorja?.isElectron) return false
  // Preload antigo não esconde a janela: sem revealWarm o aquecimento
  // abriria a projeção sozinho na inicialização.
  return typeof getDesktopBridge()?.projection?.revealWarm === 'function'
}

function aliveWarm(layout: ProjectionLayout): ProjectionWindow[] {
  warmWindows = warmWindows.filter((win) => win && !win.closed)
  return warmWindows.filter((win) => (win.layout ?? 'audience') === layout)
}

function discardWarmWindows(): void {
  for (const win of warmWindows) {
    try {
      win.close()
    } catch {
      // janela já fechada
    }
  }
  warmWindows = []
}

function openWarm(layout: ProjectionLayout): void {
  projectionWindowSeq += 1
  const url = `${buildPopupUrl('media', {
    fullscreen: true,
    layout: layout === 'return' ? 'return' : undefined,
  })}&warm=1`
  const win = window.open(
    url,
    `Projection_warm_media_${layout}_${projectionWindowSeq}`,
    'width=800,height=600,frame=no',
  ) as ProjectionWindow | null
  if (!win || win.closed) return
  win.layout = layout
  warmWindows.push(win)
}

/**
 * Sobe, escondidas, todas as janelas de projeção de mídia que vão ser usadas.
 * No play elas são mostradas juntas, sem boot uma a uma.
 */
export function prewarmMediaProjection(): Promise<void> {
  if (!canPrewarmMediaProjection()) return Promise.resolve()
  if (prewarmTask) return prewarmTask
  prewarmTask = (async () => {
    const targets = await resolveMonitorTargets('media')
    const needReturn = targets.returnId != null ? 1 : 0
    for (let i = aliveWarm('audience').length; i < targets.monitorIds.length; i += 1) {
      openWarm('audience')
    }
    for (let i = aliveWarm('return').length; i < needReturn; i += 1) {
      openWarm('return')
    }
  })().finally(() => {
    prewarmTask = null
  })
  return prewarmTask
}

async function claimWarmProjection(
  slots: { monitorId: number; layout: ProjectionLayout }[],
): Promise<ProjectionWindow[] | null> {
  if (slots.length === 0) return []
  const reveal = getDesktopBridge()?.projection?.revealWarm
  if (!reveal) return null

  const needAudience = slots.filter((slot) => slot.layout === 'audience').length
  const needReturn = slots.length - needAudience
  if (aliveWarm('audience').length < needAudience || aliveWarm('return').length < needReturn) {
    return null
  }

  for (let attempt = 0; attempt < 80; attempt += 1) {
    const ready = await reveal({
      shows: slots.map((slot) => ({
        monitorId: slot.monitorId,
        fullscreen: true,
        layout: slot.layout,
      })),
    })
    if (ready) {
      const claimed: ProjectionWindow[] = []
      for (const slot of slots) {
        const index = warmWindows.findIndex(
          (win) => !win.closed && (win.layout ?? 'audience') === slot.layout,
        )
        const win = index >= 0 ? warmWindows.splice(index, 1)[0] : undefined
        if (!win) break
        win.monitorId = slot.monitorId
        win.layout = slot.layout
        claimed.push(win)
      }
      // O processo principal já mostrou todas. Não reabrir por cima.
      return claimed
    }
    await delay(25)
  }

  return null
}

function openOnMonitor(
  moduleId: string,
  monitorId: number | null,
  fullscreen: boolean,
  layout: ProjectionLayout = 'audience',
  independent = false,
  share = false,
  transparent = false,
  shareLayout?: string,
): ProjectionWindow | null {
  projectionWindowSeq += 1
  const asBase = moduleId === WALLPAPER_MODULE
  const url = buildPopupUrl(moduleId, {
    monitorId,
    fullscreen,
    layout,
    independent,
    share,
    shareLayout,
    base: asBase,
    transparent,
  })
  // frame=no é opção reconhecida pelo Electron; fullscreen/monitor também na URL
  const features = [
    'width=800',
    'height=600',
    'frame=no',
    'autoHideMenuBar=yes',
    /* v8 ignore start -- openOnMonitor só recebe monitorId != null e fullscreen true */
    monitorId != null ? `monitor=${monitorId}` : null,
    fullscreen ? 'fullscreen=yes' : null,
    /* v8 ignore stop */
  ]
    .filter(Boolean)
    .join(',')

  // Sequência no nome evita falha ao reabrir após close (mesmo targetName).
  /* v8 ignore start -- monitorId != null em todos os callers */
  const prefix = independent
    ? transparent
      ? 'ProjectionTransparent'
      : 'ProjectionIndependent'
    : asBase
      ? 'ProjectionBase'
      : 'Projection'
  const name =
    monitorId != null
      ? `${prefix}_${moduleId}_${layout}_${monitorId}_${projectionWindowSeq}`
      : `Projection_${moduleId}_${layout}_${projectionWindowSeq}`
  /* v8 ignore stop */

  const win = window.open(url, name, features) as ProjectionWindow | null
  if (!win || win.closed) return null

  /* v8 ignore next 3 -- monitorId != null em todos os callers */
  if (monitorId != null) {
    win.monitorId = monitorId
  }
  win.layout = layout

  return win
}

/**
 * Abre uma popup de projeção avulsa, fora do registro da projeção principal
 * (usada pela projeção independente / overlay transparente).
 */
export function openProjectionPopupWindow(
  moduleId: string,
  monitorId: number,
  options: {
    independent?: boolean
    share?: boolean
    transparent?: boolean
    shareLayout?: string
  } = {},
): Window | null {
  return openOnMonitor(
    moduleId,
    monitorId,
    true,
    'audience',
    options.independent === true,
    options.share === true,
    options.transparent === true,
    options.shareLayout,
  )
}

function notifyProjectionReapplied(moduleId: string, open: boolean) {
  try {
    window.dispatchEvent(
      new CustomEvent('louvorja:projection-reapplied', {
        detail: { moduleId, open },
      }),
    )
  } catch {
    // ignore
  }
}

function isReturnWindow(win: ProjectionWindow) {
  return win.layout === 'return'
}

export function isProjectionModuleOpen(moduleId?: string): boolean {
  if (moduleId === WALLPAPER_MODULE) {
    pruneWallpaperWindows()
    return wallpaperWindows.length > 0
  }

  if (reapplyingTargets && activeModule) {
    if (!moduleId) return true
    return activeModule === moduleId
  }

  pruneWindows()
  if (openWindows.length === 0 && !networkOnlyModule) return false
  if (!moduleId) return true
  return activeModule === moduleId
}

/** Há projeção “de conteúdo” aberta (ignora papel de parede — camada base). */
export function hasNonWallpaperProjectionOpen(): boolean {
  pruneWindows()
  if (reapplyingTargets && activeModule && activeModule !== WALLPAPER_MODULE) return true
  if (networkOnlyModule && networkOnlyModule !== WALLPAPER_MODULE) return true
  if (openWindows.length === 0) return false
  return activeModule != null && activeModule !== WALLPAPER_MODULE
}

/** Fecha só o conteúdo (bíblia/mídia/…). Papel de parede permanece por baixo. */
export function closeProjectionModule(): void {
  const previous = activeModule
  networkOnlyModule = null
  reapplyingTargets = false
  pruneWindows()
  for (const win of openWindows) {
    try {
      win.close()
    } catch {
      // janela já fechada
    }
  }
  openWindows = []
  activeModule = null
  lastProjectedModule = null
  // Não chama closeUrl: a apresentação foi só ocultada e volta sozinha.
  restorePresentationControllerFocus()
  prewarmMediaProjection()
  try {
    window.dispatchEvent(
      new CustomEvent('louvorja:projection-closed', {
        detail: { previousModuleId: previous },
      }),
    )
  } catch {
    // ignore
  }
}

/** Fecha só a camada base (papel de parede). Não mexe no conteúdo. */
export function closeWallpaperProjection(): void {
  pruneWallpaperWindows()
  for (const win of wallpaperWindows) {
    try {
      win.close()
    } catch {
      // janela já fechada
    }
  }
  wallpaperWindows = []
  void getDesktopBridge()?.projection?.closeBase?.()
}

async function openWallpaperLayer(
  preferredIds?: number[] | null,
): Promise<boolean> {
  pruneWallpaperWindows()
  if (wallpaperWindows.length > 0) {
    wallpaperWindows[0]?.focus()
    try {
      window.focus()
    } catch {
      /* ignore */
    }
    return true
  }

  const targets = await resolveMonitorTargets(WALLPAPER_MODULE, preferredIds)
  const nextWindows: ProjectionWindow[] = []
  for (const monitorId of targets.monitorIds) {
    const win = openOnMonitor(WALLPAPER_MODULE, monitorId, true, 'audience')
    if (win) nextWindows.push(win)
  }
  wallpaperWindows = nextWindows
  try {
    window.focus()
  } catch {
    /* ignore */
  }
  return nextWindows.length > 0
}

export async function openProjectionModule(
  moduleId: string,
  preferredIds?: number[] | null,
): Promise<boolean> {
  if (moduleId === WALLPAPER_MODULE) {
    return openWallpaperLayer(preferredIds)
  }

  pruneWindows()
  networkOnlyModule = null

  // Conteúdo oculto: janelas já existem — não chama closeUrl (senão o main
  // fecha as popups de hinos/bíblia) e não reabre.
  if (activeModule === moduleId && openWindows.length > 0) {
    openWindows[0]?.focus()
    return true
  }

  // Fecha só outras janelas de módulo. O Player (pptx/pdf/imagens) fica
  // aberto; as telas dele são ocultadas pelo main enquanto o módulo projeta.
  // O papel de parede (wallpaperWindows) permanece na camada base.
  for (const win of openWindows) {
    try {
      win.close()
    } catch {
      // janela já fechada
    }
  }
  openWindows = []
  activeModule = null

  const targets = await resolveMonitorTargets(moduleId, preferredIds)
  const nextWindows: ProjectionWindow[] = []
  const slots = [
    ...targets.monitorIds.map((monitorId) => ({
      monitorId,
      layout: 'audience' as const,
    })),
    ...(targets.returnId != null
      ? [{ monitorId: targets.returnId, layout: 'return' as const }]
      : []),
  ]

  let claimedAll = false
  if (moduleId === 'media' && slots.length > 0) {
    await prewarmMediaProjection()
    const claimed = await claimWarmProjection(slots)
    if (claimed) {
      nextWindows.push(...claimed)
      claimedAll = true
      void prewarmMediaProjection()
    } else {
      discardWarmWindows()
    }
  }

  if (!claimedAll) {
    for (const slot of slots) {
      const win = openOnMonitor(moduleId, slot.monitorId, true, slot.layout)
      if (win) nextWindows.push(win)
    }
  }

  openWindows = nextWindows
  networkOnlyModule = targets.networkTargets ? moduleId : null
  activeModule = nextWindows.length > 0 || networkOnlyModule ? moduleId : null
  lastProjectedModule = activeModule
  // Projeção (window.open) rouba o teclado — devolve ao operador.
  try {
    window.focus()
  } catch {
    /* ignore */
  }
  return nextWindows.length > 0 || Boolean(networkOnlyModule)
}

/**
 * Reabre/ajusta as janelas do módulo ativo nas telas selecionadas.
 * Espelha setVideoTargetMonitors / setSiteTargetMonitors: troca as telas
 * sem “desligar” a projeção.
 */
export async function reapplyProjectionTargets(
  preferredIds?: number[] | null,
): Promise<boolean> {
  pruneWindows()
  const moduleId = activeModule ?? lastProjectedModule
  if (!moduleId) return false

  // Garante que o watch continue vendo a projeção como ativa durante a troca.
  activeModule = moduleId
  lastProjectedModule = moduleId
  reapplyingTargets = true
  try {
    const targets = await resolveMonitorTargets(moduleId, preferredIds)
    const desiredIds = targets.monitorIds
    const desiredSet = new Set(desiredIds)
    const returnId = targets.returnId

    // Mantém janelas das telas que continuam selecionadas (como o espelho do YouTube).
    const kept: ProjectionWindow[] = []
    const alreadyOpenAudience = new Set<number>()
    let keptReturn = false

    for (const win of openWindows) {
      const id = win.monitorId
      if (isReturnWindow(win)) {
        if (returnId != null && id === returnId && !win.closed) {
          kept.push(win)
          keptReturn = true
        } else {
          try {
            win.close()
          } catch {
            // janela já fechada
          }
        }
        continue
      }

      if (id != null && desiredSet.has(id) && !win.closed) {
        kept.push(win)
        alreadyOpenAudience.add(id)
      } else {
        try {
          win.close()
        } catch {
          // janela já fechada
        }
      }
    }

    // Pequena pausa após closes para o Chromium liberar o slot da janela.
    await delay(50)

    for (const monitorId of desiredIds) {
      if (alreadyOpenAudience.has(monitorId)) continue
      const win = openOnMonitor(moduleId, monitorId, true, 'audience')
      if (win) kept.push(win)
    }

    if (returnId != null && !keptReturn) {
      const win = openOnMonitor(moduleId, returnId, true, 'return')
      if (win) kept.push(win)
    }

    openWindows = kept.filter((win) => win && !win.closed)

    const audienceOpen = openWindows.filter((win) => !isReturnWindow(win)).length
    const hasReturn = openWindows.some((win) => isReturnWindow(win))

    if (desiredIds.length === 0 && !hasReturn) {
      const { refreshObsConnections, hasSelectedObsTargets } = await import('@modules/settings/composables/useObsConnections')
      await refreshObsConnections()
      if (hasSelectedObsTargets(moduleId)) {
        networkOnlyModule = moduleId
        activeModule = moduleId
        lastProjectedModule = moduleId
        notifyProjectionReapplied(moduleId, true)
        return true
      }
      networkOnlyModule = null
      activeModule = null
      lastProjectedModule = null
      notifyProjectionReapplied(moduleId, false)
      return false
    }

    // Se alguma abertura de audiência falhou, tenta recriar só as de audiência.
    if (audienceOpen < desiredIds.length) {
      const returnWins = openWindows.filter((win) => isReturnWindow(win))
      for (const win of openWindows) {
        if (isReturnWindow(win)) continue
        try {
          win.close()
        } catch {
          // ignore
        }
      }
      openWindows = [...returnWins]
      await delay(50)
      for (const monitorId of desiredIds) {
        const win = openOnMonitor(moduleId, monitorId, true, 'audience')
        if (win) openWindows.push(win)
      }
    }

    const opened = openWindows.length > 0
    networkOnlyModule = null
    activeModule = opened ? moduleId : null
    if (opened) lastProjectedModule = moduleId
    notifyProjectionReapplied(moduleId, opened)

    // Reaplica a camada base nas mesmas telas, sem fechar o conteúdo.
    pruneWallpaperWindows()
    if (wallpaperWindows.length > 0) {
      for (const win of wallpaperWindows) {
        try {
          win.close()
        } catch {
          /* ignore */
        }
      }
      wallpaperWindows = []
      await openWallpaperLayer(preferredIds)
    }

    return opened
  } finally {
    reapplyingTargets = false
  }
}

export async function toggleProjectionModule(moduleId: string): Promise<boolean> {
  if (moduleId === WALLPAPER_MODULE) {
    if (isProjectionModuleOpen(WALLPAPER_MODULE)) {
      closeWallpaperProjection()
      return false
    }
    return openProjectionModule(WALLPAPER_MODULE)
  }
  if (isProjectionModuleOpen(moduleId)) {
    closeProjectionModule()
    return false
  }

  return openProjectionModule(moduleId)
}

/**
 * Reage a hotplug de monitores (legado App.vue onDisplaysChanged):
 * - 0 telas estendidas e sem retorno → fecha projeção Vue + web
 * - senão reconcilia settings e reaplica janelas abertas
 */
export async function syncProjectionAfterDisplayChange(): Promise<void> {
  const displays = await listSystemDisplays()
  const extended = listExtendedDisplays(displays)
  const extendedIds = extended.map((display) => display.id)
  const displayIds = displays.map((display) => display.id)

  let settings = loadProjectionSettings()
  settings = reconcileTargetDisplays(settings, extendedIds)
  settings = pruneReturnDisplay(settings, displayIds)
  settings = {
    ...settings,
    targetDisplayIds: settings.targetDisplayIds.filter((id) =>
      extendedIds.includes(id),
    ),
  }
  saveProjectionSettings(settings)

  const returnId = resolveSelectedReturnMonitorId(
    settings,
    displayIds,
    settings.targetDisplayIds,
  )

  // Legado: se sobrou só a tela principal, encerra popups — salvo retorno ativo.
  if (extendedIds.length === 0 && returnId == null) {
    const { refreshObsConnections, hasSelectedObsTargets } = await import('@modules/settings/composables/useObsConnections')
    await refreshObsConnections()
    if (hasSelectedObsTargets(activeModule ?? undefined)) {
      await reapplyProjectionTargets([])
      return
    }
    closeProjectionModule()
    return
  }

  if (!isProjectionModuleOpen()) return

  await reapplyProjectionTargets(settings.targetDisplayIds)
}

/**
 * Há monitores estendidos marcados para projeção cabeada?
 * Sem isso (1 tela ou nada selecionado), a Bíblia usa preview in-app.
 */
export async function hasSelectedExtendedProjectionTargets(): Promise<boolean> {
  const displays = await listSystemDisplays()
  const extended = listExtendedDisplays(displays)
  if (extended.length === 0) return false
  const settings = loadProjectionSettings()
  const extendedIds = new Set(extended.map((d) => d.id))
  return settings.targetDisplayIds.some((id) => extendedIds.has(id))
}

export function useProjectionWindow() {
  return {
    open: openProjectionModule,
    closeAll: closeProjectionModule,
    closeWallpaper: closeWallpaperProjection,
    isOpen: isProjectionModuleOpen,
    toggle: toggleProjectionModule,
    reapplyTargets: reapplyProjectionTargets,
    syncAfterDisplayChange: syncProjectionAfterDisplayChange,
    hasSelectedExtendedProjectionTargets,
  }
}

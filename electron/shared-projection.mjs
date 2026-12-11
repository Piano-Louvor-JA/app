/**
 * Projeção compartilhada: popup independente com `share=1`.
 * Layout padrão `split` (metade direita + principal encolhida à esquerda).
 * Temporizadores também usam faixas/cantos (`shareLayout=footer|…`) sem
 * encolher a projeção principal — a janela só ocupa o slot.
 */

/**
 * @param {string} url
 * @returns {boolean}
 */
export function isSharedProjectionUrl(url) {
  if (typeof url !== 'string' || url === '') return false
  try {
    const parsed = new URL(url)
    const queryText = parsed.hash.includes('?')
      ? parsed.hash.slice(parsed.hash.indexOf('?') + 1)
      : parsed.search.slice(1)
    return new URLSearchParams(queryText).get('share') === '1'
  } catch {
    return false
  }
}

/**
 * @typedef {{ x: number, y: number, width: number, height: number }} Rect
 * @typedef {{ id: number, bounds: Rect }} DisplayLike
 * @typedef {'split'|'footer'|'header'|'bottom-center'|'top-center'|'corner-tl'|'corner-tr'|'corner-bl'|'corner-br'} ShareLayoutId
 */

const SHARE_LAYOUT_IDS = new Set([
  'split',
  'footer',
  'header',
  'bottom-center',
  'top-center',
  'corner-tl',
  'corner-tr',
  'corner-bl',
  'corner-br',
])

/** @param {unknown} value @returns {ShareLayoutId} */
export function normalizeShareLayout(value) {
  return SHARE_LAYOUT_IDS.has(value) ? /** @type {ShareLayoutId} */ (value) : 'split'
}

/** @param {string} url @returns {ShareLayoutId} */
export function shareLayoutFromUrl(url) {
  if (typeof url !== 'string' || url === '') return 'split'
  try {
    const parsed = new URL(url)
    const queryText = parsed.hash.includes('?')
      ? parsed.hash.slice(parsed.hash.indexOf('?') + 1)
      : parsed.search.slice(1)
    return normalizeShareLayout(new URLSearchParams(queryText).get('shareLayout'))
  } catch {
    const match = /[?&]shareLayout=([^&]+)/.exec(url)
    return normalizeShareLayout(match?.[1] ? decodeURIComponent(match[1]) : 'split')
  }
}

/** @param {ShareLayoutId} layout */
export function shareLayoutShrinksOthers(layout) {
  return layout === 'split'
}

/** Faixa/canto: janela/palco sem fundo opaco. */
export function shareLayoutClearsStageBackground(layout) {
  return !shareLayoutShrinksOthers(layout)
}

/** @param {Rect} bounds */
export function splitDisplayBounds(bounds) {
  const leftWidth = Math.floor(bounds.width / 2)
  return {
    left: { x: bounds.x, y: bounds.y, width: leftWidth, height: bounds.height },
    right: {
      x: bounds.x + leftWidth,
      y: bounds.y,
      width: bounds.width - leftWidth,
      height: bounds.height,
    },
  }
}

/**
 * Slot da janela compartilhada no monitor.
 * @param {Rect} bounds
 * @param {ShareLayoutId} layout
 * @returns {Rect}
 */
export function resolveShareSlot(bounds, layout) {
  const id = normalizeShareLayout(layout)
  const { x, y, width, height } = bounds
  const bandH = Math.max(80, Math.round(height * 0.24))
  const cornerW = Math.max(160, Math.round(width * 0.3))
  const cornerH = Math.max(100, Math.round(height * 0.24))
  const centerW = Math.max(220, Math.round(width * 0.42))

  switch (id) {
    case 'split':
      return splitDisplayBounds(bounds).right
    case 'footer':
      return { x, y: y + height - bandH, width, height: bandH }
    case 'header':
      return { x, y, width, height: bandH }
    case 'bottom-center':
      return {
        x: x + Math.round((width - centerW) / 2),
        y: y + height - bandH,
        width: centerW,
        height: bandH,
      }
    case 'top-center':
      return {
        x: x + Math.round((width - centerW) / 2),
        y,
        width: centerW,
        height: bandH,
      }
    case 'corner-tl':
      return { x, y, width: cornerW, height: cornerH }
    case 'corner-tr':
      return { x: x + width - cornerW, y, width: cornerW, height: cornerH }
    case 'corner-bl':
      return { x, y: y + height - cornerH, width: cornerW, height: cornerH }
    case 'corner-br':
      return {
        x: x + width - cornerW,
        y: y + height - cornerH,
        width: cornerW,
        height: cornerH,
      }
    default:
      return splitDisplayBounds(bounds).right
  }
}

/**
 * Monitor que contém o centro da janela.
 * @param {Rect} rect
 * @param {DisplayLike[]} displays
 * @returns {DisplayLike | null}
 */
export function displayForBounds(rect, displays) {
  const cx = rect.x + rect.width / 2
  const cy = rect.y + rect.height / 2
  return (
    displays.find(
      (display) =>
        cx >= display.bounds.x &&
        cx < display.bounds.x + display.bounds.width &&
        cy >= display.bounds.y &&
        cy < display.bounds.y + display.bounds.height,
    ) ?? null
  )
}

/**
 * @typedef {{
 *   isDestroyed: () => boolean,
 *   isVisible: () => boolean,
 *   getBounds: () => Rect,
 *   setBounds: (rect: Rect) => void,
 *   isFullScreen?: () => boolean,
 *   setFullScreen?: (flag: boolean) => void,
 *   isSimpleFullScreen?: () => boolean,
 *   setSimpleFullScreen?: (flag: boolean) => void,
 *   on: (event: string, listener: () => void) => unknown,
 * }} LayoutWindow
 */

function sameRect(a, b) {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

/** @param {LayoutWindow} win @param {Rect} rect */
function applyBounds(win, rect) {
  try {
    if (win.isDestroyed()) return
    if (win.isSimpleFullScreen?.()) win.setSimpleFullScreen?.(false)
    if (win.isFullScreen?.()) win.setFullScreen?.(false)
    if (!sameRect(win.getBounds(), rect)) win.setBounds(rect)
  } catch {
    /* janela fechando */
  }
}

/**
 * @param {{
 *   getProjectionWindows: () => LayoutWindow[],
 *   getDisplays: () => DisplayLike[],
 *   schedule?: (fn: () => void, ms: number) => unknown,
 * }} deps
 */
export function createSharedProjectionLayout(deps) {
  const schedule = deps.schedule ?? ((fn, ms) => setTimeout(fn, ms))
  /** @type {Map<LayoutWindow, number>} */
  const shared = new Map()
  /** @type {Map<LayoutWindow, ShareLayoutId>} */
  const layouts = new Map()
  /** @type {Set<LayoutWindow>} */
  const shrunk = new Set()

  function relayout() {
    const displays = deps.getDisplays()
    const byId = new Map(displays.map((display) => [display.id, display]))

    for (const win of [...shared.keys()]) {
      if (win.isDestroyed()) {
        shared.delete(win)
        layouts.delete(win)
      }
    }

    /** @type {Map<number, LayoutWindow>} */
    const sharedByDisplay = new Map()
    for (const [win, displayId] of shared) {
      if (win.isVisible() && byId.has(displayId)) sharedByDisplay.set(displayId, win)
    }

    /** @type {Map<number, LayoutWindow[]>} */
    const othersByDisplay = new Map()
    for (const win of deps.getProjectionWindows()) {
      if (win.isDestroyed() || shared.has(win) || !win.isVisible()) continue
      const display = displayForBounds(win.getBounds(), displays)
      if (!display) continue
      const list = othersByDisplay.get(display.id) ?? []
      list.push(win)
      othersByDisplay.set(display.id, list)
    }

    const keepShrunk = new Set()
    for (const [displayId, win] of sharedByDisplay) {
      const display = byId.get(displayId)
      if (!display) continue
      const layout = layouts.get(win) ?? 'split'
      const others = othersByDisplay.get(displayId) ?? []

      if (shareLayoutShrinksOthers(layout)) {
        if (others.length === 0) {
          applyBounds(win, display.bounds)
          continue
        }
        const halves = splitDisplayBounds(display.bounds)
        applyBounds(win, halves.right)
        for (const other of others) {
          applyBounds(other, halves.left)
          keepShrunk.add(other)
        }
        continue
      }

      // Faixa/canto: principal permanece em tela cheia; shared só no slot.
      applyBounds(win, resolveShareSlot(display.bounds, layout))
    }

    for (const win of [...shrunk]) {
      if (keepShrunk.has(win)) continue
      shrunk.delete(win)
      if (win.isDestroyed()) continue
      const display = displayForBounds(win.getBounds(), displays)
      if (display) applyBounds(win, display.bounds)
    }
    for (const win of keepShrunk) shrunk.add(win)
  }

  function relayoutSoon() {
    relayout()
    schedule(relayout, 300)
  }

  /**
   * @param {LayoutWindow} win
   * @param {number} displayId
   * @param {ShareLayoutId} [layout]
   */
  function addShared(win, displayId, layout = 'split') {
    shared.set(win, displayId)
    layouts.set(win, normalizeShareLayout(layout))
    win.on('closed', () => {
      shared.delete(win)
      layouts.delete(win)
      relayoutSoon()
    })
  }

  /** @param {LayoutWindow} win */
  function watch(win) {
    const onChange = () => {
      if (shared.size > 0 || shrunk.size > 0) relayoutSoon()
    }
    win.on('show', onChange)
    win.on('hide', onChange)
    win.on('closed', onChange)
  }

  return {
    addShared,
    watch,
    relayout,
    relayoutSoon,
    isShared: (win) => shared.has(win),
    sharedCount: () => shared.size,
  }
}

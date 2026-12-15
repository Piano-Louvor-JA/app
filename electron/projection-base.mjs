/**
 * Camada base da projeção (papel de parede): fica fora do "fechar conteúdo"
 * (close-url) e permanece por baixo das demais popups.
 */

/**
 * @param {string} url
 * @returns {boolean}
 */
export function isBaseProjectionUrl(url) {
  if (typeof url !== 'string' || url === '') return false
  try {
    const parsed = new URL(url)
    const queryText = parsed.hash.includes('?')
      ? parsed.hash.slice(parsed.hash.indexOf('?') + 1)
      : parsed.search.slice(1)
    const params = new URLSearchParams(queryText)
    if (params.get('base') === '1') return true
    return params.get('module') === 'wallpaper'
  } catch {
    return (
      /[?&]base=1(?:&|$)/.test(url) ||
      /[?&]module=wallpaper(?:&|$)/.test(url)
    )
  }
}

/** @type {Set<import('electron').BrowserWindow>} */
const basePopups = new Set()

/** @param {import('electron').BrowserWindow} win */
export function addBaseProjectionWindow(win) {
  basePopups.add(win)
  win.on('closed', () => {
    basePopups.delete(win)
  })
}

/** @param {import('electron').BrowserWindow} win */
export function isBaseProjectionWindow(win) {
  return basePopups.has(win)
}

/** Fecha só as popups da camada base (papel de parede). */
export function closeBaseProjectionWindows() {
  for (const win of [...basePopups]) {
    if (win.isDestroyed()) {
      basePopups.delete(win)
      continue
    }
    try {
      win.close()
    } catch {
      /* ignore */
    }
  }
}

/**
 * Eleva uma janela de conteúdo acima da camada base.
 * @param {import('electron').BrowserWindow} win
 */
export function raiseContentAboveBase(win) {
  if (win.isDestroyed() || basePopups.has(win)) return
  try {
    win.setAlwaysOnTop(true, 'screen-saver', 1)
    win.moveTop()
  } catch {
    /* ignore */
  }
}

/**
 * Telas da plateia do Player (YouTube, vídeo, PDF, site, espelho do
 * LibreOffice): mesmo nível de topo da base, e a ordem vem do `moveTop`.
 * Com `floating` elas ficavam abaixo do papel de parede (nível screen-saver)
 * e o vídeo não aparecia com o papel ativo.
 * @param {import('electron').BrowserWindow} win
 */
export function showAudienceAboveBase(win) {
  if (win.isDestroyed()) return
  win.setAlwaysOnTop(true, 'screen-saver', 0)
  if (!win.isVisible()) win.showInactive()
  win.moveTop()
}

/** @type {Set<() => void>} */
const audienceRaisers = new Set()

/**
 * Cada dono de telas da plateia registra como reerguê-las.
 * @param {() => void} raise
 * @returns {() => void} remove o registro
 */
export function registerAudienceRaiser(raise) {
  audienceRaisers.add(raise)
  return () => audienceRaisers.delete(raise)
}

/** O papel de parede (re)apareceu: devolve as telas da plateia para cima dele. */
export function raiseAudienceAboveBase() {
  for (const raise of audienceRaisers) {
    try {
      raise()
    } catch {
      /* ignore */
    }
  }
}

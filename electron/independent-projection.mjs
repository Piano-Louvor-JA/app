/**
 * Projeção independente: popup de um módulo num único monitor, por cima da
 * projeção principal. Ela fica fora do "fechar tudo" (trocar de módulo na
 * principal chama projection:close-url) e é reerguida sempre que outra janela
 * aparece ou muda de nível — todas as projeções usam alwaysOnTop
 * 'screen-saver', e a mais recente ficaria por cima.
 */

/**
 * @param {string} url
 * @returns {boolean}
 */
export function isIndependentProjectionUrl(url) {
  if (typeof url !== 'string' || url === '') return false
  try {
    const parsed = new URL(url)
    const queryText = parsed.hash.includes('?')
      ? parsed.hash.slice(parsed.hash.indexOf('?') + 1)
      : parsed.search.slice(1)
    return new URLSearchParams(queryText).get('independent') === '1'
  } catch {
    return false
  }
}

/**
 * @typedef {{
 *   isDestroyed: () => boolean,
 *   setAlwaysOnTop: (flag: boolean, level?: string, relativeLevel?: number) => void,
 *   setVisibleOnAllWorkspaces?: (visible: boolean, opts?: { visibleOnFullScreen?: boolean }) => void,
 *   moveTop: () => void,
 *   on: (event: string, listener: () => void) => unknown,
 * }} RaisableWindow
 */

/** Atrasos extras: o WM/restack do Player fullscreen às vezes sobe de novo após o show. */
const RAISE_RETRY_MS = Object.freeze([50, 250, 600])

/**
 * Projeção de fundo transparente (overlay dos avisos): camada intermediária,
 * acima do Player (YouTube, vídeo, PDF…) e abaixo da Bíblia e demais módulos.
 * O compartilhamento em faixa/canto (share=1) também é transparente, mas fica
 * no topo como as demais independentes.
 * @param {string} url
 * @returns {boolean}
 */
export function isUnderlayProjectionUrl(url) {
  if (typeof url !== 'string' || url === '') return false
  try {
    const parsed = new URL(url)
    const queryText = parsed.hash.includes('?')
      ? parsed.hash.slice(parsed.hash.indexOf('?') + 1)
      : parsed.search.slice(1)
    const params = new URLSearchParams(queryText)
    return params.get('transparent') === '1' && params.get('share') !== '1'
  } catch {
    return false
  }
}

/**
 * @param {{
 *   schedule?: (fn: () => void, ms: number) => unknown,
 *   beforeRaise?: () => void,
 *   afterRaise?: () => void,
 * }} [options]
 *   beforeRaise / afterRaise: camadas que precisam ficar abaixo / acima destas
 *   janelas a cada reerguida (use o `raiseOwn` delas, sem ganchos).
 */
export function createIndependentProjectionRegistry(options = {}) {
  const schedule = options.schedule ?? ((fn, ms) => setTimeout(fn, ms))
  /** @type {Set<RaisableWindow>} */
  const windows = new Set()

  /** @param {RaisableWindow} win */
  function raiseOne(win) {
    if (win.isDestroyed()) {
      windows.delete(win)
      return
    }
    try {
      // relativeLevel 1: acima das demais 'screen-saver' (macOS/Windows);
      // visibleOnFullScreen: acima de espelhos/PPTX em fullscreen nativo;
      // moveTop cobre WMs do Linux que ignoram o nível relativo.
      win.setAlwaysOnTop(true, 'screen-saver', 1)
      try {
        win.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true })
      } catch {
        /* plataforma sem a API */
      }
      win.moveTop()
    } catch {
      /* janela fechando */
    }
  }

  /** Só estas janelas, sem as camadas vizinhas. */
  function raiseOwn() {
    for (const win of [...windows]) raiseOne(win)
  }

  function raise() {
    if (windows.size === 0) return
    try { options.beforeRaise?.() } catch { /* ignore */ }
    raiseOwn()
    try { options.afterRaise?.() } catch { /* ignore */ }
  }

  /** Reergue agora e de novo após o WM terminar de mapear a outra janela. */
  function raiseSoon() {
    if (windows.size === 0) return
    raise()
    for (const ms of RAISE_RETRY_MS) schedule(raise, ms)
  }

  /** @param {RaisableWindow} win */
  function add(win) {
    windows.add(win)
    win.on('closed', () => {
      windows.delete(win)
    })
  }

  /** @param {RaisableWindow} win */
  function has(win) {
    return windows.has(win)
  }

  /**
   * Liga uma janela qualquer ao registro: quando ela aparecer ou mudar de
   * nível, as independentes voltam ao topo.
   * @param {RaisableWindow} win
   */
  function watch(win) {
    win.on('show', () => {
      if (!windows.has(win)) raiseSoon()
    })
    win.on('always-on-top-changed', () => {
      if (!windows.has(win)) raiseSoon()
    })
  }

  return { add, has, raise, raiseOwn, raiseOne, raiseSoon, watch, size: () => windows.size }
}

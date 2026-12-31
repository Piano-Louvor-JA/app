import { onReceiverEvent } from '../palco/receiver-events.mjs'
import { youtubeCaptionsScript } from '../youtube-captions.mjs'
import { attachVideoLoadingOverlay } from '../video-loading-overlay.mjs'
import { attachCursorShield } from '../cursor-shield.mjs'
import { isYoutubeEmbedUrl, youtubeEmbedUrl, youtubeSourceId, youtubeWatchUrl } from '../youtube-source.mjs'
import { BrowserWindow, globalShortcut, nativeImage, screen, session, WebContentsView } from 'electron'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { convertPresentationToPdf } from './presentation-convert.mjs'
import {
  closeLibreOfficeMirror,
  demoteLibreOfficeAudienceLayers,
  promoteLibreOfficeAudienceLayers,
} from './presentation-libreoffice-mirror.mjs'
import { isIndependentProjectionUrl } from '../independent-projection.mjs'
import { readWorkspaceRecord, writeWorkspaceRecord } from '../workspace.mjs'
import { getPalcoManager } from '../palco-server.mjs'
import { addProjectionWindowProvider, ensureProjectionHotkey, releaseProjectionHotkey } from '../projection-hotkey.mjs'
import { projectionPowerSaveAcquire, projectionPowerSaveRelease } from '../projection-power-save.mjs'
import { registerAudienceRaiser, showAudienceAboveBase } from '../projection-base.mjs'
import { sharedVideoCompat } from '../video-compat.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PRELOAD_PATH = path.join(__dirname, '../preload.mjs')
const MIRROR_HTML = path.join(__dirname, '../player/mirror-player.html')
const CONTROL_BAR_HTML = path.join(__dirname, '../player/control-bar.html')
const LOCAL_VIDEO_PLAYER_HTML = path.join(
  __dirname,
  '../player/local-video-player.html',
)
const LOCAL_IMAGE_PLAYER_HTML = path.join(
  __dirname,
  '../player/local-image-player.html',
)
const LOCAL_PDF_PLAYER_HTML = path.join(
  __dirname,
  '../player/local-pdf-player.html',
)
const LOCAL_PPTX_PLAYER_HTML = path.join(
  __dirname,
  '../player/local-pptx-player.html',
)
const LOCAL_TEXT_PLAYER_HTML = path.join(
  __dirname,
  '../player/local-text-player.html',
)
const IMAGE_CONTROL_BAR_HTML = path.join(
  __dirname,
  '../player/image-control-bar.html',
)
const PDF_CONTROL_BAR_HTML = path.join(
  __dirname,
  '../player/pdf-control-bar.html',
)
const PPT_CONTROL_BAR_HTML = path.join(
  __dirname,
  '../player/ppt-control-bar.html',
)
const SITE_CONTROL_BAR_HTML = path.join(__dirname, '../player/site-control-bar.html')
const SITE_INTERACTION_BLOCKER_HTML = path.join(
  __dirname,
  '../player/site-interaction-blocker.html',
)

const SOURCE_WINDOW_TITLE = 'Player — LouvorJA - PIANO'
const SITE_WINDOW_TITLE = 'Site — LouvorJA - PIANO'

/** Tamanho fixo do popup de controle de vídeo (16:9). */
const CONTROL_WIDTH = 960
const CONTROL_HEIGHT = 540
/** Barra do operador de vídeo (WebContentsView — fora da captura das projeções). */
const CONTROL_BAR_HEIGHT = 64

/** Popup de site: tamanho inicial confortável, sem limite máximo. */
const SITE_DEFAULT_WIDTH = 1280
const SITE_DEFAULT_HEIGHT = 820
const SITE_CONTROL_BAR_HEIGHT = CONTROL_BAR_HEIGHT
/** Altura da WebContentsView quando o painel de monitores está aberto. */
const SITE_CONTROL_PANEL_HEIGHT = 300
const SITE_MIN_WIDTH = 480
const SITE_MIN_HEIGHT = 360

/**
 * Compacta o YouTube e remove a chrome nativa do player na captura.
 * Controles do operador ficam no WebContentsView (não entram no espelho).
 */
const HIDE_YOUTUBE_SIDEBAR_SCRIPT = `
(() => {
  const css = \`
    /* Lateral / recomendações */
    #secondary,
    #secondary-inner,
    #related,
    ytd-watch-next-secondary-results-renderer,
    #chat,
    #chat-container,
    #panels-container,
    #donation-shelf,
    ytd-live-chat-frame,
    /* Topo (busca / login) */
    #masthead-container,
    ytd-masthead,
    #guide,
    #guide-wrapper,
    tp-yt-app-drawer,
    /* Conteúdo abaixo do player */
    #below,
    #meta,
    #info,
    #info-contents,
    #owner,
    #middle-row,
    #bottom-row,
    #comments,
    #comment-teaser,
    /* Cartão "YouTube Premium" no canto da página */
    ytd-mealbar-promo-renderer,
    yt-mealbar-promo-renderer,
    ytd-watch-metadata,
    ytd-video-primary-info-renderer,
    ytd-video-secondary-info-renderer {
      display: none !important;
      height: 0 !important;
      max-height: 0 !important;
      overflow: hidden !important;
      visibility: hidden !important;
      pointer-events: none !important;
    }

    html, body, ytd-app, #content, #page-manager, ytd-watch-flexy {
      margin: 0 !important;
      padding: 0 !important;
      background: #000 !important;
      overflow: hidden !important;
      max-width: 100vw !important;
      width: 100vw !important;
      height: 100vh !important;
    }

    ytd-watch-flexy[flexy] #columns,
    ytd-watch-flexy #columns,
    #columns {
      display: block !important;
      max-width: 100% !important;
      width: 100% !important;
      margin: 0 !important;
      padding: 0 !important;
    }

    #primary,
    #primary-inner,
    ytd-watch-flexy[flexy] #primary {
      max-width: 100% !important;
      width: 100% !important;
      margin: 0 !important;
      padding: 0 !important;
    }

    /* Player ocupa a janela toda (modo “fullscreen” visual no popup fixo) */
    #player,
    #player-container-outer,
    #player-container-inner,
    #movie_player,
    ytd-player,
    #player-theater-container,
    ytd-watch-flexy[theater] #player-theater-container {
      position: fixed !important;
      inset: 0 !important;
      max-width: 100vw !important;
      max-height: 100vh !important;
      width: 100vw !important;
      height: 100vh !important;
      margin: 0 !important;
      padding: 0 !important;
      z-index: 2147483646 !important;
    }

    .html5-video-container,
    .html5-video-container video,
    video.html5-main-video {
      position: absolute !important;
      inset: 0 !important;
      left: 0 !important;
      top: 0 !important;
      width: 100% !important;
      height: 100% !important;
      max-width: none !important;
      max-height: none !important;
      margin: 0 !important;
      padding: 0 !important;
      border: 0 !important;
      transform: none !important;
      object-fit: contain !important;
      object-position: center center !important;
    }

    /* Chrome nativa do player — não aparece nas projeções (captura do webContents) */
    .ytp-chrome-top,
    .ytp-chrome-bottom,
    .ytp-gradient-top,
    .ytp-gradient-bottom,
    .ytp-progress-bar-container,
    .ytp-progress-bar,
    .ytp-chrome-controls,
    .ytp-popup,
    .ytp-tooltip,
    .ytp-cards-teaser,
    .ytp-ce-element,
    .ytp-pause-overlay,
    .ytp-scroll-min,
    .ytp-endscreen-content,
    .ytp-endscreen-paginate,
    .ytp-suggested-action,
    .ytp-title,
    .ytp-title-channel,
    .ytp-watermark,
    .ytp-youtube-button,
    .ytp-impression-link,
    .ytp-large-play-button,
    .ytp-cued-thumbnail-overlay,
    .ytp-spinner,
    .annotation,
    .iv-branding,
    .ytp-show-cards-title {
      display: none !important;
      opacity: 0 !important;
      visibility: hidden !important;
      pointer-events: none !important;
    }
  \`;

  let style = document.getElementById('louvorja-hide-yt-sidebar');
  if (!style) {
    style = document.createElement('style');
    style.id = 'louvorja-hide-yt-sidebar';
    (document.head || document.documentElement).appendChild(style);
  }
  if (style.textContent !== css) style.textContent = css;

  // Véu preto: a captura não mostra carregamento, anúncio nem a tela final de sugestões.
  const host = (window.location && window.location.hostname) || '';
  if (/(^|\\.)youtube\\.com$/.test(host) && !window.__louvorjaYtVeil) {
    const VEIL_TIMEOUT_MS = 15000;
    const veil = document.createElement('div');
    veil.id = 'louvorja-yt-veil';
    veil.style.cssText = 'position:fixed;inset:0;background:#000;z-index:2147483647;pointer-events:none';
    const veilState = { started: false, expired: false, video: null, player: null, timer: null };
    const armTimeout = () => {
      clearTimeout(veilState.timer);
      veilState.expired = false;
      veilState.timer = setTimeout(() => {
        veilState.expired = true;
        updateVeil();
      }, VEIL_TIMEOUT_MS);
    };
    const updateVeil = () => {
      if (!veil.isConnected) (document.body || document.documentElement).appendChild(veil);
      const player = document.getElementById('movie_player');
      if (player && player !== veilState.player) {
        veilState.player = player;
        new MutationObserver(updateVeil).observe(player, { attributes: true, attributeFilter: ['class'] });
      }
      const video = player && player.querySelector('video');
      if (video && video !== veilState.video) {
        veilState.video = video;
        ['playing', 'timeupdate', 'pause', 'ended', 'seeked', 'emptied'].forEach((type) => {
          video.addEventListener(type, updateVeil);
        });
        video.addEventListener('loadstart', () => {
          veilState.started = false;
          armTimeout();
          updateVeil();
        });
      }
      const ad = !!player && (player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting'));
      if (video && !ad && !video.paused && !video.ended && video.currentTime > 0) veilState.started = true;
      const cover = ad || (!!video && video.ended) || (!veilState.started && !veilState.expired);
      veil.style.setProperty('display', cover ? 'block' : 'none', 'important');
    };
    window.__louvorjaYtVeil = { update: updateVeil };
    armTimeout();
    updateVeil();
  }

  const apply = () => {
    if (window.__louvorjaYtVeil) window.__louvorjaYtVeil.update();
    const hideIds = ['#secondary', '#related', '#masthead-container', '#below', '#comments'];
    hideIds.forEach((sel) => {
      const el = document.querySelector(sel);
      if (el && (el.style.getPropertyValue('display') !== 'none' || el.style.getPropertyPriority('display') !== 'important')) {
        el.style.setProperty('display', 'none', 'important');
      }
    });

    // "Agora não" registra a dispensa no YouTube; o diálogo em volta fica vazio.
    const promo = document.querySelector('ytd-mealbar-promo-renderer, yt-mealbar-promo-renderer');
    if (promo && !promo.__louvorjaDismissed) {
      promo.__louvorjaDismissed = true;
      const dismiss = promo.querySelector('#dismiss-button button') || promo.querySelector('#dismiss-button');
      if (dismiss) dismiss.click();
      const dialog = promo.closest('tp-yt-paper-dialog') || promo;
      dialog.style.setProperty('display', 'none', 'important');
    }

    // Ativa modo cinema (theater) — player largo, sem layout de coluna
    const flexy = document.querySelector('ytd-watch-flexy');
    if (flexy && !flexy.hasAttribute('theater')) {
      const theaterBtn =
        document.querySelector('button.ytp-size-button') ||
        document.querySelector('.ytp-size-button');
      if (theaterBtn) theaterBtn.click();
      else {
        flexy.setAttribute('theater', '');
        flexy.setAttribute('theater-requested_', '');
      }
    }
  };

  apply();

  if (!window.__louvorjaYtSidebarObserver) {
    // A YouTube page changes continually (progress, captions, ads). Batch
    // those mutations instead of rescanning and changing layout each time.
    let pendingApply = null;
    const scheduleApply = () => {
      if (pendingApply !== null) return;
      pendingApply = setTimeout(() => {
        pendingApply = null;
        apply();
      }, 250);
    };
    window.__louvorjaYtSidebarObserver = new MutationObserver(scheduleApply);
    window.__louvorjaYtSidebarObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    setInterval(apply, 1500);
  }

  return true;
})()
`

/** @type {BrowserWindow | null} */
let sourceWindow = null
/** @type {WebContentsView | null} */
let controlBarView = null
let unsubscribeControlReceiverEvents = null
/** @type {'video' | 'site' | 'image' | 'pdf' | 'presentation'} */
let currentProjectionMode = 'video'
/** Texto (aviso) roda como galeria de um slide: mesmas telas, espelho e conexões da imagem. */
let currentDocumentIsText = false
let currentTextScale = 1
/** @type {BrowserWindow[]} */
let mirrorWindows = []
/** @type {BrowserWindow[]} */
let siteShieldWindows = []
/**
 * Projeção independente do player (Sobrepor/Compartilhar em um ou vários
 * monitores): fora de mirrorWindows — projetar/parar a principal não mexe
 * nela; fecha com o player.
 * @type {BrowserWindow[]}
 */
let independentWindows = []
/** monitor → janela principal da independente nele (site sobreposto leva a proteção junto). */
const independentByDisplay = new Map()
/** @type {'overlay' | 'share'} */
let independentMode = 'overlay'
/** Monitores ativos no "Telas" do app quando o player abriu (os que a independente pode usar). */
let enabledDisplayIds = []
/** Arquivos da galeria aberta: a prévia do celular lê a imagem atual direto do disco. */
let currentImagePaths = []
/** Miniaturas já geradas (caminho → JPEG base64): voltar uma imagem é instantâneo. */
const previewCache = new Map()
/**
 * Camadas do main.mjs: sempre acima das demais e metade do monitor.
 * @type {{ add?: (win: BrowserWindow) => void, addShared?: (win: BrowserWindow, displayId: number) => void }}
 */
let independentLayerHooks = {}

/** Espelhos que acompanham o player: principais + independente. */
function followerWindows() {
  return [...mirrorWindows, ...independentWindows].filter((win) => win && !win.isDestroyed())
}
/** @type {WeakMap<BrowserWindow, import('electron').WebContentsView>} */
const siteBlockerViews = new WeakMap()
/** @type {number[]} */
let lastSiteMonitorIds = []
/** @type {number[]} */
const videoDisplayIds = new WeakMap()
let lastVideoMonitorIds = []
/** Painel de seleção de monitores aberto na barra do controle de site. */
let siteControlPanelOpen = false
/** Altura pedida pelo painel aberto (px); null = padrão do painel de telas. */
let controlPanelHeight = null
/** @type {ReturnType<typeof setInterval> | null} */
let siteSyncInterval = null
let siteSyncScrollX = -1
let siteSyncScrollY = -1
let siteSourceReloadPending = false
let siteSyncBound = false

/**
 * Hotkey global Ctrl+Alt+P (spec 30/08, monitor único): registro ÚNICO no
 * singleton projection-hotkey.mjs. Este fluxo (video/pdf/ppt/site) registra
 * um provider com suas janelas; o fluxo de hinos/slides (main.mjs,
 * window.open) registra o dele. Vida da hotkey: nasce com a 1ª projeção de
 * qualquer fluxo, morre quando não sobra nenhuma.
 */
function hasAnyExternalProjectionWindow() {
  if (sourceWindow && !sourceWindow.isDestroyed()) return true
  for (const win of [...mirrorWindows, ...independentWindows]) {
    if (win && !win.isDestroyed()) return true
  }
  for (const shield of siteShieldWindows) {
    if (shield && !shield.isDestroyed()) return true
  }
  return false
}

function syncExternalHotkeyState() {
  if (hasAnyExternalProjectionWindow()) ensureProjectionHotkey()
  else releaseProjectionHotkey()
}

let externalProviderAttached = false
function attachExternalHotkeyProvider() {
  if (externalProviderAttached) return
  externalProviderAttached = true
  addProjectionWindowProvider(() => [
    ...(sourceWindow && !sourceWindow.isDestroyed() ? [sourceWindow] : []),
    ...followerWindows(),
    ...siteShieldWindows.filter((win) => win && !win.isDestroyed()),
  ])
}

/** Registra o provider + hotkey quando nasce janela deste fluxo. */
function enableProjectionHotkey() {
  attachExternalHotkeyProvider()
  ensureProjectionHotkey()
}

/** Reavalia após fechar janelas deste fluxo (libera se não sobrou nada). */
function disableProjectionHotkey() {
  syncExternalHotkeyState()
}


const SITE_READ_SCROLL_SCRIPT = `
(() => {
  const el = document.scrollingElement || document.documentElement;
  return {
    x: Math.round(window.scrollX || el.scrollLeft || 0),
    y: Math.round(window.scrollY || el.scrollTop || 0),
  };
})()
`

function siteApplyScrollScript(x, y) {
  return `
(() => {
  window.scrollTo(${x}, ${y});
  return true;
})()
`
}

function attachSiteSourceWindowHandlers(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
      void win.webContents.loadURL(url)
    }
    return { action: 'deny' }
  })
}

function onSiteSourceNavigate(url) {
  if (!url || url === 'about:blank') return

  for (const win of followerWindows()) {
    if (win.isDestroyed()) continue
    if (win.webContents.getURL() !== url) {
      void win.webContents.loadURL(url)
    }
  }

  siteSyncScrollX = -1
  siteSyncScrollY = -1
}

function reloadSiteProjectionWindows() {
  for (const win of followerWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.reload()
    }
  }
  siteSyncScrollX = -1
  siteSyncScrollY = -1
}

async function syncSiteProjectionScroll() {
  if (!sourceWindow || sourceWindow.isDestroyed() || currentProjectionMode !== 'site') {
    return
  }
  if (followerWindows().length === 0) return

  const sourceUrl = sourceWindow.webContents.getURL()
  if (!sourceUrl || sourceUrl === 'about:blank') return

  let scroll
  try {
    scroll = await sourceWindow.webContents.executeJavaScript(
      SITE_READ_SCROLL_SCRIPT,
      true,
    )
  } catch {
    return
  }

  const x = Math.round(scroll?.x ?? 0)
  const y = Math.round(scroll?.y ?? 0)
  if (x === siteSyncScrollX && y === siteSyncScrollY) return
  siteSyncScrollX = x
  siteSyncScrollY = y

  for (const win of followerWindows()) {
    if (win.isDestroyed()) continue
    if (win.webContents.getURL() !== sourceUrl) continue
    try {
      await win.webContents.executeJavaScript(siteApplyScrollScript(x, y), true)
    } catch {
      // página ainda carregando na projeção
    }
  }
}

function bindSiteSourceNavigation() {
  if (!sourceWindow || sourceWindow.isDestroyed() || siteSyncBound) return

  const contents = sourceWindow.webContents
  siteSyncBound = true

  contents.on('did-navigate', (_event, url) => {
    if (siteSourceReloadPending) return
    onSiteSourceNavigate(url)
  })

  contents.on('did-navigate-in-page', (_event, url) => {
    onSiteSourceNavigate(url)
    void syncSiteProjectionScroll()
  })

  contents.on('did-finish-load', () => {
    if (siteSourceReloadPending) {
      siteSourceReloadPending = false
      reloadSiteProjectionWindows()
    }
    siteSyncScrollX = -1
    siteSyncScrollY = -1
    void syncSiteProjectionScroll()
  })
}

function startSiteProjectionSync() {
  stopSiteProjectionSync()
  bindSiteSourceNavigation()
  siteSyncInterval = setInterval(() => {
    void syncSiteProjectionScroll()
  }, 120)
}

function stopSiteProjectionSync() {
  if (siteSyncInterval) {
    clearInterval(siteSyncInterval)
    siteSyncInterval = null
  }
  siteSyncBound = false
  siteSyncScrollX = -1
  siteSyncScrollY = -1
  siteSourceReloadPending = false
}
function toLocalAppUrl(filePath) {
  if (typeof filePath !== 'string') return null
  const trimmed = filePath.trim()
  if (!trimmed) return null

  // Windows: C:\foo → /C:/foo ; POSIX já começa com /
  const normalized = trimmed.replace(/\\/g, '/')
  const withLeadingSlash = normalized.startsWith('/')
    ? normalized
    : `/${normalized}`
  const encoded = withLeadingSlash
    .split('/')
    .map((part, index) =>
      index === 0 && part === '' ? '' : encodeURIComponent(part),
    )
    .join('/')
  return `local://app${encoded}`
}

const AUDIO_FILE_EXT = /\.(mp3|m4a|aac|wav|ogg|flac|wma|opus)$/i

function resolveLocalVideoPlayerUrl(filePath, title = '') {
  const mediaUrl = toLocalAppUrl(filePath)
  const playerPage = toLocalAppUrl(LOCAL_VIDEO_PLAYER_HTML)
  if (!mediaUrl || !playerPage) return null
  const playerUrl = new URL(playerPage)
  playerUrl.searchParams.set('src', mediaUrl)
  if (title) playerUrl.searchParams.set('title', title)
  if (AUDIO_FILE_EXT.test(filePath)) playerUrl.searchParams.set('audio', '1')
  return playerUrl.toString()
}

function resolveLocalImagePlayerUrl(filePaths) {
  if (!Array.isArray(filePaths) || filePaths.length === 0) return null
  const sources = filePaths
    .map((entry) => toLocalAppUrl(String(entry)))
    .filter(Boolean)
  if (sources.length === 0) return null
  const playerUrl = new URL(pathToFileURL(LOCAL_IMAGE_PLAYER_HTML).href)
  playerUrl.searchParams.set('srcs', JSON.stringify(sources))
  return playerUrl.toString()
}

/**
 * Player de texto: título, HTML (o player limpa de novo) e cores do Palco.
 * @param {unknown} text
 */
export function resolveLocalTextPlayerUrl(text) {
  if (!text || typeof text !== 'object') return null
  const source = /** @type {Record<string, unknown>} */ (text)
  const pick = (key) => (typeof source[key] === 'string' ? String(source[key]) : '')
  const data = {
    title: pick('title').trim(),
    html: pick('html'),
    titleColor: pick('titleColor'),
    textColor: pick('textColor'),
    backgroundColor: pick('backgroundColor'),
  }
  if (!data.title && !data.html.trim()) return null
  const playerUrl = new URL(pathToFileURL(LOCAL_TEXT_PLAYER_HTML).href)
  playerUrl.searchParams.set('data', JSON.stringify(data))
  return playerUrl.toString()
}

function resolveLocalPdfPlayerUrl(filePath) {
  const mediaUrl = toLocalAppUrl(filePath)
  if (!mediaUrl) return null
  const playerUrl = new URL(pathToFileURL(LOCAL_PDF_PLAYER_HTML).href)
  playerUrl.searchParams.set('src', mediaUrl)
  return playerUrl.toString()
}

function resolveLocalPptPlayerUrl(filePath) {
  const mediaUrl = toLocalAppUrl(filePath)
  if (!mediaUrl) return null
  const playerUrl = new URL(pathToFileURL(LOCAL_PPTX_PLAYER_HTML).href)
  playerUrl.searchParams.set('src', mediaUrl)
  return playerUrl.toString()
}

/**
 * @typedef {{ kind: 'cache'|'stream', src: string, audioSrc?: string | null, subtitle: string | null,
 *   title: string, file?: string } | null} OnlineVideoSource
 * @typedef {{ play: (id: string) => Promise<OnlineVideoSource>, release: (id: string) => unknown,
 *   fallback?: (id: string) => Promise<OnlineVideoSource> }} OnlineVideoPlayer
 * @type {OnlineVideoPlayer | null}
 */
let onlineVideoPlayer = null
let currentOnlineVideoId = null

/** @param {OnlineVideoPlayer | null} player */
export function setOnlineVideoPlayer(player) {
  onlineVideoPlayer = player
}

/**
 * Player local com a cópia do vídeo do YouTube (pronta no cache ou ainda baixando).
 * `null` quando o recurso está desligado ou falhou: a projeção segue com o player do YouTube.
 * @param {string | null} youtubeId @param {OnlineVideoPlayer | null} [player]
 */
export async function resolveOnlineVideoPlayerUrl(youtubeId, player = onlineVideoPlayer) {
  return (await resolveOnlineVideoCopy(youtubeId, player))?.url ?? null
}

/**
 * @param {string | null} youtubeId @param {OnlineVideoPlayer | null} [player]
 * @returns {Promise<{ url: string, file: string, captions: boolean } | null>} `file` vazio enquanto a cópia ainda baixa
 */
async function resolveOnlineVideoCopy(youtubeId, player = onlineVideoPlayer) {
  if (!youtubeId || !player) return null
  try {
    const source = await player.play(youtubeId)
    if (!source) return null
    const url = new URL(pathToFileURL(LOCAL_VIDEO_PLAYER_HTML).href)
    url.searchParams.set('src', source.src)
    if (source.audioSrc) url.searchParams.set('audioSrc', source.audioSrc)
    if (source.subtitle) url.searchParams.set('subtitle', source.subtitle)
    if (source.title) url.searchParams.set('title', source.title)
    return { url: url.toString(), file: source.kind === 'cache' && source.file ? source.file : '', captions: Boolean(source.subtitle) }
  } catch (error) {
    console.warn('[projection] cópia local do YouTube indisponível, usando o player do YouTube:', error?.code || error?.message || error)
    return null
  }
}

/** As TVs recebem o arquivo da cópia pronta como um vídeo local; sem arquivo, seguem no espelho. */
function loadOnlineVideoCopy(win, youtubeId, copy) {
  currentOnlineVideoId = youtubeId
  currentSourceFilePath = copy.file
  currentSourceHasCaptions = copy.captions
  void win.loadURL(copy.url)
}

function releaseOnlineVideo(id, player = onlineVideoPlayer) {
  if (!id || !player) return
  try {
    void Promise.resolve(player.release(id)).catch(() => {})
  } catch { /* liberar nunca impede fechar a projeção */ }
}

function releaseCurrentOnlineVideo() {
  const id = currentOnlineVideoId
  currentOnlineVideoId = null
  releaseOnlineVideo(id)
}

export const YOUTUBE_PLAYBACK_PROBE_SCRIPT = `(() => {
  const video = document.querySelector('video');
  const error = document.querySelector('.ytp-error');
  return {
    playing: !!video && !video.paused && video.currentTime > 0,
    error: !!error && error.getClientRects().length > 0,
    hasData: !!video && video.readyState >= 2,
  };
})()`

/**
 * Acompanha a página do YouTube até o vídeo começar a tocar.
 * `idle` = carregou, mas ficou parado (autoplay bloqueado ou pausa): não é falha.
 * @param {{ probe: () => Promise<{ playing?: boolean, error?: boolean, hasData?: boolean } | null>,
 *   failedLoad: () => boolean, isClosed: () => boolean, timeoutMs?: number, intervalMs?: number,
 *   sleep?: (ms: number) => Promise<unknown>, now?: () => number }} options
 * @returns {Promise<'playing' | 'failed' | 'idle' | 'closed'>}
 */
export async function watchYoutubePlayback({
  probe,
  failedLoad,
  isClosed,
  timeoutMs = 20_000,
  intervalMs = 1000,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = Date.now,
}) {
  const deadline = now() + timeoutMs
  let hasData = false
  for (;;) {
    if (isClosed()) return 'closed'
    if (failedLoad()) return 'failed'
    const state = await Promise.resolve().then(probe).catch(() => null)
    if (isClosed()) return 'closed'
    if (state?.playing) return 'playing'
    if (state?.error) return 'failed'
    if (state?.hasData) hasData = true
    if (now() >= deadline) return hasData ? 'idle' : 'failed'
    await sleep(intervalMs)
  }
}

const ERR_ABORTED = -3

/**
 * Sem a cópia baixada, a projeção abre o player embutido do YouTube. Se ele não tocar
 * (vídeo que não aceita embed, erro do player, falha de rede), a janela passa para a
 * cópia baixada; sem cópia, para a página do vídeo.
 * @param {import('electron').BrowserWindow} win @param {string} youtubeId
 * @param {{ player?: OnlineVideoPlayer | null, watch?: typeof watchYoutubePlayback, isCurrent?: () => boolean }} [options]
 * @returns {Promise<'copy' | 'page' | null>}
 */
export async function fallbackWhenYoutubeFails(win, youtubeId, {
  player = onlineVideoPlayer,
  watch = watchYoutubePlayback,
  isCurrent = () => sourceWindow === win,
} = {}) {
  const isClosed = () => win.isDestroyed() || !isCurrent()
  let failed = false
  const onFailLoad = (_event, code, _description, _url, isMainFrame) => {
    if (isMainFrame && code !== ERR_ABORTED) failed = true
  }
  win.webContents.on('did-fail-load', onFailLoad)
  try {
    const result = await watch({
      probe: () => win.webContents.executeJavaScript(YOUTUBE_PLAYBACK_PROBE_SCRIPT, true),
      failedLoad: () => failed,
      isClosed,
    })
    if (result !== 'failed') return null
    const copy = player?.fallback
      ? await resolveOnlineVideoCopy(youtubeId, { play: player.fallback.bind(player), release: player.release })
      : null
    if (isClosed()) {
      if (copy && currentOnlineVideoId !== youtubeId) releaseOnlineVideo(youtubeId, player)
      return null
    }
    if (copy) {
      loadOnlineVideoCopy(win, youtubeId, copy)
      return 'copy'
    }
    if (!isYoutubeEmbedUrl(win.webContents.getURL())) return null
    void win.loadURL(youtubeWatchUrl(youtubeId))
    return 'page'
  } finally {
    if (!win.isDestroyed()) win.webContents.removeListener('did-fail-load', onFailLoad)
  }
}

/**
 * A janela de controle já está aberta; a fonte entra quando fica pronta: a cópia baixada
 * (chave ligada) ou o player embutido do YouTube, observado e recuperado se não tocar.
 * @param {import('electron').BrowserWindow} win @param {string} youtubeId
 * @param {string | null} youtubeUrl player do YouTube a carregar sem cópia; `null` = a janela já abriu nele
 * @param {{ player?: OnlineVideoPlayer | null, isCurrent?: () => boolean, recover?: typeof fallbackWhenYoutubeFails }} [options]
 * @returns {Promise<'copy' | 'youtube' | 'page' | null>}
 */
export async function startYoutubeSource(win, youtubeId, youtubeUrl, {
  player = onlineVideoPlayer,
  isCurrent = () => sourceWindow === win,
  recover = fallbackWhenYoutubeFails,
} = {}) {
  if (youtubeUrl) {
    const copy = await resolveOnlineVideoCopy(youtubeId, player)
    if (win.isDestroyed() || !isCurrent()) {
      if (copy && currentOnlineVideoId !== youtubeId) releaseOnlineVideo(youtubeId, player)
      return null
    }
    if (copy) {
      loadOnlineVideoCopy(win, youtubeId, copy)
      return 'copy'
    }
    void win.loadURL(youtubeUrl)
  }
  return (await recover(win, youtubeId, { player, isCurrent })) ?? 'youtube'
}

export function resolveSourceUrl(payload) {
  const mode = typeof payload?.mode === 'string' ? payload.mode : ''
  if (mode === 'text') return resolveLocalTextPlayerUrl(payload?.text)

  const filePaths = Array.isArray(payload?.filePaths)
    ? payload.filePaths.map((entry) => String(entry).trim()).filter(Boolean)
    : []
  if (mode === 'image' || filePaths.length > 0) {
    return resolveLocalImagePlayerUrl(filePaths)
  }

  const filePath =
    typeof payload?.filePath === 'string' ? payload.filePath.trim() : ''
  const title = typeof payload?.title === 'string' ? payload.title.trim() : ''
  if (filePath) {
    if (mode === 'pdf') {
      return resolveLocalPdfPlayerUrl(filePath)
    }
    if (mode === 'presentation') {
      return resolveLocalPptPlayerUrl(filePath)
    }
    return resolveLocalVideoPlayerUrl(filePath, title)
  }

  const url = typeof payload?.url === 'string' ? payload.url.trim() : ''
  const videoId = typeof payload?.videoId === 'string' ? payload.videoId.trim() : ''

  const youtubeId = mode === 'site' ? null : youtubeSourceId(payload)
  if (youtubeId) return youtubeEmbedUrl(youtubeId)
  if (videoId) return youtubeWatchUrl(videoId)

  if (!url) return null
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'local:') {
      if (parsed.host !== 'app') return null
      let absolute = decodeURIComponent(parsed.pathname)
      if (process.platform === 'win32' && absolute.match(/^\/[a-zA-Z]:\//)) {
        absolute = absolute.slice(1)
      }
      return resolveLocalVideoPlayerUrl(absolute, title)
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    // R6/SPEC v1.1: vídeo direto (MP4/WebM remoto) usa o player dedicado
    // (controles + autoclose), igual ao arquivo local — não popup browser cru.
    if (/\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(parsed.pathname + parsed.search)) {
      const playerPage = toLocalAppUrl(LOCAL_VIDEO_PLAYER_HTML)
      if (!playerPage) return parsed.toString()
      const playerUrl = new URL(playerPage)
      playerUrl.searchParams.set('src', parsed.toString())
      if (title) playerUrl.searchParams.set('title', title)
      return playerUrl.toString()
    }
    return parsed.toString()
  } catch {
    return null
  }
}

function isPdfDocumentMode(mode = currentProjectionMode) {
  return mode === 'pdf' || mode === 'presentation'
}

/** Modos em que o passador físico precisa do foco no Player (controlador). */
function isClickerControllerMode(mode = currentProjectionMode) {
  return mode === 'image' || isPdfDocumentMode(mode)
}

/** Contagem de recursos por cima (Bíblia etc.): enquanto > 0, não rouba o foco do operador. */
let clickerFocusHoldCount = 0
/** Independentes abertas no main (registry); evita reclaim durante overlay. */
let shouldDeferClickerFocus = () => false
/** Encaminha passador ao operador quando overlay (Bíblia/mídia…) está no ar. */
let moduleNavigateSink = /** @type {null | ((direction: 'previous' | 'next') => void)} */ (null)

/**
 * @param {() => boolean} deferFn
 */
export function setClickerFocusDefer(deferFn) {
  shouldDeferClickerFocus = typeof deferFn === 'function' ? deferFn : () => false
}

/**
 * @param {null | ((direction: 'previous' | 'next') => void)} sink
 */
export function setModuleNavigateSink(sink) {
  moduleNavigateSink = typeof sink === 'function' ? sink : null
}

/**
 * @param {'previous' | 'next'} direction
 */
function emitModuleNavigate(direction) {
  try {
    moduleNavigateSink?.(direction)
  } catch {
    /* ignore */
  }
}

/**
 * @param {boolean} hold
 */
export function setClickerFocusHold(hold) {
  clickerFocusHoldCount = Math.max(0, clickerFocusHoldCount + (hold ? 1 : -1))
}

function isClickerFocusDeferred() {
  if (clickerFocusHoldCount > 0) return true
  try {
    return Boolean(shouldDeferClickerFocus())
  } catch {
    return false
  }
}

/**
 * Devolve o teclado ao Player/controlador para o passador físico.
 * @returns {boolean}
 */
export function focusWebProjectionSource() {
  if (!sourceWindow || sourceWindow.isDestroyed()) return false
  if (!isClickerControllerMode()) return false
  try {
    if (sourceWindow.isMinimized()) sourceWindow.restore()
    sourceWindow.show()
    sourceWindow.focus()
    sourceWindow.webContents.focus()
    return true
  } catch {
    return false
  }
}

/**
 * @param {string} key
 * @returns {'next' | 'prev' | null}
 */
function clickerNavDirection(key) {
  const next =
    key === 'ArrowRight' ||
    key === 'Right' ||
    key === 'ArrowDown' ||
    key === 'Down' ||
    key === 'PageDown' ||
    key === ' '
  const prev =
    key === 'ArrowLeft' ||
    key === 'Left' ||
    key === 'ArrowUp' ||
    key === 'Up' ||
    key === 'PageUp'
  if (next) return 'next'
  if (prev) return 'prev'
  return null
}

/** Atalhos globais enquanto o Player está minimizado (passador sem janela focada). */
const CLICKER_MINIMIZED_ACCELERATORS = Object.freeze([
  'PageDown',
  'PageUp',
  'Right',
  'Left',
  'Down',
  'Up',
  'Space',
])

let clickerMinimizedShortcutsRegistered = false

async function notifyControlBarAfterClickerStep() {
  if (!controlBarView || controlBarView.webContents.isDestroyed()) return
  try {
    await controlBarView.webContents.executeJavaScript(
      'window.__pdfBarAfterPageChange ? window.__pdfBarAfterPageChange() : (window.__imageBarAfterPageChange ? window.__imageBarAfterPageChange() : null)',
      true,
    )
  } catch {
    /* ignore */
  }
}

/** @param {'next' | 'prev'} direction */
async function runClickerStep(direction) {
  if (isClickerFocusDeferred()) {
    emitModuleNavigate(direction === 'next' ? 'next' : 'previous')
    return
  }
  if (!isClickerControllerMode()) return
  if (isPdfDocumentMode()) {
    if (direction === 'next') await remotePptNext()
    else await remotePptPrev()
  } else if (currentProjectionMode === 'image') {
    if (direction === 'next') await remoteImageNext()
    else await remoteImagePrev()
  } else {
    return
  }
  await notifyControlBarAfterClickerStep()
}

function registerMinimizedClickerShortcuts() {
  if (clickerMinimizedShortcutsRegistered) return
  let any = false
  for (const accelerator of CLICKER_MINIMIZED_ACCELERATORS) {
    try {
      const ok = globalShortcut.register(accelerator, () => {
        const direction =
          accelerator === 'PageUp' || accelerator === 'Left' || accelerator === 'Up'
            ? 'prev'
            : 'next'
        if (isClickerFocusDeferred()) {
          void runClickerStep(direction)
          return
        }
        if (!isClickerControllerMode()) return
        if (!sourceWindow || sourceWindow.isDestroyed() || !sourceWindow.isMinimized()) return
        void runClickerStep(direction)
      })
      if (ok) any = true
    } catch (error) {
      console.warn('[web-projection] atalho passador minimizado', accelerator, error)
    }
  }
  clickerMinimizedShortcutsRegistered = any
  if (any) {
    console.info('[web-projection] passador ativo com Player minimizado')
  }
}

function unregisterMinimizedClickerShortcuts() {
  if (!clickerMinimizedShortcutsRegistered) return
  for (const accelerator of CLICKER_MINIMIZED_ACCELERATORS) {
    try {
      globalShortcut.unregister(accelerator)
    } catch {
      /* ignore */
    }
  }
  clickerMinimizedShortcutsRegistered = false
}

/**
 * Mantém o passador útil: reclaim de foco (janela aberta) + atalhos globais (minimizada).
 * @param {import('electron').BrowserWindow} win
 */
function attachControllerFocusGuard(win) {
  /** @type {ReturnType<typeof setTimeout> | null} */
  let reclaimTimer = null

  win.on('minimize', () => {
    if (!isClickerControllerMode() || sourceWindow !== win) return
    registerMinimizedClickerShortcuts()
  })

  win.on('restore', () => {
    unregisterMinimizedClickerShortcuts()
    if (!isClickerControllerMode() || sourceWindow !== win) return
    setTimeout(() => {
      if (!sourceWindow || sourceWindow.isDestroyed() || sourceWindow !== win) return
      if (sourceWindow.isMinimized()) return
      try {
        sourceWindow.focus()
        sourceWindow.webContents.focus()
      } catch {
        /* ignore */
      }
    }, 0)
  })

  win.on('blur', () => {
    if (!isClickerControllerMode() || sourceWindow !== win) return
    // Minimizado: teclado vai pelos atalhos globais — não restaurar a janela.
    if (win.isMinimized()) return
    if (reclaimTimer) clearTimeout(reclaimTimer)
    reclaimTimer = setTimeout(() => {
      reclaimTimer = null
      if (!isClickerControllerMode() || sourceWindow !== win) return
      if (win.isMinimized()) return
      if (isClickerFocusDeferred()) return
      const focused = BrowserWindow.getFocusedWindow()
      // Outro app no SO: não disputa o foco.
      if (!focused) return
      if (focused === win) return
      try {
        const url = focused.webContents?.getURL?.() ?? ''
        if (isIndependentProjectionUrl(url)) return
      } catch {
        /* ignore */
      }
      focusWebProjectionSource()
    }, 80)
  })

  win.on('closed', () => {
    if (reclaimTimer) clearTimeout(reclaimTimer)
    reclaimTimer = null
    unregisterMinimizedClickerShortcuts()
  })
}

function isCaptureProjectionMode(mode = currentProjectionMode) {
  return (
    mode === 'video' ||
    mode === 'image' ||
    mode === 'pdf' ||
    mode === 'presentation'
  )
}

function placeSourceOnPrimary() {
  const primary = screen.getPrimaryDisplay()
  const work = primary.workArea
  const width = CONTROL_WIDTH
  const height = CONTROL_HEIGHT
  const x = work.x + Math.round((work.width - width) / 2)
  const y = work.y + Math.round((work.height - height) / 2)
  return { x, y, width, height }
}

function placeSiteOnPrimary() {
  const primary = screen.getPrimaryDisplay()
  const work = primary.workArea
  const width = Math.min(SITE_DEFAULT_WIDTH, Math.max(SITE_MIN_WIDTH, work.width - 64))
  const height = Math.min(SITE_DEFAULT_HEIGHT, Math.max(SITE_MIN_HEIGHT, work.height - 64))
  const x = work.x + Math.round((work.width - width) / 2)
  const y = work.y + Math.round((work.height - height) / 2)
  return { x, y, width, height }
}

function hideYoutubeSidebar(win) {
  if (!win || win.isDestroyed()) return
  void win.webContents
    .executeJavaScript(HIDE_YOUTUBE_SIDEBAR_SCRIPT, true)
    .catch(() => {
      // página ainda carregando
    })
}

function detachControlBar() {
  unsubscribeControlReceiverEvents?.()
  unsubscribeControlReceiverEvents = null
  if (!controlBarView) return
  const view = controlBarView
  controlBarView = null
  try {
    if (sourceWindow && !sourceWindow.isDestroyed()) {
      sourceWindow.contentView.removeChildView(view)
    }
  } catch {
    // janela já fechada
  }
  try {
    if (!view.webContents.isDestroyed()) {
      view.webContents.close()
    }
  } catch {
    // ignore
  }
}

/** Query da barra de controle; consome o `pendingAutoProject` (uma vez por abertura). */
function controlBarQuery() {
  const params = new URLSearchParams()
  if (currentSourceAudioOnly) params.set('audioOnly', '1')
  else if (currentDocumentIsText) params.set('kind', 'text')
  if (pendingAutoProject) params.set('autoProject', '1')
  pendingAutoProject = false
  const query = params.toString()
  return query ? `?${query}` : ''
}

/**
 * Controles do operador fora do webContents capturado — não aparecem nas projeções.
 * @param {import('electron').BrowserWindow} win
 */
function attachControlBar(win) {
  detachControlBar()
  siteControlPanelOpen = false

  const view = new WebContentsView({
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  })
  view.setBackgroundColor('#00000000')

  win.contentView.addChildView(view)
  const [contentWidth, contentHeight] = win.getContentSize()
  view.setBounds({
    x: 0,
    y: Math.max(0, contentHeight - CONTROL_BAR_HEIGHT),
    width: contentWidth,
    height: CONTROL_BAR_HEIGHT,
  })
  void view.webContents.loadURL(
    pathToFileURL(
      currentProjectionMode === 'image'
        ? IMAGE_CONTROL_BAR_HTML
        : currentProjectionMode === 'pdf' ||
            currentProjectionMode === 'presentation'
          ? PDF_CONTROL_BAR_HTML
          : CONTROL_BAR_HTML,
    ).href + controlBarQuery(),
  )
  controlBarView = view
  unsubscribeControlReceiverEvents = onReceiverEvent(message => {
    if (!view.webContents.isDestroyed()) view.webContents.send('palco:event', message)
  })
}

/**
 * Barra de navegação do site (fora da captura do espelho).
 * @param {import('electron').BrowserWindow} win
 */
function attachSiteControlBar(win) {
  detachControlBar()
  siteControlPanelOpen = false

  const view = new WebContentsView({
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  })
  // A área expandida serve apenas para o popover: o restante deve revelar o
  // site abaixo, como o Teleport do seletor original da liturgia.
  view.setBackgroundColor('#00000000')

  win.contentView.addChildView(view)
  const [contentWidth, contentHeight] = win.getContentSize()
  view.setBounds({
    x: 0,
    y: Math.max(0, contentHeight - SITE_CONTROL_BAR_HEIGHT),
    width: contentWidth,
    height: SITE_CONTROL_BAR_HEIGHT,
  })
  void view.webContents.loadURL(pathToFileURL(SITE_CONTROL_BAR_HTML).href + controlBarQuery())
  controlBarView = view
  unsubscribeControlReceiverEvents = onReceiverEvent(message => {
    if (!view.webContents.isDestroyed()) view.webContents.send('palco:event', message)
  })
}

function layoutControlBar(win) {
  if (!controlBarView || !win || win.isDestroyed()) return
  const [contentWidth, contentHeight] = win.getContentSize()
  const collapsedHeight =
    currentProjectionMode === 'site' ? SITE_CONTROL_BAR_HEIGHT : CONTROL_BAR_HEIGHT
  const barHeight = siteControlPanelOpen
    ? Math.min(controlPanelHeight ?? SITE_CONTROL_PANEL_HEIGHT, contentHeight)
    : collapsedHeight
  controlBarView.setBounds({
    x: 0,
    y: Math.max(0, contentHeight - barHeight),
    width: contentWidth,
    height: barHeight,
  })
}

/**
 * Imagens e PDF/PPT no popup do operador: a barra de controle fica numa camada
 * por cima da janela. A imagem ocupa só a área acima dela, para a barra não
 * cobrir a parte de baixo. As telas de projeção usam o mesmo player sem barra,
 * então continuam com a tela inteira.
 * @param {import('electron').BrowserWindow} win
 */
export function reserveControlBarSpace(win) {
  if (win.isDestroyed() || !isZoomableMode()) return
  try {
    void Promise.resolve(
      win.webContents.insertCSS(`#stage { height: calc(100% - ${CONTROL_BAR_HEIGHT}px) !important; }`),
    ).catch(() => {})
  } catch {
    // página trocando: o próximo did-finish-load reaplica
  }
}

function createSourceWindow(loadUrl, title) {
  const bounds = placeSourceOnPrimary()

  /** @type {import('electron').BrowserWindowConstructorOptions} */
  const options = {
    ...bounds,
    // Keep the captured web contents exactly 16:9, excluding OS decorations.
    useContentSize: true,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    show: false,
    frame: true,
    title: title || SOURCE_WINDOW_TITLE,
    minimizable: true,
    maximizable: false,
    resizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  }

  const win = new BrowserWindow(options)
  win.setTitle(title || SOURCE_WINDOW_TITLE)
  // O <title> do player HTML sobrescreve o título no load — trava no nome do
  // item (ex: 'Casamento — apresentação') em vez de 'PDF — LouvorJA'.
  win.webContents.on('page-title-updated', (event) => {
    event.preventDefault()
    win.setTitle(title || SOURCE_WINDOW_TITLE)
  })
  win.setResizable(false)
  win.setMaximizable(false)
  win.webContents.setAudioMuted(false)
  win.setAlwaysOnTop(true, 'floating')

  // Aparece na hora com fundo preto: esperar o ready-to-show segura o controle até o YouTube desenhar.
  win.setPosition(bounds.x, bounds.y)
  win.setContentSize(CONTROL_WIDTH, CONTROL_HEIGHT)
  attachControlBar(win)
  layoutControlBar(win)
  // Vídeo: camada transparente sobre a área do vídeo. A seta aparece normal no player, mas
  // não entra na captura que vai para as telas projetadas.
  if (currentProjectionMode === 'video' && !currentSourceAudioOnly) {
    attachCursorShield(win, { WebContentsView, barHeight: CONTROL_BAR_HEIGHT, onEscape: () => closeWebProjectionWindows() })
  }
  // Vídeo do YouTube: logo pulsando + "Carregando…" em vez da tela preta até o vídeo tocar.
  if (currentProjectionMode === 'video' && currentSourceYoutubeId && !currentSourceAudioOnly) {
    attachVideoLoadingOverlay(win, { WebContentsView, barHeight: CONTROL_BAR_HEIGHT, getControlBar: () => controlBarView })
  } else if (currentProjectionMode === 'video' && controlBarView) {
    // a barra de controle volta para cima da camada transparente
    win.contentView.addChildView(controlBarView)
  }
  win.show()
  win.focus()
  attachControllerFocusGuard(win)

  // Impede redimensionar / maximizar por atalho ou SO
  win.on('will-resize', (event) => {
    event.preventDefault()
  })
  win.on('maximize', () => {
    if (!win.isDestroyed()) {
      win.unmaximize()
      win.setPosition(bounds.x, bounds.y)
      win.setContentSize(CONTROL_WIDTH, CONTROL_HEIGHT)
      layoutControlBar(win)
    }
  })

  const onPageReady = () => {
    win.webContents.setAudioMuted(false)
    reserveControlBarSpace(win)
    hideYoutubeSidebar(win)
    if (currentSourceCaptionsHidden) void applyCaptionsHidden(true)
    // YouTube é SPA: reaplica após hidratação
    setTimeout(() => hideYoutubeSidebar(win), 800)
    setTimeout(() => hideYoutubeSidebar(win), 2000)
  }

  win.webContents.on('did-finish-load', onPageReady)
  win.webContents.on('did-navigate-in-page', onPageReady)
  win.webContents.on('dom-ready', () => {
    hideYoutubeSidebar(win)
    // Antes do load completo: a legenda desligada não pode piscar na abertura.
    if (currentSourceCaptionsHidden) void applyCaptionsHidden(true)
  })

  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return
    if (input.key === 'Escape') {
      closeWebProjectionWindows()
      return
    }
    const direction = clickerNavDirection(input.key)
    if (!direction) return
    if (!isClickerFocusDeferred() && !isClickerControllerMode()) return
    event.preventDefault()
    void runClickerStep(direction)
  })

  win.on('closed', () => {
    // O close é assíncrono: a projeção seguinte pode já estar aberta com a barra dela.
    if (sourceWindow && sourceWindow !== win) return
    detachControlBar(); stopPalcoMediaOnClose()
    if (sourceWindow === win) {
      sourceWindow = null
      closeMirrorWindowsOnly()
      releaseCurrentOnlineVideo()
    }
  })

  void win.loadURL(loadUrl)
  return win
}

function createSiteSourceWindow(loadUrl, title) {
  const bounds = placeSiteOnPrimary()

  /** @type {import('electron').BrowserWindowConstructorOptions} */
  const options = {
    ...bounds,
    backgroundColor: '#101218',
    autoHideMenuBar: true,
    show: false,
    frame: true,
    title: title || SITE_WINDOW_TITLE,
    minimizable: true,
    maximizable: true,
    resizable: true,
    fullscreenable: true,
    alwaysOnTop: true,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  }

  const win = new BrowserWindow(options)
  win.setTitle(title || SITE_WINDOW_TITLE)
  win.setMinimumSize(SITE_MIN_WIDTH, SITE_MIN_HEIGHT)
  win.webContents.setAudioMuted(false)
  win.setAlwaysOnTop(true, 'floating')

  win.once('ready-to-show', () => {
    win.webContents.setAudioMuted(false)
    attachSiteControlBar(win)
    layoutControlBar(win)
    win.show()
    win.focus()
  })

  win.on('resize', () => {
    layoutControlBar(win)
  })

  win.webContents.on('before-input-event', (_event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      closeWebProjectionWindows()
    }
  })

  win.on('closed', () => {
    if (sourceWindow && sourceWindow !== win) return
    detachControlBar(); stopPalcoMediaOnClose()
    if (sourceWindow === win) {
      sourceWindow = null
      closeMirrorWindowsOnly()
    }
  })

  attachSiteSourceWindowHandlers(win)
  void win.loadURL(loadUrl)
  return win
}

/**
 * Escudo transparente que absorve mouse/teclado sobre a projeção do site.
 * Mais confiável que setIgnoreMouseEvents no Linux/Wayland.
 * @param {import('electron').Display} display
 */
function createSiteShieldWindow(display) {
  /** @type {import('electron').BrowserWindowConstructorOptions} */
  const options = {
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    transparent: true,
    backgroundColor: '#00000000',
    autoHideMenuBar: true,
    show: false,
    frame: false,
    thickFrame: false,
    hasShadow: false,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    focusable: false,
    fullscreenable: true,
    alwaysOnTop: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  }

  const shield = new BrowserWindow(options)
  videoDisplayIds.set(shield, display.id)
  shield.setFocusable(false)
  // Absorve eventos (NÃO ignora) — cliques morrem aqui
  shield.setIgnoreMouseEvents(false)

  shield.once('ready-to-show', () => {
    if (process.platform === 'win32' || process.platform === 'linux') {
      shield.setFullScreen(false)
      shield.setBounds(display.bounds)
    } else {
      shield.setBounds(display.bounds)
      shield.setFullScreen(true)
    }
    if (process.platform === 'darwin') {
      shield.setSimpleFullScreen(true)
    }
    shield.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    syncAudienceWindowVisibility(shield)
    raiseModuleOverlaysSoon()
  })

  shield.webContents.on('before-input-event', (event, input) => {
    // Keep native application menu shortcuts available, including Cmd+Q.
    if (input.meta) return
    event.preventDefault()
  })

  shield.on('focus', () => {
    if (!shield.isDestroyed()) {
      shield.blur()
      if (sourceWindow && !sourceWindow.isDestroyed()) {
        sourceWindow.focus()
      }
    }
  })

  shield.on('closed', () => {
    siteShieldWindows = siteShieldWindows.filter((item) => item !== shield)
  })

  void shield.loadURL(pathToFileURL(SITE_INTERACTION_BLOCKER_HTML).href)
  return shield
}

/**
 * Site em tela cheia real na tela estendida (URL direta, sem captura/espelho).
 * Interação bloqueada por escudo transparente + camada interna.
 * @param {import('electron').Display} display
 * @param {string} loadUrl
 */
function createSiteProjectionWindow(display, loadUrl) {
  /** @type {import('electron').BrowserWindowConstructorOptions} */
  const options = {
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    backgroundColor: '#ffffff',
    autoHideMenuBar: true,
    show: false,
    frame: false,
    thickFrame: false,
    hasShadow: false,
    skipTaskbar: true,
    resizable: false,
    focusable: false,
    fullscreenable: true,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  }

  const win = new BrowserWindow(options)
  videoDisplayIds.set(win, display.id)
  win.webContents.setAudioMuted(true)
  win.setFocusable(false)

  const layoutBlocker = () => {
    const view = siteBlockerViews.get(win)
    if (!view || win.isDestroyed()) return
    const [contentWidth, contentHeight] = win.getContentSize()
    view.setBounds({
      x: 0,
      y: 0,
      width: contentWidth,
      height: contentHeight,
    })
  }

  const attachBlocker = () => {
    if (win.isDestroyed()) return

    let view = siteBlockerViews.get(win)
    if (!view) {
      view = new WebContentsView({
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          spellcheck: false,
          backgroundThrottling: false,
        },
      })

      try {
        view.setBackgroundColor('#00000000')
      } catch {
        // Electron antigo sem setBackgroundColor
      }

      siteBlockerViews.set(win, view)
      void view.webContents.loadURL(pathToFileURL(SITE_INTERACTION_BLOCKER_HTML).href)
    }

    // Reempilha sempre no topo (navegação pode reordenar as views)
    try {
      win.contentView.removeChildView(view)
    } catch {
      // ainda não estava anexada
    }
    win.contentView.addChildView(view)
    layoutBlocker()
  }

  /** Reforço no DOM: página não recebe pointer events. */
  const hardenPage = () => {
    if (win.isDestroyed()) return
    void win.webContents
      .executeJavaScript(
        `(() => {
          const css = 'html,body,*{pointer-events:none!important;user-select:none!important;cursor:none!important;}';
          let style = document.getElementById('louvorja-site-no-input');
          if (!style) {
            style = document.createElement('style');
            style.id = 'louvorja-site-no-input';
            (document.head || document.documentElement).appendChild(style);
          }
          style.textContent = css;
          const stop = (e) => { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); return false; };
          ['click','mousedown','mouseup','mousemove','wheel','touchstart','touchmove','pointerdown','contextmenu','keydown'].forEach((t) => {
            window.addEventListener(t, stop, true);
            document.addEventListener(t, stop, true);
          });
          return true;
        })()`,
        true,
      )
      .catch(() => {})
  }

  win.once('ready-to-show', () => {
    // Fake fullscreen no Win/Linux: fullscreen nativo cobria Bíblia/módulos.
    if (process.platform === 'win32' || process.platform === 'linux') {
      win.setFullScreen(false)
      win.setBounds(display.bounds)
    } else {
      win.setBounds(display.bounds)
      win.setFullScreen(true)
    }
    // Tela do operador não apaga durante o culto (ref-count global)
    projectionPowerSaveAcquire()
    win.once('closed', () => projectionPowerSaveRelease())
    if (process.platform === 'darwin') {
      win.setSimpleFullScreen(true)
    }
    attachBlocker()
    layoutBlocker()
    syncAudienceWindowVisibility(win)
    raiseModuleOverlaysSoon()
  })

  win.on('resize', layoutBlocker)

  win.webContents.on('did-finish-load', () => {
    hardenPage()
    attachBlocker()
    layoutBlocker()
  })
  win.webContents.on('did-navigate-in-page', hardenPage)
  win.webContents.on('dom-ready', hardenPage)

  win.webContents.on('before-input-event', (event, input) => {
    // Keep native application menu shortcuts available, including Cmd+Q.
    if (input.meta) return
    event.preventDefault()
  })

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  win.on('focus', () => {
    if (!win.isDestroyed()) {
      win.blur()
      if (sourceWindow && !sourceWindow.isDestroyed()) {
        sourceWindow.focus()
      }
    }
  })

  win.on('closed', () => {
    const view = siteBlockerViews.get(win)
    if (view) {
      try {
        if (!view.webContents.isDestroyed()) view.webContents.close()
      } catch {
        // ignore
      }
      siteBlockerViews.delete(win)
    }
    mirrorWindows = mirrorWindows.filter((item) => item !== win)
  })

  void win.loadURL(loadUrl)
  return win
}

/**
 * Espelho fullscreen idêntico ao popup (captura ao vivo).
 * @param {import('electron').Display} display
 */
function createMirrorWindow(display) {
  /** @type {import('electron').BrowserWindowConstructorOptions} */
  const options = {
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    show: false,
    frame: false,
    thickFrame: false,
    hasShadow: false,
    skipTaskbar: true,
    resizable: false,
    focusable: false,
    fullscreenable: true,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  }

  const win = new BrowserWindow(options)
  videoDisplayIds.set(win, display.id)
  // Som só no popup de controle
  win.webContents.setAudioMuted(true)

  win.once('ready-to-show', () => {
    // Fullscreen real só nas telas estendidas
    // Match the monitor bounds in DIP, without a second native-fullscreen
    // transition on Windows/Linux (same policy as the hymn projection).
    if (process.platform === 'win32' || process.platform === 'linux') {
      win.setFullScreen(false)
      win.setBounds(display.bounds)
    } else {
      win.setBounds(display.bounds)
      win.setFullScreen(true)
    }
    // Tela do operador não apaga durante o culto (ref-count global)
    projectionPowerSaveAcquire()
    win.once('closed', () => projectionPowerSaveRelease())
    if (process.platform === 'darwin') {
      win.setSimpleFullScreen(true)
    }
    syncAudienceWindowVisibility(win)
    raiseModuleOverlaysSoon()
  })

  win.webContents.on('before-input-event', (_event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      closeWebProjectionWindows()
    }
  })

  win.on('closed', () => {
    mirrorWindows = mirrorWindows.filter((item) => item !== win)
  })

  const mirrorUrl = `${pathToFileURL(MIRROR_HTML).href}?mode=video`
  void win.loadURL(mirrorUrl)
  return win
}

/**
 * Projeção de imagens: carrega a mesma galeria nas telas (sem captura).
 * Captura de tela falha com conteúdo estático — o slide às vezes não atualiza.
 * @param {import('electron').Display} display
 * @param {string} loadUrl
 */
function createImageProjectionWindow(display, loadUrl) {
  /** @type {import('electron').BrowserWindowConstructorOptions} */
  const options = {
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    show: false,
    frame: false,
    thickFrame: false,
    hasShadow: false,
    skipTaskbar: true,
    resizable: false,
    focusable: false,
    fullscreenable: true,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  }

  const win = new BrowserWindow(options)
  videoDisplayIds.set(win, display.id)
  win.webContents.setAudioMuted(true)

  win.once('ready-to-show', () => {
    // Fake fullscreen no Win/Linux — PPTX/imagens em fullscreen nativo
    // ficavam acima da Bíblia mesmo com alwaysOnTop screen-saver.
    if (process.platform === 'win32' || process.platform === 'linux') {
      win.setFullScreen(false)
      win.setBounds(display.bounds)
    } else {
      win.setBounds(display.bounds)
      win.setFullScreen(true)
    }
    // Tela do operador não apaga durante o culto (ref-count global)
    projectionPowerSaveAcquire()
    win.once('closed', () => projectionPowerSaveRelease())
    if (process.platform === 'darwin') {
      win.setSimpleFullScreen(true)
    }
    syncAudienceWindowVisibility(win)
    raiseModuleOverlaysSoon()
  })

  win.webContents.on('before-input-event', (_event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      closeWebProjectionWindows()
    }
  })

  win.webContents.on('did-finish-load', () => {
    if (isPdfDocumentMode()) {
      void applyPdfIndexToWindow(win)
    } else if (currentProjectionMode === 'image') {
      void applyImageIndexToWindow(win)
      if (currentDocumentIsText) void applyTextScaleToWindow(win, currentTextScale)
    }
  })

  win.on('closed', () => {
    mirrorWindows = mirrorWindows.filter((item) => item !== win)
  })

  void win.loadURL(loadUrl)
  return win
}

/**
 * Lê o índice atual da galeria no popup e aplica em uma janela de projeção.
 * @param {import('electron').BrowserWindow} win
 */
async function applyImageIndexToWindow(win) {
  if (
    !sourceWindow ||
    sourceWindow.isDestroyed() ||
    win.isDestroyed() ||
    currentProjectionMode !== 'image'
  ) {
    return
  }

  let index = 0
  try {
    const state = await sourceWindow.webContents.executeJavaScript(
      `(() => (window.__liturgyGallery ? window.__liturgyGallery.getState() : null))()`,
      true,
    )
    if (state && typeof state === 'object') {
      index = Number(state.index) || 0
    }
  } catch {
    return
  }

  if (await goToImageIndexOnWindow(win, index)) await applySourceImageViewToWindow(win)
}

/**
 * @param {import('electron').BrowserWindow} win
 * @param {number} index
 */
async function goToImageIndexOnWindow(win, index) {
  if (win.isDestroyed()) return false
  const safeIndex = Number(index) || 0
  const script = `(() => {
    const gallery = window.__liturgyGallery;
    if (!gallery || typeof gallery.goTo !== 'function') return null;
    return gallery.goTo(${JSON.stringify(safeIndex)});
  })()`

  for (let attempt = 0; attempt < 25; attempt += 1) {
    try {
      const result = await win.webContents.executeJavaScript(script, true)
      if (result && typeof result === 'object') return true
    } catch {
      // ainda carregando
    }
    await sleep(40)
  }
  return false
}

/**
 * Zoom/deslocamento da galeria vindo de fora (barra ou relatório do operador).
 * O player limita os valores; aqui só garantimos números.
 * @param {unknown} view
 */
export function normalizeImageView(view) {
  const source = view && typeof view === 'object' ? /** @type {Record<string, unknown>} */ (view) : {}
  const num = (value, fallback) => {
    const n = Number(value)
    return Number.isFinite(n) ? n : fallback
  }
  const safe = { zoom: num(source.zoom, 1), x: num(source.x, 0), y: num(source.y, 0) }
  // anim: ms da animação até esta visão (as telas repetem o mesmo movimento)
  const anim = Math.round(Math.min(400, Math.max(0, num(source.anim, 0))))
  return anim > 0 ? { ...safe, anim } : safe
}

/**
 * Avisa a barra de controle do zoom novo: ela repassa às TVs do palco e às
 * transmissões por navegador na hora (mensagem leve, sem reenviar a imagem).
 * @param {{ zoom: number, x: number, y: number, anim?: number }} view
 */
function notifyControlBarImageView(view) {
  const contents = controlBarView?.webContents
  if (!contents || contents.isDestroyed()) return
  try { contents.send('projection:image-view', view) } catch { /* barra fechando */ }
}

/** Galeria de imagens ou PDF/PPT: os dois players têm zoom (zoom-pan.js). */
const ZOOM_PLAYER_EXPR = '(window.__liturgyGallery || window.__liturgyPdf)'

/** Modo atual aceita zoom? Imagens e PDF/PPT; aviso de texto usa o A−/A+. */
function isZoomableMode() {
  return (currentProjectionMode === 'image' && !currentDocumentIsText) || isPdfDocumentMode()
}

/**
 * @param {import('electron').BrowserWindow} win
 * @param {{ zoom: number, x: number, y: number }} view
 */
async function applyImageViewToWindow(win, view) {
  if (win.isDestroyed()) return null
  // Só números entram no código executado na janela (nunca texto do chamador).
  const safe = normalizeImageView(view)
  const literal = `{zoom:${safe.zoom},x:${safe.x},y:${safe.y}${safe.anim ? `,anim:${safe.anim}` : ''}}`
  try {
    return await win.webContents.executeJavaScript(
      `(() => { const p = ${ZOOM_PLAYER_EXPR}; return p && p.setView ? p.setView(${literal}) : null })()`,
      true,
    )
  } catch {
    return null
  }
}

/** Zoom pelos botões da barra: aplica no popup e replica nas telas. */
export async function setImageView(view) {
  if (!sourceWindow || sourceWindow.isDestroyed() || !isZoomableMode()) return null
  const asked = normalizeImageView(view)
  const applied = await applyImageViewToWindow(sourceWindow, asked)
  if (!applied || typeof applied !== 'object') return null
  // o player devolve a visão limitada; a animação pedida segue para as telas
  const safe = normalizeImageView({ ...applied, anim: asked.anim })
  notifyControlBarImageView(safe)
  await Promise.all(followerWindows().map((win) => applyImageViewToWindow(win, safe)))
  return safe
}

/**
 * Zoom pelo mouse no popup do operador: só ele manda; as telas seguem.
 * @param {import('electron').WebContents | null | undefined} sender
 * @param {unknown} view
 */
export function reportImageViewFromSource(sender, view) {
  if (!sourceWindow || sourceWindow.isDestroyed() || !isZoomableMode()) return false
  if (!sender || sender !== sourceWindow.webContents) return false
  const safe = normalizeImageView(view)
  notifyControlBarImageView(safe)
  for (const win of followerWindows()) void applyImageViewToWindow(win, safe)
  return true
}

/** Tela de projeção recém-aberta herda o zoom atual do popup. */
async function applySourceImageViewToWindow(win) {
  if (!sourceWindow || sourceWindow.isDestroyed() || !isZoomableMode()) return
  try {
    const view = await sourceWindow.webContents.executeJavaScript(
      `(() => { const p = ${ZOOM_PLAYER_EXPR}; return p && p.getView ? p.getView() : null })()`,
      true,
    )
    if (view && typeof view === 'object') await applyImageViewToWindow(win, normalizeImageView(view))
  } catch {
    // popup fechando: nada a replicar
  }
}

/**
 * Sincroniza todas as telas de projeção com o índice da galeria no popup.
 * @param {number} index
 */
async function syncImageMirrorsToIndex(index) {
  if (currentProjectionMode !== 'image' || followerWindows().length === 0) return
  await Promise.all(
    followerWindows().map((win) => goToImageIndexOnWindow(win, index)),
  )
}

/**
 * Lê a página atual do PDF no popup e aplica em uma janela de projeção.
 * @param {import('electron').BrowserWindow} win
 */
async function applyPdfIndexToWindow(win) {
  if (
    !sourceWindow ||
    sourceWindow.isDestroyed() ||
    win.isDestroyed() ||
    !isPdfDocumentMode()
  ) {
    return
  }

  let index = 0
  try {
    const state = await sourceWindow.webContents.executeJavaScript(
      `(() => (window.__liturgyPdf ? window.__liturgyPdf.getState() : null))()`,
      true,
    )
    if (state && typeof state === 'object') {
      index = Number(state.index) || 0
    }
  } catch {
    return
  }

  if (await goToPdfIndexOnWindow(win, index)) await applySourceImageViewToWindow(win)
}

/**
 * @param {import('electron').BrowserWindow} win
 * @param {number} index
 */
async function goToPdfIndexOnWindow(win, index) {
  if (win.isDestroyed()) return false
  const safeIndex = Number(index) || 0
  const script = `(() => {
    const pdf = window.__liturgyPdf;
    if (!pdf || typeof pdf.goTo !== 'function') return null;
    return pdf.goTo(${JSON.stringify(safeIndex)});
  })()`

  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const result = await win.webContents.executeJavaScript(script, true)
      if (result && typeof result === 'object') return true
    } catch {
      // ainda carregando
    }
    await sleep(50)
  }
  return false
}

/**
 * Sincroniza todas as telas de projeção com a página do PDF no popup.
 * @param {number} index
 */
async function syncPdfMirrorsToIndex(index) {
  if (!isPdfDocumentMode() || followerWindows().length === 0) return
  await Promise.all(
    followerWindows().map((win) => goToPdfIndexOnWindow(win, index)),
  )
}

function closeMirrorWindowsOnly() {
  for (const shield of [...siteShieldWindows]) {
    if (!shield.isDestroyed()) shield.close()
  }
  siteShieldWindows = []

  for (const win of [...mirrorWindows]) {
    if (!win.isDestroyed()) win.close()
  }
  mirrorWindows = []
  stopSiteProjectionSync()
}

/** X da janela de projeção = mesma limpeza do Escape (fix 27/08):
 * o handler 'closed' só fazia detachControlBar — nenhum audio/video stop
 * saía pras TVs e o MP3 ficava tocando após fechar o popup pelo X. */
function stopPalcoMediaOnClose() {
  try {
    const manager = getPalcoManager()
    if (manager) {
      manager.broadcastAll({ v: 2, type: 'video', action: 'stop' })
      manager.broadcastAll({ v: 2, type: 'audio', action: 'stop' })
    }
  } catch {
    /* palco não anexado */
  }
}

/** Há projeção externa (video/pdf/ppt/site) com janela viva? (bridge consulta)
 * Cobre TODAS as famílias: janela fonte + espelhos + shields — fecha só a
 * fonte não significa que a projeção acabou (caso 28/08). */
export function isExternalProjectionAlive() {
  try {
    if (sourceWindow && !sourceWindow.isDestroyed()) return true
    for (const win of [...mirrorWindows, ...independentWindows]) {
      if (win && !win.isDestroyed()) return true
    }
    for (const shield of siteShieldWindows) {
      if (shield && !shield.isDestroyed()) return true
    }
  } catch { /* ignore */ }
  return false
}

export function closeWebProjectionWindows() {
  unregisterMinimizedClickerShortcuts()
  closePlayerIndependent()
  closeMirrorWindowsOnly()
  detachControlBar()
  releaseCurrentOnlineVideo()
  const win = sourceWindow
  sourceWindow = null
  currentProjectionMode = 'video'
  // currentDocumentIsText/currentTextScale: definidos só na abertura — esta função
  // roda NO MEIO de openWebProjectionWindows e zerava o modo texto recém-ligado.
  lastSiteMonitorIds = []
  lastVideoMonitorIds = []
  siteControlPanelOpen = false
  // Palco (TVs): projeção fechou (ended OU manual) → todas as TVs voltam
  // ao idle. Sem isso o último frame ficava congelado na TV.
  // Import estático: require() de .mjs lança ERR_REQUIRE_ESM no Electron
  // ESM e o catch silencioso engolia o stop — TVs ficavam com mídia presa.
  stopPalcoMediaOnClose()
  // Hotkey Ctrl+Alt+P: projeção acabou → libera o atalho global
  disableProjectionHotkey()
  if (win && !win.isDestroyed()) {
    win.close()
  }
}

/**
 * Fecha TODAS as projeções dos DOIS fluxos: web-projection (vídeo/pdf/ppt/site)
 * E popups de hinos/bíblia/slides (window.open no main.mjs). Usado pelo
 * confirm do operador — antes só o primeiro fluxo era fechado e a popup
 * de bíblia/hinos continuava projetando com o botão da UI ativo.
 * Chama o callback de fechamento de popups registrado pelo main.mjs
 * (inversão de dependência — evita import circular main↔ipc).
 * @type {(() => void) | null}
 */
let closeProjectionPopupsImpl = null

export function registerCloseProjectionPopups(impl) {
  closeProjectionPopupsImpl = impl
}

export function closeAllProjectionWindows() {
  closeLibreOfficeMirror()
  try {
    closeProjectionPopupsImpl?.()
  } catch {
    /* ignore */
  }
  closeWebProjectionWindows()
}

function broadcastSiteTargetsChanged(ids) {
  const payload = Array.isArray(ids) ? [...ids] : []
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue
    try {
      win.webContents.send('projection:site-targets-changed', payload)
    } catch {
      /* ignore */
    }
  }
  if (controlBarView && !controlBarView.webContents.isDestroyed()) {
    try {
      controlBarView.webContents.send('projection:site-targets-changed', payload)
    } catch {
      /* ignore */
    }
  }
}

function broadcastVideoTargetsChanged(ids) {
  const payload = Array.isArray(ids) ? [...ids] : []
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue
    try {
      win.webContents.send('projection:video-targets-changed', payload)
    } catch {
      /* ignore */
    }
  }
  if (controlBarView && !controlBarView.webContents.isDestroyed()) {
    try {
      controlBarView.webContents.send('projection:video-targets-changed', payload)
    } catch {
      /* ignore */
    }
  }
}

/** @returns {number[]} */
export function getSiteTargetMonitorIds() {
  return [...lastSiteMonitorIds]
}

function normalizeMonitorIds(ids, primaryId) {
  return (Array.isArray(ids) ? ids : [])
    .map((id) => Number(id))
    .filter((id) => Number.isFinite(id) && id !== primaryId)
}

/**
 * Atualiza monitores-alvo do site e reaplica nas telas se já estiver projetando.
 * @param {unknown} ids
 * @returns {boolean}
 */
export function setSiteTargetMonitorIds(ids) {
  const primaryId = screen.getPrimaryDisplay().id
  lastSiteMonitorIds = normalizeMonitorIds(ids, primaryId)

  broadcastSiteTargetsChanged(lastSiteMonitorIds)

  if (
    isSiteProjectingToScreens() &&
    sourceWindow &&
    !sourceWindow.isDestroyed()
  ) {
    const loadUrl = sourceWindow.webContents.getURL()
    if (loadUrl && loadUrl !== 'about:blank') {
      openSiteScreensOnTargets(loadUrl, resolveExtendedTargets(lastSiteMonitorIds))
    }
  }

  return true
}

/** @returns {number[]} */
export function getVideoTargetMonitorIds() {
  return [...lastVideoMonitorIds]
}

/**
 * Atualiza monitores-alvo do vídeo e reaplica se já estiver projetando.
 * @param {unknown} ids
 * @returns {boolean}
 */
export function setVideoTargetMonitorIds(ids) {
  if (currentSourceAudioOnly) return false
  const primaryId = screen.getPrimaryDisplay().id
  lastVideoMonitorIds = normalizeMonitorIds(ids, primaryId)

  broadcastVideoTargetsChanged(lastVideoMonitorIds)

  if (isVideoProjectingToScreens()) {
    openVideoScreensOnTargets(resolveExtendedTargets(lastVideoMonitorIds))
  }

  return true
}

/**
 * Expande a barra do controle de site para caber o painel de monitores.
 * @param {unknown} open
 * @returns {boolean}
 */
/**
 * @param {boolean} open
 * @param {number} [height] altura que o painel precisa (px); sem ela, a padrão.
 */
export function setSiteControlPanelOpen(open, height) {
  siteControlPanelOpen = Boolean(open)
  const wanted = Number(height)
  controlPanelHeight = siteControlPanelOpen && Number.isFinite(wanted) && wanted > 0
    ? Math.max(SITE_CONTROL_PANEL_HEIGHT, Math.round(wanted))
    : null
  if (sourceWindow && !sourceWindow.isDestroyed()) {
    layoutControlBar(sourceWindow)
  }
  return true
}

/**
 * Popup de controle + espelho idêntico nas telas estendidas.
 * Play/pause no popup aparecem automaticamente nos espelhos (captura).
 *
 * @param {{
 *   url: string
 *   title?: string
 *   videoId?: string
 *   monitorIds?: number[]
 *   mode?: 'video' | 'site'
 *   withScreens?: boolean
 * }} payload
 */
function resolveExtendedTargets(monitorIds) {
  const displays = screen.getAllDisplays()
  const primaryId = screen.getPrimaryDisplay().id
  const ids = Array.isArray(monitorIds)
    ? monitorIds.filter((id) => typeof id === 'number' && Number.isFinite(id))
    : []

  /** @type {import('electron').Display[]} */
  const targets = []
  for (const id of ids) {
    const display = displays.find((item) => item.id === id && item.id !== primaryId)
    if (display) targets.push(display)
  }
  return targets
}

function openSiteScreensOnTargets(loadUrl, targets) {
  const desired = new Set(targets.map(display => display.id))
  for (const win of [...mirrorWindows, ...siteShieldWindows]) {
    if (!win.isDestroyed() && !desired.has(videoDisplayIds.get(win))) win.close()
  }
  mirrorWindows = mirrorWindows.filter(win => !win.isDestroyed() && desired.has(videoDisplayIds.get(win)))
  siteShieldWindows = siteShieldWindows.filter(win => !win.isDestroyed() && desired.has(videoDisplayIds.get(win)))
  for (const display of targets) {
    if (!mirrorWindows.some(win => videoDisplayIds.get(win) === display.id)) mirrorWindows.push(createSiteProjectionWindow(display, loadUrl))
    if (!siteShieldWindows.some(win => videoDisplayIds.get(win) === display.id)) siteShieldWindows.push(createSiteShieldWindow(display))
  }
  if (targets.length > 0) startSiteProjectionSync()
  else stopSiteProjectionSync()
  return targets.length > 0
}

let currentSourceAudioOnly = false
/**
 * Projetar automaticamente (preferência do operador): a barra de controle
 * aberta a seguir "clica" em Projetar sozinha. Vale uma vez por abertura.
 */
let pendingAutoProject = false
let currentSourceFilePath = ''

/**
 * Vídeo local que o Chromium não decodifica (mp4v, MPEG-2, WMV, Theora…) abre
 * pela cópia MP4 convertida; sem conversão possível, segue o original.
 * Não espera baixar o FFmpeg (isso fica para a pré-conversão).
 */
async function playableVideoInput(input) {
  const mode = input.mode ?? 'video'
  const filePath = typeof input.filePath === 'string' ? input.filePath.trim() : ''
  if (mode !== 'video' || !filePath || AUDIO_FILE_EXT.test(filePath)) return input
  const compat = sharedVideoCompat()
  if (!compat) return input
  const playable = await compat.ensurePlayable(filePath, { install: false })
  return playable.converted ? { ...input, filePath: playable.path } : input
}
let currentSourceTitle = ''
let currentSourceYoutubeId = null
let currentSourceCaptionsHidden = true
/** A página do YouTube pode ter legenda; a cópia baixada só quando veio com o `.vtt`. */
let currentSourceHasCaptions = false

export async function openWebProjectionWindows(payload) {
  const input = payload ?? {}
  let effective = input
  // Abrir o Player sempre volta a projetar: limpa suspensão presa de overlay.
  // Se ainda houver Bíblia/módulo no ar, o raise do overlay oculta de novo.
  audienceLayersSuppressed = false
  currentSourceYoutubeId = youtubeSourceId(input)
  currentSourceCaptionsHidden = readCaptionsHidden()
  currentSourceHasCaptions = Boolean(currentSourceYoutubeId)

  effective = await playableVideoInput(effective)
  currentSourceFilePath =
    typeof effective.filePath === 'string' ? effective.filePath.trim() : ''
  currentSourceTitle =
    typeof effective.title === 'string' ? effective.title.trim() : ''

  if (input.mode === 'presentation') {
      const filePath =
        typeof input.filePath === 'string' ? input.filePath.trim() : ''
      if (!filePath) return false

      // Engine: payload do item (escolha no dialog da liturgia) sobrepõe o
      // setting global. PowerPoint exporta PNGs pixel-perfect (LibreOffice
      // quebra formatação); PNGs alimentam o player de imagens (multi-tela).
      let preference = 'auto'
      if (
        input.presentationEngine === 'powerpoint' ||
        input.presentationEngine === 'libreoffice'
      ) {
        preference = input.presentationEngine
      } else {
        try {
          const rec = readWorkspaceRecord('ppt-engine')
          if (rec?.engine === 'powerpoint' || rec?.engine === 'libreoffice') {
            preference = rec.engine
          }
        } catch { /* default auto */ }
      }
      // Formatos do LibreOffice (.odp/.odt): o PowerPoint não abre .odt e
      // altera .odp; converte sempre pelo LibreOffice.
      if (/\.(odp|odt)$/i.test(filePath)) preference = 'libreoffice'

      try {
        const { resolvePresentationEngine, exportPptxToPngs } = await import(
          './presentation-powerpoint.mjs'
        )
        let usedEngine = 'libreoffice'
        try {
          const { engine } = resolvePresentationEngine(preference)
          usedEngine = engine
        } catch (engineError) {
          // powerpoint pedida mas não instalada → fallback com aviso no log
          console.error('[projection] engine pedido indisponível:', engineError.message)
        }

        if (usedEngine === 'powerpoint') {
          try {
            const pngs = await exportPptxToPngs(filePath)
            effective = {
              ...input,
              mode: 'image',
              filePaths: pngs,
              __presentationEngine: 'powerpoint',
            }
          } catch (exportError) {
            console.error('[projection] export PowerPoint falhou, cai p/ LibreOffice:', exportError.message)
            usedEngine = 'libreoffice'
          }
        }

        if (usedEngine === 'libreoffice') {
          const pdfPath = await convertPresentationToPdf(filePath)
          effective = {
            ...input,
            filePath: pdfPath,
            // Player PDF; título/controles mantêm modo presentation.
            __presentationPdf: true,
          }
        }
      } catch (error) {
        console.error('[projection] presentation convert', error)
        return false
      }
  }

  const loadUrl =
    effective.mode === 'presentation' && effective.filePath
      ? resolveLocalPdfPlayerUrl(String(effective.filePath))
      : resolveSourceUrl(effective)
  if (!loadUrl) return false

  currentDocumentIsText = effective.mode === 'text'
  currentTextScale = 1
  const mode =
    currentDocumentIsText
      ? 'image'
      : effective.mode === 'site'
      ? 'site'
      : effective.mode === 'pdf'
        ? 'pdf'
        : effective.mode === 'presentation'
          ? 'presentation'
          : effective.mode === 'image' ||
              (Array.isArray(effective.filePaths) &&
                effective.filePaths.length > 0)
            ? 'image'
            : 'video'
  currentSourceAudioOnly = mode === 'video' && (new URL(loadUrl).searchParams.get('audio') === '1' || AUDIO_FILE_EXT.test(currentSourceFilePath))
  const withScreens = !currentSourceAudioOnly && effective.withScreens !== false
  pendingAutoProject = !withScreens && !currentSourceAudioOnly && input.autoProject === true
  currentImagePaths = mode === 'image' && Array.isArray(effective.filePaths)
    ? effective.filePaths.map((entry) => String(entry))
    : []
  const monitorIds = !currentSourceAudioOnly && Array.isArray(effective.monitorIds)
    ? effective.monitorIds.filter(
        (id) => typeof id === 'number' && Number.isFinite(id),
      )
    : []

  // Site com controle já aberto: só projeta nas telas, sem recriar o popup.
  if (
    mode === 'site' &&
    withScreens &&
    sourceWindow &&
    !sourceWindow.isDestroyed() &&
    currentProjectionMode === 'site'
  ) {
    lastSiteMonitorIds = monitorIds
    if (isSiteProjectingToScreens()) return true
    const currentUrl = sourceWindow.webContents.getURL()
    const projectUrl =
      currentUrl && currentUrl !== 'about:blank' ? currentUrl : loadUrl
    return openSiteScreensOnTargets(
      projectUrl,
      resolveExtendedTargets(monitorIds),
    )
  }

  closeWebProjectionWindows()

  currentProjectionMode = mode
  enabledDisplayIds = monitorIds.slice()

  if (mode === 'site') {
    lastSiteMonitorIds = monitorIds
  } else {
    lastVideoMonitorIds = monitorIds
  }

  const title = currentDocumentIsText
    ? (typeof effective.title === 'string' && effective.title.trim() ? `Texto — ${effective.title.trim()}` : 'Texto — LouvorJA - PIANO')
    : typeof effective.title === 'string' && effective.title.trim()
      ? mode === 'site'
        ? `Site — ${effective.title.trim()}`
        : mode === 'image'
          ? `Imagens — ${effective.title.trim()}`
          : mode === 'pdf'
            ? `PDF — ${effective.title.trim()}`
            : mode === 'presentation'
              ? `Apresentação — ${effective.title.trim()}`
              : `Player — ${effective.title.trim()}`
      : mode === 'site'
        ? SITE_WINDOW_TITLE
        : mode === 'image'
          ? 'Imagens — LouvorJA - PIANO'
          : mode === 'pdf'
            ? 'PDF — LouvorJA - PIANO'
            : mode === 'presentation'
              ? 'Apresentação — LouvorJA - PIANO'
              : SOURCE_WINDOW_TITLE

  const youtubeId = mode === 'video' ? currentSourceYoutubeId : null
  const waitsForCopy = Boolean(youtubeId && onlineVideoPlayer)
  sourceWindow =
    mode === 'site'
      ? createSiteSourceWindow(loadUrl, title)
      : createSourceWindow(waitsForCopy ? 'about:blank' : loadUrl, title)

  if (mode === 'video' || mode === 'site') sourceWindow.webContents.setAudioMuted(!currentSourceAudioOnly && getAudioOutputMode() === 'connections')
  if (youtubeId) {
    void startYoutubeSource(sourceWindow, youtubeId, waitsForCopy ? loadUrl : null).catch((error) => {
      console.warn('[projection] cópia local do YouTube indisponível:', error?.code || error?.message || error)
    })
  }

  // Audio playback has no projection or extended-screen controls.
  if (!currentSourceAudioOnly) enableProjectionHotkey()

  if (!withScreens) {
    return true
  }

  const targets = resolveExtendedTargets(monitorIds)

  for (const display of targets) {
    if (mode === 'site') {
      mirrorWindows.push(createSiteProjectionWindow(display, loadUrl))
      siteShieldWindows.push(createSiteShieldWindow(display))
    } else if (
      mode === 'image' ||
      mode === 'pdf' ||
      mode === 'presentation'
    ) {
      mirrorWindows.push(createImageProjectionWindow(display, loadUrl))
    } else {
      mirrorWindows.push(createMirrorWindow(display))
    }
  }

  if (mode === 'site' && targets.length > 0) {
    startSiteProjectionSync()
  }

  return true
}

function openVideoScreensOnTargets(targets) {
  const isDocument = ['image', 'pdf', 'presentation'].includes(currentProjectionMode)
  const loadUrl = isDocument && sourceWindow && !sourceWindow.isDestroyed()
    ? sourceWindow.webContents.getURL() : ''
  if (isDocument && (!loadUrl || loadUrl === 'about:blank')) return false

  const desired = new Set(targets.map(display => display.id))
  // Keep selected windows alive: their capture and playback must not restart.
  for (const win of [...mirrorWindows]) {
    if (!win.isDestroyed() && !desired.has(videoDisplayIds.get(win))) win.close()
  }
  mirrorWindows = mirrorWindows.filter(win => !win.isDestroyed() && desired.has(videoDisplayIds.get(win)))
  for (const display of targets) {
    if (mirrorWindows.some(win => videoDisplayIds.get(win) === display.id)) continue
    mirrorWindows.push(isDocument
      ? createImageProjectionWindow(display, loadUrl)
      : createMirrorWindow(display))
  }
  return targets.length > 0
}

/**
 * Liga/desliga a projeção do site nas telas estendidas a partir do controle.
 * @returns {boolean}
 */
export function toggleSiteProjectionScreens() {
  if (!sourceWindow || sourceWindow.isDestroyed() || currentProjectionMode !== 'site') {
    return false
  }

  if (mirrorWindows.some((win) => !win.isDestroyed())) {
    closeMirrorWindowsOnly()
    return true
  }

  const loadUrl = sourceWindow.webContents.getURL()
  if (!loadUrl || loadUrl === 'about:blank') return false

  const targets = resolveExtendedTargets(lastSiteMonitorIds)
  return openSiteScreensOnTargets(loadUrl, targets)
}

/**
 * Liga/desliga a projeção do vídeo nas telas estendidas a partir do controle.
 * @returns {boolean}
 */
export function toggleVideoProjectionScreens() {
  if (currentSourceAudioOnly) return false
  if (
    !sourceWindow ||
    sourceWindow.isDestroyed() ||
    !isCaptureProjectionMode()
  ) {
    return false
  }

  if (mirrorWindows.some((win) => !win.isDestroyed())) {
    closeMirrorWindowsOnly()
    return true
  }

  const targets = resolveExtendedTargets(lastVideoMonitorIds)
  return openVideoScreensOnTargets(targets)
}

export function isSiteProjectingToScreens() {
  return (
    currentProjectionMode === 'site' &&
    mirrorWindows.some((win) => !win.isDestroyed())
  )
}

export function isVideoProjectingToScreens() {
  return (
    isCaptureProjectionMode() &&
    mirrorWindows.some((win) => win && !win.isDestroyed())
  )
}

/** @param {unknown} _payload */
export function broadcastPlaybackSync(_payload) {
  // Mantido por compatibilidade de IPC — espelho é por captura, não precisa sync.
}

/**
 * @param {Electron.WebContents} requester
 */
export function getSourceMediaIdFor(requester) {
  if (!sourceWindow || sourceWindow.isDestroyed()) return null
  try {
    return sourceWindow.webContents.getMediaSourceId(requester)
  } catch (error) {
    console.error('[projection] getMediaSourceId', error)
    return null
  }
}

const REMOTE_PLAY_SCRIPT = `
(() => {
  const video =
    document.querySelector('video.html5-main-video') ||
    document.querySelector('video.video-stream') ||
    document.querySelector('video');

  if (video && video.paused) {
    const playBtn =
      document.querySelector('button.ytp-play-button') ||
      document.querySelector('.ytp-large-play-button');
    if (playBtn) playBtn.click();
    else {
      const p = video.play();
      if (p && typeof p.then === 'function') p.catch(() => {});
    }
  } else if (!video) {
    const large = document.querySelector('.ytp-large-play-button');
    if (large) large.click();
    else return false;
  }

  const v =
    document.querySelector('video.html5-main-video') ||
    document.querySelector('video.video-stream') ||
    document.querySelector('video');
  return Boolean(v && !v.paused);
})()
`

const REMOTE_PAUSE_SCRIPT = `
(() => {
  const video =
    document.querySelector('video.html5-main-video') ||
    document.querySelector('video.video-stream') ||
    document.querySelector('video');
  if (!video) return false;
  if (!video.paused) {
    const pauseBtn = document.querySelector('button.ytp-play-button');
    if (pauseBtn) pauseBtn.click();
    else video.pause();
  }
  return Boolean(video.paused);
})()
`

const GET_PLAYBACK_STATE_SCRIPT = `
(() => {
  const video =
    document.querySelector('video.html5-main-video') ||
    document.querySelector('video.video-stream') ||
    document.querySelector('video');
  if (!video) return null;
  const volume = Math.min(1, Math.max(0, Number(video.volume) || 0));
  return {
    paused: Boolean(video.paused),
    currentTime: Number.isFinite(Number(video.currentTime)) ? Number(video.currentTime) : 0,
    duration: Number.isFinite(Number(video.duration)) ? Number(video.duration) : 0,
    muted: Boolean(video.muted) || volume === 0,
    volume,
  };
})()
`

const REMOTE_TOGGLE_MUTE_SCRIPT = `
(() => {
  const video =
    document.querySelector('video.html5-main-video') ||
    document.querySelector('video.video-stream') ||
    document.querySelector('video');
  if (!video) return null;

  const muteBtn = document.querySelector('button.ytp-mute-button');
  if (muteBtn) muteBtn.click();
  else video.muted = !video.muted;

  const volume = Math.min(1, Math.max(0, Number(video.volume) || 0));
  return {
    muted: Boolean(video.muted) || volume === 0,
    volume,
  };
})()
`

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Play no popup — espelhos acompanham visualmente. */
export async function remotePlaySource() {
  if (!sourceWindow || sourceWindow.isDestroyed() || currentProjectionMode !== 'video') {
    return false
  }

  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      const playing = await sourceWindow.webContents.executeJavaScript(
        REMOTE_PLAY_SCRIPT,
        true,
      )
      if (playing) return true
    } catch {
      // ainda carregando
    }
    await sleep(250)
  }

  return false
}

/** Pause no popup — espelhos acompanham visualmente. */
export async function remotePauseSource() {
  if (!sourceWindow || sourceWindow.isDestroyed() || currentProjectionMode !== 'video') {
    return false
  }
  try {
    return Boolean(
      await sourceWindow.webContents.executeJavaScript(REMOTE_PAUSE_SCRIPT, true),
    )
  } catch {
    return false
  }
}

/**
 * Seek no popup (segundos).
 * @param {number} seconds
 */
export async function remoteSeekSource(seconds) {
  if (!sourceWindow || sourceWindow.isDestroyed() || currentProjectionMode !== 'video') {
    return false
  }
  const t = Number(seconds)
  if (!Number.isFinite(t) || t < 0) return false
  try {
    return Boolean(
      await sourceWindow.webContents.executeJavaScript(
        `(() => {
          const video =
            document.querySelector('video.html5-main-video') ||
            document.querySelector('video.video-stream') ||
            document.querySelector('video');
          if (!video) return false;
          video.currentTime = ${JSON.stringify(t)};
          return true;
        })()`,
        true,
      ),
    )
  } catch {
    return false
  }
}

/** Alterna mudo no popup — áudio só sai desta janela de controle. */
export async function remoteToggleMuteSource() {
  if (!sourceWindow || sourceWindow.isDestroyed() || currentProjectionMode !== 'video') {
    return null
  }
  try {
    return await sourceWindow.webContents.executeJavaScript(
      REMOTE_TOGGLE_MUTE_SCRIPT,
      true,
    )
  } catch {
    return null
  }
}

/**
 * Define o volume do vídeo no popup (0–1).
 * @param {number} volume
 */
export async function remoteSetVolumeSource(volume) {
  if (!sourceWindow || sourceWindow.isDestroyed() || currentProjectionMode !== 'video') {
    return null
  }
  const next = Math.min(1, Math.max(0, Number(volume)))
  if (!Number.isFinite(next)) return null
  try {
    return await sourceWindow.webContents.executeJavaScript(
      `(() => {
        const video =
          document.querySelector('video.html5-main-video') ||
          document.querySelector('video.video-stream') ||
          document.querySelector('video');
        if (!video) return null;
        const value = ${JSON.stringify(next)};
        video.volume = value;
        video.muted = value <= 0;
        return {
          muted: Boolean(video.muted) || value <= 0,
          volume: Math.min(1, Math.max(0, Number(video.volume) || 0)),
        };
      })()`,
      true,
    )
  } catch {
    return null
  }
}

let audioOutputMode = null
export function getAudioOutputMode() {
  if (audioOutputMode) return audioOutputMode
  try {
    const saved = readWorkspaceRecord('player-audio-output')
    audioOutputMode = ['player', 'connections', 'both'].includes(saved?.mode) ? saved.mode : 'player'
  } catch { audioOutputMode = 'player' }
  return audioOutputMode
}
export function setAudioOutputMode(mode) {
  if (currentSourceAudioOnly) return null
  if (!['player', 'connections', 'both'].includes(mode)) return null
  if (!writeWorkspaceRecord('player-audio-output', { mode })) return null
  audioOutputMode = mode
  if (sourceWindow && !sourceWindow.isDestroyed()) sourceWindow.webContents.setAudioMuted(mode === 'connections')
  return mode
}

/** Roda JS na barra de vídeo aberta; null quando não há barra de vídeo. */
async function runInVideoControlBar(script) {
  if (currentProjectionMode !== 'video') return null
  if (!controlBarView || controlBarView.webContents.isDestroyed()) return null
  try {
    return await controlBarView.webContents.executeJavaScript(script, true)
  } catch {
    return null
  }
}

/** Estado da barra de vídeo para o controle remoto. */
export function getVideoControlSnapshot() {
  return runInVideoControlBar(
    'window.__videoControlSnapshot ? window.__videoControlSnapshot() : null',
  )
}

/** Executa um comando remoto na barra, pelo mesmo caminho do clique. */
export async function runVideoControlCommand(command) {
  const payload = JSON.stringify(command ?? {})
  const result = await runInVideoControlBar(
    `window.__videoControlCommand ? window.__videoControlCommand(${payload}) : false`,
  )
  return result === true
}

/** Legenda do player: desligada por padrão; só volta ligada se a pessoa ligou no CC. */
function readCaptionsHidden() {
  try {
    return readWorkspaceRecord('player-captions')?.enabled !== true
  } catch { return true }
}

/** Escolha no CC (barra ou controle remoto): aplica e guarda para as próximas aberturas. */
export async function remoteSetCaptionsHiddenSource(hidden) {
  const state = await applyCaptionsHidden(hidden)
  if (!state) return null
  try {
    writeWorkspaceRecord('player-captions', { enabled: !state.captionsHidden })
  } catch (error) {
    console.warn('[projection] não foi possível salvar a escolha da legenda:', error?.message || error)
  }
  return state
}

/** Caption visibility follows this player session and its captured mirrors. */
async function applyCaptionsHidden(hidden) {
  if (!sourceWindow || sourceWindow.isDestroyed() || !currentSourceYoutubeId) return null
  try {
    const state = await sourceWindow.webContents.executeJavaScript(youtubeCaptionsScript(hidden === true), true)
    if (typeof state?.captionsHidden !== 'boolean') return null
    currentSourceCaptionsHidden = state.captionsHidden
    return state
  } catch { return null }
}

/** FilePath/título da mídia corrente (para o popup espelhar no Palco). */
export function getSourceMediaInfo() {
  // As TVs não desenham a legenda do arquivo: com ela na tela, seguem no espelho.
  const captionsOnScreen = currentSourceHasCaptions && !currentSourceCaptionsHidden
  return { audioOnly: currentSourceAudioOnly, filePath: captionsOnScreen ? '' : currentSourceFilePath, title: currentSourceTitle, youtubeId: currentSourceYoutubeId, captionsHidden: currentSourceCaptionsHidden }
}

/** Estado de playback do vídeo no popup (para a barra do operador). */
export async function getSourcePlaybackState() {
  if (!sourceWindow || sourceWindow.isDestroyed()) return null

  // Galeria de imagens / PDF / PPT: só o flag de projeção.
  if (
    currentProjectionMode === 'image' ||
    currentProjectionMode === 'pdf' ||
    currentProjectionMode === 'presentation'
  ) {
    return {
      paused: true,
      currentTime: 0,
      duration: 0,
      projecting: isVideoProjectingToScreens(),
    }
  }

  if (currentProjectionMode !== 'video') return null
  try {
    const state = await sourceWindow.webContents.executeJavaScript(
      GET_PLAYBACK_STATE_SCRIPT,
      true,
    )
    if (!state || typeof state !== 'object') return null
    return {
      ...state,
      // Título do vídeo aberto (liturgia ou módulo YouTube) para o controle remoto.
      title: currentSourceTitle,
      audioOnly: currentSourceAudioOnly,
      audioOutput: currentSourceAudioOnly ? 'player' : getAudioOutputMode(),
      canControlCaptions: currentSourceHasCaptions,
      captionsHidden: currentSourceCaptionsHidden,
      projecting: isVideoProjectingToScreens(),
    }
  } catch {
    return null
  }
}

/** Avança para a próxima imagem na galeria do popup. */
export async function remoteImageNext() {
  if (!sourceWindow || sourceWindow.isDestroyed() || currentProjectionMode !== 'image') {
    return null
  }
  try {
    const state = await sourceWindow.webContents.executeJavaScript(
      `(() => (window.__liturgyGallery ? window.__liturgyGallery.next() : null))()`,
      true,
    )
    if (state && typeof state === 'object') {
      await syncImageMirrorsToIndex(Number(state.index) || 0)
    }
    return state
  } catch {
    return null
  }
}

/** Volta para a imagem anterior na galeria do popup. */
export async function remoteImagePrev() {
  if (!sourceWindow || sourceWindow.isDestroyed() || currentProjectionMode !== 'image') {
    return null
  }
  try {
    const state = await sourceWindow.webContents.executeJavaScript(
      `(() => (window.__liturgyGallery ? window.__liturgyGallery.prev() : null))()`,
      true,
    )
    if (state && typeof state === 'object') {
      await syncImageMirrorsToIndex(Number(state.index) || 0)
    }
    return state
  } catch {
    return null
  }
}

/**
 * @param {import('electron').BrowserWindow} win
 * @param {number} scale
 */
async function applyTextScaleToWindow(win, scale) {
  if (win.isDestroyed()) return
  const numericScale = Number(scale)
  const safeScale = Number.isFinite(numericScale) ? Math.min(2, Math.max(0.5, numericScale)) : 1
  try {
    await win.webContents.executeJavaScript(
      `(() => (window.__textSlide ? window.__textSlide.setScale(${safeScale}) : null))()`,
      true,
    )
  } catch {
    // ainda carregando: did-finish-load aplica
  }
}

/** Tamanho do texto (A−/A+) no player de texto e nas telas. Null fora do modo texto. */
export async function setTextScale(scale) {
  if (!sourceWindow || sourceWindow.isDestroyed() || !currentDocumentIsText) return null
  const value = Number(scale)
  currentTextScale = Number.isFinite(value) ? Math.min(2, Math.max(0.5, Math.round(value * 10) / 10)) : 1
  await Promise.all([sourceWindow, ...followerWindows()].map((win) => applyTextScaleToWindow(win, currentTextScale)))
  return { scale: currentTextScale }
}

export function getTextScale() {
  if (!sourceWindow || sourceWindow.isDestroyed() || !currentDocumentIsText) return null
  return { scale: currentTextScale }
}

/**
 * main.mjs liga as camadas das projeções independentes (topo e metade da tela).
 * @param {{ add?: (win: BrowserWindow) => void, addShared?: (win: BrowserWindow, displayId: number) => void }} hooks
 */
export function setIndependentLayerHooks(hooks) {
  independentLayerHooks = hooks ?? {}
}

/** Reergue Bíblia/mídia/etc. acima dos espelhos do Player após show/atualização. */
let moduleOverlayRaiseSoon = () => {}

/**
 * @param {{ raiseSoon?: () => void }} hooks
 */
export function setModuleOverlayRaiseHooks(hooks) {
  moduleOverlayRaiseSoon =
    hooks && typeof hooks.raiseSoon === 'function' ? hooks.raiseSoon : () => {}
}

function raiseModuleOverlaysSoon() {
  try {
    moduleOverlayRaiseSoon()
  } catch {
    /* ignore */
  }
}

/**
 * Estratégia de interrupção: com Bíblia/outro módulo no ar, as telas da
 * apresentação (espelhos) são ocultadas. O Player/controlador permanece
 * aberto no slide atual; ao fechar o módulo, os espelhos voltam.
 */
let audienceLayersSuppressed = false

/** @param {import('electron').BrowserWindow | null | undefined} win */
function syncAudienceWindowVisibility(win) {
  if (!win || win.isDestroyed()) return
  try {
    if (audienceLayersSuppressed) {
      win.setAlwaysOnTop(false)
      if (win.isVisible()) win.hide()
      return
    }
    showAudienceAboveBase(win)
  } catch {
    /* ignore */
  }
}

/** @deprecated use syncAudienceWindowVisibility */
function applyAudienceWindowLayer(win) {
  syncAudienceWindowVisibility(win)
}

/** Espelhos/plateia do Player (não inclui o controlador). */
function audienceProjectionWindows() {
  return [...mirrorWindows, ...siteShieldWindows].filter((win) => win && !win.isDestroyed())
}

/** Retira a apresentação das telas (Player continua no slide). */
export function demotePresentationAudienceLayers() {
  audienceLayersSuppressed = true
  for (const win of audienceProjectionWindows()) syncAudienceWindowVisibility(win)
  demoteLibreOfficeAudienceLayers()
}

/** Recoloca a apresentação nas telas de onde parou. */
export function promotePresentationAudienceLayers() {
  audienceLayersSuppressed = false
  for (const win of audienceProjectionWindows()) syncAudienceWindowVisibility(win)
  promoteLibreOfficeAudienceLayers()
}

// Papel de parede reaberto por cima: telas da plateia voltam para a frente.
registerAudienceRaiser(() => {
  if (audienceLayersSuppressed) return
  for (const win of audienceProjectionWindows()) syncAudienceWindowVisibility(win)
})

export function arePresentationAudienceLayersSuppressed() {
  return audienceLayersSuppressed
}

/** Monitores ativos no "Telas" do app para este player (os demais aparecem desativados). */
export function getIndependentEnabledDisplays() {
  return enabledDisplayIds.slice()
}

/** Projeção independente do player aberto agora (monitores e modo) ou null. */
export function getPlayerIndependentState() {
  independentWindows = independentWindows.filter((win) => !win.isDestroyed())
  for (const [displayId, win] of [...independentByDisplay]) {
    if (win.isDestroyed()) independentByDisplay.delete(displayId)
  }
  if (independentByDisplay.size === 0) return null
  return { displayIds: [...independentByDisplay.keys()], mode: independentMode }
}

export function closePlayerIndependent() {
  const windows = independentWindows
  independentWindows = []
  independentByDisplay.clear()
  for (const win of windows) {
    if (!win.isDestroyed()) win.close()
  }
  return true
}

/**
 * Janelas do player num monitor (a principal primeiro).
 * @param {import('electron').Display} display
 * @param {'overlay' | 'share'} layout
 * @param {string} sourceUrl
 * @returns {BrowserWindow[]}
 */
function createIndependentWindowsFor(display, layout, sourceUrl) {
  if (currentProjectionMode === 'site') {
    const created = [createSiteProjectionWindow(display, sourceUrl)]
    if (layout === 'overlay') created.push(createSiteShieldWindow(display))
    return created
  }
  if (['image', 'pdf', 'presentation'].includes(currentProjectionMode)) {
    return [createImageProjectionWindow(display, sourceUrl)]
  }
  return [createMirrorWindow(display)]
}

/**
 * Abre o player como projeção independente em um ou vários monitores: por
 * cima de tudo (overlay) ou dividindo cada monitor com o que já está nele
 * (share). Substitui a independente anterior do player. Áudio, quando houver,
 * continua só no player do operador.
 * @param {number | number[]} displayIds
 * @param {'overlay' | 'share'} [mode]
 */
export function openPlayerIndependent(displayIds, mode = 'overlay') {
  if (!sourceWindow || sourceWindow.isDestroyed() || currentSourceAudioOnly) return false
  const wanted = (Array.isArray(displayIds) ? displayIds : [displayIds]).map(Number)
  const primaryId = screen.getPrimaryDisplay().id
  const displays = screen.getAllDisplays().filter((item) => item.id !== primaryId && wanted.includes(item.id))
  if (displays.length === 0) return false
  const sourceUrl = sourceWindow.webContents.getURL()
  const needsUrl = currentProjectionMode === 'site' || ['image', 'pdf', 'presentation'].includes(currentProjectionMode)
  if (needsUrl && (!sourceUrl || sourceUrl === 'about:blank')) return false
  const layout = mode === 'share' ? 'share' : 'overlay'

  closePlayerIndependent()
  independentMode = layout
  for (const display of displays) {
    const created = createIndependentWindowsFor(display, layout, sourceUrl)
    const [main] = created
    independentByDisplay.set(display.id, main)
    independentWindows.push(...created)
    for (const win of created) {
      independentLayerHooks.add?.(win)
      win.on('closed', () => {
        independentWindows = independentWindows.filter((item) => item !== win)
        if (win !== main) return
        // Fechou neste monitor: some só o grupo dele; os outros monitores seguem.
        if (independentByDisplay.get(display.id) === main) independentByDisplay.delete(display.id)
        for (const other of created) if (other !== win && !other.isDestroyed()) other.close()
      })
    }
    if (layout === 'share') independentLayerHooks.addShared?.(main, display.id)
  }
  enableProjectionHotkey()
  return true
}

/** Índice atual da galeria de imagens no popup. */
export async function getImageSlideState() {
  if (!sourceWindow || sourceWindow.isDestroyed() || currentProjectionMode !== 'image') {
    return null
  }
  try {
    const state = await sourceWindow.webContents.executeJavaScript(
      `(() => (window.__liturgyGallery ? window.__liturgyGallery.getState() : null))()`,
      true,
    )
    if (!state || typeof state !== 'object') return null
    return {
      index: Number(state.index) || 0,
      total: Number(state.total) || 0,
      projecting: isVideoProjectingToScreens(),
      ...(state.view && typeof state.view === 'object' ? { view: normalizeImageView(state.view) } : {}),
    }
  } catch {
    return null
  }
}

/** Avança para a próxima página do PDF no popup. */
export async function remotePdfNext() {
  if (!sourceWindow || sourceWindow.isDestroyed() || !isPdfDocumentMode()) {
    return null
  }
  try {
    const state = await sourceWindow.webContents.executeJavaScript(
      `(() => (window.__liturgyPdf ? window.__liturgyPdf.next() : null))()`,
      true,
    )
    if (state && typeof state === 'object') {
      await syncPdfMirrorsToIndex(Number(state.index) || 0)
    }
    return state
  } catch {
    return null
  }
}

/** Volta para a página anterior do PDF no popup. */
export async function remotePdfPrev() {
  if (!sourceWindow || sourceWindow.isDestroyed() || !isPdfDocumentMode()) {
    return null
  }
  try {
    const state = await sourceWindow.webContents.executeJavaScript(
      `(() => (window.__liturgyPdf ? window.__liturgyPdf.prev() : null))()`,
      true,
    )
    if (state && typeof state === 'object') {
      await syncPdfMirrorsToIndex(Number(state.index) || 0)
    }
    return state
  } catch {
    return null
  }
}

/** Página atual do PDF no popup. */
export async function getPdfPageState() {
  if (!sourceWindow || sourceWindow.isDestroyed() || !isPdfDocumentMode()) {
    return null
  }
  try {
    const state = await sourceWindow.webContents.executeJavaScript(
      `(() => (window.__liturgyPdf ? window.__liturgyPdf.getState() : null))()`,
      true,
    )
    if (!state || typeof state !== 'object') return null
    return {
      index: Number(state.index) || 0,
      total: Number(state.total) || 0,
      projecting: isVideoProjectingToScreens(),
      ...(state.view && typeof state.view === 'object' ? { view: normalizeImageView(state.view) } : {}),
    }
  } catch {
    return null
  }
}

/** Rasteriza o slide/página atual do popup para o Palco (TV/browser).
 * Controle fica fora do sourceWindow, então a imagem contém só conteúdo. */
export async function captureSourceFrameBase64(options = {}) {
  if (!sourceWindow || sourceWindow.isDestroyed()) return null
  try {
    // PDF/PPT convertido: canvas PDF.js é fonte real do slide. capturePage
    // pegava o frame cinza de loading antes do render/GPU finalizar.
    // { full: true }: página inteira (TVs novas aplicam o zoom); sem: recorte.
    const pngOptions = JSON.stringify({ full: options?.full === true })
    const canvasPng = await sourceWindow.webContents.executeJavaScript(
      `window.__liturgyPdf && window.__liturgyPdf.capturePng ? window.__liturgyPdf.capturePng(${pngOptions}) : null`,
      true,
    )
    if (typeof canvasPng === 'string' && canvasPng.length > 32) return canvasPng
    // Modos pdf/presentation: o player sempre expõe __liturgyPdf. Canvas
    // vazio = PDF.js ainda renderizando — capturePage aqui devolve o frame
    // CINZA de loading (regressão "TV cinza" 13/10). Sem fallback: quem
    // chama (syncPptToTvs) retenta até o canvas ficar pronto.
    if (isPdfDocumentMode()) return null
    const image = await sourceWindow.webContents.capturePage()
    const png = image.toPNG()
    if (!png?.length) return null
    return png.toString('base64')
  } catch {
    return null
  }
}

/**
 * Quadro do vídeo/YouTube aberto para a prévia do celular: 240 px e JPEG leve
 * (a prévia prioriza fluidez, não qualidade),
 * para caber várias vezes por segundo na rede sem pesar no desktop.
 */
export async function captureRemoteVideoFrame(maxWidth = 240, quality = 45) {
  if (!sourceWindow || sourceWindow.isDestroyed() || (currentProjectionMode !== 'video' && !currentDocumentIsText)) {
    return null
  }
  // Caminho leve: o próprio <video> desenhado num canvas pequeno, dentro da
  // página (ou do iframe do YouTube). Não fotografa a janela inteira.
  const script = `(() => {
  const video = document.querySelector('video');
  if (!video || !video.videoWidth) return null;
  const width = Math.min(${maxWidth}, video.videoWidth);
  const height = Math.round((width * video.videoHeight) / video.videoWidth);
  const canvas = (window.__pianoFrameCanvas ||= document.createElement('canvas'));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  canvas.getContext('2d').drawImage(video, 0, 0, width, height);
  try {
    return canvas.toDataURL('image/jpeg', ${quality / 100});
  } catch (error) {
    // Diz de onde vem o vídeo bloqueado, para o diagnóstico no terminal.
    throw new Error(error.name + ' em ' + location.origin + ' <- ' + String(video.currentSrc).slice(0, 48));
  }
})()`
  try {
    // Quadro que não responde (iframe de outra origem carregando) não pode
    // segurar a prévia: limite de tempo, e ele é pulado nas próximas capturas.
    // Página carregando: executeJavaScript só responderia no fim da carga.
    if (sourceWindow.webContents.isLoading?.()) return null
    const skipped = (captureRemoteVideoFrame.skipped ||= new WeakMap())
    // Texto não contém <video>: captura a página renderizada, com sua formatação.
    for (const frame of currentDocumentIsText ? [] : sourceWindow.webContents.mainFrame?.framesInSubtree ?? []) {
      // Quadro que não respondeu fica de fora por 3 s e depois é tentado de novo.
      if (Date.now() - (skipped.get(frame) ?? -Infinity) < 3000) continue
      try {
        let timer
        const dataUrl = await Promise.race([
          frame.executeJavaScript(script, true),
          new Promise((resolve) => {
            timer = setTimeout(() => {
              skipped.set(frame, Date.now())
              resolve(null)
            }, 300)
          }),
        ]).finally(() => clearTimeout(timer))
        if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/jpeg;base64,')) {
          logRemoteFramePath('elemento de vídeo')
          return dataUrl.slice('data:image/jpeg;base64,'.length)
        }
      } catch (error) {
        // canvas bloqueado (vídeo de outra origem) ou quadro saindo: tenta o próximo
        const reason = String(error?.message ?? error)
        if (captureRemoteVideoFrame.lastElementError !== reason) {
          captureRemoteVideoFrame.lastElementError = reason
          console.info(`[remote] prévia do vídeo: elemento indisponível (${reason})`)
        }
      }
    }
    // Sem acesso ao <video>: foto da janela, reduzida. É a reserva pesada,
    // então sai no máximo a cada 400 ms mesmo com o envio mais rápido.
    if (Date.now() - (captureRemoteVideoFrame.lastWindowShot ?? -Infinity) < 400) return null
    captureRemoteVideoFrame.lastWindowShot = Date.now()
    logRemoteFramePath('foto da janela')
    const image = await sourceWindow.webContents.capturePage()
    if (!image || image.isEmpty()) {
      logRemoteFramePath('nenhuma (janela sem imagem)')
      return null
    }
    const { width } = image.getSize()
    const scaled = width > maxWidth ? image.resize({ width: maxWidth, quality: 'low' }) : image
    return scaled.toJPEG(quality).toString('base64')
  } catch (error) {
    logRemoteFramePath(`nenhuma (erro: ${error?.message ?? error})`)
    return null
  }
}

/** Diagnóstico: registra uma vez (e a cada troca) por onde a prévia do vídeo está saindo. */
function logRemoteFramePath(path) {
  if (logRemoteFramePath.last === path) return
  logRemoteFramePath.last = path
  console.info(`[remote] prévia do vídeo via ${path}`)
}

/** Lado maior dos quadros enviados ao Palco (mesmo teto do PNG do PDF). */
const PALCO_FRAME_MAX_SIDE = 3840

/**
 * Quadro da imagem atual para as TVs do palco e transmissões por navegador,
 * lido do arquivo (nítido, sem depender da janela). `{ crop: true }`: só a
 * parte visível com o zoom atual (TVs antigas); sem opção: a imagem inteira
 * (TVs novas aplicam o zoom sozinhas).
 * @param {{ crop?: boolean }} [options]
 * @returns {Promise<{ mime: string, data: string } | null>}
 */
export async function captureImageFrame(options = {}) {
  if (!sourceWindow || sourceWindow.isDestroyed() || currentProjectionMode !== 'image' || currentDocumentIsText) return null
  const state = await getImageSlideState()
  const filePath = state ? currentImagePaths[state.index] : null
  if (!filePath) return null
  try {
    let image = nativeImage.createFromPath(filePath)
    if (image.isEmpty()) return null
    if (options.crop === true) {
      const region = await sourceWindow.webContents.executeJavaScript(
        `(() => (window.__liturgyGallery && window.__liturgyGallery.getCropRegion ? window.__liturgyGallery.getCropRegion() : null))()`,
        true,
      )
      const { width, height } = image.getSize()
      if (region && typeof region === 'object') {
        const x = Math.max(0, Math.min(width - 1, Math.floor(Number(region.x) || 0)))
        const y = Math.max(0, Math.min(height - 1, Math.floor(Number(region.y) || 0)))
        const w = Math.max(1, Math.min(width - x, Math.floor(Number(region.width) || width)))
        const h = Math.max(1, Math.min(height - y, Math.floor(Number(region.height) || height)))
        image = image.crop({ x, y, width: w, height: h })
      }
    }
    const { width, height } = image.getSize()
    const longSide = Math.max(width, height)
    if (longSide > PALCO_FRAME_MAX_SIDE) {
      const ratio = PALCO_FRAME_MAX_SIDE / longSide
      image = image.resize({ width: Math.round(width * ratio), height: Math.round(height * ratio), quality: 'good' })
    }
    const data = image.toJPEG(90).toString('base64')
    return data ? { mime: 'image/jpeg', data } : null
  } catch {
    return null
  }
}

/** Miniatura do slide atual para o controle remoto (celular): JPEG pequeno. */
export async function captureSourcePreviewJpeg(maxWidth = 480) {
  // Imagem: lê o arquivo atual. Não depende da janela já ter desenhado a troca.
  if (currentProjectionMode === 'image' && currentImagePaths.length > 0) {
    const state = await getImageSlideState()
    const path = state ? currentImagePaths[state.index] : null
    if (path) return filePreviewJpeg(path, maxWidth)
  }
  // PDF/PPT: o slide só existe desenhado na janela.
  const frame = await captureSourceFrameBase64()
  if (!frame) return null
  return jpegFromImage(nativeImage.createFromBuffer(Buffer.from(frame, 'base64')), maxWidth)
}

/**
 * Miniaturas de todas as imagens da galeria (até 30), para o celular trocar a
 * prévia na hora do toque. A chave muda quando a galeria muda.
 */
export async function captureGalleryPreviewsJpeg(maxWidth = 480, limit = 30) {
  if (isPdfDocumentMode() && sourceWindow && !sourceWindow.isDestroyed()) {
    return sourceWindow.webContents.executeJavaScript(
      `window.__liturgyPdf?.captureGalleryPreviews?.(${Number(maxWidth) || 480}) ?? null`, true,
    )
  }
  if (currentProjectionMode !== 'image' || currentImagePaths.length === 0) return null
  const paths = currentImagePaths.slice(0, limit)
  let hash = 5381
  for (const char of paths.join('|')) hash = ((hash * 33) ^ char.charCodeAt(0)) >>> 0
  return {
    key: `${paths.length}-${hash.toString(36)}`,
    previews: paths.map((path) => filePreviewJpeg(path, maxWidth) ?? ''),
  }
}

/** Miniatura de um arquivo de imagem, guardada para não reprocessar. */
function filePreviewJpeg(path, maxWidth) {
  const key = `${path}@${maxWidth}`
  if (!previewCache.has(key)) {
    if (previewCache.size > 60) previewCache.clear()
    previewCache.set(key, jpegFromImage(nativeImage.createFromPath(path), maxWidth))
  }
  return previewCache.get(key) ?? null
}

function jpegFromImage(image, maxWidth) {
  if (image.isEmpty()) return null
  const small = image.getSize().width > maxWidth
    ? image.resize({ width: maxWidth, quality: 'good' })
    : image
  return small.toJPEG(70).toString('base64')
}

/** Avança para o próximo slide da apresentação no popup. */
export async function remotePptNext() {
  return remotePdfNext()
}

/** Volta para o slide anterior da apresentação no popup. */
export async function remotePptPrev() {
  return remotePdfPrev()
}

/** Slide atual da apresentação no popup. */
export async function getPptSlideState() {
  return getPdfPageState()
}

/** Navegação do site no popup de controle. */
export async function getSourceNavigationState() {
  if (!sourceWindow || sourceWindow.isDestroyed() || currentProjectionMode !== 'site') {
    return null
  }
  try {
    const contents = sourceWindow.webContents
    return {
      audioOutput: getAudioOutputMode(),
      canGoBack: contents.canGoBack(),
      canGoForward: contents.canGoForward(),
      projecting: isSiteProjectingToScreens(),
    }
  } catch {
    return null
  }
}

export function remoteGoBackSource() {
  if (!sourceWindow || sourceWindow.isDestroyed() || currentProjectionMode !== 'site') {
    return false
  }
  const contents = sourceWindow.webContents
  if (!contents.canGoBack()) return false
  contents.goBack()
  return true
}

export function remoteGoForwardSource() {
  if (!sourceWindow || sourceWindow.isDestroyed() || currentProjectionMode !== 'site') {
    return false
  }
  const contents = sourceWindow.webContents
  if (!contents.canGoForward()) return false
  contents.goForward()
  return true
}

export function remoteReloadSource() {
  if (!sourceWindow || sourceWindow.isDestroyed() || currentProjectionMode !== 'site') {
    return false
  }
  siteSourceReloadPending = true
  sourceWindow.webContents.reload()
  return true
}

/** Celular navegou no navegador dele: o site projetado vai para o mesmo endereço. */
export function remoteNavigateSource(url) {
  if (!sourceWindow || sourceWindow.isDestroyed() || currentProjectionMode !== 'site') {
    return false
  }
  let parsed
  try {
    parsed = new URL(String(url))
  } catch {
    return false
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
  const contents = sourceWindow.webContents
  if (contents.getURL() !== parsed.href) void contents.loadURL(parsed.href)
  return true
}

/**
 * Celular rolou o site: a janela de origem rola na mesma proporção (as telas
 * têm alturas diferentes) e o espelho das projeções acompanha pela origem.
 */
export function remoteScrollSource(value) {
  if (!sourceWindow || sourceWindow.isDestroyed() || currentProjectionMode !== 'site') {
    return false
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) return false
  const ratio = Math.min(1, Math.max(0, value))
  void sourceWindow.webContents.executeJavaScript(
    `(() => {
  const ratio = ${ratio};
  const el = document.scrollingElement || document.documentElement;
  const max = Math.max(0, el.scrollHeight - window.innerHeight);
  window.scrollTo(0, Math.round(max * ratio));
  return true;
})()`,
    true,
  )
  return true
}

export function registerProjectionCapturePermissions() {
  // Grant only the Piano control bar access to this player, never arbitrary
  // websites. Preserve local playback so the audio destination is explicit.
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    if (currentSourceAudioOnly || !sourceWindow || sourceWindow.isDestroyed() || !controlBarView || controlBarView.webContents.isDestroyed()) { callback({}); return }
    const trusted = controlBarView.webContents.mainFrame
    if (!request.frame || request.frame.processId !== trusted.processId || request.frame.routingId !== trusted.routingId) { callback({}); return }
    callback({ video: sourceWindow.webContents.mainFrame,
      ...(request.audioRequested ? { audio: sourceWindow.webContents.mainFrame, enableLocalEcho: true } : {}) })
  })
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    if (
      permission === 'media' ||
      permission === 'display-capture' ||
      permission === 'mediaKeySystem' ||
      permission === 'fullscreen' ||
      permission === 'clipboard-sanitized-write'
    ) {
      callback(true)
      return
    }
    callback(false)
  })
}

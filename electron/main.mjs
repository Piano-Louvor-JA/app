import path from "node:path";
import { spawn } from "node:child_process";
import { statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, dialog, globalShortcut, ipcMain, net, screen, session, shell } from "electron";

import {
	APP_DESKTOP_ID,
	ensureLinuxTaskbarIntegration,
	loadAppIconImage,
	resolveAppIconPath,
} from "./app-icon.mjs";
import { APP_PRODUCT_NAME } from "./constants.mjs";
import { startRendererServer, rendererUrl } from "./renderer-server.mjs";
import { configureUserDataPath } from "./user-data-path.mjs";
import { applyPendingCleanup } from "./cache-cleanup.mjs";
import { checkEulaAcceptance, registerEulaIpc } from "./eula.mjs";
import { eulaLocale } from "./eula-locale.mjs";
import { resolveAppLocale } from "./locale.mjs";
import { registerDesktopFonts } from "./fonts/register.mjs";
import { registerWorkspaceIpc } from "./ipc/register.mjs";
import { registerDownloadBatchIpc } from "./ipc/download-batch-ipc.mjs";
import { registerDiagnosticsIpc, setClockSkewProvider, setDiagnosticsToken } from "./diagnostics.mjs";
import { createMainLogger } from "./main-log.mjs";
import { createBootPhaseReporter } from "./boot-phase-log.mjs";
import { watchRendererRevive } from "./renderer-revive.mjs";
import { createRendererRecovery } from "./renderer-recovery.mjs";
import { attachHistoryAppCommand, attachWindowStateEvents, mainWindowChromeOptions, registerWindowIpc } from "./ipc/window.mjs";
import { registerScreenContextIpc } from "./ipc/screen-context.mjs";
import { registerSystemInfoIpc } from "./ipc/system-info.mjs";
import { attachRemoteServer } from "./remote-server.mjs";
import { attachMonitorShare } from "./monitor-share.mjs";
import { attachPalcoServer, getPalcoManager } from "./palco-server.mjs";
import { ensureWorkspaceDirectories } from "./paths.mjs";
import {
	CACHE_MEDIA_SUBDIRS,
	resolveCacheMediaDir,
} from "./cache-media-paths.mjs";
import { registerLocalFileProtocol, registerLocalScheme, setOnlineVideoSource } from "./protocol.mjs";
import {
  demotePresentationAudienceLayers,
  promotePresentationAudienceLayers,
  registerCloseProjectionPopups,
  setClickerFocusDefer,
  setIndependentLayerHooks,
  setModuleNavigateSink,
  setModuleOverlayRaiseHooks,
  setOnlineVideoPlayer,
} from "./ipc/web-projection.mjs";
import { OnlineVideoService, registerOnlineVideoIpc, setSharedOnlineVideoService } from "./online-video/ipc.mjs";
import { VideoCompat, createFfmpegResolver, setSharedVideoCompat } from "./video-compat.mjs";
import { FundosLoudness, LOUDNESS_CACHE_FILE, setSharedFundosLoudness } from "./fundos-loudness.mjs";
import { resolveMediaRoot } from "./windows-media-root.mjs";
import { readWorkspaceRecord, writeWorkspaceRecord } from "./workspace.mjs";
import { buildProjectionWindowBounds } from "./projection-display.mjs";
import { createIndependentProjectionRegistry, isIndependentProjectionUrl, isUnderlayProjectionUrl } from "./independent-projection.mjs";
import {
  addBaseProjectionWindow,
  isBaseProjectionUrl,
  isBaseProjectionWindow,
  raiseAudienceAboveBase,
  raiseContentAboveBase,
} from "./projection-base.mjs";
import { pickWarmWindows } from "./projection-warm-pool.mjs";
import {
  createSharedProjectionLayout,
  isSharedProjectionUrl,
  shareLayoutClearsStageBackground,
  shareLayoutFromUrl,
} from "./shared-projection.mjs";
import { X11_RELAUNCH_MARKER, buildX11Relaunch, consumeX11RelaunchMarker, shouldRelaunchWithX11 } from "./linux-display-backend.mjs";
import { acquireGlobalLock, requestFocusFromSecondInstance, SINGLE_INSTANCE_EXIT_CODE, shouldBypassGlobalLock } from "./single-instance.mjs";
import { detectCoexistingInstallations, formatInstallWarning, uninstallPanelTarget } from "./install-detect.mjs";
import { initUpdater } from "./updater.mjs";
import { getBibleUpdater } from "./bible-updater.mjs";
import { loadWindowState, trackWindowState } from "./window-state.mjs";
import { registerYoutubeEmbedHeaders } from "./youtube-embed.mjs";
import { registerYoutubeAuthIpc } from "./youtube-auth.mjs";
import { registerYoutubeInfoIpc } from "./youtube-info.mjs";
import { pianoLogoSvg } from "./piano-logo.mjs";
import { setYoutubeVideoSource } from "./app-backup.mjs";
import { registerYoutubeSearchIpc } from "./youtube-search.mjs";
import { registerSiteInfoIpc } from "./site-info.mjs";
import { enableAdblocker } from "./youtube-adblock.mjs";
import { registerTunnelCorpBypass } from "./tunnel-corp-bypass.mjs";
import { createBootWatchdog } from "./boot-watchdog.mjs";
import {
  initProjectionHotkey,
  addProjectionWindowProvider,
  removeProjectionWindowProvider,
  ensureProjectionHotkey,
  releaseProjectionHotkey,
  collectAliveProjectionWindows,
} from "./projection-hotkey.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;
const isDev = Boolean(VITE_DEV_SERVER_URL);
const PRELOAD_PATH = path.join(__dirname, "preload.mjs");
const bootT0 = Date.now();
const mainLog = createMainLogger(() => app.getPath('userData'));
const reportBootPhase = createBootPhaseReporter(mainLog);
// Canal fire-and-forget: preload/renderer reportam fases (allowlist em boot-phase-log.mjs).
ipcMain.on('log:phase', (_event, phase, detail) => reportBootPhase(phase, detail));
// Renderers mortos (crash/OOM) voltam sozinhos com guarda anti crash-loop;
// sem isto a janela congela até reiniciar o app (caso 06/12). Precisa ficar
// no top-level: web-contents-created não retroage para janelas já criadas.
watchRendererRevive(app, (message) => {
  console.log(`[${new Date().toISOString()}] ${message}`)
  mainLog.info(message)
});

function bootMark(label) {
	console.log(`[boot +${Date.now() - bootT0}ms] ${label}`);
	mainLog.info(`boot ${label}`);
}

registerLocalScheme();

// Rede de segurança: exceção não tratada no main (ex.: porta EACCES/EADDRINUSE
// de servidores WS — bug real do José 30/08 no Windows) NÃO PODE derrubar o
// app sem explicação. Loga, mostra diálogo amigável e segue.
process.on("uncaughtException", (error) => {
  console.error("[main] uncaughtException:", error);
  mainLog.error(`uncaughtException ${error instanceof Error ? error.stack ?? error.message : String(error ?? '')}`);
  try {
    const msg = error instanceof Error ? error.message : String(error ?? "erro desconhecido");
    dialog.showErrorBox(
      "LouvorJA - PIANO",
      `Ocorreu um erro interno, mas o aplicativo continua rodando.\n\nDetalhe técnico: ${msg}`,
    );
  } catch {
    /* diálogo falhou — segue */
  }
});

process.on('unhandledRejection', (reason) => {
  mainLog.error(`unhandledRejection ${reason instanceof Error ? reason.stack ?? reason.message : String(reason ?? '')}`);
});

/**
 * Linux: app name = WM_CLASS = StartupWMClass do .desktop (ícone na barra).
 * Título da janela continua sendo APP_PRODUCT_NAME.
 */
if (process.platform === "linux") {
	app.setName(APP_DESKTOP_ID);
	app.commandLine.appendSwitch("class", APP_DESKTOP_ID);
} else {
	app.setName(APP_PRODUCT_NAME);
}

/**
 * Linux + Wayland: relança via XWayland para a projeção abrir no monitor
 * escolhido (no Wayland nativo o compositor ignora a posição das janelas).
 * Detalhes em linux-display-backend.mjs.
 */
let relaunchingForX11 = false;
const wantsX11Relaunch = shouldRelaunchWithX11({ platform: process.platform, env: process.env, argv: process.argv });
consumeX11RelaunchMarker(process.env);
if (wantsX11Relaunch) {
	relaunchingForX11 = true;
	console.info("[main] wayland: relançando via XWayland (--ozone-platform=x11)");
	process.env[X11_RELAUNCH_MARKER] = "1";
	const relaunch = buildX11Relaunch({ argv: process.argv, env: process.env, execPath: process.execPath });
	spawn(relaunch.command, relaunch.args, { detached: true, stdio: "ignore", env: process.env }).unref();
	app.exit(0);
}

bootMark("main loaded");
configureUserDataPath({ isDev });
bootMark("userData");

if (process.platform === "win32") {
	app.setAppUserModelId("com.louvorja.piano");
}

/** Chromium não permite root sem sandbox (dev containers / CI) */
if (typeof process.getuid === "function" && process.getuid() === 0) {
	app.commandLine.appendSwitch("no-sandbox");
}

/** Software rendering is an explicit compatibility fallback. Disabling the
 * GPU on every dev launch makes video decoding + projection capture compete
 * on the CPU and causes stalls as soon as a mirror is opened. */
if (process.env.LOUVORJA_DISABLE_GPU === "1") {
  app.commandLine.appendSwitch("disable-gpu");
}

/** Permite autoplay com áudio nas janelas de projeção (YouTube). */
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

/**
 * S5: teto do cache de disco do Chromium (256MB). Evidência 29/11: user-data
 * 2,1GB com Cache 413MB + Code Cache 200MB crescendo sem limite — sem o teto,
 * o disco do usuário é consumido indefinidamente. O switch limita o cache
 * simples; o Code Cache respeita o mesmo teto (mesma quota de disk cache).
 */
const DISK_CACHE_LIMIT_BYTES = 256 * 1024 * 1024;
app.commandLine.appendSwitch("disk-cache-size", String(DISK_CACHE_LIMIT_BYTES));

/** CDP p/ debug automatizado (apenas dev). */
if (process.env.VITE_DEV_SERVER_URL) {
	// 9222 colide com Chrome do sistema; env PIANO_CDP_PORT permite override.
	app.commandLine.appendSwitch("remote-debugging-port", process.env.PIANO_CDP_PORT ?? "9222");
}

// O processo que vai se relançar não pega o lock: senão o relançado
// encontraria o lock ocupado e fecharia.
const gotLock = relaunchingForX11 || app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

// Lock GLOBAL de instância única — independente de user-data-dir. O lock do
// Electron acima não cobre builds com user-data diferente (dev, snap+nsis+
// flatpak coexistindo). Bypass consciente: PIANO_MULTI_INSTANCE=1 (dev/CI).
// Exit 23 = "outra instância detém o lock global".
/** @type {{ release: () => void, onFocus: (cb: () => void) => void } | null} */
let globalInstanceLock = null;
if (gotLock && !relaunchingForX11 && !shouldBypassGlobalLock()) {
  const lock = await acquireGlobalLock();
  if (!lock.ok) {
    console.info("[single-instance] lock global ocupado por outra instância — focando-a e saindo");
    await requestFocusFromSecondInstance();
    app.exit(SINGLE_INSTANCE_EXIT_CODE);
  } else {
    globalInstanceLock = lock;
    lock.onFocus(() => focusMainWindow());
  }
}

// Limpeza de cache agendada em Configurações > Dados & Mídia: roda antes do
// app ficar pronto, quando o processo de GPU ainda não abriu os caches.
if (gotLock && !relaunchingForX11) {
  try {
    applyPendingCleanup(app.getPath("userData"));
  } catch (error) {
    console.warn("[cache-cleanup] limpeza pendente falhou", error);
  }
}


let mainWindow = null;
let splashWindow = null;

/**
 * Mensagem do splash por idioma da UI (t_5582d47e). O idioma persistido pelo
 * renderer (user_data → localStorage) não é legível do main; na troca de
 * idioma o renderer grava o record "ui_language" no workspace (disco) e o
 * splash lê aqui. Fallback pt-BR.
 */
const SPLASH_MESSAGES = {
	pt: "Estamos configurando e preparando tudo para você.",
	en: "We are setting everything up for you.",
	es: "Estamos configurando y preparando todo para ti.",
	fr: "Nous préparons tout pour vous.",
	ru: "Мы всё готовим для вас.",
	uk: "Ми все готуємо для вас.",
	it: "Stiamo preparando tutto per te.",
	nl: "We bereiden alles voor je voor.",
	pl: "Przygotowujemy dla Ciebie wszystko.",
	tr: "Her şeyi senin için hazırlıyoruz.",
	ja: "すべてを準備しています。",
	ko: "모든 것을 준비하고 있습니다.",
	zh: "我们正在为您准备一切。",
	ar: "نقوم بتجهيز كل شيء من أجلك.",
	hi: "हम आपके लिए सब कुछ तैयार कर रहे हैं।",
};

function splashMessage() {
	try {
		const lang = readWorkspaceRecord("ui_language");
		const prefix =
			typeof lang === "string" && lang.length >= 2
				? lang.slice(0, 2).toLowerCase()
				: "pt";
		return SPLASH_MESSAGES[prefix] ?? SPLASH_MESSAGES.pt;
	} catch {
		return SPLASH_MESSAGES.pt;
	}
}

/**
 * HTML do splash inline — não depende de filesystem, sempre carrega.
 * Solução de contorno para o bug de loadFile falhar no Windows empacotado.
 */
const SPLASH_HTML = `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:100%;height:100%;background:#12121c;overflow:hidden;user-select:none;-webkit-user-select:none}
.s{width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:0 24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;text-align:center}
.l{width:80px;height:80px;animation:p 1.8s ease-in-out infinite}
.t{color:#fcce02;font-size:18px;font-weight:700;letter-spacing:.5px}
.m{max-width:240px;color:rgba(242,242,245,.75);font-size:13px;font-weight:400;line-height:1.45}
.sp{width:26px;height:26px;margin-top:4px;border:3px solid rgba(252,206,2,.15);border-top-color:#fcce02;border-radius:50%;animation:r .8s linear infinite}
@keyframes r{to{transform:rotate(360deg)}}
@keyframes p{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.85;transform:scale(.94)}}
</style></head><body><div class="s">
${pianoLogoSvg("l")}
<div class="t">LouvorJA - PIANO</div>
<div class="m">${splashMessage()}</div>
<div class="sp"></div>
</div></body></html>`;

/**
 * Cria e exibe uma splash window imediatamente no startup.
 * Usa data: URL inline — não depende de filesystem, sempre carrega.
 */
function createSplash() {
	// Windows: janela transparente atrasa o primeiro paint (GPU/DWM) e o
	// usuário vê vários segundos de nada. Fundo opaco aparece na hora.
	const opaqueSplash = process.platform === "win32";
	splashWindow = new BrowserWindow({
		width: 380,
		height: 280,
		frame: false,
		resizable: false,
		center: true,
		show: true,
		transparent: !opaqueSplash,
		backgroundColor: opaqueSplash ? "#12121c" : "#00000000",
		hasShadow: !opaqueSplash,
		skipTaskbar: true,
		menuBarVisible: false,
		autoHideMenuBar: true,
		webPreferences: {
			devTools: isDev,
			contextIsolation: true,
			nodeIntegration: false,
			sandbox: true,
		},
	});

	void splashWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(SPLASH_HTML)}`);

	splashWindow.on("closed", () => {
		splashWindow = null;
	});
}

function closeSplash() {
	if (splashWindow && !splashWindow.isDestroyed()) {
		splashWindow.close();
		splashWindow = null;
	}
}

function applyWindowIcon(win) {
	if (!win || win.isDestroyed()) return;
	const iconPath = resolveAppIconPath();
	const iconImage = loadAppIconImage();
	if (iconImage) {
		win.setIcon(iconImage);
	} else if (iconPath) {
		win.setIcon(iconPath);
	}
	if (process.platform === "win32" && iconPath) {
		try {
			win.setAppDetails({
				appId: "com.louvorja.piano",
				appIconPath: iconPath,
				appIconIndex: 0,
				relaunchDisplayName: APP_PRODUCT_NAME,
			});
		} catch (error) {
			console.warn("[icon] setAppDetails falhou", error);
		}
	}
}

function isWarmProjectionUrl(url) {
	return typeof url === "string" && /(?:\?|&)warm=1(?:&|$)/.test(url);
}

function isProjectionPopupUrl(url) {
	try {
		const parsed = new URL(url);
		if (parsed.hash.startsWith("#/popup")) return true;
		const path = parsed.pathname.replace(/\/+$/, "");
		// S2: popup leve — arquivo próprio popup.html (dev, loopback http e file://)
		if (path === "/popup.html" || path.endsWith("/popup.html")) return true;
		return path === "/popup" || path.endsWith("/popup");
	} catch {
		return (
			typeof url === "string" &&
			(url.includes("#/popup") || url.includes("/popup"))
		);
	}
}

/**
 * Feedback Ezequias (02/10): "logar com o google com erro"
 * ("The requested action is invalid" no __/auth/handler).
 * Causa: o popup OAuth do Firebase (signInWithPopup → window.open) caía no
 * `shell.openExternal` e o browser externo perdia o handshake com a janela
 * app (eventid/session) — o handler respondia invalid.
 * Fix: popups de auth (firebaseapp.com / accounts.google.com / google.com
 * OAuth) abrem como BrowserWindow FILHA in-app — mantém o handshake vivo
 * e o credential volta pro renderer via signInWithPopup normalmente.
 */
function isAuthPopupUrl(url) {
	try {
		const parsed = new URL(url);
		const allowed = [
			"firebaseapp.com",
			"firebaseui.com",
			"accounts.google.com",
			"accounts.youtube.com",
			"google.com",
			"gstatic.com",
			"apple.com",
		];
		const host = parsed.hostname.toLowerCase();
		return allowed.some(
			(d) => host === d || host.endsWith(`.${d}`),
		);
	} catch {
		return false;
	}
}

/**
 * Popup OAuth filho da janela principal. A partir do Electron 45, um filho com
 * sandbox diferente do opener nasce sem opener: window.open retorna null e o
 * signInWithPopup do Firebase falha com auth/popup-blocked.
 * @returns {import('electron').BrowserWindowConstructorOptions}
 */
function buildAuthPopupWindowOptions() {
	return {
		width: 500,
		height: 640,
		autoHideMenuBar: true,
		webPreferences: {
			contextIsolation: true,
			nodeIntegration: false,
			sandbox: false,
		},
	};
}

/**
 * Extrai dicas de projeção do features (window.open) e da URL (mais confiável).
 * @param {string} url
 * @param {string} [features]
 */
function parseProjectionLaunchHints(url, features = '') {
  const featureText = typeof features === 'string' ? features : ''
  let fullscreen = featureText.includes('fullscreen=yes')
  let monitorId = null

  const monitorFromFeatures = featureText.match(/(?:^|,)\s*monitor=(\d+)/i)
  if (monitorFromFeatures) {
    monitorId = Number.parseInt(monitorFromFeatures[1], 10)
  }

  try {
    const parsed = new URL(url)
    const queryText = parsed.hash.includes('?')
      ? parsed.hash.slice(parsed.hash.indexOf('?') + 1)
      : parsed.search.startsWith('?')
        ? parsed.search.slice(1)
        : parsed.search
    const params = new URLSearchParams(queryText)
    if (params.get('fs') === '1' || params.get('fullscreen') === '1') {
      fullscreen = true
    }
    const monitorParam = params.get('monitorId') ?? params.get('monitor')
    if (monitorParam != null && monitorParam !== '') {
      const parsedId = Number.parseInt(monitorParam, 10)
      if (Number.isFinite(parsedId)) monitorId = parsedId
    }
  } catch {
    // ignore URL parse errors
  }

  return { fullscreen, monitorId }
}

/**
 * Opções sem chrome do SO (sem barra / minimizar / fechar), alinhado ao legado.
 * @param {string} url
 * @param {string} [features]
 */
function isTransparentProjectionUrl(url) {
  if (typeof url !== 'string' || url === '') return false
  try {
    const parsed = new URL(url)
    const queryText = parsed.hash.includes('?')
      ? parsed.hash.slice(parsed.hash.indexOf('?') + 1)
      : parsed.search.slice(1)
    const params = new URLSearchParams(queryText)
    if (params.get('transparent') === '1') return true
    // Temporizador em faixa/canto: alpha real sem usar transparent=1
    // (close-transparent dos avisos não deve encerrar esses shares).
    if (params.get('share') === '1' && shareLayoutClearsStageBackground(shareLayoutFromUrl(url))) {
      return true
    }
    return false
  } catch {
    if (/[?&]transparent=1(?:&|$)/.test(url)) return true
    if (/[?&]share=1(?:&|$)/.test(url) && shareLayoutClearsStageBackground(shareLayoutFromUrl(url))) {
      return true
    }
    return false
  }
}

function buildPopupWindowOptions(url, features = '') {
  const { fullscreen, monitorId } = parseProjectionLaunchHints(url, features)
  const transparent = isTransparentProjectionUrl(url)

  /** @type {import('electron').BrowserWindowConstructorOptions} */
  const windowConfig = {
    width: 800,
    height: 600,
    // Alpha real: transparent + #00000000. Sem isso o WM pinta preto opaco.
    backgroundColor: transparent ? '#00000000' : '#000000',
    ...(transparent ? { transparent: true } : {}),
    autoHideMenuBar: true,
    show: false,
    // Sempre sem frame nas telas de projeção — evita barra e botões do SO
    frame: false,
    thickFrame: false,
    hasShadow: false,
    fullscreenable: !transparent,
    // Overlay transparente: evita “fullscreen” EWMH que em alguns WMs opaca a janela.
    webPreferences: {
      preload: PRELOAD_PATH,
      devTools: isDev,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      // Janela aquecida fica oculta: sem isso o Chromium congela o renderer.
      backgroundThrottling: !isWarmProjectionUrl(url),
    },
  }

  const displays = screen.getAllDisplays()
  const bounds = buildProjectionWindowBounds({
    fullscreen,
    monitorId,
    displays,
    primary: screen.getPrimaryDisplay(),
  })

  // Modo janela sem monitor explícito: posição livre (o WM decide).
  if (!bounds) {
    windowConfig.skipTaskbar = true
    return windowConfig
  }

  windowConfig.x = bounds.x
  windowConfig.y = bounds.y
  windowConfig.width = bounds.width
  windowConfig.height = bounds.height
  windowConfig.resizable = false
  windowConfig.skipTaskbar = true

  return windowConfig
}

/**
 * Aplica fullscreen / bounds sem chrome após criar a janela (legado win32/linux/mac).
 *
 * Linux: NÃO usa setFullScreen — o fullscreen EWMH é decidido pelo window
 * manager, que em vários WMs ignora o monitor da janela e joga no primário
 * (bug "não projeta no segundo monitor"). Usa a mesma estratégia do win32:
 * borderless + setBounds(display.bounds) + alwaysOnTop (fullscreen fake).
 * @param {import('electron').BrowserWindow} childWindow
 * @param {boolean} fullscreen
 */
function applyProjectionDisplayMode(childWindow, fullscreen, options = {}) {
  if (childWindow.isDestroyed()) return
  const transparent = options.transparent === true

  if (fullscreen && (process.platform === 'win32' || process.platform === 'linux')) {
    const bounds = childWindow.getBounds()
    const display = screen.getDisplayMatching(bounds)
    childWindow.setFullScreen(false)
    childWindow.setBounds(display.bounds)
    if (transparent) {
      try { childWindow.setBackgroundColor('#00000000') } catch { /* ignore */ }
    }
    // A base fica no nível 0; módulos e overlays ficam acima do Player/PPTX.
    try {
      childWindow.setAlwaysOnTop(true, 'screen-saver', options.base === true ? 0 : 1)
    } catch {
      childWindow.setAlwaysOnTop(true, 'screen-saver')
    }
    try {
      childWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    } catch {
      /* ignore */
    }
    return
  }

  if (!fullscreen) return

  // Transparente + setFullScreen quebra alpha em vários WMs — usa bounds.
  if (transparent) {
    const bounds = childWindow.getBounds()
    const display = screen.getDisplayMatching(bounds)
    childWindow.setFullScreen(false)
    childWindow.setBounds(display.bounds)
    try {
      childWindow.setBackgroundColor('#00000000')
      childWindow.setAlwaysOnTop(true, 'screen-saver', 1)
    } catch {
      try { childWindow.setAlwaysOnTop(true, 'screen-saver') } catch { /* ignore */ }
    }
    return
  }

  childWindow.setFullScreen(true)
  if (process.platform === 'darwin') {
    childWindow.setSimpleFullScreen(true)
  }
  // Base no 0 (como no Win/Linux): o Player fica no 0 por cima dela e os módulos no 1.
  childWindow.setAlwaysOnTop(true, 'screen-saver', options.base === true ? 0 : 1)
  try {
    childWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  } catch {
    /* ignore */
  }
}

function attachProjectionWindowHandlers(parentWindow) {
  /** @type {WeakMap<import('electron').BrowserWindow, boolean>} */
  const fullscreenByWindow = new WeakMap()

  // Hotkey global Ctrl+Alt+P: provider das janelas popup (hinos/slides) +
  // operador = janela principal. Init 1x por boot (idempotente).
  initProjectionHotkey({
    globalShortcut,
    getOperatorWindow: () => {
      try {
        if (parentWindow && !parentWindow.isDestroyed()) return parentWindow
      } catch { /* ignore */ }
      return null
    },
  })
  // Janelas popup de projeção marcadas EM MEMÓRIA na criação (fix toggle):
  // identificar por URL (webContents.getURL()) falha — em dev/hashes a URL
  // nem sempre contém #/popup no momento da consulta, e o toggle decidia
  // 'none' com projeção aberta. A marca é a fonte de verdade.
  /** @type {Set<import('electron').BrowserWindow>} */
  const projectionPopups = new Set()
  /** Janelas de mídia já com o Vue montado, escondidas até o play. */
  /** @type {{ win: import('electron').BrowserWindow, layout: 'audience' | 'return' }[]} */
  let warmPool = []
  /** @type {WeakSet<import('electron').BrowserWindow>} */
  const standbyWindows = new WeakSet()
  /** @type {WeakSet<import('electron').BrowserWindow>} */
  const standbyReady = new WeakSet()
  // Ordem das camadas (de baixo para cima): papel de parede → Player (YouTube,
  // vídeo, PDF…) → fundo transparente dos avisos → módulos → independentes.
  // Cada camada, ao subir, recoloca as de cima por cima dela.
  /** Projeções independentes: fora do fechar-tudo e sempre acima das demais. */
  const independentPopups = createIndependentProjectionRegistry({
    beforeRaise: () => {
      underlayPopups.raiseOwn()
      moduleOverlayPopups.raiseOwn()
    },
  })
  /** Qualquer módulo projetado (Bíblia, mídia, relógio…) — só z-order, fecha no close-all. */
  const moduleOverlayPopups = createIndependentProjectionRegistry({
    beforeRaise: () => underlayPopups.raiseOwn(),
    afterRaise: () => independentPopups.raiseOwn(),
  })
  /**
   * Fundo transparente dos avisos: fora do fechar-tudo, acima do Player e
   * abaixo dos módulos. Não conta como módulo no ar (não oculta o Player).
   */
  const underlayPopups = createIndependentProjectionRegistry({
    afterRaise: () => {
      moduleOverlayPopups.raiseOwn()
      independentPopups.raiseOwn()
    },
  })
  // Qualquer janela nova (popups, vídeo/pdf/site da web-projection) que
  // aparecer ou mudar de nível devolve os overlays ao topo.
  /** Projeção compartilhada: divide o monitor com o que já está projetado nele. */
  const sharedLayout = createSharedProjectionLayout({
    getProjectionWindows: collectAliveProjectionWindows,
    getDisplays: () => screen.getAllDisplays(),
  })
  app.on('browser-window-created', (_event, win) => {
    if (win === parentWindow) return
    independentPopups.watch(win)
    moduleOverlayPopups.watch(win)
    underlayPopups.watch(win)
    sharedLayout.watch(win)
  })
  const promoteAudienceIfNoOverlay = () => {
    setTimeout(() => {
      try {
        if (moduleOverlayPopups.size() === 0 && independentPopups.size() === 0) {
          promotePresentationAudienceLayers()
        }
      } catch {
        /* ignore */
      }
    }, 0)
  }
  // Players do Piano (vídeo/imagens/texto/PDF/site): projeção independente usa as mesmas camadas.
  setIndependentLayerHooks({
    add: (win) => {
      independentPopups.add(win)
      moduleOverlayPopups.add(win)
      win.on('closed', promoteAudienceIfNoOverlay)
      win.once('show', () => {
        independentPopups.raiseSoon()
        moduleOverlayPopups.raiseSoon()
      })
    },
    addShared: (win, displayId) => {
      sharedLayout.addShared(win, displayId)
      win.once('show', () => sharedLayout.relayoutSoon())
    },
  })
  setModuleOverlayRaiseHooks({
    raiseSoon: () => {
      // Só suspende a apresentação se há módulo (Bíblia etc.) no ar.
      // Sem isso, o show dos espelhos do PPTX se auto-ocultava.
      if (moduleOverlayPopups.size() > 0 || independentPopups.size() > 0) {
        demotePresentationAudienceLayers()
        moduleOverlayPopups.raiseSoon()
      }
      // Fundo transparente volta para cima do Player (e os módulos acima dele).
      underlayPopups.raiseSoon()
    },
  })
  // Overlay ativo (Bíblia etc.): passador não rouba foco de volta ao Player.
  setClickerFocusDefer(
    () => independentPopups.size() > 0 || moduleOverlayPopups.size() > 0,
  )
  setModuleNavigateSink((direction) => {
    try {
      if (parentWindow && !parentWindow.isDestroyed()) {
        parentWindow.webContents.send('projection:module-navigate', direction)
      }
    } catch {
      /* ignore */
    }
  })
  screen.on('display-removed', () => sharedLayout.relayoutSoon())
  screen.on('display-metrics-changed', () => sharedLayout.relayoutSoon())

  const focusOperator = () => {
    if (!parentWindow || parentWindow.isDestroyed()) return
    setTimeout(() => {
      try {
        if (!parentWindow.isDestroyed()) parentWindow.focus()
      } catch { /* ignore */ }
    }, 0)
  }

  ipcMain.removeHandler("projection:reveal-warm")
  ipcMain.handle("projection:reveal-warm", (_event, payload) => {
    const shows = Array.isArray(payload?.shows)
      ? payload.shows
      : payload?.monitorId != null
        ? [payload]
        : []
    if (shows.length === 0) return false

    const picked = pickWarmWindows(warmPool, shows, (win) => standbyReady.has(win))
    if (!picked) return false
    const assigned = picked.map((item, index) => ({ item, show: shows[index] }))

    try {
      for (const { item, show } of assigned) {
        const monitorId = Number(show?.monitorId)
        const fullscreen = show?.fullscreen !== false
        const bounds = buildProjectionWindowBounds({
          fullscreen,
          monitorId: Number.isFinite(monitorId) ? monitorId : null,
          displays: screen.getAllDisplays(),
          primary: screen.getPrimaryDisplay(),
        })
        standbyWindows.delete(item.win)
        warmPool = warmPool.filter((entry) => entry.win !== item.win)
        if (bounds) item.win.setBounds(bounds)
        applyProjectionDisplayMode(item.win, fullscreen)
      }
      for (const { item } of assigned) {
        item.win.showInactive()
        projectionPopups.add(item.win)
        raiseContentAboveBase(item.win)
        moduleOverlayPopups.add(item.win)
        item.win.on('closed', promoteAudienceIfNoOverlay)
        demotePresentationAudienceLayers()
        moduleOverlayPopups.raiseOne(item.win)
      }
      moduleOverlayPopups.raiseSoon()
      ensureProjectionHotkey()
      focusOperator()
    } catch {
      return false
    }
    return true
  })

  const popupProvider = () => {
    for (const win of [...projectionPopups]) {
      if (win.isDestroyed()) projectionPopups.delete(win)
    }
    return [...projectionPopups]
  }
  addProjectionWindowProvider(popupProvider)

  const closeContentPopups = () => {
    for (const win of popupProvider()) {
      // Trocar/fechar a projeção principal não derruba a independente
      // (player Sobrepor/Compartilhar nem overlay transparente de avisos).
      if (independentPopups.has(win) || underlayPopups.has(win)) continue
      // Nem a camada base (papel de parede) — fica por baixo do conteúdo.
      if (isBaseProjectionWindow(win)) continue
      try {
        win.close()
      } catch {
        /* ignore */
      }
    }
  }

  // As popups sobrevivem quando a página principal recarrega, mas o renderer
  // novo não as conhece: ninguém mais as fechava e o fundo da música ficava
  // projetado. `did-navigate` não dispara na troca de tela dentro do app.
  parentWindow.webContents.on('did-navigate', () => {
    const orphans = warmPool
    warmPool = []
    for (const { win } of orphans) {
      try {
        if (!win.isDestroyed()) win.close()
      } catch {
        /* ignore */
      }
    }
    closeContentPopups()
  })

  // Confirm do operador fecha popups TAMBÉM (senão bíblia/hinos continuavam
  // projetando com o botão da UI ativo). Inversão de dependência: main.mjs
  // registra o "como fechar popups"; ipc/register.mjs chama closeAll.
  registerCloseProjectionPopups(() => {
    closeContentPopups()
    // Estado do renderer (isProjecting etc.) precisa saber que acabou
    try {
      if (parentWindow && !parentWindow.isDestroyed()) {
        parentWindow.webContents.send('projection:popups-closed')
      }
    } catch {
      /* ignore */
    }
  })

  parentWindow.webContents.setWindowOpenHandler(({ url, features }) => {
    if (isDev) console.log("[window-open]", url.slice(0, 120));
    if (isProjectionPopupUrl(url)) {
      // Nasce popup de projeção → hotkey disponível
      ensureProjectionHotkey()
      return {
        action: 'allow',
        overrideBrowserWindowOptions: buildPopupWindowOptions(url, features),
      }
    }

    // Feedback Ezequias (02/10): login Google — popup OAuth do Firebase
    // abre IN-APP (BrowserWindow filha) pra manter o handshake com o
    // renderer; abrir no browser externo quebra o auth ("invalid action").
    if (isAuthPopupUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: buildAuthPopupWindowOptions(),
      }
    }

    void shell.openExternal(url)
    return { action: 'deny' }
  })

  parentWindow.webContents.on('did-create-window', (childWindow, details) => {
    childWindow.webContents.setAudioMuted(false)
    applyWindowIcon(childWindow)

    const childUrl = details?.url ?? ''
    const isProjection = isProjectionPopupUrl(childUrl)
    const warm = isWarmProjectionUrl(childUrl)
    const independent = isProjection && isIndependentProjectionUrl(childUrl)
    const baseLayer = isProjection && isBaseProjectionUrl(childUrl)
    const transparentLayer = isProjection && isTransparentProjectionUrl(childUrl)
    const underlay = isProjection && isUnderlayProjectionUrl(childUrl)
    if (underlay) underlayPopups.add(childWindow)
    else if (independent) independentPopups.add(childWindow)
    if (baseLayer) {
      addBaseProjectionWindow(childWindow)
      // O papel (re)apareceu por cima de tudo: devolve o Player (YouTube,
      // vídeo, PDF…) e depois os módulos/overlays para a frente dele.
      childWindow.on('show', () => {
        setTimeout(() => {
          raiseAudienceAboveBase()
          underlayPopups.raiseSoon()
          moduleOverlayPopups.raiseSoon()
          independentPopups.raiseSoon()
        }, 0)
      })
    }
    const sharedProjection = independent && isSharedProjectionUrl(childUrl)
    const sharedProjectionLayout = sharedProjection ? shareLayoutFromUrl(childUrl) : 'split'
    if (sharedProjection) {
      const { monitorId } = parseProjectionLaunchHints(childUrl, details?.features ?? '')
      if (monitorId != null) {
        sharedLayout.addShared(childWindow, monitorId, sharedProjectionLayout)
      }
    }

    // Marca a popup na criação (fonte de verdade do provider da hotkey —
    // independe da URL em runtime, que em dev nem sempre contém #/popup).
    // A janela aquecida fica de fora até ser revelada no play.
    if (isProjection && !warm) {
      projectionPopups.add(childWindow)
      if (!baseLayer && !underlay) {
        moduleOverlayPopups.add(childWindow)
        childWindow.on('closed', promoteAudienceIfNoOverlay)
      }
      ensureProjectionHotkey()
      // Fundo preto na hora: a splash de boot não pode pintar na tela do público.
      // Overlay transparente mantém alpha.
      try {
        childWindow.setBackgroundColor(transparentLayer ? '#00000000' : '#000000')
      } catch { /* ignore */ }
    }
    if (warm) {
      const layout = /(?:\?|&)layout=return(?:&|$)/.test(childUrl) ? "return" : "audience"
      warmPool.push({ win: childWindow, layout })
      standbyWindows.add(childWindow)
      try { childWindow.setBackgroundColor('#000000') } catch { /* ignore */ }
      childWindow.on('closed', () => {
        warmPool = warmPool.filter((entry) => entry.win !== childWindow)
      })
    }

    const { fullscreen } = isProjection
      ? parseProjectionLaunchHints(childUrl, details?.features ?? '')
      : { fullscreen: !childWindow.isResizable() }

    if (isProjection) {
      // Reforça sem chrome mesmo se o Chromium tiver mesclado opções
      childWindow.setMenuBarVisibility(false)
      fullscreenByWindow.set(childWindow, fullscreen)
      // ESC / setas na projeção: encaminha ao operador (a projeção rouba o foco
      // ao abrir — sem isso ←/→ do player de mídia só funcionam após clicar).
      childWindow.webContents.on('before-input-event', (event, input) => {
        if (input.type !== 'keyDown') return
        try {
          if (!parentWindow || parentWindow.isDestroyed()) return
          if (input.key === 'Escape') {
            // ESC na independente encerra só ela; a principal (Player) segue.
            if (independent) {
              childWindow.close()
              return
            }
            // Bíblia/relógio/etc. por cima do Player: ESC fecha só o overlay.
            const escUrl = childWindow.webContents.getURL()
            const escIsMedia =
              /[?&#]module=media(?:&|$)/.test(escUrl) ||
              escUrl.includes('module=media')
            if (!escIsMedia) {
              childWindow.close()
              return
            }
            parentWindow.webContents.send('projection:close-requested')
            return
          }
          // Esc + Enter: o operador só encerra se o confirm estiver aberto.
          if (input.key === 'Enter' && !independent) {
            parentWindow.webContents.send('projection:confirm-close-requested')
            return
          }
          const childUrlNow = childWindow.webContents.getURL()
          const isMediaProjection =
            /[?&#]module=media(?:&|$)/.test(childUrlNow) ||
            childUrlNow.includes('module=media')
          const key = input.key
          const goNext =
            key === 'ArrowRight' ||
            key === 'Right' ||
            key === 'ArrowDown' ||
            key === 'Down' ||
            key === 'PageDown' ||
            key === ' '
          const goPrev =
            key === 'ArrowLeft' ||
            key === 'Left' ||
            key === 'ArrowUp' ||
            key === 'Up' ||
            key === 'PageUp'
          if (!goNext && !goPrev) return
          event.preventDefault()
          const direction = goNext ? 'next' : 'previous'
          // Mídia usa canal próprio; Bíblia e demais overlays usam module-navigate.
          parentWindow.webContents.send(
            isMediaProjection ? 'projection:media-navigate' : 'projection:module-navigate',
            direction,
          )
        } catch { /* ignore */ }
      })
    }

    childWindow.once('ready-to-show', () => {
      if (childWindow.isDestroyed()) return
      childWindow.webContents.setAudioMuted(false)
      if (standbyWindows.has(childWindow)) {
        standbyReady.add(childWindow)
        return
      }
      const shouldFullscreen = fullscreenByWindow.get(childWindow) ?? fullscreen
      // Share em faixa/canto: não forçar tela cheia — o sharedLayout posiciona o slot.
      // Split ainda usa fullscreen fake só até o relayout partir o monitor.
      if (sharedProjection && sharedProjectionLayout !== 'split') {
        try {
          childWindow.setFullScreen(false)
          childWindow.setBackgroundColor('#00000000')
          try {
            childWindow.setAlwaysOnTop(true, 'screen-saver', 1)
          } catch {
            childWindow.setAlwaysOnTop(true, 'screen-saver')
          }
        } catch { /* ignore */ }
      } else {
        applyProjectionDisplayMode(childWindow, shouldFullscreen, { transparent: transparentLayer, base: baseLayer })
      }
      if (transparentLayer) {
        try {
          childWindow.setBackgroundColor('#00000000')
          void childWindow.webContents.insertCSS(
            'html,body,#app{background:transparent!important;background-color:transparent!important;}',
          )
        } catch { /* ignore */ }
      }
      // Papel de parede não suspende o PPTX nem conta como módulo em primeiro plano.
      // Fundo transparente fica por cima do Player sem tirá-lo das telas.
      if (isProjection && !baseLayer && !warm && !underlay) {
        demotePresentationAudienceLayers()
      }
      if (underlay) {
        underlayPopups.raise()
      } else if (independent) {
        independentPopups.raiseOne(childWindow)
      } else if (isProjection && !baseLayer && !warm) {
        moduleOverlayPopups.raiseOne(childWindow)
      }
      childWindow.show()
      if (sharedProjection) sharedLayout.relayoutSoon()
      if (transparentLayer) {
        try { childWindow.setBackgroundColor('#00000000') } catch { /* ignore */ }
      }
      if (underlay) {
        raiseContentAboveBase(childWindow)
        underlayPopups.raiseSoon()
      } else if (isProjection && !baseLayer && !warm) {
        raiseContentAboveBase(childWindow)
        moduleOverlayPopups.raiseSoon()
      }
      if (isProjection) {
        ensureProjectionHotkey()
        // Hint de atalhos ficou no player do operador (não na projeção).
        // Teclado volta ao operador (player ←/→) sem esconder a projeção.
        if (parentWindow && !parentWindow.isDestroyed()) {
          setTimeout(() => {
            try {
              if (!parentWindow.isDestroyed()) parentWindow.focus()
            } catch { /* ignore */ }
          }, 0)
          setTimeout(() => {
            try {
              if (!parentWindow.isDestroyed()) parentWindow.focus()
            } catch { /* ignore */ }
          }, 250)
        }
      }
    })

    childWindow.on('closed', () => {
      // Sem popup de projeção vivo (e sem projeção externa) → libera a hotkey
      setTimeout(() => {
        try {
          if (popupProvider().length === 0) releaseProjectionHotkey()
        } catch { /* ignore */ }
      }, 50)
    })
  })
}

/** @type {OnlineVideoService | null} */
let onlineVideo = null;

/** Cópia local dos vídeos do YouTube: IPC, protocolo `local://yt-*` e projeção. */
function startOnlineVideo(getLocale) {
	onlineVideo = new OnlineVideoService({
		userDataDir: app.getPath("userData"),
		readRecord: readWorkspaceRecord,
		writeRecord: writeWorkspaceRecord,
		getLocale,
		windowsStore: process.windowsStore === true,
		broadcast: (channel, payload) => {
			for (const win of BrowserWindow.getAllWindows()) {
				if (!win.isDestroyed()) win.webContents.send(channel, payload);
			}
		},
		log: (message) => mainLog.info(`online-video ${message}`),
		openPath: (dir) => shell.openPath(dir),
		chooseDirectory: async () => {
			const parent = BrowserWindow.getFocusedWindow() ?? undefined;
			const result = await dialog.showOpenDialog(parent, {
				title: "Pasta para os vídeos do YouTube",
				properties: ["openDirectory", "createDirectory"],
			});
			return result.canceled ? null : (result.filePaths[0] ?? null);
		},
	});
	const service = onlineVideo;
	registerOnlineVideoIpc(ipcMain, service);
	setSharedOnlineVideoService(service);
	setOnlineVideoSource({
		serve: (id, kind, range, signal) => service.serve(id, kind, range, signal),
		cacheFile: (name) => service.cacheFile(name),
	});
	setOnlineVideoPlayer(service);
	// Backup: vídeos baixados entram só se o operador escolher; na restauração voltam para a pasta do sistema.
	setYoutubeVideoSource({
		folders: () => (typeof service.cache.folders === "function" ? service.cache.folders() : null),
		restoreDir: () =>
			service.cache.system?.dir ??
			resolveCacheMediaDir(app.getPath("userData"), CACHE_MEDIA_SUBDIRS.video),
		reload: () => service.cache.load(),
	});
	void service.init().catch((error) => mainLog.error(`online-video init ${error?.message ?? error}`));
	startVideoCompat(service);
}

/**
 * Vídeo local que o Chromium não decodifica (mp4v, MPEG-2, WMV, Theora…) vira
 * uma cópia MP4 em cache. SPEC: .planning/video-compat/SPEC.md
 * @param {OnlineVideoService} service dono do FFmpeg gerenciado.
 */
function startVideoCompat(service) {
	const compat = new VideoCompat({
		cacheDir: resolveCacheMediaDir(app.getPath("userData"), CACHE_MEDIA_SUBDIRS.videoCompat, {
			ensure: true,
		}),
		getFfmpeg: createFfmpegResolver({
			tools: service.tools,
			// Build da loja não baixa executáveis (mesma regra do YouTube offline).
			canInstall: !service.hidden,
			log: (message) => mainLog.warn(`video-compat ${message}`),
		}),
		onProgress: (progress) => {
			for (const win of BrowserWindow.getAllWindows()) {
				if (!win.isDestroyed()) win.webContents.send("video-compat:progress", progress);
			}
		},
		log: (message) => mainLog.info(`video-compat ${message}`),
	});
	setSharedVideoCompat(compat);
	void compat.prune().catch(() => {});
	startFundosLoudness(service);
}

/**
 * Fundos Musicais na mesma altura: mede o loudness (EBU R128) de cada arquivo
 * uma vez, com o mesmo FFmpeg do vídeo, e guarda em cache.
 * @param {OnlineVideoService} service dono do FFmpeg gerenciado.
 */
function startFundosLoudness(service) {
	const userData = app.getPath("userData");
	setSharedFundosLoudness(
		new FundosLoudness({
			cacheFile: path.join(userData, LOUDNESS_CACHE_FILE),
			mediaRoot: () => resolveMediaRoot(userData),
			getFfmpeg: createFfmpegResolver({
				tools: service.tools,
				canInstall: !service.hidden,
				log: (message) => mainLog.warn(`fundos-loudness ${message}`),
			}),
			log: (message) => mainLog.info(`fundos-loudness ${message}`),
		}),
	);
}

function createWindow(locale = 'pt-BR') {
	const iconPath = resolveAppIconPath();
	const windowState = loadWindowState();

	mainWindow = new BrowserWindow({
		...(typeof windowState.x === "number" ? { x: windowState.x } : {}),
		...(typeof windowState.y === "number" ? { y: windowState.y } : {}),
		width: windowState.width,
		height: windowState.height,
		minWidth: 1024,
		minHeight: 640,
		backgroundColor: "#12121c",
		title: APP_PRODUCT_NAME,
		show: false,
		...mainWindowChromeOptions(process.platform),
		autoHideMenuBar: true,
		...(iconPath ? { icon: iconPath } : {}),
		webPreferences: {
			preload: PRELOAD_PATH,
			devTools: isDev,
			contextIsolation: true,
			nodeIntegration: false,
			// false: garante preload/IPC no AppImage empacotado (first-boot / splash)
			sandbox: false,
			spellcheck: false,
		},
	});

	applyWindowIcon(mainWindow);
	mainLog.info('main window created');
	attachWindowStateEvents(mainWindow);
	attachHistoryAppCommand(mainWindow);
	trackWindowState(mainWindow, { isMaximized: windowState.isMaximized });

	mainWindow.on("page-title-updated", (event) => {
		event.preventDefault();
	});

	mainWindow.once("ready-to-show", () => {
		applyWindowIcon(mainWindow);
		if (windowState.isMaximized && mainWindow && !mainWindow.isDestroyed()) {
			mainWindow.maximize();
		}
		mainWindow?.show();
		// Fecha o splash assim que a janela principal estiver visível
		closeSplash();
		// Reaplica após show — alguns WMs só pegam o ícone com a janela visível
		applyWindowIcon(mainWindow);
		if (isDev && process.env.ELECTRON_OPEN_DEVTOOLS === "1") {
			mainWindow?.webContents.openDevTools({ mode: "detach" });
		}
	});

	attachProjectionWindowHandlers(mainWindow);

	if (isDev && VITE_DEV_SERVER_URL) {
		const localeParam = `?lang=${locale}`;
		void mainWindow.loadURL(VITE_DEV_SERVER_URL + localeParam);
	} else {
		const rendererBase = globalThis.__rendererBaseUrl;
			if (rendererBase) {
				void mainWindow.loadURL(rendererUrl(rendererBase, locale));
			} else {
				void mainWindow.loadFile(path.join(__dirname, "../dist/index.html"), { query: { lang: locale } });
			}
	}

	// Timeout de segurança: se ready-to-show não disparar, mostra erro.
	// Dev: 90s (cold-optimize do Vite pode levar minutos neste disco);
	// release mantém 15s (build pronto, sem depender de dev server).
	// Watchdog com progresso: lentidão nunca destrói a janela nem dados do usuário.
	// Só recarrega o renderer (limitado) quando trava sem nenhum progresso.
	const bootWatchdog = createBootWatchdog({
		now: Date.now,
		setTimeout,
		clearTimeout,
		stallMs: isDev ? 90_000 : 30_000,
		progressMs: 15_000,
		maxReloads: 2,
		onSlow: () => console.warn("[main] boot lento: renderer ainda carregando (janela mantida)"),
		onStalled: () => console.error("[main] boot travado: sem progresso do renderer"),
		onReload: (n) => {
			console.error(`[main] recarregando renderer (tentativa ${n})`);
			if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.reloadIgnoringCache();
		},
		onFatal: () => console.error("[main] boot falhou após recargas; janela mantida, log em main.log"),
	});
	bootWatchdog.start();
	mainWindow.webContents.on("did-finish-load", () => bootWatchdog.progress());

	mainWindow.once("ready-to-show", () => {
		bootWatchdog.ready();
		if (isDev) {
			const origin = globalThis.__rendererBaseUrl ?? (isDev ? VITE_DEV_SERVER_URL : "file://");
			console.log("[main] renderer carregado via origem:", origin);
		}
	});

	// Fallback: se a janela principal falhar ao carregar, mostra erro e fecha o splash
	let abortedRetries = 0;
	const rendererRecovery = createRendererRecovery({
		maxReloads: 2,
		onReload: (n) => {
			console.error(`[main] recarga ${n}/2 após falha real do renderer`);
			if (mainWindow && !mainWindow.isDestroyed()) mainWindow.reload();
		},
		onSafeMode: (info) => {
			console.error(`[main] modo seguro: ${JSON.stringify(info)}`);
			if (!app.commandLine.hasSwitch("disable-gpu")) {
				// Relança com GPU desligada; dados em userData permanecem intactos.
				app.relaunch({ args: [...process.argv.slice(1), "--disable-gpu"] });
				app.exit(0);
			}
		},
	});
	mainWindow.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
		console.error(`[main] falha ao carregar: code=${errorCode} desc=${errorDescription}`);
		// -3 (ABORTED) é transitório — Vite recompilando durante o load.
		// Máximo 3 retries com backoff: loadURL novo aborta o anterior e cada
		// aborto dispara did-fail-load de novo — sem teto, vira loop infinito
		// de tela preta (relato 12/09).
		if (isMainFrame && errorCode === -3 && abortedRetries < 3) {
			abortedRetries += 1;
			const delay = 800 * abortedRetries;
			setTimeout(() => {
				if (mainWindow && !mainWindow.isDestroyed()) {
					console.error(`[main] retry ${abortedRetries}/3 do load após ABORTED`);
					if (isDev && VITE_DEV_SERVER_URL) {
						void mainWindow.loadURL(`${VITE_DEV_SERVER_URL}/?lang=${locale}`);
					} else {
						const rendererBase = globalThis.__rendererBaseUrl;
			if (rendererBase) {
				void mainWindow.loadURL(rendererUrl(rendererBase, locale));
			} else {
				void mainWindow.loadFile(path.join(__dirname, "../dist/index.html"), { query: { lang: locale } });
			}
					}
				}
			}, delay);
			return;
		}
		closeSplash();
		if (!mainWindow || mainWindow.isDestroyed()) return;
		// Falha real: recarrega limitado; esgotado → modo seguro (relança com --disable-gpu).
		// Nunca destrói a janela nem apaga dados (catálogo/mídia/configuração preservados).
		rendererRecovery.onFailLoad({ errorCode, errorDescription });
	});

	mainWindow.on("closed", () => {
		mainWindow = null;
		if (!isQuitting) app.quit();
	});
}

let isQuitting = false;

/**
 * Detecta instalações PIANO coexistentes (canais distintos) e avisa o usuário
 * leigo com opção de abrir o painel de desinstalação. Só em build empacotado:
 * dev/CI têm canais mistos por natureza.
 */
async function warnCoexistingInstallations(locale) {
  if (!app.isPackaged) return;
  try {
    const detection = await detectCoexistingInstallations();
    if (!detection.coexistem) return;
    console.warn("[install-detect] instalações coexistentes:", detection.instalacoes.map((i) => `${i.channel}@${i.version ?? "?"}`).join(", "));
    const target = uninstallPanelTarget(process.platform);
    const { response } = await dialog.showMessageBox({
      type: "warning",
      title: APP_PRODUCT_NAME,
      message: formatInstallWarning(detection, locale),
      buttons: target ? ["Abrir painel de apps", "Agora não"] : ["OK"],
      defaultId: 0,
    });
    if (response === 0 && target) void shell.openExternal(target);
  } catch (error) {
    console.warn("[install-detect] falha (ignorada):", error?.message ?? error);
  }
}

app.whenReady().then(async () => {
  // Origem http válida p/ Firebase Auth (popup Google) — ver renderer-server.mjs.
  // file:// (loadFile) nunca estará nos authorizedDomains → popup abre e fecha na hora.
  if (!isDev) {
    try {
      const renderer = await startRendererServer(
        path.join(__dirname, "../dist"),
      );
      globalThis.__rendererBaseUrl = renderer.url;
      // Lane 1c: porta preferida ocupada → mesma origem http://localhost:43000 servida
      // in-process (sem bind TCP), preservando IndexedDB/localStorage do usuário.
      if (renderer.inProcess) {
        session.defaultSession.protocol.handle("http", (request) => {
          const { hostname, port } = new URL(request.url);
          if (hostname === "localhost" && `http://localhost:${port}` === renderer.url) return renderer.handle(request);
          return net.fetch(request, { bypassCustomProtocolHandlers: true });
        });
      }
      renderer.server.on("close", () => console.log("[renderer-server] fechado"));
    } catch (err) {
      console.error("[renderer-server] indisponível — cai no loadFile:", err.message);
      globalThis.__rendererBaseUrl = null;
    }
  }

	bootMark("whenReady");
	// telemetria de erros (Glitchtip) — não-bloqueante, silenciosa sem DSN
	import("./telemetry.mjs")
		.then((t) => t.startTelemetry())
		.catch(() => {});
	// Primeira coisa visível — checagens e servidores vêm depois.
	createSplash();
	bootMark("splash");

	let locale = "pt-BR";
	try {
		ensureLinuxTaskbarIntegration();
		ensureWorkspaceDirectories();
		bootMark("workspace");

		locale = resolveAppLocale(app.getLocale());

		if (!(await checkEulaAcceptance(eulaLocale(app.getLocale())))) {
			closeSplash();
			app.quit();
			return;
		}
		bootMark("eula");

		// Aviso para usuário leigo com 2+ PIANOs instalados (nsis+snap+flatpak).
		// Não-bloqueante: falha de detecção nunca atrasa o boot.
		void warnCoexistingInstallations(locale);

		registerWorkspaceIpc();
		// Consulta pós-aceite do EULA (CDC/LGPD): item "Termos de Uso" nas
		// Configurações → IPC eula:open → dialog read-only versionado.
		registerEulaIpc(() => eulaLocale(app.getLocale()));
		await registerDesktopFonts();
		// Token de diagnóstico: LOUVORJA_DIAGNOSTICS_TOKEN (variável do MAIN, não
		// VITE_* — config de build do renderer não existe no processo principal).
		setDiagnosticsToken(process.env.LOUVORJA_DIAGNOSTICS_TOKEN ?? "");
		registerDiagnosticsIpc(); // diagnostics:* — SrCaldeira, rede no main
		// diag-v4-umbrella: skew do relógio via mtime de marker em userData (best-effort)
		setClockSkewProvider(() => {
			try {
				const dir = app.getPath("userData");
				const marker = path.join(dir, "diag-clock-marker");
				const before = Date.now();
				writeFileSync(marker, String(before));
				const mtime = statSync(marker).mtimeMs;
				const after = Date.now();
				return Math.round(mtime - (before + after) / 2);
			} catch {
				return null;
			}
		});
		mainLog.info('diagnostics IPC handlers registered');
		registerWindowIpc(() => mainWindow);
		registerScreenContextIpc(() => mainWindow);
		registerSystemInfoIpc();
		registerDownloadBatchIpc(() => mainWindow);
		registerLocalFileProtocol();
		startOnlineVideo(() => locale);
		registerYoutubeEmbedHeaders();
		registerYoutubeAuthIpc();
		registerYoutubeInfoIpc(ipcMain, { fetch: (url, init) => net.fetch(url, init) });
		registerYoutubeSearchIpc(ipcMain, { fetch: (url, init) => net.fetch(url, init) });
		registerSiteInfoIpc(ipcMain, { fetch: (url, init) => net.fetch(url, init) });
		void enableAdblocker();
		registerTunnelCorpBypass();
		createWindow(locale);
		bootMark("mainWindow");

		attachRemoteServer(() => mainWindow?.webContents ?? null, {
			palcoHttpPort: () => getPalcoManager()?.getPrincipal()?.httpPort,
		});
		attachPalcoServer(() => mainWindow?.webContents ?? null);
		// Compartilhar monitores com o app mobile (porta 48090).
		attachMonitorShare(() => mainWindow?.webContents ?? null);
	} catch (error) {
		console.error("[main] falha no startup", error);
		mainLog.error(`startup failure ${error instanceof Error ? error.stack ?? error.message : String(error ?? '')}`);
		closeSplash();
		const message =
			error instanceof Error ? error.message : String(error ?? "erro desconhecido");
		dialog.showErrorBox(
			"Erro ao iniciar",
			`Não foi possível iniciar o aplicativo.\n\n${message}`,
		);
		app.quit();
		return;
	}

	// Auto-update: check 3s após janela criada (não bloqueia startup)
	initUpdater(() => mainWindow);
	setTimeout(() => {
		if (mainWindow && !mainWindow.isDestroyed()) {
			mainWindow.webContents.send("updater:check-start");
		}
	}, 3000);
	// Bíblia offline: confere bundles novos na API (1x/dia, em segundo plano)
	setTimeout(() => {
		getBibleUpdater()
			.check()
			.catch((error) => console.warn("[bible-updater] falha", error));
	}, 20_000);
	app.on("activate", () => {
		if (!isQuitting && BrowserWindow.getAllWindows().length === 0) {
			createWindow(locale);
		}
	});
});

function focusMainWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
}

app.on("second-instance", () => {
  focusMainWindow();
});

// Stop receivers before Electron starts closing the player windows.
app.on("before-quit", () => {
  isQuitting = true;
  try {
    getPalcoManager()?.stopAllMedia();
  } catch (error) {
    console.warn('[shutdown] failed to stop receivers', error);
  }
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  onlineVideo?.dispose();
  void onlineVideo?.manager.cancelAll().catch(() => {});
  // Libera o lock global ANTES de encerrar: evita lock órfão na próxima sessão.
  globalInstanceLock?.release();
});

app.on("window-all-closed", () => {
	// Fechar a splash pode disparar este evento durante o handoff para a
	// main window. Não mata o processo se a principal ainda existe/carrega.
	if (mainWindow && !mainWindow.isDestroyed()) return;
	if (!isQuitting) app.quit();
});

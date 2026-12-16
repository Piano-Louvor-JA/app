import path from 'node:path'
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { readdir, stat, unlink, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { closeBaseProjectionWindows } from '../projection-base.mjs'

import { detectClassoInstallation, probeClassoRegistry } from '../classo-detect.mjs'
import {
  analyzeLegacyMediaImport,
  createImportControl,
  importLegacyMediaItems,
  resolveLegacyMediaConfigFromSelection,
} from '../legacy-media-import.mjs'
import { importMediaArchive, isMediaArchive, peekMediaArchive } from '../media-archive.mjs'
import {
  createDownloadControl,
  downloadMediaPack,
  resolveMediaPackInfo,
  resolvePackDestPath,
} from '../media-pack-download.mjs'
import { resolveProvaiEVedeDir } from '../scheduled-media-paths.mjs'
import { clearStorageEntry, collectStorageUsage } from '../storage-usage.mjs'
import { collectCacheUsage, runCacheCleanup } from '../cache-cleanup.mjs'
import { sharedFundosLoudness } from '../fundos-loudness.mjs'
import {
  getWindowsMediaFolderStatus,
  migrateWindowsMediaFolder,
} from '../media-folder-migrate.mjs'

import {
  checkMediaFile,
  checkMediaFiles,
  clearWorkspaceData,
  deleteMediaFile,
  downloadCatalogDatabase,
  downloadMediaFile,
  extractCatalogDatabase,
  readWorkspaceRecord,
  writeWorkspaceRecord,
} from '../workspace.mjs'
import { ensureWorkspaceDirectories, getWorkspacePaths } from '../paths.mjs'
import { getBibleStore } from '../bible-store.mjs'
import { getBibleUpdater } from '../bible-updater.mjs'
import { pianoNetFetch } from '../piano-fetch.mjs'
import {
  cancelFundoMusicalDownload,
  downloadFundoMusical,
  pausedFundoMusicalBytes,
} from '../fundos-musicais-download.mjs'
import {
  deleteFundoVideo,
  importFundoVideo,
  listVideosInDir,
  validateSystemVideoPath,
  FUNDOS_VIDEO_IMPORTABLE,
} from '../fundos-video.mjs'
import { API_BASE_URL, WORKSPACE_DIRS } from '../constants.mjs'
import {
  ensureSorteioDefaultAudio,
  importSorteioCustomAudio,
  deleteSorteioCustomAudio,
} from '../sorteio-audio.mjs'
import {
  ESCOLA_SABATINA_VIDEO_EXTENSIONS,
  clearEscolaSabatinaVideo,
  importEscolaSabatinaVideo,
} from '../escola-sabatina-video.mjs'
import {
  AVISOS_EXTENSIONS,
  copyAvisoFolder,
  importAvisoFiles,
  removeAvisoFiles,
  removeAvisoFolder,
  resolveAvisoPaths,
} from '../avisos-files.mjs'
import { writeWindowsMediaRootOverride } from '../windows-media-root.mjs'
import {
  buildBackupFileName,
  buildLocalStorageRestoreScript,
  buildLocalStorageSnapshotScript,
  createAppBackupArchive,
  readRestoredBrowserStorage,
  restoreAppBackupArchive,
  youtubeVideosUsage,
} from '../app-backup.mjs'
import { registerDisplayIpc } from './displays.mjs'
import { registerDialogIpc, registerReadBinaryFileIpc } from './dialog.mjs'
import { probeMediaDurationMsMain } from './media-probe.mjs'
import { replaceWithPlayableCopy, sharedVideoCompat } from '../video-compat.mjs'
import { getSharedOnlineVideoService } from '../online-video/ipc.mjs'
import { videoFileBase } from '../online-video/file-name.mjs'
import {
  detectInstalledPresentationEngines,
  EXTERNAL_PRESENTATION_ENGINES,
  openPresentationExternal,
  setCustomPresentationApp,
} from './presentation-external.mjs'
import {
  getExternalPlayerPreference,
  setExternalPlayerPreference,
  getCustomExternalPlayers,
  removeCustomExternalPlayer,
  playInExternalPlayer,
  detectInstalledPlayers,
} from '../external-player.mjs'
import {
  hasPresentationOffice,
} from './presentation-convert.mjs'
import {
  broadcastPlaybackSync,
  closeAllProjectionWindows,
  closeWebProjectionWindows,
  focusWebProjectionSource,
  setClickerFocusHold,
  getSourceMediaIdFor,
  getImageSlideState,
  getTextScale,
  setTextScale,
  setImageView,
  reportImageViewFromSource,
  captureImageFrame,
  openPlayerIndependent,
  closePlayerIndependent,
  getPlayerIndependentState,
  getIndependentEnabledDisplays,
  getPdfPageState,
  getPptSlideState,
  getSourceNavigationState,
  getSourcePlaybackState,
  captureSourceFrameBase64,
  captureSourcePreviewJpeg,
  captureGalleryPreviewsJpeg,
  getVideoTargetMonitorIds,
  openWebProjectionWindows,
  registerProjectionCapturePermissions,
  remoteGoBackSource,
  remoteNavigateSource,
  remoteScrollSource,
  remoteGoForwardSource,
  remoteImageNext,
  remoteImagePrev,
  remotePdfNext,
  remotePdfPrev,
  remotePptNext,
  remotePptPrev,
  remotePauseSource,
  remotePlaySource,
  remoteReloadSource,
  remoteSeekSource,
  remoteSetVolumeSource,
  setAudioOutputMode,
  remoteSetCaptionsHiddenSource,
  getVideoControlSnapshot,
  runVideoControlCommand,
  remoteToggleMuteSource,
  setSiteControlPanelOpen,
  setSiteTargetMonitorIds,
  getSiteTargetMonitorIds,
  setVideoTargetMonitorIds,
  toggleSiteProjectionScreens,
  toggleVideoProjectionScreens,
  getSourceMediaInfo,
  isExternalProjectionAlive, } from './web-projection.mjs'
import { collectAliveProjectionWindows, isProjectionPopupWindow } from '../projection-hotkey.mjs'

const FUNDOS_IMPORT_EXTENSIONS = new Set(['.mp3', '.mp4', '.m4a', '.aac', '.wav', '.ogg', '.flac', '.webm', '.mkv', '.mov'])
const FFMPEG_CANDIDATES = ['/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/opt/homebrew/bin/ffmpeg']

function sanitizeFundosName(name) {
  const clean = String(name || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
  return clean || `fundo-${Date.now()}`
}

function resolveFundosMusicaisDirs() {
  const paths = getWorkspacePaths()
  return {
    // Defaults no mesmo path da VPS: Media/modulos/fundos-musicais/
    sistema: paths.fundosMusicais,
    usuario: paths.fundosMusicaisUsuario,
    // Vídeos de fundo padrão (VPS: modulos/fundos-musicais/sistemas/).
    videosSistema: paths.fundosMusicaisSistemas,
  }
}

async function listMp3InDir(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    if (!entry.isFile()) continue
    if (!entry.name.toLowerCase().endsWith('.mp3')) continue
    const full = path.join(dir, entry.name)
    const info = await stat(full)
    files.push({ fileName: entry.name, bytes: info.size, modifiedAt: info.mtimeMs })
  }
  files.sort((a, b) => a.fileName.localeCompare(b.fileName, 'pt-BR'))
  return files
}

function ffmpegPathOrNull() {
  return FFMPEG_CANDIDATES.find((candidate) => existsSync(candidate)) ?? null
}

function extractYoutubeVideoId(rawUrl) {
  try {
    const url = new URL(String(rawUrl || '').trim())
    const host = url.hostname.replace(/^www\./i, '').toLowerCase()
    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0] || ''
      return /^[\w-]{11}$/.test(id) ? id : null
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const v = url.searchParams.get('v')
      if (v && /^[\w-]{11}$/.test(v)) return v
      const parts = url.pathname.split('/').filter(Boolean)
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && /^[\w-]{11}$/.test(parts[1] || '')) {
        return parts[1]
      }
    }
  } catch {
    // URL inválida
  }
  return null
}

function delayMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Espera o mesmo pipeline do módulo YouTube (prefetch → ready/error). */
async function waitOnlineVideoReady(service, id, timeoutMs = 15 * 60 * 1000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const st = service.manager.status(id)
    if (st.state === 'ready' && service.cache.has(id)) return { ok: true, status: st }
    if (st.state === 'error') {
      return { ok: false, reason: 'download_failed', details: st.message || st.code || 'erro' }
    }
    await delayMs(400)
  }
  return { ok: false, reason: 'download_failed', details: 'tempo esgotado' }
}

async function convertVideoToFundosMp3(service, videoId, usuarioDir) {
  const ffmpeg = service.tools.paths().ffmpeg || ffmpegPathOrNull()
  if (!ffmpeg) return { ok: false, reason: 'ffmpeg_missing' }
  const mp4 = service.cache.videoPath(videoId)
  if (!existsSync(mp4)) return { ok: false, reason: 'download_failed', details: 'video-ausente' }
  const entry = service.cache.get(videoId)
  const base = sanitizeFundosName(videoFileBase(entry?.title || videoId, videoId).replace(/\s+/g, '-'))
  let fileName = `${base}.mp3`
  let dest = path.join(usuarioDir, fileName)
  let i = 2
  while (existsSync(dest)) {
    fileName = `${base}-${i}.mp3`
    dest = path.join(usuarioDir, fileName)
    i += 1
  }
  const result = await runSpawn(ffmpeg, ['-y', '-i', mp4, '-vn', '-codec:a', 'libmp3lame', '-q:a', '2', dest])
  if (result.code !== 0 || !existsSync(dest)) {
    if (existsSync(dest)) await unlink(dest).catch(() => {})
    return {
      ok: false,
      reason: 'convert_failed',
      details: result.stderr.trim().split('\n').filter(Boolean).at(-1) || 'ffmpeg-error',
    }
  }
  return { ok: true, fileName, title: entry?.title || null }
}

function runSpawn(bin, args) {
  return new Promise((resolve) => {
    const proc = spawn(bin, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    proc.stdout.on('data', (chunk) => { stdout += String(chunk) })
    proc.stderr.on('data', (chunk) => { stderr += String(chunk) })
    proc.on('error', (error) => resolve({ code: -1, stdout: '', stderr: error?.message ?? String(error) }))
    proc.on('close', (code) => resolve({ code: Number(code ?? 0), stdout, stderr }))
  })
}

async function importFundosAudio(sourceFile, targetDir) {
  const ext = path.extname(sourceFile).toLowerCase()
  if (!FUNDOS_IMPORT_EXTENSIONS.has(ext)) return { ok: false, reason: 'unsupported' }
  const base = sanitizeFundosName(path.basename(sourceFile, path.extname(sourceFile)))
  let fileName = `${base}.mp3`
  let dest = path.join(targetDir, fileName)
  let i = 2
  while (existsSync(dest)) {
    fileName = `${base}-${i}.mp3`
    dest = path.join(targetDir, fileName)
    i += 1
  }
  if (ext === '.mp3') {
    copyFileSync(sourceFile, dest)
    return { ok: true, fileName }
  }
  const ffmpeg = ffmpegPathOrNull()
  if (!ffmpeg) return { ok: false, reason: 'ffmpeg_missing' }
  const result = await runSpawn(ffmpeg, ['-y', '-i', sourceFile, '-vn', '-codec:a', 'libmp3lame', '-q:a', '2', dest])
  if (result.code !== 0 || !existsSync(dest)) {
    if (existsSync(dest)) await unlink(dest).catch(() => {})
    return { ok: false, reason: 'convert_failed', details: result.stderr.trim().split('\n').at(-1) || 'ffmpeg-error' }
  }
  return { ok: true, fileName }
}

export function registerWorkspaceIpc() {
  registerDisplayIpc()
  registerDialogIpc()
  registerReadBinaryFileIpc()
  registerProjectionCapturePermissions()

  // Wakeup do receiver (spec multi-telas): abre o app Palco em devices
  // com dev mode (simulador/TV) via ares-launch. Best-effort: falha
  // silenciosa — sem device, o receiver browser/simulador manual segue.
  const wakeDebounce = { last: 0 }
  ipcMain.handle('palco:wake', async () => {
    const now = Date.now()
    if (now - wakeDebounce.last < 30_000) return { ok: false, skipped: 'debounce' }
    wakeDebounce.last = now
    const { execFile } = await import('node:child_process')
    const { promisify } = await import('node:util')
    const exec = promisify(execFile)
    const npmBin = `${process.env.HOME}/.npm-global/bin`
    const results = []
    for (const dev of ['emulator', 'tv']) {
      try {
        await exec(`${npmBin}/ares-launch`, ['-d', dev, 'com.piano.louvorja.palco'], { timeout: 8000 })
        results.push(`${dev}:ok`)
      } catch {
        results.push(`${dev}:skip`)
      }
    }
    return { ok: results.some((r) => r.endsWith(':ok')), results }
  })

  ipcMain.handle('projection:open-url', async (_event, payload) => {
    try {
      return await openWebProjectionWindows(payload ?? {})
    } catch (error) {
      console.error('[ipc] projection:open-url', error)
      return false
    }
  })

  ipcMain.handle('presentation:detect-office', () => {
    try {
      return hasPresentationOffice()
    } catch (error) {
      console.error('[ipc] presentation:detect-office', error)
      return false
    }
  })

  ipcMain.handle('presentation:detect-engines', () => detectInstalledPresentationEngines())

  // Engine de apresentações: 'auto' (padrão Piano) até o usuário escolher outro.
  ipcMain.handle('presentation:get-engine', () => {
    try {
      const rec = readWorkspaceRecord('ppt-engine')
      const engine = rec?.engine
      if (engine === 'auto' || EXTERNAL_PRESENTATION_ENGINES.includes(engine)) {
        return engine
      }
      return 'auto'
    } catch {
      return 'auto'
    }
  })
  ipcMain.handle('presentation:set-engine', (_event, engine) => {
    if (engine !== 'auto' && !EXTERNAL_PRESENTATION_ENGINES.includes(engine)) {
      return false
    }
    return writeWorkspaceRecord('ppt-engine', { engine })
  })

  // Abre a apresentação no aplicativo externo (PowerPoint/Impress) em
  // modo slideshow — escolha explícita do usuário no item da liturgia.
  ipcMain.handle('presentation:open-external', async (_event, filePath, engine, options) => {
    try {
      const monitorIds = Array.isArray(options?.monitorIds)
        ? options.monitorIds.filter((id) => typeof id === 'number' && Number.isFinite(id))
        : []
      return await openPresentationExternal(String(filePath ?? ''), engine, { monitorIds })
    } catch (error) {
      console.error('[ipc] presentation:open-external', error)
      return { ok: false, error: 'unexpected' }
    }
  })

  // App externo custom de apresentação (Keynote, OnlyOffice, WPS...)
  ipcMain.handle(
    'presentation:set-custom-app',
    (_event, appPath) => setCustomPresentationApp(String(appPath ?? '')),
  )

  // Player HTML avisou que o vídeo acabou → fecha projeção (autoclose).
  ipcMain.on('projection:video-ended', () => {
    try {
      closeWebProjectionWindows()
    } catch (error) {
      console.error('[ipc] projection:video-ended', error)
    }
  })

  // Zoom na imagem pelo mouse no popup do operador → replica nas telas.
  ipcMain.on('projection:image-view-changed', (event, view) => {
    try {
      reportImageViewFromSource(event.sender, view)
    } catch (error) {
      console.error('[ipc] projection:image-view-changed', error)
    }
  })

  // Quadro da imagem atual para as TVs/navegador (inteiro ou recortado).
  ipcMain.handle('projection:capture-image-frame', async (_event, options) => {
    try {
      return await captureImageFrame({ crop: options?.crop === true })
    } catch (error) {
      console.error('[ipc] projection:capture-image-frame', error)
      return null
    }
  })

  // Zoom na imagem pelos botões da barra.
  ipcMain.handle('projection:set-image-view', async (_event, view) => {
    try {
      return await setImageView(view)
    } catch (error) {
      console.error('[ipc] projection:set-image-view', error)
      return null
    }
  })

  ipcMain.handle('projection:close-url', () => {
    try {
      closeAllProjectionWindows()
      return true
    } catch (error) {
      console.error('[ipc] projection:close-url', error)
      return false
    }
  })

  ipcMain.handle('projection:close-base', () => {
    try {
      closeBaseProjectionWindows()
      return true
    } catch (error) {
      console.error('[ipc] projection:close-base', error)
      return false
    }
  })

  ipcMain.handle('projection:focus-source', () => {
    try {
      return focusWebProjectionSource()
    } catch (error) {
      console.error('[ipc] projection:focus-source', error)
      return false
    }
  })

  /** Fecha só overlays transparentes (avisos), inclusive órfãos pós-HMR. */
  ipcMain.handle('projection:close-transparent', () => {
    try {
      for (const win of collectAliveProjectionWindows()) {
        if (win.isDestroyed()) continue
        let url = ''
        try {
          url = win.webContents.getURL()
        } catch {
          continue
        }
        const transparent =
          /[?&]transparent=1(?:&|$)/.test(url) ||
          /[?&]module=announcements-overlay(?:&|$)/.test(url)
        if (!transparent) continue
        try {
          win.close()
        } catch {
          /* ignore */
        }
      }
      return true
    } catch (error) {
      console.error('[ipc] projection:close-transparent', error)
      return false
    }
  })

  ipcMain.handle('projection:set-clicker-focus-hold', (_event, hold) => {
    try {
      setClickerFocusHold(hold === true)
      return true
    } catch (error) {
      console.error('[ipc] projection:set-clicker-focus-hold', error)
      return false
    }
  })

  ipcMain.handle('projection:external-alive', () => {
    try {
      // Fonte única: popups (hinos/slides) + web-projection (vídeo/pdf/site)
      const hasPopup = collectAliveProjectionWindows().some((win) => isProjectionPopupWindow(win.webContents.getURL()))
      return Boolean(hasPopup || isExternalProjectionAlive())
    } catch {
      return false
    }
  })

  /** Módulos das popups vivas no main (sobrevive a reload do renderer). */
  ipcMain.handle('projection:list-popup-modules', () => {
    try {
      const modules = new Set()
      for (const win of collectAliveProjectionWindows()) {
        if (win.isDestroyed()) continue
        let url = ''
        try {
          url = win.webContents.getURL()
        } catch {
          continue
        }
        if (!isProjectionPopupWindow(url) || /[?&]warm=1(?:&|$)/.test(url)) continue
        const fromQuery = /[?&#]module=([^&]+)/.exec(url)
        if (fromQuery?.[1]) modules.add(decodeURIComponent(fromQuery[1]))
      }
      return [...modules]
    } catch {
      return []
    }
  })

  // SÓ mídia externa (vídeo/pdf/ppt do web-projection). Popups de
  // hinos/bíblia NÃO contam: a palco-bridge usa este handler — consultar o
  // antigo com popup do hino aberto congelava a TV no 1º slide (13/10).
  ipcMain.handle('projection:external-media-alive', () => {
    try {
      return Boolean(isExternalProjectionAlive())
    } catch {
      return false
    }
  })

  ipcMain.handle('projection:get-source-media-id', (event) => {
    try {
      return getSourceMediaIdFor(event.sender)
    } catch (error) {
      console.error('[ipc] projection:get-source-media-id', error)
      return null
    }
  })

  ipcMain.on('projection:playback-sync', (_event, payload) => {
    try {
      broadcastPlaybackSync(payload)
    } catch (error) {
      console.error('[ipc] projection:playback-sync', error)
    }
  })

  ipcMain.handle('projection:remote-play', async () => {
    try {
      return await remotePlaySource()
    } catch (error) {
      console.error('[ipc] projection:remote-play', error)
      return false
    }
  })

  ipcMain.handle('projection:remote-pause', async () => {
    try {
      return await remotePauseSource()
    } catch (error) {
      console.error('[ipc] projection:remote-pause', error)
      return false
    }
  })

  ipcMain.handle('projection:remote-seek', async (_event, seconds) => {
    try {
      return await remoteSeekSource(seconds)
    } catch (error) {
      console.error('[ipc] projection:remote-seek', error)
      return false
    }
  })

  ipcMain.handle('projection:remote-set-captions-hidden', async (_event, hidden) => {
    return remoteSetCaptionsHiddenSource(hidden === true)
  })

  ipcMain.handle('projection:remote-toggle-mute', async () => {
    try {
      return await remoteToggleMuteSource()
    } catch (error) {
      console.error('[ipc] projection:remote-toggle-mute', error)
      return null
    }
  })

  ipcMain.handle('projection:set-audio-output', (_event, mode) => setAudioOutputMode(mode))

  ipcMain.handle('projection:get-video-control-snapshot', () => getVideoControlSnapshot())

  ipcMain.handle('projection:run-video-control-command', (_event, command) =>
    runVideoControlCommand(command),
  )

  ipcMain.handle('projection:remote-set-volume', async (_event, volume) => {
    try {
      return await remoteSetVolumeSource(volume)
    } catch (error) {
      console.error('[ipc] projection:remote-set-volume', error)
      return null
    }
  })

  ipcMain.handle('projection:get-source-media-info', () => {
    try {
      return getSourceMediaInfo()
    } catch (error) {
      console.error('[ipc] projection:get-source-media-info', error)
      return { filePath: '', title: '' }
    }
  })

  ipcMain.handle('projection:get-playback-state', async () => {
    try {
      return await getSourcePlaybackState()
    } catch (error) {
      console.error('[ipc] projection:get-playback-state', error)
      return null
    }
  })

  ipcMain.handle('projection:get-navigation-state', async () => {
    try {
      return await getSourceNavigationState()
    } catch (error) {
      console.error('[ipc] projection:get-navigation-state', error)
      return null
    }
  })

  ipcMain.handle('projection:remote-scroll', (_event, ratio) => {
    try {
      return remoteScrollSource(ratio)
    } catch (error) {
      console.error('[ipc] projection:remote-scroll', error)
      return false
    }
  })

  ipcMain.handle('projection:remote-navigate', (_event, url) => {
    try {
      return remoteNavigateSource(url)
    } catch (error) {
      console.error('[ipc] projection:remote-navigate', error)
      return false
    }
  })

  ipcMain.handle('projection:remote-go-back', () => {
    try {
      return remoteGoBackSource()
    } catch (error) {
      console.error('[ipc] projection:remote-go-back', error)
      return false
    }
  })

  ipcMain.handle('projection:remote-go-forward', () => {
    try {
      return remoteGoForwardSource()
    } catch (error) {
      console.error('[ipc] projection:remote-go-forward', error)
      return false
    }
  })

  ipcMain.handle('projection:remote-reload', () => {
    try {
      return remoteReloadSource()
    } catch (error) {
      console.error('[ipc] projection:remote-reload', error)
      return false
    }
  })

  ipcMain.handle('projection:toggle-site-screens', () => {
    try {
      return toggleSiteProjectionScreens()
    } catch (error) {
      console.error('[ipc] projection:toggle-site-screens', error)
      return false
    }
  })

  ipcMain.handle('projection:toggle-video-screens', () => {
    try {
      return toggleVideoProjectionScreens()
    } catch (error) {
      console.error('[ipc] projection:toggle-video-screens', error)
      return false
    }
  })

  ipcMain.handle('projection:remote-image-next', async () => {
    try {
      return await remoteImageNext()
    } catch (error) {
      console.error('[ipc] projection:remote-image-next', error)
      return null
    }
  })

  ipcMain.handle('projection:remote-image-prev', async () => {
    try {
      return await remoteImagePrev()
    } catch (error) {
      console.error('[ipc] projection:remote-image-prev', error)
      return null
    }
  })

  ipcMain.handle('projection:independent-open', (_event, displayIds, mode) => {
    try {
      return openPlayerIndependent(displayIds, mode)
    } catch (error) {
      console.error('[ipc] projection:independent-open', error)
      return false
    }
  })

  ipcMain.handle('projection:independent-close', () => {
    try {
      return closePlayerIndependent()
    } catch (error) {
      console.error('[ipc] projection:independent-close', error)
      return false
    }
  })

  ipcMain.handle('projection:independent-enabled-displays', () => {
    try {
      return getIndependentEnabledDisplays()
    } catch (error) {
      console.error('[ipc] projection:independent-enabled-displays', error)
      return []
    }
  })

  ipcMain.handle('projection:independent-state', () => {
    try {
      return getPlayerIndependentState()
    } catch (error) {
      console.error('[ipc] projection:independent-state', error)
      return null
    }
  })

  ipcMain.handle('projection:get-text-scale', () => {
    try {
      return getTextScale()
    } catch (error) {
      console.error('[ipc] projection:get-text-scale', error)
      return null
    }
  })

  ipcMain.handle('projection:set-text-scale', async (_event, scale) => {
    try {
      return await setTextScale(scale)
    } catch (error) {
      console.error('[ipc] projection:set-text-scale', error)
      return null
    }
  })

  ipcMain.handle('projection:get-image-slide-state', async () => {
    try {
      return await getImageSlideState()
    } catch (error) {
      console.error('[ipc] projection:get-image-slide-state', error)
      return null
    }
  })

  ipcMain.handle('projection:remote-pdf-next', async () => {
    try {
      return await remotePdfNext()
    } catch (error) {
      console.error('[ipc] projection:remote-pdf-next', error)
      return null
    }
  })

  ipcMain.handle('projection:remote-pdf-prev', async () => {
    try {
      return await remotePdfPrev()
    } catch (error) {
      console.error('[ipc] projection:remote-pdf-prev', error)
      return null
    }
  })

  ipcMain.handle('projection:get-pdf-page-state', async () => {
    try {
      return await getPdfPageState()
    } catch (error) {
      console.error('[ipc] projection:get-pdf-page-state', error)
      return null
    }
  })

  ipcMain.handle('projection:remote-ppt-next', async () => {
    try {
      return await remotePptNext()
    } catch (error) {
      console.error('[ipc] projection:remote-ppt-next', error)
      return null
    }
  })

  ipcMain.handle('projection:remote-ppt-prev', async () => {
    try {
      return await remotePptPrev()
    } catch (error) {
      console.error('[ipc] projection:remote-ppt-prev', error)
      return null
    }
  })

  ipcMain.handle('projection:capture-gallery-previews', async () => {
    try {
      return await captureGalleryPreviewsJpeg()
    } catch (error) {
      console.error('[ipc] projection:capture-gallery-previews', error)
      return null
    }
  })

  ipcMain.handle('projection:capture-slide-preview', async () => {
    try {
      return await captureSourcePreviewJpeg()
    } catch (error) {
      console.error('[ipc] projection:capture-slide-preview', error)
      return null
    }
  })

  ipcMain.handle('projection:capture-source-frame', async (_event, options) => {
    try {
      return await captureSourceFrameBase64({ full: options?.full === true })
    } catch (error) {
      console.error('[ipc] projection:capture-source-frame', error)
      return null
    }
  })

  ipcMain.handle('projection:get-ppt-slide-state', async () => {
    try {
      return await getPptSlideState()
    } catch (error) {
      console.error('[ipc] projection:get-ppt-slide-state', error)
      return null
    }
  })

  ipcMain.handle('projection:get-site-target-monitors', () => {
    try {
      return getSiteTargetMonitorIds()
    } catch (error) {
      console.error('[ipc] projection:get-site-target-monitors', error)
      return []
    }
  })

  ipcMain.handle('projection:set-site-target-monitors', (_event, ids) => {
    try {
      return setSiteTargetMonitorIds(ids)
    } catch (error) {
      console.error('[ipc] projection:set-site-target-monitors', error)
      return false
    }
  })

  ipcMain.handle('projection:get-video-target-monitors', () => {
    try {
      return getVideoTargetMonitorIds()
    } catch (error) {
      console.error('[ipc] projection:get-video-target-monitors', error)
      return []
    }
  })

  ipcMain.handle('projection:set-video-target-monitors', (_event, ids) => {
    try {
      return setVideoTargetMonitorIds(ids)
    } catch (error) {
      console.error('[ipc] projection:set-video-target-monitors', error)
      return false
    }
  })

  ipcMain.handle('projection:set-site-control-panel-open', (_event, open, height) => {
    try {
      return setSiteControlPanelOpen(open, height)
    } catch (error) {
      console.error('[ipc] projection:set-site-control-panel-open', error)
      return false
    }
  })

  ipcMain.handle('workspace:get-record', (_event, filename) => {
    try {
      return readWorkspaceRecord(filename)
    } catch {
      return null
    }
  })

  ipcMain.handle('workspace:save-record', (_event, filename, data) => {
    try {
      return writeWorkspaceRecord(filename, data)
    } catch {
      return false
    }
  })

  ipcMain.handle('bible:get-chapter', async (_event, versionId, bookId, chapter) => {
    try {
      return await getBibleStore().getChapter(
        Number(versionId),
        Number(bookId),
        Number(chapter),
      )
    } catch (error) {
      console.error('[ipc] bible:get-chapter', error)
      return null
    }
  })

  ipcMain.handle('bible:list-versions', async () => {
    try {
      return await getBibleStore().listVersions()
    } catch (error) {
      console.error('[ipc] bible:list-versions', error)
      return []
    }
  })

  ipcMain.handle('bible:check-updates', async () => {
    try {
      return await getBibleUpdater().check()
    } catch (error) {
      console.error('[ipc] bible:check-updates', error)
      return { status: 'error', updated: [], failed: [] }
    }
  })

  ipcMain.handle('workspace:clear', (_event, options) => {
    try {
      return clearWorkspaceData(options ?? {})
    } catch (error) {
      console.error('[ipc] workspace:clear', error)
      return false
    }
  })

  ipcMain.handle('storage:usage', () => {
    try {
      return collectStorageUsage()
    } catch (error) {
      console.error('[ipc] storage:usage', error)
      return []
    }
  })

  ipcMain.handle('storage:clear', async (_event, payload) => {
    try {
      const id = typeof payload === 'string' ? payload : payload?.id
      return await clearStorageEntry(String(id || ''))
    } catch (error) {
      console.error('[ipc] storage:clear', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('cache-cleanup:usage', () => {
    try {
      return collectCacheUsage(getWorkspacePaths().root)
    } catch (error) {
      console.error('[ipc] cache-cleanup:usage', error)
      return null
    }
  })

  ipcMain.handle('fundos-loudness:measure', async (_event, relativePath) => {
    const loudness = sharedFundosLoudness()
    if (!loudness) return { ok: false, reason: 'unavailable' }
    try {
      return await loudness.measure(String(relativePath ?? ''))
    } catch (error) {
      console.error('[ipc] fundos-loudness:measure', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('cache-cleanup:run', async (_event, payload) => {
    try {
      const ids = Array.isArray(payload?.ids) ? payload.ids.map(String) : undefined
      return await runCacheCleanup(getWorkspacePaths().root, { ids })
    } catch (error) {
      console.error('[ipc] cache-cleanup:run', error)
      return { ok: false, freedBytes: 0, scheduledBytes: 0, cleared: [] }
    }
  })

  // Fetch de página remota pelo MAIN process (sem CORS do renderer).
  // Retorna texto ou null em falha.
  ipcMain.handle('workspace:fetch-text', async (_event, url) => {
    try {
      const response = await pianoNetFetch(String(url))
      if (!response.ok) return null
      return await response.text()
    } catch (error) {
      console.error('[ipc] workspace:fetch-text', error)
      return null
    }
  })

  // Download de arquivo remoto pra Media/modulos/itens-agendados/provai-e-vede/ (offline-first).
  // Retorna o caminho local absoluto ou null em falha.
  // Gravação exclusiva (`wx`): não sobrescreve arquivo existente e evita
  // corrida de criação (CWE-377 / CodeQL js/insecure-temporary-file).
  ipcMain.handle('workspace:download-to-media', async (_event, url, fileName) => {
    try {
      const { media } = getWorkspacePaths()
      const targetDir = resolveProvaiEVedeDir(media)
      if (!existsSync(targetDir)) mkdirSync(targetDir, { recursive: true, mode: 0o700 })
      const safeName = path
        .basename(String(fileName || 'download.bin'))
        .replace(/[\\/:*?"<>|]/g, '_')
      if (!safeName || safeName === '.' || safeName === '..') return null
      const destPath = path.join(targetDir, safeName)
      if (!destPath.startsWith(targetDir + path.sep)) return null
      const response = await pianoNetFetch(String(url))
      if (!response.ok) return null
      const buffer = Buffer.from(await response.arrayBuffer())
      // Só `wx`: criação atômica. Se o arquivo já existe, reutiliza o caminho
      // (offline-first) sem checar existsSync antes (evita TOCTOU / CWE-367).
      try {
        await writeFile(destPath, buffer, { flag: 'wx', mode: 0o600 })
      } catch (error) {
        if (error && typeof error === 'object' && 'code' in error && error.code === 'EEXIST') {
          return destPath
        }
        throw error
      }
      return destPath
    } catch (error) {
      console.error('[ipc] workspace:download-to-media', error)
      return null
    }
  })

  ipcMain.handle('fundos-musicais:list', async () => {
    try {
      const { sistema, usuario } = resolveFundosMusicaisDirs()
      if (!existsSync(sistema)) mkdirSync(sistema, { recursive: true, mode: 0o700 })
      if (!existsSync(usuario)) mkdirSync(usuario, { recursive: true, mode: 0o700 })
      const [systemFiles, userFiles] = await Promise.all([listMp3InDir(sistema), listMp3InDir(usuario)])
      return { ok: true, systemFiles, userFiles }
    } catch (error) {
      console.error('[ipc] fundos-musicais:list', error)
      return { ok: false, systemFiles: [], userFiles: [] }
    }
  })

  ipcMain.handle('fundos-musicais:download-system', async (event, relativePath, fileName) => {
    try {
      const { sistema } = resolveFundosMusicaisDirs()
      if (!existsSync(sistema)) mkdirSync(sistema, { recursive: true, mode: 0o700 })
      const safeRelative = String(relativePath || '').replace(/^\/+/, '')
      const safeFile = path.basename(String(fileName || '')).replace(/[\\/:*?"<>|]/g, '_')
      // Local e VPS: modulos/fundos-musicais/<arquivo>.mp3 (sem subpasta).
      const remotePrefix = `${WORKSPACE_DIRS.modulos}/${WORKSPACE_DIRS.fundosMusicais}/`
      if (!safeRelative.startsWith(remotePrefix)) return { ok: false, reason: 'invalid_path' }
      if (safeRelative.slice(remotePrefix.length) !== safeFile) return { ok: false, reason: 'invalid_path' }
      if (!safeFile.toLowerCase().endsWith('.mp3')) return { ok: false, reason: 'invalid_file' }
      const url = `${API_BASE_URL.replace(/\/+$/, '')}/file/${safeRelative}`
      return await downloadFundoMusical({
        dir: sistema,
        fileName: safeFile,
        url,
        fetchImpl: pianoNetFetch,
        onProgress: (progress) => {
          const sender = event?.sender
          if (sender && !sender.isDestroyed?.()) sender.send('fundos-musicais:download-progress', progress)
        },
      })
    } catch (error) {
      console.error('[ipc] fundos-musicais:download-system', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('fundos-musicais:cancel-download', async (_event, fileName, mode) => {
    try {
      const safeFile = path.basename(String(fileName || ''))
      if (!safeFile.toLowerCase().endsWith('.mp3')) return { ok: false, reason: 'invalid_file' }
      const { sistema } = resolveFundosMusicaisDirs()
      return await cancelFundoMusicalDownload(sistema, safeFile, mode === 'pause' ? 'pause' : 'stop')
    } catch (error) {
      console.error('[ipc] fundos-musicais:cancel-download', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('fundos-musicais:paused-bytes', async (_event, fileName) => {
    try {
      const safeFile = path.basename(String(fileName || ''))
      if (!safeFile.toLowerCase().endsWith('.mp3')) return 0
      const { sistema } = resolveFundosMusicaisDirs()
      return await pausedFundoMusicalBytes(sistema, safeFile)
    } catch {
      return 0
    }
  })

  ipcMain.handle('fundos-musicais:import-user-file', async (event) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender)
      const result = await dialog.showOpenDialog(win ?? undefined, {
        title: 'Escolher mídia para fundo musical',
        filters: [{ name: 'Mídia', extensions: ['mp3', 'mp4', 'm4a', 'aac', 'wav', 'ogg', 'flac', 'webm', 'mkv', 'mov'] }],
        properties: ['openFile'],
      })
      if (result.canceled || !result.filePaths?.[0]) return { ok: false, reason: 'cancelled' }
      const { usuario } = resolveFundosMusicaisDirs()
      if (!existsSync(usuario)) mkdirSync(usuario, { recursive: true, mode: 0o700 })
      return await importFundosAudio(result.filePaths[0], usuario)
    } catch (error) {
      console.error('[ipc] fundos-musicais:import-user-file', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('fundos-musicais:import-user-youtube', async (_event, youtubeUrl) => {
    try {
      const videoId = extractYoutubeVideoId(String(youtubeUrl || '').trim())
      if (!videoId) return { ok: false, reason: 'invalid_url' }

      // Mesmo pipeline do módulo YouTube: OnlineVideoService.download → cache mp4 → extrai mp3.
      const service = getSharedOnlineVideoService()
      if (!service || service.hidden || !service.tools?.available) {
        return { ok: false, reason: 'ytdlp_missing', details: 'serviço-youtube-indisponivel' }
      }

      const { usuario } = resolveFundosMusicaisDirs()
      if (!existsSync(usuario)) mkdirSync(usuario, { recursive: true, mode: 0o700 })

      const started = await service.download([videoId])
      if (!started) return { ok: false, reason: 'ytdlp_missing', details: 'falha-ao-iniciar-download' }

      const wait = await waitOnlineVideoReady(service, videoId)
      if (!wait.ok) return wait

      return await convertVideoToFundosMp3(service, videoId, usuario)
    } catch (error) {
      console.error('[ipc] fundos-musicais:import-user-youtube', error)
      return { ok: false, reason: 'error', details: error?.message || String(error) }
    }
  })

  async function deleteFundosLocalMp3(dir, fileName) {
    const raw = String(fileName || '').trim()
    const safeName = path.basename(raw)
    if (!safeName || safeName !== raw || safeName.includes('..')) {
      return { ok: false, reason: 'invalid_file' }
    }
    if (!safeName.toLowerCase().endsWith('.mp3')) return { ok: false, reason: 'invalid_file' }
    const target = path.join(dir, safeName)
    if (!target.startsWith(dir + path.sep)) return { ok: false, reason: 'invalid_path' }
    if (!existsSync(target)) return { ok: true, missing: true }
    await unlink(target)
    return { ok: true, fileName: safeName }
  }

  // Só remove o arquivo local do usuário — nunca chama API remota.
  ipcMain.handle('fundos-musicais:delete-user', async (_event, fileName) => {
    try {
      const { usuario } = resolveFundosMusicaisDirs()
      return await deleteFundosLocalMp3(usuario, fileName)
    } catch (error) {
      console.error('[ipc] fundos-musicais:delete-user', error)
      return { ok: false, reason: 'error' }
    }
  })

  // Só remove o default baixado do disco local — nunca chama API remota.
  ipcMain.handle('fundos-musicais:delete-system', async (_event, fileName) => {
    try {
      const { sistema } = resolveFundosMusicaisDirs()
      return await deleteFundosLocalMp3(sistema, fileName)
    } catch (error) {
      console.error('[ipc] fundos-musicais:delete-system', error)
      return { ok: false, reason: 'error' }
    }
  })

  // ── Vídeos de fundo (Fundos Musicais) ────────────────────────────────
  ipcMain.handle('fundos-video:list', async () => {
    try {
      const { videosSistema, usuario } = resolveFundosMusicaisDirs()
      if (!existsSync(videosSistema)) mkdirSync(videosSistema, { recursive: true, mode: 0o700 })
      const [systemFiles, userFiles] = await Promise.all([listVideosInDir(videosSistema), listVideosInDir(usuario)])
      return { ok: true, systemFiles, userFiles }
    } catch (error) {
      console.error('[ipc] fundos-video:list', error)
      return { ok: false, systemFiles: [], userFiles: [] }
    }
  })

  ipcMain.handle('fundos-video:download-system', async (event, relativePath, fileName) => {
    try {
      const safeFile = validateSystemVideoPath(relativePath, fileName)
      if (!safeFile) return { ok: false, reason: 'invalid_path' }
      const { videosSistema } = resolveFundosMusicaisDirs()
      if (!existsSync(videosSistema)) mkdirSync(videosSistema, { recursive: true, mode: 0o700 })
      const url = `${API_BASE_URL.replace(/\/+$/, '')}/file/${String(relativePath).replace(/^\/+/, '')}`
      return await downloadFundoMusical({
        dir: videosSistema,
        fileName: safeFile,
        url,
        fetchImpl: pianoNetFetch,
        onProgress: (progress) => {
          const sender = event?.sender
          if (sender && !sender.isDestroyed?.()) sender.send('fundos-video:download-progress', progress)
        },
      })
    } catch (error) {
      console.error('[ipc] fundos-video:download-system', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('fundos-video:cancel-download', async (_event, fileName) => {
    try {
      const safeFile = validateSystemVideoPath(`modulos/fundos-musicais/sistemas/${fileName}`, fileName)
      if (!safeFile) return { ok: false, reason: 'invalid_file' }
      const { videosSistema } = resolveFundosMusicaisDirs()
      return await cancelFundoMusicalDownload(videosSistema, safeFile, 'stop')
    } catch (error) {
      console.error('[ipc] fundos-video:cancel-download', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('fundos-video:import-user-file', async (event) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender)
      const result = await dialog.showOpenDialog(win ?? undefined, {
        title: 'Escolher vídeo de fundo',
        filters: [{ name: 'Vídeo', extensions: [...FUNDOS_VIDEO_IMPORTABLE].map((ext) => ext.slice(1)) }],
        properties: ['openFile'],
      })
      if (result.canceled || !result.filePaths?.[0]) return { ok: false, reason: 'cancelled' }
      const { usuario } = resolveFundosMusicaisDirs()
      if (!existsSync(usuario)) mkdirSync(usuario, { recursive: true, mode: 0o700 })
      return await importFundoVideo(result.filePaths[0], usuario, { ffmpeg: ffmpegPathOrNull(), run: runSpawn })
    } catch (error) {
      console.error('[ipc] fundos-video:import-user-file', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('fundos-video:import-user-youtube', async (_event, youtubeUrl) => {
    try {
      const videoId = extractYoutubeVideoId(String(youtubeUrl || '').trim())
      if (!videoId) return { ok: false, reason: 'invalid_url' }
      // Mesmo pipeline do módulo YouTube: baixa para o cache e copia o mp4.
      const service = getSharedOnlineVideoService()
      if (!service || service.hidden || !service.tools?.available) {
        return { ok: false, reason: 'ytdlp_missing', details: 'serviço-youtube-indisponivel' }
      }
      const { usuario } = resolveFundosMusicaisDirs()
      if (!existsSync(usuario)) mkdirSync(usuario, { recursive: true, mode: 0o700 })
      const started = await service.download([videoId])
      if (!started) return { ok: false, reason: 'ytdlp_missing', details: 'falha-ao-iniciar-download' }
      const wait = await waitOnlineVideoReady(service, videoId)
      if (!wait.ok) return wait
      const mp4 = service.cache.videoPath(videoId)
      if (!existsSync(mp4)) return { ok: false, reason: 'download_failed', details: 'video-ausente' }
      const entry = service.cache.get(videoId)
      const title = entry?.title || null
      // Mesma importação do arquivo do computador: tira o áudio do vídeo.
      const imported = await importFundoVideo(
        mp4,
        usuario,
        { ffmpeg: ffmpegPathOrNull(), run: runSpawn },
        videoFileBase(title || videoId, videoId),
      )
      return imported.ok ? { ...imported, title } : imported
    } catch (error) {
      console.error('[ipc] fundos-video:import-user-youtube', error)
      return { ok: false, reason: 'error', details: error?.message || String(error) }
    }
  })

  ipcMain.handle('fundos-video:delete-user', async (_event, fileName) => {
    try {
      const { usuario } = resolveFundosMusicaisDirs()
      return await deleteFundoVideo(usuario, fileName)
    } catch (error) {
      console.error('[ipc] fundos-video:delete-user', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('fundos-video:delete-system', async (_event, fileName) => {
    try {
      const { videosSistema } = resolveFundosMusicaisDirs()
      return await deleteFundoVideo(videosSistema, fileName)
    } catch (error) {
      console.error('[ipc] fundos-video:delete-system', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('papel-de-parede:list', async () => {
    try {
      const {
        listPapelDeParede,
      } = await import('../papel-de-parede.mjs')
      return listPapelDeParede()
    } catch (error) {
      console.error('[ipc] papel-de-parede:list', error)
      return {
        ok: false,
        systemFiles: [],
        userFiles: [],
        composedFiles: [],
        logoFiles: [],
        galleryFiles: [],
      }
    }
  })

  ipcMain.handle('papel-de-parede:import-user', async (event) => {
    try {
      const { importUserWallpaper } = await import('../papel-de-parede.mjs')
      const win = BrowserWindow.fromWebContents(event.sender)
      return await importUserWallpaper(win)
    } catch (error) {
      console.error('[ipc] papel-de-parede:import-user', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('liturgia-logos:list', async () => {
    try {
      const { listUserLiturgiaLogos } = await import('../liturgia-logos.mjs')
      return { ok: true, files: listUserLiturgiaLogos() }
    } catch (error) {
      console.error('[ipc] liturgia-logos:list', error)
      return { ok: false, files: [] }
    }
  })

  ipcMain.handle('liturgia-logos:import', async (event) => {
    try {
      const { importUserLiturgiaLogo } = await import('../liturgia-logos.mjs')
      return await importUserLiturgiaLogo(BrowserWindow.fromWebContents(event.sender))
    } catch (error) {
      console.error('[ipc] liturgia-logos:import', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('liturgia-logos:delete', async (_event, fileName) => {
    try {
      const { deleteUserLiturgiaLogo } = await import('../liturgia-logos.mjs')
      return deleteUserLiturgiaLogo(String(fileName ?? ''))
    } catch (error) {
      console.error('[ipc] liturgia-logos:delete', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('papel-de-parede:import-logo', async (event) => {
    try {
      const { importLogoWallpaper } = await import('../papel-de-parede.mjs')
      const win = BrowserWindow.fromWebContents(event.sender)
      return await importLogoWallpaper(win)
    } catch (error) {
      console.error('[ipc] papel-de-parede:import-logo', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('papel-de-parede:delete-user', async (_event, fileName) => {
    try {
      const { deleteUserWallpaper } = await import('../papel-de-parede.mjs')
      return deleteUserWallpaper(fileName)
    } catch (error) {
      console.error('[ipc] papel-de-parede:delete-user', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('papel-de-parede:delete-composed', async (_event, fileName) => {
    try {
      const { deleteComposedWallpaper } = await import('../papel-de-parede.mjs')
      return deleteComposedWallpaper(fileName)
    } catch (error) {
      console.error('[ipc] papel-de-parede:delete-composed', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('papel-de-parede:save-composed', async (_event, payload) => {
    try {
      const { saveComposedWallpaper } = await import('../papel-de-parede.mjs')
      return saveComposedWallpaper(payload ?? {})
    } catch (error) {
      console.error('[ipc] papel-de-parede:save-composed', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('papel-de-parede:read-composed-design', async (_event, fileName) => {
    try {
      const { readComposedDesign } = await import('../papel-de-parede.mjs')
      return readComposedDesign(fileName)
    } catch (error) {
      console.error('[ipc] papel-de-parede:read-composed-design', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('random:ensure-default-audio', () => {
    try {
      const { media } = getWorkspacePaths()
      const filePath = ensureSorteioDefaultAudio(media)
      return { ok: true, relativePath: 'modulos/sorteios/sorteio-default-piano.mp3', filePath }
    } catch (error) {
      console.error('[ipc] random:ensure-default-audio', error)
      return { ok: false }
    }
  })

  ipcMain.handle('random:import-audio', async (event) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender)
      const result = await dialog.showOpenDialog(win ?? undefined, {
        title: 'Escolher áudio do sorteio',
        filters: [
          {
            name: 'Áudio',
            extensions: ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'],
          },
        ],
        properties: ['openFile'],
      })
      if (result.canceled || !result.filePaths?.[0]) {
        return { ok: false, reason: 'cancelled' }
      }
      const { media } = getWorkspacePaths()
      return importSorteioCustomAudio(media, result.filePaths[0])
    } catch (error) {
      console.error('[ipc] random:import-audio', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('random:delete-audio', (_event, fileName) => {
    try {
      const { media } = getWorkspacePaths()
      return deleteSorteioCustomAudio(media, fileName)
    } catch (error) {
      console.error('[ipc] random:delete-audio', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('sabbath-school:import-video', async (event) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender)
      const result = await dialog.showOpenDialog(win ?? undefined, {
        title: 'Escolher vídeo da Escola Sabatina',
        filters: [{ name: 'Vídeo', extensions: ESCOLA_SABATINA_VIDEO_EXTENSIONS }],
        properties: ['openFile'],
      })
      if (result.canceled || !result.filePaths?.[0]) {
        return { ok: false, reason: 'cancelled' }
      }
      const { media } = getWorkspacePaths()
      const imported = importEscolaSabatinaVideo(media, result.filePaths[0])
      if (!imported.ok) return { ok: false, reason: imported.error }
      // Toca direto no renderer: o arquivo guardado já precisa ser compatível
      // (mp4v, Theora…). SPEC video-compat RF-07.
      const stored = path.join(media, ...imported.relativePath.split('/'))
      const playable = await replaceWithPlayableCopy(sharedVideoCompat(), stored).catch(() => stored)
      if (playable === stored) return imported
      const fileName = path.basename(playable)
      return {
        ...imported,
        fileName,
        relativePath: `${imported.relativePath.slice(0, -imported.fileName.length)}${fileName}`,
      }
    } catch (error) {
      console.error('[ipc] sabbath-school:import-video', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('sabbath-school:clear-video', () => {
    try {
      const { media } = getWorkspacePaths()
      return clearEscolaSabatinaVideo(media)
    } catch (error) {
      console.error('[ipc] sabbath-school:clear-video', error)
      return { ok: false, reason: 'error' }
    }
  })

  const AVISOS_DIALOG = {
    images: { title: 'Escolher imagens do aviso', filterName: 'Imagens', multiple: true },
    video: { title: 'Escolher vídeo do aviso', filterName: 'Vídeo', multiple: false },
    presentation: { title: 'Escolher apresentação do aviso', filterName: 'PowerPoint ou PDF', multiple: false },
  }

  ipcMain.handle('announcements:pick-and-import', async (event, avisoId, kind) => {
    try {
      const options = Object.hasOwn(AVISOS_DIALOG, kind) ? AVISOS_DIALOG[kind] : null
      if (!options) return { ok: false, reason: 'invalid_kind' }
      const win = BrowserWindow.fromWebContents(event.sender)
      const result = await dialog.showOpenDialog(win ?? undefined, {
        title: options.title,
        filters: [{ name: options.filterName, extensions: AVISOS_EXTENSIONS[kind] }],
        properties: options.multiple ? ['openFile', 'multiSelections'] : ['openFile'],
      })
      if (result.canceled || !result.filePaths?.length) return { ok: false, reason: 'cancelled' }
      const { media } = getWorkspacePaths()
      const imported = importAvisoFiles(media, avisoId, result.filePaths, kind)
      if (!imported.ok) return { ok: false, reason: imported.error }
      // Overlay/avisos usam <video> com local://media: o arquivo guardado precisa
      // já ser compatível (mpeg4/mp4v etc.). Igual à Escola Sabatina (RF-07).
      if (kind === 'video') {
        const compat = sharedVideoCompat()
        const files = []
        for (const file of imported.files ?? []) {
          const stored = path.join(media, ...file.relativePath.split('/'))
          const playable = await replaceWithPlayableCopy(compat, stored).catch(() => stored)
          if (playable === stored) {
            files.push(file)
            continue
          }
          files.push({
            ...file,
            relativePath: `${file.relativePath.slice(0, -path.basename(file.relativePath).length)}${path.basename(playable)}`,
            name: file.name,
          })
        }
        return { ...imported, files }
      }
      return imported
    } catch (error) {
      console.error('[ipc] announcements:pick-and-import', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('announcements:copy-folder', (_event, fromId, toId) => {
    try {
      const copied = copyAvisoFolder(getWorkspacePaths().media, fromId, toId)
      return copied.ok ? copied : { ok: false, reason: copied.error }
    } catch (error) {
      console.error('[ipc] announcements:copy-folder', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('announcements:remove-folder', (_event, avisoId) => {
    try {
      const removed = removeAvisoFolder(getWorkspacePaths().media, avisoId)
      return removed.ok ? removed : { ok: false, reason: removed.error }
    } catch (error) {
      console.error('[ipc] announcements:remove-folder', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('announcements:remove-files', (_event, relativePaths) => {
    try {
      return removeAvisoFiles(getWorkspacePaths().media, Array.isArray(relativePaths) ? relativePaths : [])
    } catch (error) {
      console.error('[ipc] announcements:remove-files', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('announcements:resolve-paths', (_event, relativePaths) => {
    try {
      return resolveAvisoPaths(getWorkspacePaths().media, Array.isArray(relativePaths) ? relativePaths : [])
    } catch (error) {
      console.error('[ipc] announcements:resolve-paths', error)
      return []
    }
  })

  ipcMain.handle('catalog:download-database', async (event) => {
    try {
      return await downloadCatalogDatabase((data) => {
        event.sender.send('catalog:download-progress', data)
      })
    } catch (error) {
      console.error('[ipc] catalog:download-database', error)
      throw error
    }
  })

  ipcMain.handle('catalog:extract-database', async (event) => {
    try {
      return await extractCatalogDatabase((data) => {
        event.sender.send('catalog:extract-progress', data)
      })
    } catch (error) {
      console.error('[ipc] catalog:extract-database', error)
      throw error
    }
  })

  // Detector da instalação do LouvorJA Classo (Delphi) — issue #142
  ipcMain.handle('classo:detect', () => {
    try {
      return detectClassoInstallation({ registryProbe: probeClassoRegistry })
    } catch (error) {
      console.error('[ipc] classo:detect', error)
      return { found: false, root: null, media: { albums: [], totalBytes: 0 }, dataFiles: null }
    }
  })

  /** Importação de mídia em andamento (pausar/continuar/parar). */
  let activeLegacyImport = null
  /** Download do pacote do site em andamento (cancelar). */
  let activeMediaPackDownload = null

  function legacyMediaAnalyzeOpts(selectedPath) {
    const picked =
      typeof selectedPath === 'string' && selectedPath.trim()
        ? selectedPath.trim()
        : ''
    if (picked) {
      const resolved = resolveLegacyMediaConfigFromSelection(picked)
      return {
        candidates: resolved ? [resolved] : [],
        registryConfigProbe: () => null,
      }
    }
    return {
      registryConfigProbe: () => {
        const root = probeClassoRegistry()
        if (!root) return null
        return root.replace(/[\\/]+$/, '') + '\\config'
      },
    }
  }

  // Pasta onde salvar o pacote baixado do site (antes da importação).
  ipcMain.handle('legacy-media:pick-save-folder', async (event) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender)
      const result = await dialog.showOpenDialog(win ?? undefined, {
        title: 'Escolha a pasta para salvar o arquivo de mídias',
        properties: ['openDirectory', 'createDirectory'],
      })
      if (result.canceled || !result.filePaths?.[0]) return null
      return result.filePaths[0]
    } catch (error) {
      console.error('[ipc] legacy-media:pick-save-folder', error)
      return null
    }
  })

  // Metadados do pacote no site (main process — sem CORS do renderer).
  ipcMain.handle('legacy-media:resolve-pack', async () => {
    try {
      return await resolveMediaPackInfo()
    } catch (error) {
      console.error('[ipc] legacy-media:resolve-pack', error)
      return { available: false, reason: 'error' }
    }
  })

  // Baixa o pacote (Drive/CDN) para a pasta escolhida, com progresso.
  ipcMain.handle('legacy-media:download-pack', async (event, payload) => {
    const downloadUrl = String(payload?.downloadUrl || '').trim()
    const folder = String(payload?.folder || '').trim()
    const fileName = String(payload?.fileName || 'LouvorJA-PIANO.tar.gz')
    if (!downloadUrl || !folder) {
      return { ok: false, reason: 'invalid-args', path: null }
    }
    const destPath = resolvePackDestPath(folder, fileName)
    const control = createDownloadControl()
    activeMediaPackDownload = control
    try {
      return await downloadMediaPack(
        downloadUrl,
        destPath,
        (progress) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send('legacy-media:download-progress', progress)
          }
        },
        { control },
      )
    } catch (error) {
      console.error('[ipc] legacy-media:download-pack', error)
      return { ok: false, reason: 'error', path: null }
    } finally {
      if (activeMediaPackDownload === control) activeMediaPackDownload = null
    }
  })

  ipcMain.handle('legacy-media:cancel-download', () => activeMediaPackDownload?.cancel() ?? false)

  // Arquivo compactado de mídias baixado do site (.tar.gz, .zip, .rar, .tar…).
  ipcMain.handle('legacy-media:pick-archive', async (event) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender)
      const result = await dialog.showOpenDialog(win ?? undefined, {
        title: 'Selecione o arquivo de mídias baixado (.tar.gz, .zip, .rar, .tar…)',
        properties: ['openFile'],
        filters: [
          {
            name: 'Arquivo de mídias',
            extensions: ['gz', 'tgz', 'tar', 'zip', 'rar'],
          },
          { name: 'Todos os arquivos', extensions: ['*'] },
        ],
      })
      if (result.canceled || !result.filePaths?.[0]) return null
      return result.filePaths[0]
    } catch (error) {
      console.error('[ipc] legacy-media:pick-archive', error)
      return null
    }
  })

  ipcMain.handle('legacy-media:pick-folder', async (event) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender)
      const result = await dialog.showOpenDialog(win ?? undefined, {
        title:
          process.platform === 'linux'
            ? 'Selecione a pasta extraída do arquivo de mídias do site'
            : 'Selecione a pasta raiz do Louvor JA legado ou a pasta de mídia (config)',
        properties: ['openDirectory'],
      })
      if (result.canceled || !result.filePaths?.[0]) return null
      return result.filePaths[0]
    } catch (error) {
      console.error('[ipc] legacy-media:pick-folder', error)
      return null
    }
  })

  // Pasta de mídia compartilhada (Windows): status / escolher / migrar
  ipcMain.handle('media-folder:status', () => {
    try {
      if (process.platform !== 'win32') {
        return { currentPath: '', defaultPath: '', isCustom: false }
      }
      return getWindowsMediaFolderStatus()
    } catch (error) {
      console.error('[ipc] media-folder:status', error)
      return { currentPath: '', defaultPath: '', isCustom: false }
    }
  })

  ipcMain.handle('media-folder:pick', async (event) => {
    try {
      if (process.platform !== 'win32') return null
      const win = BrowserWindow.fromWebContents(event.sender)
      const result = await dialog.showOpenDialog(win ?? undefined, {
        title: 'Selecione a pasta base (será criado LouvorJA-PIANO\\Media dentro dela)',
        properties: ['openDirectory', 'createDirectory'],
      })
      if (result.canceled || !result.filePaths?.[0]) return null
      return result.filePaths[0]
    } catch (error) {
      console.error('[ipc] media-folder:pick', error)
      return null
    }
  })

  ipcMain.handle('media-folder:migrate', (_event, targetPath) => {
    try {
      if (process.platform !== 'win32') {
        return { ok: false, path: null, reason: 'not-windows' }
      }
      return migrateWindowsMediaFolder(String(targetPath ?? ''))
    } catch (error) {
      console.error('[ipc] media-folder:migrate', error)
      return { ok: false, path: null, reason: 'error' }
    }
  })

  // Tamanho dos vídeos baixados do YouTube (pergunta "incluir no backup?").
  ipcMain.handle('backup:youtube-usage', () => youtubeVideosUsage())

  ipcMain.handle('backup:create', async (event, options) => {
    try {
      const includeYoutubeVideos = Boolean(options && typeof options === 'object' && options.includeYoutubeVideos)
      const win = BrowserWindow.fromWebContents(event.sender)
      const defaultName = buildBackupFileName()
      const result = await dialog.showSaveDialog(win ?? undefined, {
        title: 'Salvar backup do LouvorJA - PIANO',
        defaultPath: path.join(app.getPath('documents'), defaultName),
        filters: [{ name: 'ZIP', extensions: ['zip'] }],
      })
      if (result.canceled || !result.filePath) {
        return { ok: false, reason: 'cancelled' }
      }
      let destZip = result.filePath
      if (!destZip.toLowerCase().endsWith('.zip')) destZip = `${destZip}.zip`

      const paths = getWorkspacePaths()
      const sendProgress = (payload) => {
        try {
          if (!event.sender.isDestroyed()) event.sender.send('backup:progress', payload)
        } catch {
          /* ignore */
        }
      }
      sendProgress({ current: 0, total: 0, zipPath: destZip })
      let browserStorage = {}
      try {
        if (!event.sender.isDestroyed()) {
          browserStorage = await event.sender.executeJavaScript(
            buildLocalStorageSnapshotScript(),
            true,
          )
        }
      } catch (error) {
        console.warn('[ipc] backup localStorage snapshot', error)
      }
      await createAppBackupArchive({
        dataRoot: paths.root,
        mediaRoot: paths.media,
        mediaFolders: {
          covers: paths.covers,
          music: paths.music,
          images: paths.images,
        },
        destZip,
        onProgress: sendProgress,
        browserStorage: browserStorage && typeof browserStorage === 'object' ? browserStorage : {},
        includeYoutubeVideos,
      })
      return { ok: true, path: destZip }
    } catch (error) {
      console.error('[ipc] backup:create', error)
      return { ok: false, reason: 'error' }
    }
  })

  ipcMain.handle('backup:restore', async (event) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender)
      const result = await dialog.showOpenDialog(win ?? undefined, {
        title: 'Selecionar backup do LouvorJA - PIANO',
        filters: [{ name: 'ZIP', extensions: ['zip'] }],
        properties: ['openFile'],
      })
      if (result.canceled || !result.filePaths?.[0]) {
        return { ok: false, reason: 'cancelled' }
      }

      if (process.platform === 'win32') {
        writeWindowsMediaRootOverride(null)
      }

      const { root } = getWorkspacePaths()
      const sendProgress = (payload) => {
        try {
          if (!event.sender.isDestroyed()) event.sender.send('backup:progress', payload)
        } catch {
          /* ignore */
        }
      }
      sendProgress({ current: 0, total: 0, zipPath: result.filePaths[0] })
      await restoreAppBackupArchive({
        zipFile: result.filePaths[0],
        destRoot: root,
        onProgress: sendProgress,
      })
      // A pasta bible/ veio do backup: versões já abertas saem da memória.
      getBibleStore().invalidate()
      const browserStorage = readRestoredBrowserStorage(root)
      if (browserStorage) {
        try {
          if (!event.sender.isDestroyed()) {
            await event.sender.executeJavaScript(
              buildLocalStorageRestoreScript(browserStorage),
              true,
            )
          }
        } catch (error) {
          console.warn('[ipc] backup localStorage restore', error)
        }
      }
      ensureWorkspaceDirectories()
      return { ok: true }
    } catch (error) {
      console.error('[ipc] backup:restore', error)
      return { ok: false, reason: 'error', message: String(error?.message || error) }
    }
  })

  // Importação de mídia do Louvor JA legado (Windows: config/capas|imagens|musicas)
  ipcMain.handle('legacy-media:analyze', async (_event, selectedPath) => {
    try {
      // Arquivo compactado do site: confere se tem mídias sem ler tudo; as
      // contagens só saem ao importar (lido uma vez, em fluxo).
      if (isMediaArchive(selectedPath)) {
        const peek = await peekMediaArchive(selectedPath.trim())
        return {
          found: peek.found,
          archive: true,
          configDir: peek.found ? selectedPath.trim() : null,
          lang: 'pt',
          scanned: 0,
          missing: peek.found ? 1 : 0,
          present: 0,
          totalBytes: peek.totalBytes,
          missingBytes: peek.totalBytes,
          counts: { covers: 0, music: 0, slides: 0 },
        }
      }
      const analysis = analyzeLegacyMediaImport(legacyMediaAnalyzeOpts(selectedPath))
      // Não serializa absolutePath de todos os itens na resposta leve — só
      // contagens. O import reanalisa no main.
      return {
        found: analysis.found,
        configDir: analysis.configDir,
        lang: analysis.lang,
        scanned: analysis.scanned,
        missing: analysis.missing,
        present: analysis.present,
        totalBytes: analysis.totalBytes,
        missingBytes: analysis.missingBytes,
        counts: analysis.counts,
      }
    } catch (error) {
      console.error('[ipc] legacy-media:analyze', error)
      return {
        found: false,
        configDir: null,
        lang: 'pt',
        scanned: 0,
        missing: 0,
        present: 0,
        totalBytes: 0,
        missingBytes: 0,
        counts: { covers: 0, music: 0, slides: 0 },
      }
    }
  })

  ipcMain.handle('legacy-media:import', async (event, selectedPath) => {
    try {
      if (isMediaArchive(selectedPath)) {
        const control = createImportControl()
        activeLegacyImport = control
        try {
          const { cancelled, ...result } = await importMediaArchive(
            selectedPath.trim(),
            (progress) => {
              if (!event.sender.isDestroyed()) event.sender.send('legacy-media:import-progress', progress)
            },
            { control, lang: 'pt' },
          )
          return { ok: true, ...result, reason: cancelled ? 'cancelled' : 'done' }
        } finally {
          if (activeLegacyImport === control) activeLegacyImport = null
        }
      }
      const analysis = analyzeLegacyMediaImport(legacyMediaAnalyzeOpts(selectedPath))
      if (!analysis.found) {
        return { ok: false, imported: 0, skipped: 0, failed: 0, total: 0, reason: 'not-found' }
      }
      if (analysis.itemsToImport.length === 0) {
        return { ok: true, imported: 0, skipped: analysis.present, failed: 0, total: 0, reason: 'nothing-to-import' }
      }

      const control = createImportControl()
      activeLegacyImport = control
      try {
        const { cancelled, ...result } = await importLegacyMediaItems(
          analysis.itemsToImport,
          (progress) => {
            if (!event.sender.isDestroyed()) event.sender.send('legacy-media:import-progress', progress)
          },
          { control },
        )
        return { ok: true, ...result, reason: cancelled ? 'cancelled' : 'done' }
      } finally {
        if (activeLegacyImport === control) activeLegacyImport = null
      }
    } catch (error) {
      console.error('[ipc] legacy-media:import', error)
      return { ok: false, imported: 0, skipped: 0, failed: 0, total: 0, reason: 'error' }
    }
  })

  // Importação em andamento: pausar, continuar e parar (entre um arquivo e outro).
  ipcMain.handle('legacy-media:pause', () => activeLegacyImport?.pause() ?? false)
  ipcMain.handle('legacy-media:resume', () => activeLegacyImport?.resume() ?? false)
  ipcMain.handle('legacy-media:cancel', () => activeLegacyImport?.cancel() ?? false)

  ipcMain.handle('media:download', async (_event, url, mediaType, filename) => {
    try {
      return await downloadMediaFile(url, mediaType, filename)
    } catch (error) {
      console.error('[ipc] media:download', error)
      return {
        ok: false,
        url: String(url ?? ''),
        status: typeof error?.status === 'number' ? error.status : null,
        bytes: typeof error?.bytes === 'number' ? error.bytes : 0,
        error: error instanceof Error ? error.message : String(error ?? 'media download failed'),
      }
    }
  })

  ipcMain.handle('media:check', (_event, mediaType, filename) => {
    return checkMediaFile(mediaType, filename)
  })

  ipcMain.handle('media:check-many', (_event, mediaType, filenames) => {
    return checkMediaFiles(mediaType, filenames)
  })

  ipcMain.handle('media:delete', (_event, mediaType, filename) => {
    return deleteMediaFile(mediaType, filename)
  })

  ipcMain.handle('media:probe-duration', async (_event, path) => {
    const file = String(path ?? '')
    try {
      const ms = await probeMediaDurationMsMain(file)
      if (ms > 0) return ms
      // Sem ffprobe no sistema (Windows/macOS): duração pelo FFmpeg do app.
      return (await sharedVideoCompat()?.durationMs(file)) ?? 0
    } catch (error) {
      console.error('[ipc] media:probe-duration', error)
      return 0
    }
  })

  // Pré-conversão em segundo plano de vídeo que o player do Piano não decodifica.
  ipcMain.handle('media:prepare-video', async (_event, path) => {
    const file = String(path ?? '').trim()
    const compat = sharedVideoCompat()
    if (!file || !compat) return { converted: false }
    try {
      const result = await compat.ensurePlayable(file)
      return { converted: result.converted }
    } catch (error) {
      console.error('[ipc] media:prepare-video', error)
      return { converted: false }
    }
  })

  // Player externo (app#177): preferência + play no player do usuário
  ipcMain.handle('external-player:get', () => getExternalPlayerPreference())
  ipcMain.handle('external-player:detect', () => detectInstalledPlayers())
  ipcMain.handle('external-player:list-custom', () => getCustomExternalPlayers())
  ipcMain.handle('external-player:set', (_event, player) =>
    setExternalPlayerPreference(String(player ?? 'associated')),
  )
  ipcMain.handle('external-player:remove-custom', (_event, binPath) =>
    removeCustomExternalPlayer(String(binPath ?? '')),
  )
  ipcMain.handle('external-player:play', async (_event, filePath, player) =>
    playInExternalPlayer(String(filePath ?? ''), player),
  )
}

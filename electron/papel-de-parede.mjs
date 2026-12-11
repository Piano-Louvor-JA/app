import {
  constants as fsConstants,
  copyFileSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { app, dialog } from 'electron'

import { WORKSPACE_DIRS } from './constants.mjs'
import { getWorkspacePaths } from './paths.mjs'

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'])
/** Logos no editor usam <img>/canvas — SVG via local:// costuma quebrar. */
const LOGO_IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif'])

/**
 * Pasta empacotada dos defaults.
 * Em build (`extraResources`) o destino é `papel-de-parede-projecao`.
 * No repo/dev a pasta-fonte continua `resources/.../papel-de-parede`.
 * @returns {string}
 */
export function resolveBundledWallpaperDir() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'midia', 'modulos', WORKSPACE_DIRS.papelDeParede)
  }
  // Dev: pasta-fonte no repo (package.json mapeia para papel-de-parede-projecao no pack).
  const preferred = path.join(
    app.getAppPath(),
    'resources',
    'midia',
    'modulos',
    'papel-de-parede',
  )
  if (existsSync(preferred)) return preferred
  return path.join(
    app.getAppPath(),
    'resources',
    'midia',
    'modulos',
    WORKSPACE_DIRS.papelDeParede,
  )
}

/**
 * @param {string} dir
 */
function ensureDir(dir) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
}

/**
 * Copia defaults empacotados para Media/modulos/papel-de-parede/ (sem sobrescrever).
 * @param {string} [mediaRoot]
 */
export function ensurePapelDeParedeDefaults(mediaRoot) {
  const paths = getWorkspacePaths()
  const root = mediaRoot
    ? path.join(mediaRoot, WORKSPACE_DIRS.modulos, WORKSPACE_DIRS.papelDeParede)
    : paths.papelDeParede
  const usuario = path.join(root, WORKSPACE_DIRS.papelDeParedeUsuario)
  const composed = path.join(root, WORKSPACE_DIRS.papelDeParedeComposed)
  const galeria = path.join(root, WORKSPACE_DIRS.papelDeParedeGaleria)
  ensureDir(root)
  ensureDir(usuario)
  ensureDir(composed)
  ensureDir(galeria)

  const bundledDefaults = path.join(resolveBundledWallpaperDir(), 'defaults')
  if (existsSync(bundledDefaults)) {
    /** @type {Set<string>} */
    const bundledNames = new Set()
    for (const name of readdirSync(bundledDefaults)) {
      const ext = path.extname(name).toLowerCase()
      if (!IMAGE_EXT.has(ext)) continue
      bundledNames.add(name)
    }

    // Remove defaults numerados obsoletos (ex.: após renomear a sequência).
    // Só mexe em NN-* na raiz — uploads ficam em usuario/.
    for (const name of readdirSync(root)) {
      if (!/^\d{2}-/.test(name)) continue
      const ext = path.extname(name).toLowerCase()
      if (!IMAGE_EXT.has(ext)) continue
      if (bundledNames.has(name)) continue
      try {
        unlinkSync(path.join(root, name))
      } catch (error) {
        console.warn('[papel-de-parede] falha ao remover default obsoleto', name, error)
      }
    }

    for (const name of bundledNames) {
      const dest = path.join(root, name)
      if (existsSync(dest)) continue
      try {
        copyFileSync(path.join(bundledDefaults, name), dest)
      } catch (error) {
        console.warn('[papel-de-parede] falha ao copiar default', name, error)
      }
    }
  }

  const bundledLogos = path.join(resolveBundledWallpaperDir(), 'logos')
  const logosDest = path.join(root, 'logos')
  ensureDir(logosDest)
  if (existsSync(bundledLogos)) {
    for (const name of readdirSync(bundledLogos)) {
      const dest = path.join(logosDest, name)
      if (existsSync(dest)) continue
      try {
        copyFileSync(path.join(bundledLogos, name), dest)
      } catch (error) {
        console.warn('[papel-de-parede] falha ao copiar logo', name, error)
      }
    }
  }

  const bundledGaleria = path.join(resolveBundledWallpaperDir(), 'galeria')
  if (existsSync(bundledGaleria)) {
    for (const name of readdirSync(bundledGaleria)) {
      const ext = path.extname(name).toLowerCase()
      if (!IMAGE_EXT.has(ext)) continue
      const dest = path.join(galeria, name)
      if (existsSync(dest)) continue
      try {
        copyFileSync(path.join(bundledGaleria, name), dest)
      } catch (error) {
        console.warn('[papel-de-parede] falha ao copiar galeria', name, error)
      }
    }
  }

  return { root, usuario, composed, logos: logosDest, galeria }
}

/**
 * @param {string} fileName
 */
function safeName(fileName) {
  return String(fileName || '')
    .replace(/[/\\?%*:|"<>]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180)
}

/**
 * @param {string} dir
 * @param {'system'|'user'|'composed'|'logo'|'gallery'} scope
 */
function listImagesIn(dir, scope) {
  if (!existsSync(dir)) return []
  /** @type {Array<{id:string,fileName:string,scope:string,bytes:number,modifiedAt:number,relativePath:string}>} */
  const out = []
  for (const name of readdirSync(dir)) {
    if (
      name === 'usuario' ||
      name === 'composed' ||
      name === 'logos' ||
      name === 'galeria'
    ) {
      continue
    }
    const ext = path.extname(name).toLowerCase()
    const allowed = scope === 'logo' ? LOGO_IMAGE_EXT : IMAGE_EXT
    if (!allowed.has(ext)) continue
    const full = path.join(dir, name)
    let st
    try {
      st = statSync(full)
      if (!st.isFile()) continue
    } catch {
      continue
    }
    const relativePath =
      scope === 'system'
        ? `modulos/${WORKSPACE_DIRS.papelDeParede}/${name}`
        : scope === 'user'
          ? `modulos/${WORKSPACE_DIRS.papelDeParede}/usuario/${name}`
          : scope === 'composed'
            ? `modulos/${WORKSPACE_DIRS.papelDeParede}/composed/${name}`
            : scope === 'gallery'
              ? `modulos/${WORKSPACE_DIRS.papelDeParede}/galeria/${name}`
              : `modulos/${WORKSPACE_DIRS.papelDeParede}/logos/${name}`
    out.push({
      id: `${scope}:${name}`,
      fileName: name,
      scope,
      bytes: st.size,
      modifiedAt: st.mtimeMs,
      relativePath,
    })
  }
  return out.sort((a, b) => a.fileName.localeCompare(b.fileName, 'pt-BR'))
}

export function listPapelDeParede() {
  const dirs = ensurePapelDeParedeDefaults()
  return {
    ok: true,
    systemFiles: listImagesIn(dirs.root, 'system'),
    userFiles: listImagesIn(dirs.usuario, 'user'),
    composedFiles: listImagesIn(dirs.composed, 'composed').filter((f) => !f.fileName.endsWith('.json')),
    logoFiles: listImagesIn(dirs.logos, 'logo'),
    galleryFiles: listImagesIn(dirs.galeria, 'gallery'),
  }
}

/**
 * @param {Electron.BrowserWindow | null} parent
 */
export async function importUserWallpaper(parent) {
  const dirs = ensurePapelDeParedeDefaults()
  const result = await dialog.showOpenDialog(parent ?? undefined, {
    title: 'Selecionar papel de parede',
    properties: ['openFile'],
    filters: [
      { name: 'Imagens', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'] },
      { name: 'Todos', extensions: ['*'] },
    ],
  })
  if (result.canceled || !result.filePaths?.[0]) {
    return { ok: false, reason: 'cancelled' }
  }
  const src = result.filePaths[0]
  const base = safeName(path.basename(src)) || `papel-${Date.now()}.png`
  let destName = base
  let dest = path.join(dirs.usuario, destName)
  if (existsSync(dest)) {
    const ext = path.extname(base)
    const stem = path.basename(base, ext)
    destName = `${stem}-${Date.now()}${ext}`
    dest = path.join(dirs.usuario, destName)
  }
  copyFileSync(src, dest)
  return { ok: true, fileName: destName, title: path.basename(destName, path.extname(destName)) }
}

/**
 * Importa logo do disco para Media/.../logos/ (raster; SVG costuma quebrar no canvas).
 * @param {Electron.BrowserWindow | null} parent
 */
export async function importLogoWallpaper(parent) {
  const dirs = ensurePapelDeParedeDefaults()
  ensureDir(dirs.logos)
  const result = await dialog.showOpenDialog(parent ?? undefined, {
    title: 'Selecionar logo',
    properties: ['openFile'],
    filters: [
      { name: 'Imagens', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] },
      { name: 'Todos', extensions: ['*'] },
    ],
  })
  if (result.canceled || !result.filePaths?.[0]) {
    return { ok: false, reason: 'cancelled' }
  }
  const src = result.filePaths[0]
  const ext = path.extname(src).toLowerCase()
  if (!LOGO_IMAGE_EXT.has(ext)) {
    return { ok: false, reason: 'unsupported' }
  }
  const base = safeName(path.basename(src)) || `logo-${Date.now()}.png`
  let destName = base
  let dest = path.join(dirs.logos, destName)
  if (existsSync(dest)) {
    const stem = path.basename(base, path.extname(base))
    destName = `${stem}-${Date.now()}${ext}`
    dest = path.join(dirs.logos, destName)
  }
  copyFileSync(src, dest)
  return {
    ok: true,
    fileName: destName,
    relativePath: `modulos/${WORKSPACE_DIRS.papelDeParede}/logos/${destName}`,
    title: path.basename(destName, path.extname(destName)),
  }
}

/**
 * @param {string} fileName
 */
export function deleteUserWallpaper(fileName) {
  const dirs = ensurePapelDeParedeDefaults()
  const name = safeName(fileName)
  if (!name || name.includes('..')) return { ok: false, reason: 'invalid' }
  const full = path.join(dirs.usuario, name)
  if (!existsSync(full)) return { ok: false, reason: 'missing' }
  unlinkSync(full)
  return { ok: true }
}

/**
 * @param {string} fileName
 */
export function deleteComposedWallpaper(fileName) {
  const dirs = ensurePapelDeParedeDefaults()
  const name = safeName(fileName)
  if (!name || name.includes('..')) return { ok: false, reason: 'invalid' }
  const full = path.join(dirs.composed, name)
  if (!existsSync(full)) return { ok: false, reason: 'missing' }
  unlinkSync(full)
  const json = full.replace(/\.[^.]+$/, '.json')
  if (existsSync(json)) unlinkSync(json)
  return { ok: true }
}

/** PNG 1×1 escuro — miniatura fallback quando não há fundo em disco. */
const FALLBACK_THUMB_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwMAbbT9egAAAABJRU5ErkJggg==',
  'base64',
)

/**
 * Gera/copia miniatura do composto a partir do design (sem canvas do renderer).
 * @param {string} destPng
 * @param {unknown} design
 */
function writeComposedThumbnail(destPng, design) {
  const bg =
    design && typeof design === 'object' && 'bgRelativePath' in design
      ? /** @type {{ bgRelativePath?: string | null }} */ (design).bgRelativePath
      : null
  if (bg && typeof bg === 'string' && bg.trim()) {
    const media = getWorkspacePaths().media
    const src = path.join(media, bg.replace(/^[/\\]+/, ''))
    if (existsSync(src)) {
      try {
        const st = statSync(src)
        if (st.isFile() && st.size > 32) {
          copyFileSync(src, destPng, fsConstants.COPYFILE_EXCL)
          return
        }
      } catch {
        // cai no fallback
      }
    }
  }
  writeFileSync(destPng, FALLBACK_THUMB_PNG, { flag: 'wx', mode: 0o600 })
}

/**
 * Salva configuração do editor (JSON) + miniatura PNG para a lista.
 * A projeção monta as camadas a partir do design — o PNG é só preview.
 * @param {{ title?: string, pngBase64?: string, design: unknown, fileName?: string }} payload
 */
export function saveComposedWallpaper(payload) {
  const dirs = ensurePapelDeParedeDefaults()
  if (payload?.design == null || typeof payload.design !== 'object') {
    return { ok: false, reason: 'missing_design' }
  }

  const requested = safeName(payload?.fileName || '')
  const title = safeName(payload?.title || 'papel-composto') || 'papel-composto'
  const fileName =
    requested && requested.toLowerCase().endsWith('.png')
      ? requested
      : `${title.replace(/\s+/g, '-').toLowerCase() || 'papel'}-${randomUUID().slice(0, 8)}.png`
  const dest = path.join(dirs.composed, fileName)
  const jsonPath = dest.replace(/\.png$/i, '.json')
  const json = JSON.stringify(
    {
      title,
      updatedAt: Date.now(),
      design: payload.design,
    },
    null,
    2,
  )
  // Diretório privado e imprevisível, no mesmo volume dos arquivos finais.
  // Um arquivo/link no antigo `${dest}.tmp` não participa da gravação.
  const temporaryDir = mkdtempSync(path.join(dirs.composed, '.papel-composto-'))
  try {
    const tmp = path.join(temporaryDir, 'preview.png')
    const tmpJson = path.join(temporaryDir, 'design.json')
    const pngBase64 = String(payload?.pngBase64 || '').replace(/^data:image\/\w+;base64,/, '')
    if (pngBase64) {
      const buf = Buffer.from(pngBase64, 'base64')
      if (buf.length >= 32) writeFileSync(tmp, buf, { flag: 'wx', mode: 0o600 })
      else writeComposedThumbnail(tmp, payload.design)
    } else {
      writeComposedThumbnail(tmp, payload.design)
    }
    writeFileSync(tmpJson, json, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
    renameSync(tmp, dest)
    renameSync(tmpJson, jsonPath)
  } finally {
    rmSync(temporaryDir, { recursive: true, force: true })
  }
  return {
    ok: true,
    fileName,
    relativePath: `modulos/${WORKSPACE_DIRS.papelDeParede}/composed/${fileName}`,
  }
}

/**
 * @param {string} fileName
 */
export function readComposedDesign(fileName) {
  const dirs = ensurePapelDeParedeDefaults()
  const name = safeName(fileName)
  const jsonPath = path.join(dirs.composed, name.replace(/\.[^.]+$/, '.json'))
  if (!existsSync(jsonPath)) return { ok: false, reason: 'missing' }
  try {
    const data = JSON.parse(readFileSync(jsonPath, 'utf8'))
    return { ok: true, design: data.design ?? null, title: data.title ?? name }
  } catch (error) {
    return { ok: false, reason: 'invalid', details: String(error) }
  }
}

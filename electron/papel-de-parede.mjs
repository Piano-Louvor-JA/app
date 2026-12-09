import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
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
  if (existsSync(bundledLogos)) {
    ensureDir(logosDest)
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

/**
 * Salva arte composta (PNG base64 + JSON do editor).
 * @param {{ title?: string, pngBase64: string, design: unknown, fileName?: string }} payload
 */
export function saveComposedWallpaper(payload) {
  const dirs = ensurePapelDeParedeDefaults()
  const pngBase64 = String(payload?.pngBase64 || '').replace(/^data:image\/png;base64,/, '')
  if (!pngBase64) return { ok: false, reason: 'empty' }
  const buf = Buffer.from(pngBase64, 'base64')
  if (buf.length < 32) return { ok: false, reason: 'invalid' }

  const requested = safeName(payload?.fileName || '')
  const title = safeName(payload?.title || 'papel-composto') || 'papel-composto'
  const fileName =
    requested && requested.toLowerCase().endsWith('.png')
      ? requested
      : `${title.replace(/\s+/g, '-').toLowerCase() || 'papel'}-${randomUUID().slice(0, 8)}.png`
  const dest = path.join(dirs.composed, fileName)
  const tmp = `${dest}.tmp`
  writeFileSync(tmp, buf)
  renameSync(tmp, dest)
  const jsonPath = dest.replace(/\.png$/i, '.json')
  writeFileSync(
    jsonPath,
    JSON.stringify(
      {
        title,
        updatedAt: Date.now(),
        design: payload.design ?? null,
      },
      null,
      2,
    ),
    'utf8',
  )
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

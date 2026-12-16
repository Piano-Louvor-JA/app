import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs'
import path from 'node:path'
import { dialog } from 'electron'

import { getWorkspacePaths } from './paths.mjs'

/**
 * Logos próprios do usuário para as categorias da liturgia.
 * Media/modulos/liturgia/logos/usuario/<arquivo> (só local; os do sistema
 * ficam em .../logos/ e vêm da API).
 */
export const LITURGIA_LOGO_USER_SUBDIR = 'modulos/liturgia/logos/usuario'
const LOGO_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif'])

export function liturgiaLogoUserDir() {
  const dir = path.join(getWorkspacePaths().media, ...LITURGIA_LOGO_USER_SUBDIR.split('/'))
  mkdirSync(dir, { recursive: true })
  return dir
}

/** Nome seguro: só letras, números, ponto, hífen e sublinhado. */
export function safeLogoFileName(name) {
  const ext = path.extname(String(name || '')).toLowerCase()
  const stem = path
    .basename(String(name || ''), path.extname(String(name || '')))
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80)
  if (!LOGO_EXT.has(ext)) return ''
  return `${stem || 'logo'}${ext === '.jpeg' ? '.jpg' : ext}`
}

export function listUserLiturgiaLogos() {
  const dir = liturgiaLogoUserDir()
  return readdirSync(dir)
    .filter((fileName) => LOGO_EXT.has(path.extname(fileName).toLowerCase()) && safeLogoFileName(fileName) === fileName)
    .map((fileName) => ({ fileName, modifiedAt: statSync(path.join(dir, fileName)).mtimeMs }))
    .sort((a, b) => b.modifiedAt - a.modifiedAt)
}

/** @param {Electron.BrowserWindow | null} parent */
export async function importUserLiturgiaLogo(parent) {
  const result = await dialog.showOpenDialog(parent ?? undefined, {
    title: 'Selecionar logo',
    properties: ['openFile'],
    filters: [{ name: 'Imagens', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
  })
  if (result.canceled || !result.filePaths?.[0]) return { ok: false, reason: 'cancelled' }
  const src = result.filePaths[0]
  const base = safeLogoFileName(path.basename(src))
  if (!base) return { ok: false, reason: 'unsupported' }
  const dir = liturgiaLogoUserDir()
  let fileName = base
  if (existsSync(path.join(dir, fileName))) {
    const ext = path.extname(base)
    fileName = `${path.basename(base, ext)}-${Date.now()}${ext}`
  }
  copyFileSync(src, path.join(dir, fileName))
  return { ok: true, fileName }
}

/** @param {string} fileName */
export function deleteUserLiturgiaLogo(fileName) {
  if (!fileName || safeLogoFileName(fileName) !== fileName) return { ok: false, reason: 'invalid' }
  const full = path.join(liturgiaLogoUserDir(), fileName)
  if (!existsSync(full)) return { ok: false, reason: 'missing' }
  unlinkSync(full)
  return { ok: true }
}

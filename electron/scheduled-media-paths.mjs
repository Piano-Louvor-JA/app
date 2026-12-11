/**
 * Mídia de itens agendados (Provai e Vede e outros):
 *   Media/modulos/itens-agendados/<coleção>/…
 *
 * Provai e Vede → Media/modulos/itens-agendados/provai-e-vede/
 */
import { existsSync, lstatSync, mkdirSync, symlinkSync } from 'node:fs'
import path from 'node:path'

import { migrateDirContents } from './cache-media-paths.mjs'
import { WORKSPACE_DIRS } from './constants.mjs'
import { resolveMediaRoot } from './windows-media-root.mjs'

/** Pasta-mãe de tudo que é agendado sob Media/modulos/. */
export const ITENS_AGENDADOS_DIRNAME = 'itens-agendados'

/** Subpasta do Provai e Vede / Probad y Ved. */
export const PROVAI_E_VEDE_DIRNAME = 'provai-e-vede'

/**
 * @param {string} mediaRoot
 */
export function resolveItensAgendadosRoot(mediaRoot) {
  return path.join(String(mediaRoot || ''), WORKSPACE_DIRS.modulos, ITENS_AGENDADOS_DIRNAME)
}

/**
 * @param {string} mediaRoot
 */
export function resolveProvaiEVedeDir(mediaRoot) {
  return path.join(resolveItensAgendadosRoot(mediaRoot), PROVAI_E_VEDE_DIRNAME)
}

/**
 * Garante a árvore canônica e migra pastas legadas:
 * - Media/provai-e-vede → Media/modulos/itens-agendados/provai-e-vede
 * - Media/agendados → Media/modulos/itens-agendados (conteúdo solto)
 *
 * @param {string} userDataRoot
 */
export function migrateScheduledMediaIntoModulos(userDataRoot) {
  const root = String(userDataRoot || '').trim()
  if (!root) return { migrated: false }

  const media = resolveMediaRoot(root)
  const itensRoot = resolveItensAgendadosRoot(media)
  const provaiDir = resolveProvaiEVedeDir(media)
  mkdirSync(provaiDir, { recursive: true })

  const legacyProvai = path.join(media, PROVAI_E_VEDE_DIRNAME)
  const legacyAgendados = path.join(media, 'agendados')

  const report = {
    provai: migrateDirContents(legacyProvai, provaiDir),
    agendados: migrateDirContents(legacyAgendados, itensRoot),
  }

  // Compat: caminhos absolutos antigos em agendados (`…/Media/provai-e-vede/…`)
  // continuam resolvendo via symlink → pasta canônica.
  try {
    if (!existsSync(legacyProvai)) {
      symlinkSync(provaiDir, legacyProvai, 'dir')
    } else {
      const st = lstatSync(legacyProvai)
      if (!st.isSymbolicLink() && st.isDirectory()) {
        // Ainda havia conteúdo — migrateDirContents já tentou; não força symlink.
      }
    }
  } catch (error) {
    console.warn('[scheduled-media] symlink legado provai-e-vede falhou', error)
  }

  return {
    migrated: report.provai.migrated || report.agendados.migrated,
    ...report,
    path: itensRoot,
  }
}

/**
 * @param {string} mediaRoot
 */
export function ensureScheduledMediaDirs(mediaRoot) {
  const provai = resolveProvaiEVedeDir(mediaRoot)
  if (!existsSync(provai)) mkdirSync(provai, { recursive: true })
  return {
    itensAgendados: resolveItensAgendadosRoot(mediaRoot),
    provaiEVede: provai,
  }
}

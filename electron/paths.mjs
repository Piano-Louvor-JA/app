import { existsSync, mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { app } from 'electron'

import {
  DB_DOWNLOAD_COMPLETE_FLAG,
  MEDIA_FOLDER_BY_TYPE,
  TEMP_DATABASE_FILE,
  WORKSPACE_DIRS,
} from './constants.mjs'
import { ensureEscolaSabatinaAudio } from './escola-sabatina-audio.mjs'
import { migrateAllCachesIntoCacheMedia } from './cache-media-paths.mjs'
import {
  ensureScheduledMediaDirs,
  migrateScheduledMediaIntoModulos,
} from './scheduled-media-paths.mjs'
import { ensurePapelDeParedeDefaults } from './papel-de-parede.mjs'
import { ensureSorteioDefaultAudio } from './sorteio-audio.mjs'
import { resolvePreferredSharedUserDataPath } from './user-data-path.mjs'
import { resolveMediaRoot } from './windows-media-root.mjs'

/**
 * @typedef {object} WorkspacePaths
 * @property {string} root
 * @property {string} sysdata
 * @property {string} media
 * @property {string} covers
 * @property {string} music
 * @property {string} images
 * @property {string} modulos
 * @property {string} sorteios
 * @property {string} fundosMusicais
 * @property {string} fundosMusicaisUsuario
 * @property {string} papelDeParede
 * @property {string} papelDeParedeUsuario
 * @property {string} papelDeParedeComposed
 * @property {string} papelDeParedeGaleria
 * @property {string} liturgiaLogos
 * @property {string} tempDatabase
 * @property {string} downloadCompleteFlag
 */

/**
 * @returns {WorkspacePaths}
 */
export function getWorkspacePaths() {
  const root = app.getPath('userData')
  const media = resolveMediaRoot(root)
  const modulos = path.join(media, WORKSPACE_DIRS.modulos)
  const fundosMusicais = path.join(modulos, WORKSPACE_DIRS.fundosMusicais)
  const papelDeParede = path.join(modulos, WORKSPACE_DIRS.papelDeParede)
  const liturgiaLogos = path.join(modulos, WORKSPACE_DIRS.liturgia, WORKSPACE_DIRS.liturgiaLogos)

  return {
    root,
    sysdata: path.join(root, WORKSPACE_DIRS.sysdata),
    media,
    covers: path.join(media, WORKSPACE_DIRS.covers),
    music: path.join(media, WORKSPACE_DIRS.music),
    images: path.join(media, WORKSPACE_DIRS.images),
    modulos,
    sorteios: path.join(modulos, WORKSPACE_DIRS.sorteios),
    fundosMusicais,
    fundosMusicaisUsuario: path.join(fundosMusicais, WORKSPACE_DIRS.fundosMusicaisUsuario),
    papelDeParede,
    papelDeParedeUsuario: path.join(papelDeParede, WORKSPACE_DIRS.papelDeParedeUsuario),
    papelDeParedeComposed: path.join(papelDeParede, WORKSPACE_DIRS.papelDeParedeComposed),
    papelDeParedeGaleria: path.join(papelDeParede, WORKSPACE_DIRS.papelDeParedeGaleria),
    liturgiaLogos,
    tempDatabase: path.join(root, TEMP_DATABASE_FILE),
    downloadCompleteFlag: path.join(root, DB_DOWNLOAD_COMPLETE_FLAG),
  }
}

/**
 * @param {string} dir
 */
function ensureDir(dir) {
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true })
  }
}

/**
 * Cria a árvore `.sysdata` + `Media/{covers,music,images,modulos/{sorteios,escola-sabatina}}` em userData.
 */
export function ensureWorkspaceDirectories() {
  const paths = getWorkspacePaths()
  const legacyDatabaseDir = path.join(paths.root, 'database')

  if (existsSync(legacyDatabaseDir)) {
    try {
      rmSync(legacyDatabaseDir, { recursive: true, force: true })
    } catch (error) {
      console.warn('[workspace] não foi possível remover pasta database legada', error)
    }
  }

  ;[
    paths.sysdata,
    paths.media,
    paths.covers,
    paths.music,
    paths.images,
    paths.modulos,
    paths.sorteios,
    paths.fundosMusicais,
    paths.fundosMusicaisUsuario,
    paths.papelDeParede,
    paths.papelDeParedeUsuario,
    paths.papelDeParedeComposed,
    paths.papelDeParedeGaleria,
    paths.liturgiaLogos,
  ].forEach(ensureDir)

  ensureSorteioDefaultAudio(paths.media)
  ensureEscolaSabatinaAudio(paths.media)
  ensurePapelDeParedeDefaults(paths.media)
  ensureScheduledMediaDirs(paths.media)
  // Caches regeneráveis → {userData}/cache_media/… (nunca em Media/).
  // Também migra o root compartilhado se o processo de dev usar pasta per-user.
  try {
    migrateAllCachesIntoCacheMedia(paths.root)
    migrateScheduledMediaIntoModulos(paths.root)
    const shared = resolvePreferredSharedUserDataPath()
    if (shared && path.resolve(shared) !== path.resolve(paths.root) && existsSync(shared)) {
      migrateAllCachesIntoCacheMedia(shared)
      migrateScheduledMediaIntoModulos(shared)
    }
  } catch (error) {
    console.warn('[workspace] migração cache_media/agendados falhou', error)
  }

  return paths
}

/**
 * Esvazia e recria o workspace de dados/mídia.
 */
export function resetWorkspaceDirectories() {
  const paths = getWorkspacePaths()

  for (const dir of [paths.sysdata, paths.media]) {
    if (existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true })
    }
  }

  return ensureWorkspaceDirectories()
}

/**
 * @param {'covers' | 'music' | 'slides'} mediaType
 */
export function resolveMediaDirectory(mediaType) {
  const paths = getWorkspacePaths()
  const folder = MEDIA_FOLDER_BY_TYPE[mediaType] ?? MEDIA_FOLDER_BY_TYPE.covers

  if (folder === 'music') return paths.music
  if (folder === 'images') return paths.images
  return paths.covers
}

/**
 * Fundos Musicais — vídeos de fundo (projetados em loop, sem som, na camada
 * do papel de parede enquanto o fundo musical toca).
 *
 * - Padrão do sistema: Media/modulos/fundos-musicais/sistemas/*.mp4 (baixados
 *   da API sob demanda, mesmo caminho da VPS; não vêm na instalação).
 * - Do usuário: Media/modulos/fundos-musicais/usuario/ (arquivo ou YouTube),
 *   ao lado dos áudios dele — a listagem separa pela extensão.
 */
import { copyFileSync, existsSync } from 'node:fs'
import { readdir, stat, unlink } from 'node:fs/promises'
import path from 'node:path'

export const FUNDOS_VIDEO_REMOTE_PREFIX = 'modulos/fundos-musicais/sistemas/'
/** O Chromium toca direto; o resto é convertido para mp4 na importação. */
export const FUNDOS_VIDEO_PLAYABLE = new Set(['.mp4', '.webm', '.m4v'])
export const FUNDOS_VIDEO_IMPORTABLE = new Set(['.mp4', '.webm', '.m4v', '.mov', '.mkv', '.avi'])

export function isFundosVideoFile(name) {
  return FUNDOS_VIDEO_PLAYABLE.has(path.extname(String(name || '')).toLowerCase())
}

/** Nome de arquivo seguro (sem pasta, sem `..`). */
export function safeVideoFileName(fileName) {
  const raw = String(fileName || '').trim()
  const safe = path.basename(raw)
  if (!safe || safe !== raw || safe.includes('..') || /[\\/:*?"<>|]/.test(safe)) return null
  return isFundosVideoFile(safe) ? safe : null
}

/**
 * Caminho remoto de um vídeo padrão: só `modulos/fundos-musicais/sistemas/<arquivo>.mp4`.
 * @returns {string | null} o nome do arquivo, se válido
 */
export function validateSystemVideoPath(relativePath, fileName) {
  const safe = safeVideoFileName(fileName)
  if (!safe || !safe.toLowerCase().endsWith('.mp4')) return null
  const rel = String(relativePath || '').replace(/^\/+/, '')
  if (rel !== `${FUNDOS_VIDEO_REMOTE_PREFIX}${safe}`) return null
  return safe
}

/** @returns {Promise<{ fileName: string, bytes: number, modifiedAt: number }[]>} */
export async function listVideosInDir(dir) {
  if (!existsSync(dir)) return []
  const entries = await readdir(dir, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    if (!entry.isFile() || !isFundosVideoFile(entry.name)) continue
    const info = await stat(path.join(dir, entry.name))
    files.push({ fileName: entry.name, bytes: info.size, modifiedAt: info.mtimeMs })
  }
  files.sort((a, b) => a.fileName.localeCompare(b.fileName, 'pt-BR'))
  return files
}

export function sanitizeVideoBase(name) {
  const clean = String(name || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 80)
  return clean || `video-${Date.now()}`
}

/** Próximo nome livre `<base>.<ext>`, `<base>-2.<ext>`… */
export function uniqueFileName(dir, base, ext) {
  let fileName = `${base}${ext}`
  let i = 2
  while (existsSync(path.join(dir, fileName))) {
    fileName = `${base}-${i}${ext}`
    i += 1
  }
  return fileName
}

/** Converte para mp4 H.264 sem áudio (fundo é sempre mudo). */
export function videoConvertArgs(source, dest) {
  return [
    '-y', '-i', source,
    '-an',
    '-vf', "scale='min(1920,iw)':-2",
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    dest,
  ]
}

/**
 * Lê codec e formato de pixel da 1ª faixa de vídeo na saída de `ffmpeg -i`.
 * @returns {{ codec: string, pixFmt: string } | null}
 */
export function parseVideoStreamInfo(stderr) {
  const match = /Stream #\d+:\d+[^:]*: Video: ([a-z0-9_]+)[^,\n]*(?:\([^)\n]*\))?[^,\n]*,\s*([a-z0-9_]+)/i.exec(String(stderr || ''))
  if (!match) return null
  return { codec: match[1].toLowerCase(), pixFmt: match[2].toLowerCase() }
}

/** O Chromium do Electron toca direto (senão a projeção fica preta). */
export function isBrowserPlayableVideo(info) {
  if (!info) return false
  if (info.codec === 'h264') return info.pixFmt === 'yuv420p' || info.pixFmt === 'yuvj420p'
  return info.codec === 'vp8' || info.codec === 'vp9' || info.codec === 'av1'
}

/** Remove a faixa de áudio sem recodificar o vídeo (rápido, mesma qualidade). */
export function videoStripAudioArgs(source, dest) {
  const args = ['-y', '-i', source, '-map', '0:v:0', '-c', 'copy', '-an']
  if (dest.toLowerCase().endsWith('.mp4') || dest.toLowerCase().endsWith('.m4v')) {
    args.push('-movflags', '+faststart')
  }
  args.push(dest)
  return args
}

/**
 * Importa um vídeo (do computador ou do cache do YouTube) para `targetDir`.
 * Fundo é sempre mudo: o áudio sai do arquivo (e a projeção toca com `muted`).
 * @param {{ ffmpeg: string | null, run: (bin: string, args: string[]) => Promise<{ code: number, stderr: string }> }} tools
 */
export async function importFundoVideo(sourceFile, targetDir, tools, title = null) {
  const ext = path.extname(sourceFile).toLowerCase()
  if (!FUNDOS_VIDEO_IMPORTABLE.has(ext)) return { ok: false, reason: 'unsupported' }
  const base = sanitizeVideoBase(title || path.basename(sourceFile, path.extname(sourceFile)))
  if (FUNDOS_VIDEO_PLAYABLE.has(ext) && tools.ffmpeg) {
    // Extensão .mp4 não garante codec: MPEG-4 Part 2, HEVC, 10-bit… ficam pretos.
    const probe = await tools.run(tools.ffmpeg, ['-hide_banner', '-i', sourceFile])
    const info = parseVideoStreamInfo(probe.stderr)
    if (info && !isBrowserPlayableVideo(info)) {
      return convertToMp4(sourceFile, targetDir, base, tools, title)
    }
  }
  if (FUNDOS_VIDEO_PLAYABLE.has(ext)) {
    const fileName = uniqueFileName(targetDir, base, ext)
    const dest = path.join(targetDir, fileName)
    if (tools.ffmpeg) {
      const result = await tools.run(tools.ffmpeg, videoStripAudioArgs(sourceFile, dest))
      if (result.code === 0 && existsSync(dest)) return { ok: true, fileName, title }
      if (existsSync(dest)) await unlink(dest).catch(() => {})
    }
    // Sem FFmpeg (ou falhou): copia como está; a projeção toca sempre sem som.
    copyFileSync(sourceFile, dest)
    return { ok: true, fileName, title }
  }
  if (!tools.ffmpeg) return { ok: false, reason: 'ffmpeg_missing' }
  return convertToMp4(sourceFile, targetDir, base, tools, title)
}

async function convertToMp4(sourceFile, targetDir, base, tools, title) {
  const fileName = uniqueFileName(targetDir, base, '.mp4')
  const dest = path.join(targetDir, fileName)
  const result = await tools.run(tools.ffmpeg, videoConvertArgs(sourceFile, dest))
  if (result.code !== 0 || !existsSync(dest)) {
    if (existsSync(dest)) await unlink(dest).catch(() => {})
    return {
      ok: false,
      reason: 'convert_failed',
      details: String(result.stderr || '').trim().split('\n').filter(Boolean).at(-1) || 'ffmpeg-error',
    }
  }
  return { ok: true, fileName, title }
}

/** Remove um vídeo local (nunca toca na API). */
export async function deleteFundoVideo(dir, fileName) {
  const safe = safeVideoFileName(fileName)
  if (!safe) return { ok: false, reason: 'invalid_file' }
  const target = path.join(dir, safe)
  if (!target.startsWith(dir + path.sep)) return { ok: false, reason: 'invalid_path' }
  if (!existsSync(target)) return { ok: true, missing: true }
  await unlink(target)
  return { ok: true, fileName: safe }
}

// Detecção de instalações PIANO coexistentes (NSIS + Snap + Flathub + deb/rpm).
//
// Usuário leigo acaba com 2-3 PIANOs instalados (instaladores independentes,
// user-data separado). No boot e no diagnóstico listamos os canais presentes
// para avisar: "encontramos 2 versões instaladas — desinstale X".
//
// Lógica pura + runners injetáveis → testável com fixtures de stdout.

import { execFile } from 'node:child_process'

// Nota segurança: usamos SEMPRE execFile(command, [args]) — sem shell, sem
// interpolação de string; nomes de pacote são constantes deste módulo.

export const SNAP_PACKAGE = 'louvorja-piano'
export const FLATPAK_ID = 'br.com.pianolouvorja.piano'
/** Canais empacotados considerados para coexistência (dev/portable não contam). */
export const PACKAGED_CHANNELS = ['nsis', 'snap', 'flatpak', 'package']
/** Chaves de registro do Windows com entradas de desinstalação. */
export const WINDOWS_UNINSTALL_KEYS = [
  'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
  'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
  'HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
]
/** Match de DisplayName no registro (LouvorJA - PIANO, louvorja-piano, etc). */
export const WINDOWS_NAME_RE = /louvorja[\s-]*piano|pianolouvorja/i

/** Executa comando com timeout; falha/ausência → '' (app não instalado por ali). */
export function runCommand(command, args, { timeoutMs = 3_000, exec = execFile } = {}) {
  return new Promise((resolve) => {
    exec(command, args, { timeout: timeoutMs, windowsHide: true }, (error, stdout) => {
      resolve(error ? '' : String(stdout ?? ''))
    })
  })
}

/** `snap list` colunas: Name Version Rev Tracking Publisher Notes. */
export function parseSnapList(output, snapPackage = SNAP_PACKAGE) {
  const lines = String(output).split('\n').map((line) => line.trim()).filter(Boolean)
  const entry = lines.find((line) => new RegExp(`^${snapPackage}(\\s|$)`).test(line))
  if (!entry) return null
  const [name, version] = entry.split(/\s+/)
  return { channel: 'snap', source: `snap:${name}`, version: version ?? null }
}

/** `flatpak list --app --columns=application,version` — sem header com `--app`? header presente; filtramos. */
export function parseFlatpakList(output, flatpakId = FLATPAK_ID) {
  const lines = String(output).split('\n').map((line) => line.trim()).filter(Boolean)
  const entry = lines.find((line) => line.split(/\s+/)[0] === flatpakId)
  if (!entry) return null
  const [, version] = entry.split(/\s+/)
  return { channel: 'flatpak', source: `flatpak:${flatpakId}`, version: version ?? null }
}

/** Saída de `reg query <key> /s`: linhas "DisplayName    REG_SZ    LouvorJA - PIANO". */
export function parseWindowsUninstall(output, nameRe = WINDOWS_NAME_RE) {
  const matches = [...String(output).matchAll(/^\s*DisplayName\s+REG_SZ\s+(.+)$/gim)]
  const found = matches.map((m) => m[1].trim()).filter((name) => nameRe.test(name))
  if (!found.length) return null
  return { channel: 'nsis', source: `windows-uninstall:${found[0]}`, version: null }
}

/** Canal da instância atual, pelo caminho do executável. */
export function currentChannel(platform = process.platform, execPath = process.execPath) {
  const p = String(execPath)
  if (p.includes('/snap/')) return 'snap'
  if (p.includes('flatpak')) return 'flatpak'
  if (p.includes('AppData\\Local\\Programs') || p.includes('AppData/Local/Programs')) return 'nsis'
  if (p.includes('node_modules')) return 'dev'
  if (p.includes('/tmp/') || p.includes('\\Temp\\') || p.includes('portable')) return 'portable'
  if (platform === 'linux' && p.includes('/usr/') && !p.includes('/tmp')) return 'package'
  return 'unknown'
}

/**
 * Lista instalações PIANO conhecidas nesta máquina (por usuário/sistema).
 * @returns {Promise<{atual: string, instalacoes: Array<{channel: string, source: string, version: string|null}>, coexistem: boolean}>}
 */
export async function detectCoexistingInstallations({
  platform = process.platform,
  execPath = process.execPath,
  runCmd = runCommand,
  all = true,
} = {}) {
  const instalacoes = []
  if (platform === 'linux' && all) {
    const snap = parseSnapList(await runCmd('snap', ['list']))
    if (snap) instalacoes.push(snap)
    const flatpak = parseFlatpakList(await runCmd('flatpak', ['list', '--app', '--columns=application,version']))
    if (flatpak) instalacoes.push(flatpak)
  }
  if (platform === 'win32' && all) {
    for (const key of WINDOWS_UNINSTALL_KEYS) {
      const nsis = parseWindowsUninstall(await runCmd('reg', ['query', key, '/s', '/f', 'DisplayName', '/v']))
      if (nsis) {
        instalacoes.push(nsis)
        break // 1 entrada NSIS basta (HKCU/HKLM duplicariam a mesma)
      }
    }
  }
  const canais = new Set(instalacoes.map((i) => i.channel))
  const coexistem = canais.size > 1 || (canais.size === 1 && instalacoes.length > 1)
  return { atual: currentChannel(platform, execPath), instalacoes, coexistem }
}

/** Mensagem para o usuário leigo (boot/dialog e diagnóstico). */
export function formatInstallWarning({ instalacoes }, locale = 'pt') {
  const lista = instalacoes.map((i) => `${i.channel} (${i.version ?? 'versão desconhecida'})`).join(', ')
  if (locale.startsWith('pt')) {
    return `Encontramos mais de uma versão do LouvorJA - PIANO instalada neste computador: ${lista}.\n\n` +
      'Isso pode causar abas, dados e atalhos duplicados. Recomendamos manter apenas uma.\n\n' +
      'Deseja abrir o painel de aplicativos instalados para remover as outras versões?'
  }
  return `We found more than one version of LouvorJA - PIANO installed on this computer: ${lista}.\n\n` +
    'This can cause duplicated data and shortcuts. We recommend keeping only one.\n\n' +
    'Open the installed-apps panel to remove the other versions?'
}

/** Destino do painel de desinstalação por plataforma (null = sem painel). */
export function uninstallPanelTarget(platform = process.platform) {
  if (platform === 'win32') return 'ms-settings:appsfeatures'
  return null
}

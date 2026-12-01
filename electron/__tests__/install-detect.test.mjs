// @vitest-environment node
import { describe, expect, it } from 'vitest'

import {
  FLATPAK_ID,
  SNAP_PACKAGE,
  WINDOWS_UNINSTALL_KEYS,
  currentChannel,
  detectCoexistingInstallations,
  formatInstallWarning,
  parseFlatpakList,
  parseSnapList,
  parseWindowsUninstall,
  runCommand,
  uninstallPanelTarget,
} from '../install-detect.mjs'

const SNAP_LIST = `Name          Version   Rev  Tracking     Publisher   Notes
core22        20240408  1380 latest/stable canonical✓  base
louvorja-piano 1.38.0    x1   latest/stable rafaeldias✓ -
gnome-42-2204 0+git 587  141  latest/stable canonical✓ -
`

const FLATPAK_LIST = `org.gnome.Calendar        47.0  stable  flathub system
${FLATPAK_ID}  1.38.1  stable  flathub user
org.mozilla.firefox 134.0 stable flathub system
`

const REG_QUERY = `
HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\{5fcbf2ab-4a2c-4422-8888-1c9d7c00fabc}
    DisplayName    REG_SZ    LouvorJA - PIANO
    DisplayVersion    REG_SZ    1.38.1
    Publisher    REG_SZ    Piano Louvor JA

HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\{deadbeef-0000}
    DisplayName    REG_SZ    Piano Tuner Deluxe
    DisplayVersion    REG_SZ    3.1
`

describe('parseSnapList', () => {
  it('encontra o snap do PIANO com versão', () => {
    expect(parseSnapList(SNAP_LIST)).toEqual({
      channel: 'snap',
      source: `snap:${SNAP_PACKAGE}`,
      version: '1.38.0',
    })
  })
  it('sem snap instalado → null', () => {
    expect(parseSnapList('Name Version Rev Tracking Publisher Notes\ncore22 20240408 1380 latest/stable canonical base')).toBeNull()
    expect(parseSnapList('')).toBeNull()
  })
  it('linha parcial (sem versão) ainda identifica o canal', () => {
    expect(parseSnapList('louvorja-piano')).toEqual({ channel: 'snap', source: `snap:${SNAP_PACKAGE}`, version: null })
  })
})

describe('parseFlatpakList', () => {
  it('encontra o flatpak com versão', () => {
    expect(parseFlatpakList(FLATPAK_LIST)).toEqual({
      channel: 'flatpak',
      source: `flatpak:${FLATPAK_ID}`,
      version: '1.38.1',
    })
  })
  it('sem flatpak → null', () => {
    expect(parseFlatpakList('org.gnome.Calendar 47.0 stable flathub user')).toBeNull()
    expect(parseFlatpakList('')).toBeNull()
  })
})

describe('parseWindowsUninstall', () => {
  it('encontra entrada NSIS do PIANO', () => {
    const result = parseWindowsUninstall(REG_QUERY)
    expect(result).toEqual({
      channel: 'nsis',
      source: 'windows-uninstall:LouvorJA - PIANO',
      version: null,
    })
  })
  it('ignora apps não-PIANO (ex.: Piano Tuner)', () => {
    expect(parseWindowsUninstall('    DisplayName    REG_SZ    Piano Tuner Deluxe\n    DisplayName    REG_SZ    VLC media player')).toBeNull()
    expect(parseWindowsUninstall('')).toBeNull()
  })
})

describe('currentChannel', () => {
  it.each([
    ['/snap/louvorja-piano/x1/louvorja-piano', 'linux', 'snap'],
    ['/home/u/.local/share/flatpak/app/br.com.pianolouvorja.piano/current/active/files/bin/louvorja-piano', 'linux', 'flatpak'],
    ['C:\\Users\\u\\AppData\\Local\\Programs\\louvorja-piano\\LouvorJA - PIANO.exe', 'win32', 'nsis'],
    ['/home/dev/piano-app/node_modules/electron/dist/electron', 'linux', 'dev'],
    ['/tmp/portable/LouvorJA - PIANO.exe', 'win32', 'portable'],
    ['/usr/bin/louvorja-piano', 'linux', 'package'],
    ['/opt/weird/place/piano', 'linux', 'unknown'],
  ])('%s → %s', (execPath, platform, expected) => {
    expect(currentChannel(platform, execPath)).toBe(expected)
  })
})

describe('detectCoexistingInstallations', () => {
  const linuxRunner = {
    snap: () => Promise.resolve(SNAP_LIST),
    flatpak: () => Promise.resolve(FLATPAK_LIST),
    none: () => Promise.resolve(''),
  }

  it('linux com snap+flatpak → coexistem', async () => {
    const runCmd = (command) => Promise.resolve(command === 'snap' ? linuxRunner.snap() : linuxRunner.flatpak())
    const result = await detectCoexistingInstallations({ platform: 'linux', execPath: '/snap/louvorja-piano/x1/piano', runCmd })
    expect(result.coexistem).toBe(true)
    expect(result.atual).toBe('snap')
    expect(result.instalacoes.map((i) => i.channel).sort()).toEqual(['flatpak', 'snap'])
  })

  it('linux com 1 canal → não coexistem', async () => {
    const runCmd = () => Promise.resolve(SNAP_LIST)
    const result = await detectCoexistingInstallations({ platform: 'linux', execPath: '/snap/x/piano', runCmd })
    expect(result.coexistem).toBe(false)
    expect(result.instalacoes).toHaveLength(1)
  })

  it('comandos indisponíveis (falha/ausentes) → lista vazia, sem coexistência', async () => {
    const result = await detectCoexistingInstallations({ platform: 'linux', execPath: '/usr/bin/x', runCmd: () => Promise.resolve('') })
    expect(result).toEqual({ atual: 'package', instalacoes: [], coexistem: false })
  })

  it('win32 com NSIS no registro → detecta 1 canal, sem coexistência', async () => {
    const calls = []
    const runCmd = (command, args) => {
      calls.push(`${command} ${args.join(' ')}`)
      return Promise.resolve(WINDOWS_UNINSTALL_KEYS.some((key) => args.includes(key)) ? REG_QUERY : '')
    }
    const result = await detectCoexistingInstallations({ platform: 'win32', execPath: 'C:\\Users\\u\\AppData\\Local\\Programs\\louvorja-piano\\p.exe', runCmd })
    expect(result.instalacoes).toHaveLength(1)
    expect(result.instalacoes[0].channel).toBe('nsis')
    expect(result.coexistem).toBe(false)
    // Para na 1ª chave que contém o app (não varre HKLM após achar em HKCU).
    expect(calls).toHaveLength(1)
  })
})

describe('formatInstallWarning / uninstallPanelTarget', () => {
  it('pt: lista canais e recomenda remoção', () => {
    const message = formatInstallWarning({ instalacoes: [{ channel: 'snap', source: 'snap:x', version: '1.38.0' }, { channel: 'flatpak', source: 'flatpak:y', version: null }] }, 'pt-BR')
    expect(message).toContain('snap (1.38.0)')
    expect(message).toContain('flatpak (versão desconhecida)')
    expect(message).toContain('manter apenas uma')
  })
  it('não-pt: inglês', () => {
    expect(formatInstallWarning({ instalacoes: [] }, 'en-US')).toContain('more than one version')
  })
  it('painel de apps só no Windows', () => {
    expect(uninstallPanelTarget('win32')).toBe('ms-settings:appsfeatures')
    expect(uninstallPanelTarget('linux')).toBeNull()
    expect(uninstallPanelTarget('darwin')).toBeNull()
  })
})

describe('runCommand', () => {
  it('comando exitoso devolve stdout; inexistente devolve ""', async () => {
    const out = await runCommand(process.execPath, ['-e', 'process.stdout.write("42")'])
    expect(out).toBe('42')
    const missing = await runCommand('comando-que-nao-existe-xyz', [])
    expect(missing).toBe('')
  }, 10_000)
})

// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  findShortcutConflict,
  loadModuleShortcuts,
  matchCtrlShortcut,
  MODULE_SHORTCUT_DEFAULTS,
  MODULE_SHORTCUT_GROUPS,
  setModuleShortcut,
} from '../module-shortcuts'

beforeEach(() => {
  localStorage.clear()
})

describe('Atalhos da Comunidade (editor de letras) — paridade v2.0.0', () => {
  it('defaults: Nova Estrofe = Ctrl+N, Ver Letra = Ctrl+L', () => {
    expect(MODULE_SHORTCUT_DEFAULTS['community.newStanza']).toEqual({ key: 'N' })
    expect(MODULE_SHORTCUT_DEFAULTS['community.showLyric']).toEqual({ key: 'L' })
    expect(loadModuleShortcuts()['community.newStanza']).toEqual({ key: 'N' })
    expect(loadModuleShortcuts()['community.showLyric']).toEqual({ key: 'L' })
  })

  it('mapa de atalhos expõe o grupo community com os dois ids, sem repetir', () => {
    const group = MODULE_SHORTCUT_GROUPS.find((g) => g.id === 'community')
    expect(group).toBeDefined()
    expect(group?.ids).toContain('community.newStanza')
    expect(group?.ids).toContain('community.showLyric')
    const ids = MODULE_SHORTCUT_GROUPS.flatMap((g) => [...g.ids])
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.sort()).toEqual(
      (Object.keys(MODULE_SHORTCUT_DEFAULTS) as string[]).sort(),
    )
  })

  it('Ctrl+N e Ctrl+L casam com os novos ids (sem Ctrl não casa)', () => {
    const map = loadModuleShortcuts()
    const mk = (key: string, ctrl = true) =>
      new KeyboardEvent('keydown', { key, ctrlKey: ctrl }) as KeyboardEvent
    expect(matchCtrlShortcut(mk('n'), map)).toBe('community.newStanza')
    expect(matchCtrlShortcut(mk('L'), map)).toBe('community.showLyric')
    expect(matchCtrlShortcut(mk('n', false), map)).toBeNull()
  })

  it('conflito: teclas já usadas por outros ids são rejeitadas', () => {
    // M e B estão no rodapé (v2.0.0) — novos ids não podem roubar.
    expect(findShortcutConflict('M')).toBe('nav.albumsLetter')
    expect(findShortcutConflict('B')).toBe('nav.bibleLetter')
    expect(setModuleShortcut('community.newStanza', 'M')).toMatchObject({
      ok: false,
      reason: 'conflict',
      conflictId: 'nav.albumsLetter',
    })
    expect(setModuleShortcut('community.showLyric', 'B')).toMatchObject({
      ok: false,
      reason: 'conflict',
    })
  })
})

describe('Atalhos com storage bloqueado (regressão CI #670)', () => {
  it('getItem lançando → loadModuleShortcuts devolve defaults sem lançar', () => {
    const orig = Storage.prototype.getItem
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage bloqueado')
    })
    try {
      const map = loadModuleShortcuts()
      expect(map['community.newStanza']).toEqual({ key: 'N' })
      expect(map['community.showLyric']).toEqual({ key: 'L' })
    } finally {
      Storage.prototype.getItem = orig
    }
  })
})

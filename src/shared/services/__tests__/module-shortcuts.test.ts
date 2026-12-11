// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'

import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'
import { BROWSER_STORAGE_KEYS } from '@shared/constants/storage-keys'

import {
  findShortcutConflict,
  formatCtrlShortcut,
  getHideShortcutBadges,
  getModuleShortcut,
  getShortcutsEnabled,
  loadModuleShortcuts,
  matchCtrlShortcut,
  MODULE_SHORTCUT_DEFAULTS,
  MODULE_SHORTCUT_GROUPS,
  normalizeShortcutKey,
  setHideShortcutBadges,
  setModuleShortcut,
  setShortcutsEnabled,
} from '../module-shortcuts'

beforeEach(() => {
  localStorage.clear()
})

describe('normalizeShortcutKey', () => {
  it('aceita letra e dígito; rejeita o resto', () => {
    expect(normalizeShortcutKey('y')).toBe('Y')
    expect(normalizeShortcutKey('F')).toBe('F')
    expect(normalizeShortcutKey('3')).toBe('3')
    expect(normalizeShortcutKey('Enter')).toBeNull()
    expect(normalizeShortcutKey('')).toBeNull()
  })
})

describe('defaults e persistência', () => {
  it('defaults Y/F/P e formata Ctrl+', () => {
    expect(loadModuleShortcuts()).toEqual(MODULE_SHORTCUT_DEFAULTS)
    expect(formatCtrlShortcut('Y')).toBe('Ctrl+Y')
    expect(getModuleShortcut('albums.youtube').key).toBe('Y')
  })

  it('mapa agrupa todos os ids sem repetir', () => {
    const ids = MODULE_SHORTCUT_GROUPS.flatMap((group) => [...group.ids])
    expect(MODULE_SHORTCUT_GROUPS.find((g) => g.id === 'nav')?.wide).toBe(true)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.sort()).toEqual(
      (Object.keys(MODULE_SHORTCUT_DEFAULTS) as string[]).sort(),
    )
  })

  it('persiste ocultar badges fora do mapa', () => {
    expect(getHideShortcutBadges()).toBe(false)
    expect(setHideShortcutBadges(true)).toBe(true)
    expect(getHideShortcutBadges()).toBe(true)
    expect(setHideShortcutBadges(false)).toBe(false)
  })

  it('atalhos vêm ligados por padrão e o desligar persiste', () => {
    expect(getShortcutsEnabled()).toBe(true)
    expect(setShortcutsEnabled(false)).toBe(false)
    expect(getShortcutsEnabled()).toBe(false)
    expect(setShortcutsEnabled(true)).toBe(true)
    expect(getShortcutsEnabled()).toBe(true)
  })

  it('grava alteração e detecta conflito', () => {
    expect(setModuleShortcut('albums.youtube', 'k')).toEqual({
      ok: true,
      binding: { key: 'K' },
    })
    expect(getModuleShortcut('albums.youtube').key).toBe('K')

    const conflict = setModuleShortcut('albums.playlists', 'k')
    expect(conflict).toEqual({
      ok: false,
      reason: 'conflict',
      conflictId: 'albums.youtube',
    })
    expect(findShortcutConflict('K', 'albums.youtube')).toBeNull()
    expect(findShortcutConflict('K')).toBe('albums.youtube')
  })

  it('rejeita tecla inválida', () => {
    expect(setModuleShortcut('albums.youtube', 'Enter')).toEqual({
      ok: false,
      reason: 'invalid',
    })
  })

  it('ignora lixo no storage e mantém default', () => {
    localStorage.setItem(
      BROWSER_STORAGE_KEYS.userPreferences,
      JSON.stringify({
        [USER_PREFERENCE_KEYS.moduleShortcuts]: {
          'albums.youtube': { key: '??' },
          'albums.playlists': { key: '9' },
        },
      }),
    )
    const map = loadModuleShortcuts()
    expect(map['albums.youtube'].key).toBe('Y')
    expect(map['albums.playlists'].key).toBe('9')
  })
})

describe('matchCtrlShortcut', () => {
  it('só Ctrl+tecla sem Alt/Meta/Shift', () => {
    const map = loadModuleShortcuts()
    expect(
      matchCtrlShortcut(
        new KeyboardEvent('keydown', { key: '1', ctrlKey: true }),
        map,
      ),
    ).toBe('nav.home')
    expect(
      matchCtrlShortcut(
        new KeyboardEvent('keydown', { key: '2', ctrlKey: true }),
        map,
      ),
    ).toBe('nav.albums')
    expect(
      matchCtrlShortcut(
        new KeyboardEvent('keydown', { key: 'm', ctrlKey: true }),
        map,
      ),
    ).toBe('nav.albumsLetter')
    expect(
      matchCtrlShortcut(
        new KeyboardEvent('keydown', { key: '5', ctrlKey: true }),
        map,
      ),
    ).toBe('nav.bible')
    expect(
      matchCtrlShortcut(
        new KeyboardEvent('keydown', { key: 'b', ctrlKey: true }),
        map,
      ),
    ).toBe('nav.bibleLetter')
    expect(
      matchCtrlShortcut(
        new KeyboardEvent('keydown', { key: '7', ctrlKey: true }),
        map,
      ),
    ).toBe('nav.settings')
    expect(
      matchCtrlShortcut(
        new KeyboardEvent('keydown', { key: 'y', ctrlKey: true }),
        map,
      ),
    ).toBe('albums.youtube')
    expect(
      matchCtrlShortcut(
        new KeyboardEvent('keydown', { key: 'f', ctrlKey: true }),
        map,
      ),
    ).toBe('albums.fundosMusicais')
    expect(
      matchCtrlShortcut(
        new KeyboardEvent('keydown', { key: 'p', ctrlKey: true }),
        map,
      ),
    ).toBe('albums.playlists')
    expect(
      matchCtrlShortcut(
        new KeyboardEvent('keydown', { key: 'h', ctrlKey: true }),
        map,
      ),
    ).toBe('utilities.clock')
    expect(
      matchCtrlShortcut(
        new KeyboardEvent('keydown', { key: 'c', ctrlKey: true }),
        map,
      ),
    ).toBe('utilities.timer')
    expect(
      matchCtrlShortcut(
        new KeyboardEvent('keydown', { key: 'd', ctrlKey: true }),
        map,
      ),
    ).toBe('utilities.countdown')
    expect(
      matchCtrlShortcut(
        new KeyboardEvent('keydown', { key: 's', ctrlKey: true }),
        map,
      ),
    ).toBe('utilities.random')
    expect(
      matchCtrlShortcut(
        new KeyboardEvent('keydown', { key: 'e', ctrlKey: true }),
        map,
      ),
    ).toBe('utilities.sabbathSchool')
    expect(
      matchCtrlShortcut(
        new KeyboardEvent('keydown', { key: 'a', ctrlKey: true }),
        map,
      ),
    ).toBe('utilities.announcements')
    expect(
      matchCtrlShortcut(
        new KeyboardEvent('keydown', { key: 't', ctrlKey: true }),
        map,
      ),
    ).toBe('settings.transmission')
    expect(
      matchCtrlShortcut(
        new KeyboardEvent('keydown', { key: 'r', ctrlKey: true }),
        map,
      ),
    ).toBe('settings.remote')
    expect(
      matchCtrlShortcut(
        new KeyboardEvent('keydown', { key: 'o', ctrlKey: true }),
        map,
      ),
    ).toBe('settings.palco')
    expect(
      matchCtrlShortcut(
        new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, shiftKey: true }),
        map,
      ),
    ).toBeNull()
    expect(
      matchCtrlShortcut(new KeyboardEvent('keydown', { key: 'y' }), map),
    ).toBeNull()
  })
})

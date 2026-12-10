// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import { usePlaylistPanelStore } from '@modules/albums/stores/usePlaylistPanelStore'
import {
  installCoreModuleShortcutActions,
  registerModuleShortcutAction,
  runRegisteredShortcut,
} from '../useModuleShortcuts'

describe('registry de atalhos de módulo', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('registra e executa ação', async () => {
    const spy = vi.fn()
    const stop = registerModuleShortcutAction('albums.youtube', spy)
    await expect(runRegisteredShortcut('albums.youtube')).resolves.toBe(true)
    expect(spy).toHaveBeenCalledOnce()
    stop()
    await expect(runRegisteredShortcut('albums.youtube')).resolves.toBe(false)
  })

  it('installCore: YouTube/Fundos navegam; Playlists abre painel', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', name: 'home', component: { template: '<div />' } },
        { path: '/albums', name: 'albums', component: { template: '<div />' } },
        {
          path: '/albums/youtube',
          name: 'albums-youtube',
          component: { template: '<div />' },
        },
        {
          path: '/albums/fundos-musicais',
          name: 'albums-fundos-musicais',
          component: { template: '<div />' },
        },
        { path: '/', name: 'home', component: { template: '<div />' } },
        { path: '/albums', name: 'albums', component: { template: '<div />' } },
        {
          path: '/community',
          name: 'community',
          component: { template: '<div />' },
        },
        { path: '/liturgy', name: 'liturgy', component: { template: '<div />' } },
        { path: '/bible', name: 'bible', component: { template: '<div />' } },
        {
          path: '/utilities',
          name: 'utilities',
          component: { template: '<div />' },
        },
        {
          path: '/settings/appearance',
          name: 'settings-appearance',
          component: { template: '<div />' },
        },
        {
          path: '/utilities/clock',
          name: 'utilities-clock',
          component: { template: '<div />' },
        },
        {
          path: '/utilities/timer',
          name: 'utilities-timer',
          component: { template: '<div />' },
        },
        {
          path: '/utilities/countdown',
          name: 'utilities-countdown',
          component: { template: '<div />' },
        },
        {
          path: '/utilities/random',
          name: 'utilities-random',
          component: { template: '<div />' },
        },
        {
          path: '/utilities/sabbath-school',
          name: 'utilities-sabbath-school',
          component: { template: '<div />' },
        },
        {
          path: '/utilities/announcements',
          name: 'utilities-announcements',
          component: { template: '<div />' },
        },
        {
          path: '/settings/transmission',
          name: 'settings-transmission',
          component: { template: '<div />' },
        },
        {
          path: '/settings/remote',
          name: 'settings-remote',
          component: { template: '<div />' },
        },
        {
          path: '/settings/palco',
          name: 'settings-palco',
          component: { template: '<div />' },
        },
      ],
    })
    await router.push('/')
    await router.isReady()

    const stop = installCoreModuleShortcutActions(router)

    await runRegisteredShortcut('nav.home')
    expect(router.currentRoute.value.path).toBe('/')
    await runRegisteredShortcut('nav.albums')
    expect(router.currentRoute.value.path).toBe('/albums')
    await runRegisteredShortcut('nav.albumsLetter')
    expect(router.currentRoute.value.path).toBe('/albums')
    await runRegisteredShortcut('nav.bible')
    expect(router.currentRoute.value.path).toBe('/bible')

    const { subscribeBibleSmartSearch } = await import(
      '@modules/bible/services/bible-smart-search-bridge'
    )
    // Sem listener: pedido fica pendente até a view montar.
    await runRegisteredShortcut('nav.bibleLetter')
    expect(router.currentRoute.value.path).toBe('/bible')
    const openSearch = vi.fn()
    const stopSearch = subscribeBibleSmartSearch(openSearch)
    expect(openSearch).toHaveBeenCalledTimes(1)
    stopSearch()

    const openAgain = vi.fn()
    const stopAgain = subscribeBibleSmartSearch(openAgain)
    await runRegisteredShortcut('nav.bibleLetter')
    expect(openAgain).toHaveBeenCalledTimes(1)
    stopAgain()

    await runRegisteredShortcut('nav.utilities')
    expect(router.currentRoute.value.path).toBe('/utilities')
    await runRegisteredShortcut('nav.settings')
    expect(router.currentRoute.value.path).toBe('/settings/appearance')

    await runRegisteredShortcut('albums.youtube')
    expect(router.currentRoute.value.name).toBe('albums-youtube')

    await runRegisteredShortcut('albums.fundosMusicais')
    expect(router.currentRoute.value.name).toBe('albums-fundos-musicais')

    await runRegisteredShortcut('albums.playlists')
    await nextTick()
    expect(usePlaylistPanelStore().open).toBe(true)
    expect(router.currentRoute.value.name).toBe('albums')

    await runRegisteredShortcut('utilities.clock')
    expect(router.currentRoute.value.name).toBe('utilities-clock')
    await runRegisteredShortcut('utilities.timer')
    expect(router.currentRoute.value.name).toBe('utilities-timer')
    await runRegisteredShortcut('utilities.countdown')
    expect(router.currentRoute.value.name).toBe('utilities-countdown')
    await runRegisteredShortcut('utilities.random')
    expect(router.currentRoute.value.name).toBe('utilities-random')
    await runRegisteredShortcut('utilities.sabbathSchool')
    expect(router.currentRoute.value.name).toBe('utilities-sabbath-school')
    await runRegisteredShortcut('utilities.announcements')
    expect(router.currentRoute.value.name).toBe('utilities-announcements')
    await runRegisteredShortcut('settings.transmission')
    expect(router.currentRoute.value.name).toBe('settings-transmission')
    await runRegisteredShortcut('settings.remote')
    expect(router.currentRoute.value.name).toBe('settings-remote')
    await runRegisteredShortcut('settings.palco')
    expect(router.currentRoute.value.name).toBe('settings-palco')

    stop()
  })
})

// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const projection = vi.hoisted(() => ({
  isProjectionModuleOpen: vi.fn(() => false),
  openProjectionModule: vi.fn(async () => true),
  closeWallpaperProjection: vi.fn(),
}))
vi.mock('@shared/composables/useProjectionWindow', () => projection)

const modes = vi.hoisted(() => ({
  value: {
    system: { continuous: false, order: 'sequential', autoVideo: false },
    user: { continuous: false, order: 'sequential', autoVideo: false },
  } as Record<string, { continuous: boolean; order: string; autoVideo: boolean }>,
}))
vi.mock('../../services/fundos-play-mode', () => ({ loadFundoPlayModes: () => modes.value }))

const records = new Map<string, unknown>()
const fundosVideo = {
  list: vi.fn(async () => ({
    ok: true,
    systemFiles: [{ fileName: '01-outono-na-floresta.mp4', bytes: 10, modifiedAt: 1 }],
    userFiles: [{ fileName: 'meu-ceu.mp4', bytes: 20, modifiedAt: 2 }],
  })),
  downloadSystem: vi.fn(async () => ({ ok: true })),
  cancelDownload: vi.fn(async () => ({ ok: true })),
  onDownloadProgress: vi.fn(),
  importUserFile: vi.fn(async () => ({ ok: true, fileName: 'novo.mp4' })),
  importUserYoutube: vi.fn(async () => ({ ok: true, fileName: 'yt.mp4' })),
  deleteUser: vi.fn(async () => ({ ok: true })),
  deleteSystem: vi.fn(async () => ({ ok: true })),
}
const bridge = {
  fundosVideo,
  workspace: {
    getRecord: vi.fn(async (name: string) => records.get(name) ?? null),
    saveRecord: vi.fn(async (name: string, data: unknown) => {
      // Como o IPC do Electron: Proxy do Vue não é clonável.
      records.set(name, structuredClone(data))
      return true
    }),
  },
  projection: { listPopupModules: vi.fn(async () => [] as string[]) },
}
vi.mock('@shared/services/desktop-bridge', () => ({ getDesktopBridge: () => bridge }))

import { nextTick } from 'vue'
import { flushPromises } from '@vue/test-utils'

import { useFundosVideoStore } from '../useFundosVideoStore'
import { useFundosMusicaisPlayerStore } from '../useFundosMusicaisPlayerStore'
import { FUNDOS_VIDEO_RUNTIME_RECORD } from '../../services/fundos-video-runtime'

describe('useFundosVideoStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    records.clear()
    vi.clearAllMocks()
    projection.isProjectionModuleOpen.mockReturnValue(false)
    projection.openProjectionModule.mockResolvedValue(true)
    bridge.projection.listPopupModules.mockResolvedValue([])
    modes.value.system = { continuous: false, order: 'sequential', autoVideo: false }
    modes.value.user = { continuous: false, order: 'sequential', autoVideo: false }
  })

  it('reprodução contínua do painel que toca: os vídeos seguem a mesma ordem', async () => {
    modes.value.system = { continuous: true, order: 'shuffle', autoVideo: false }
    const player = useFundosMusicaisPlayerStore()
    const store = useFundosVideoStore()
    await store.reload()
    player.playingKey = 'system:hino.mp3'
    await store.project(store.systemItems[0])
    expect(records.get(FUNDOS_VIDEO_RUNTIME_RECORD)).toMatchObject({
      playlist: [
        'modulos/fundos-musicais/sistemas/01-outono-na-floresta.mp4',
        'modulos/fundos-musicais/usuario/meu-ceu.mp4',
      ],
      order: 'shuffle',
    })
    expect(store.isSequence).toBe(true)

    // Desligou a contínua: volta ao loop no mesmo vídeo.
    modes.value.system = { continuous: false, order: 'shuffle', autoVideo: false }
    await store.applyModes()
    expect(records.get(FUNDOS_VIDEO_RUNTIME_RECORD)).toMatchObject({ playlist: null })
  })

  it('vídeo automático: projeta ao tocar o fundo e para junto', async () => {
    modes.value.system = { continuous: false, order: 'sequential', autoVideo: true }
    const player = useFundosMusicaisPlayerStore()
    const store = useFundosVideoStore()
    player.playingKey = 'system:hino.mp3'
    await nextTick()
    await flushPromises()
    expect(store.isProjecting).toBe(true)
    expect(store.autoStarted).toBe(true)
    expect(store.projectingPath).toBe('modulos/fundos-musicais/sistemas/01-outono-na-floresta.mp4')

    player.playingKey = null
    await nextTick()
    await flushPromises()
    expect(store.isProjecting).toBe(false)
  })

  it('sem vídeo automático, tocar o fundo não projeta e vídeo manual não para com o fundo', async () => {
    const player = useFundosMusicaisPlayerStore()
    const store = useFundosVideoStore()
    await store.reload()
    player.playingKey = 'system:hino.mp3'
    await nextTick()
    await flushPromises()
    expect(store.isProjecting).toBe(false)
    await store.project(store.userItems[0])
    player.playingKey = null
    await nextTick()
    await flushPromises()
    expect(store.isProjecting).toBe(true)
  })

  it('estado "projetando" que sobrou de outra sessão é limpo ao abrir', async () => {
    records.set(FUNDOS_VIDEO_RUNTIME_RECORD, { active: true, relativePath: 'x.mp4', ownsLayer: true })
    const store = useFundosVideoStore()
    await store.reload()
    expect(store.isProjecting).toBe(false)
    expect(records.get(FUNDOS_VIDEO_RUNTIME_RECORD)).toMatchObject({ active: false })
  })

  it('vídeo automático sem nenhum vídeo baixado avisa', async () => {
    modes.value.user = { continuous: false, order: 'sequential', autoVideo: true }
    fundosVideo.list.mockResolvedValueOnce({ ok: true, systemFiles: [], userFiles: [] })
    const player = useFundosMusicaisPlayerStore()
    const store = useFundosVideoStore()
    player.playingKey = 'user:x.mp3'
    await nextTick()
    await flushPromises()
    expect(store.isProjecting).toBe(false)
    expect(store.message).toContain('Vídeo automático')
  })

  it('vídeo automático em Aleatório começa por um sorteado (mesmo sem reprodução contínua)', async () => {
    modes.value.system = { continuous: false, order: 'shuffle', autoVideo: true }
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    const player = useFundosMusicaisPlayerStore()
    const store = useFundosVideoStore()
    player.playingKey = 'system:hino.mp3'
    await nextTick()
    await flushPromises()
    expect(store.projectingPath).toBe('modulos/fundos-musicais/usuario/meu-ceu.mp4')
    vi.restoreAllMocks()
  })

  it('lista os 7 padrões (baixados ou não) e os do usuário', async () => {
    const store = useFundosVideoStore()
    await store.reload()
    expect(store.systemItems).toHaveLength(7)
    expect(store.systemItems[0]).toMatchObject({
      title: 'Outono na floresta',
      downloaded: true,
      relativePath: 'modulos/fundos-musicais/sistemas/01-outono-na-floresta.mp4',
    })
    expect(store.systemItems[1].downloaded).toBe(false)
    expect(store.userItems[0]).toMatchObject({
      title: 'Meu ceu',
      relativePath: 'modulos/fundos-musicais/usuario/meu-ceu.mp4',
    })
  })

  it('projetar sem papel de parede abre a camada e marca que é dona dela', async () => {
    const store = useFundosVideoStore()
    await store.reload()
    await expect(store.project(store.systemItems[0])).resolves.toBe(true)
    expect(projection.openProjectionModule).toHaveBeenCalledWith('wallpaper')
    expect(records.get(FUNDOS_VIDEO_RUNTIME_RECORD)).toMatchObject({
      active: true,
      relativePath: 'modulos/fundos-musicais/sistemas/01-outono-na-floresta.mp4',
      ownsLayer: true,
      playlist: null,
    })
    expect(store.projectingItem?.title).toBe('Outono na floresta')

    await store.stop()
    expect(projection.closeWallpaperProjection).toHaveBeenCalledTimes(1)
    expect(store.isProjecting).toBe(false)
  })

  it('com papel de parede no ar: não reabre e, ao parar, não fecha a camada', async () => {
    projection.isProjectionModuleOpen.mockReturnValue(true)
    records.set('papel-de-parede-prefs', { sessionDesired: true })
    const store = useFundosVideoStore()
    await store.reload()
    await store.project(store.userItems[0])
    expect(projection.openProjectionModule).not.toHaveBeenCalled()
    expect(records.get(FUNDOS_VIDEO_RUNTIME_RECORD)).toMatchObject({ ownsLayer: false })
    await store.toggle(store.userItems[0])
    expect(projection.closeWallpaperProjection).not.toHaveBeenCalled()
    expect(store.isProjecting).toBe(false)
  })

  it('trocar de vídeo mantém quem é dono da camada', async () => {
    const store = useFundosVideoStore()
    await store.reload()
    await store.project(store.systemItems[0])
    projection.isProjectionModuleOpen.mockReturnValue(true)
    await store.project(store.userItems[0])
    expect(records.get(FUNDOS_VIDEO_RUNTIME_RECORD)).toMatchObject({
      ownsLayer: true,
      relativePath: 'modulos/fundos-musicais/usuario/meu-ceu.mp4',
    })
  })

  it('sem tela de projeção não fica marcado como projetando', async () => {
    projection.openProjectionModule.mockResolvedValue(false)
    const store = useFundosVideoStore()
    await store.reload()
    await expect(store.project(store.systemItems[0])).resolves.toBe(false)
    expect(store.isProjecting).toBe(false)
    expect(store.message).toContain('Nenhuma tela')
    await expect(store.project(store.systemItems[1])).resolves.toBe(false)
  })

  it('baixa padrão com caminho da VPS e avisa falha', async () => {
    const store = useFundosVideoStore()
    await store.reload()
    await store.downloadSystem(store.systemItems[1])
    expect(fundosVideo.downloadSystem).toHaveBeenCalledWith(
      'modulos/fundos-musicais/sistemas/02-litoral.mp4',
      '02-litoral.mp4',
    )
    fundosVideo.downloadSystem.mockResolvedValueOnce({ ok: false, reason: 'http_404' } as never)
    await store.downloadSystem(store.systemItems[1])
    expect(store.message).toContain('Litoral')
    expect(store.downloading).toEqual({})
  })

  it('importa arquivo e YouTube, com mensagens de erro', async () => {
    const store = useFundosVideoStore()
    await expect(store.importFile()).resolves.toBe('novo.mp4')
    await expect(store.importYoutube(' https://youtu.be/x ')).resolves.toBe('yt.mp4')
    expect(fundosVideo.importUserYoutube).toHaveBeenCalledWith('https://youtu.be/x')
    fundosVideo.importUserFile.mockResolvedValueOnce({ ok: false, reason: 'cancelled' } as never)
    await expect(store.importFile()).resolves.toBeNull()
    expect(store.message).toBe('')
    fundosVideo.importUserYoutube.mockResolvedValueOnce({ ok: false, reason: 'invalid_url' } as never)
    await store.importYoutube('x')
    expect(store.message).toBe('Link do YouTube inválido.')
  })

  it('excluir o vídeo projetado para a projeção antes', async () => {
    const store = useFundosVideoStore()
    await store.reload()
    await store.project(store.userItems[0])
    await store.remove(store.userItems[0])
    expect(store.isProjecting).toBe(false)
    expect(fundosVideo.deleteUser).toHaveBeenCalledWith('meu-ceu.mp4')
    await store.remove(store.systemItems[0])
    expect(fundosVideo.deleteSystem).toHaveBeenCalledWith('01-outono-na-floresta.mp4')
  })
})

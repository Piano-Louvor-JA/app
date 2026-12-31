// @vitest-environment jsdom
// Fundo iniciado pela liturgia não projeta o "Vídeo automático"; só a setinha projeta.
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ open: false, openModule: vi.fn() }))

vi.mock('@shared/composables/useProjectionWindow', () => ({
  closeWallpaperProjection: () => {
    mocks.open = false
  },
  isProjectionModuleOpen: () => mocks.open,
  openProjectionModule: mocks.openModule,
}))
vi.mock('../../services/fundos-play-mode', () => {
  const mode = { continuous: false, order: 'sequential', autoVideo: true }
  return { loadFundoPlayModes: () => ({ system: mode, user: mode }) }
})
vi.mock('../../services/fundos-video-runtime', () => ({
  INACTIVE_FUNDOS_VIDEO: { active: false, relativePath: null, ownsLayer: false, playlist: null },
  readFundosVideoRuntime: async () => ({ active: false, relativePath: null, ownsLayer: false, playlist: null }),
  writeFundosVideoRuntime: async () => {},
}))
vi.mock('@shared/services/desktop-bridge', async (original) => ({
  ...(await original<object>()),
  getDesktopBridge: () => ({
    fundosVideo: { list: async () => ({ ok: true, systemFiles: [], userFiles: [{ fileName: 'v.mp4', bytes: 1 }] }) },
  }),
}))

import { useFundosMusicaisPlayerStore } from '../useFundosMusicaisPlayerStore'
import { useFundosVideoStore } from '../useFundosVideoStore'

const track = (fileName: string) => ({ scope: 'user' as const, fileName, title: fileName })
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

beforeEach(() => {
  mocks.open = false
  mocks.openModule.mockReset().mockImplementation(async () => (mocks.open = true))
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  setActivePinia(createPinia())
})

describe('vídeo de fundo com o fundo musical da liturgia', () => {
  it('não projeta sozinho; a setinha projeta e o vídeo para com o fundo', async () => {
    const player = useFundosMusicaisPlayerStore()
    const video = useFundosVideoStore()
    await player.toggleTrack(track('a.mp3'), undefined, { manualVideo: true })
    await settle()
    expect(video.isProjecting).toBe(false)

    expect(await video.projectForMusic()).toBe(true)
    expect(video.isProjecting).toBe(true)

    player.stop()
    await settle()
    expect(video.isProjecting).toBe(false)
  })

  it('pela tela Fundos Musicais o vídeo automático continua valendo', async () => {
    const player = useFundosMusicaisPlayerStore()
    const video = useFundosVideoStore()
    await player.toggleTrack(track('a.mp3'), undefined, { manualVideo: true })
    await settle()
    await player.toggleTrack(track('b.mp3'))
    await settle()
    expect(video.isProjecting).toBe(true)
    player.stop()
    await settle()
  })
})

// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const closeTransparent = vi.fn(async () => true)
const listPopupModules = vi.fn(async () => [] as string[])

vi.mock('@shared/services/desktop-bridge', () => ({
  getDesktopBridge: () => ({
    projection: { closeTransparent, listPopupModules },
  }),
}))

vi.mock('@modules/settings/services/display-service', () => ({
  listSystemDisplays: vi.fn(async () => [{ id: 1 }]),
  listExtendedDisplays: vi.fn(() => [{ id: 1 }]),
}))

vi.mock('@modules/settings/services/projection-preferences', () => ({
  loadProjectionSettings: vi.fn(() => ({ targetDisplayIds: [1] })),
}))

vi.mock('@shared/composables/useProjectionWindow', () => ({
  openProjectionPopupWindow: vi.fn(() => ({ closed: false, close: vi.fn() })),
}))

const readOverlayRuntime = vi.fn()
const publishOverlayRuntime = vi.fn()
const clearOverlayRuntime = vi.fn()

vi.mock('../../services/overlay-runtime', async () => {
  const actual = await vi.importActual<typeof import('../../services/overlay-runtime')>(
    '../../services/overlay-runtime',
  )
  return {
    ...actual,
    readOverlayRuntime: (...args: unknown[]) => readOverlayRuntime(...args),
    publishOverlayRuntime: (...args: unknown[]) => publishOverlayRuntime(...args),
    clearOverlayRuntime: (...args: unknown[]) => clearOverlayRuntime(...args),
  }
})

function inactiveRuntime() {
  return {
    active: false,
    itemId: '',
    text: '',
    textColor: '#fff',
    fontId: '',
    fontFamily: 'sans-serif',
    fontSize: 72,
    textX: 0.5,
    textY: 0.2,
    imageRelativePath: '',
    imageX: 0.5,
    imageY: 0.5,
    imageScale: 1,
    videoRelativePath: '',
    videoX: 0.5,
    videoY: 0.5,
    videoScale: 1,
    loopVideo: true,
    clockEnabled: false,
    clockShowSeconds: false,
    clockFormat24h: true,
    clockFontId: '',
    clockFontFamily: 'sans-serif',
    clockFontSize: 64,
    clockColor: '#fff',
    clockBold: true,
    clockX: 0.5,
    clockY: 0.1,
  }
}

describe('useAnnouncementsOverlay', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    listPopupModules.mockResolvedValue([])
    readOverlayRuntime.mockReturnValue(inactiveRuntime())
    const { stopOverlayProjection } = await import('../useAnnouncementsOverlay')
    stopOverlayProjection()
    vi.clearAllMocks()
    listPopupModules.mockResolvedValue([])
    readOverlayRuntime.mockReturnValue(inactiveRuntime())
  })

  it('stopOverlayProjection pede ao main para fechar overlays órfãos', async () => {
    const { stopOverlayProjection } = await import('../useAnnouncementsOverlay')
    stopOverlayProjection()
    expect(closeTransparent).toHaveBeenCalled()
  })

  it('play/stop é toggle: start marca item e stop limpa', async () => {
    const mod = await import('../useAnnouncementsOverlay')

    const item = {
      id: 'ov-1',
      kind: 'overlay' as const,
      title: 'T',
      createdAt: 1,
      updatedAt: 1,
      authorName: '',
      inCarousel: false,
      text: 'ola',
      textColor: '#fff',
      fontId: '',
      fontFamily: 'sans-serif',
      fontSize: 72,
      textX: 0.5,
      textY: 0.2,
      imageFile: null,
      imageX: 0.5,
      imageY: 0.5,
      imageScale: 1,
      videoFile: null,
      videoX: 0.5,
      videoY: 0.5,
      videoScale: 1,
      loopVideo: true,
      clockEnabled: false,
      clockShowSeconds: false,
      clockFormat24h: true,
      clockFontId: '',
      clockFontFamily: 'sans-serif',
      clockFontSize: 64,
      clockColor: '#fff',
      clockBold: true,
      clockX: 0.5,
      clockY: 0.1,
    }

    const ok = await mod.startOverlayProjection(item)
    expect(ok).toBe(true)
    expect(mod.isOverlayProjecting('ov-1')).toBe(true)

    mod.stopOverlayProjection()
    expect(mod.isOverlayProjecting('ov-1')).toBe(false)
    expect(closeTransparent).toHaveBeenCalled()
  })

  it('syncFromWindows recupera item quando main ainda tem overlay', async () => {
    listPopupModules.mockResolvedValue(['announcements-overlay'])
    readOverlayRuntime.mockReturnValue({
      ...inactiveRuntime(),
      active: true,
      itemId: 'ov-sync',
      text: 'x',
    })

    const { syncProjectingFromWindows, isOverlayProjecting } = await import('../useAnnouncementsOverlay')
    await syncProjectingFromWindows()
    expect(isOverlayProjecting('ov-sync')).toBe(true)
  })
})

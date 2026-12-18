// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const records = new Map<string, unknown>()
vi.mock('@shared/services/desktop-bridge', () => ({
  getDesktopBridge: () => ({
    workspace: { getRecord: vi.fn(async (name: string) => records.get(name) ?? null) },
    papelDeParede: { readComposedDesign: vi.fn(async () => ({ ok: false })) },
  }),
}))
vi.mock('@shared/services/workspace-api', () => ({
  resolveMediaUrl: (relative: string) => `local://media/${relative}`,
}))
vi.mock('@shared/services/font-loader', () => ({ loadLocalFont: vi.fn() }))

import WallpaperProjectionView from '../WallpaperProjectionView.vue'

describe('WallpaperProjectionView — vídeo de fundo', () => {
  afterEach(() => {
    records.clear()
    vi.useRealTimers()
  })

  it('mostra o vídeo mudo em loop por cima do papel de parede', async () => {
    records.set('papel-de-parede-prefs', { selectedRelativePath: 'modulos/papel-de-parede-projecao/a.png' })
    records.set('fundos-video-runtime', {
      active: true,
      relativePath: 'modulos/fundos-musicais/sistemas/01-outono-na-floresta.mp4',
    })
    const wrapper = mount(WallpaperProjectionView)
    await flushPromises()
    const video = wrapper.get('[data-testid="fundo-video"]')
    expect(video.attributes('src')).toBe('local://media/modulos/fundos-musicais/sistemas/01-outono-na-floresta.mp4')
    expect(video.attributes()).toHaveProperty('loop')
    expect((video.element as HTMLVideoElement).muted).toBe(true)
    expect(wrapper.find('img.wallpaper-projection__img').exists()).toBe(true)
    wrapper.unmount()
  })

  it('sem papel de parede e sem vídeo mostra o vazio; vídeo parado some na próxima leitura', async () => {
    vi.useFakeTimers()
    records.set('fundos-video-runtime', { active: true, relativePath: 'modulos/fundos-musicais/usuario/x.mp4' })
    const wrapper = mount(WallpaperProjectionView)
    await flushPromises()
    expect(wrapper.find('[data-testid="fundo-video"]').exists()).toBe(true)
    expect(wrapper.find('.wallpaper-projection__empty').exists()).toBe(false)

    records.set('fundos-video-runtime', { active: false, relativePath: null })
    await vi.advanceTimersByTimeAsync(1600)
    await flushPromises()
    expect(wrapper.find('.wallpaper-projection__empty').exists()).toBe(true)
    wrapper.unmount()
  })
})

describe('WallpaperProjectionView — fila de vídeos (reprodução contínua)', () => {
  afterEach(() => records.clear())

  it('sem loop: ao terminar, toca o próximo da fila e volta ao início', async () => {
    records.set('fundos-video-runtime', {
      active: true,
      relativePath: 'v/b.mp4',
      playlist: ['v/a.mp4', 'v/b.mp4', 'v/c.mp4'],
      order: 'sequential',
      seed: 5,
    })
    const wrapper = mount(WallpaperProjectionView)
    await flushPromises()
    const current = () => wrapper.findAll('[data-testid="fundo-video"]').at(-1)!
    expect(current().attributes('src')).toBe('local://media/v/b.mp4')
    expect(current().attributes()).not.toHaveProperty('loop')
    await current().trigger('ended')
    expect(current().attributes('src')).toBe('local://media/v/c.mp4')
    await current().trigger('ended')
    expect(current().attributes('src')).toBe('local://media/v/a.mp4')
    wrapper.unmount()
  })
})

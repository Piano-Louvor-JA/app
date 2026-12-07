// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => `${key} ${JSON.stringify(params ?? {})}` }),
}))

import type { VideoCompatProgress } from '@shared/types/desktop-bridge'
import VideoCompatBanner from '../VideoCompatBanner.vue'

describe('VideoCompatBanner', () => {
  let emit: (progress: VideoCompatProgress) => void
  const unsubscribe = vi.fn()

  beforeEach(() => {
    vi.useFakeTimers()
    ;(window as unknown as { louvorja: unknown }).louvorja = {
      media: {
        onVideoCompatProgress: (callback: (progress: VideoCompatProgress) => void) => {
          emit = callback
          return unsubscribe
        },
      },
    }
  })

  afterEach(() => {
    vi.useRealTimers()
    delete (window as unknown as { louvorja?: unknown }).louvorja
    unsubscribe.mockClear()
  })

  it('mostra o progresso da conversão e some ao terminar', async () => {
    const wrapper = mount(VideoCompatBanner)
    expect(wrapper.find('[data-test="video-compat-converting"]').exists()).toBe(false)

    emit({ state: 'converting', file: '/v/Culto.mp4', percent: 42 })
    await wrapper.vm.$nextTick()
    const banner = wrapper.get('[data-test="video-compat-converting"]')
    expect(banner.text()).toContain('videoCompat.loading')
    expect(banner.text()).toContain('videoCompat.converting')
    expect(banner.text()).toContain('42%')
    expect(banner.text()).toContain('Culto.mp4')
    expect(banner.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('42')

    emit({ state: 'done', file: '/v/Culto.mp4', percent: 100 })
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-test="video-compat-converting"]').exists()).toBe(false)
    wrapper.unmount()
    expect(unsubscribe).toHaveBeenCalled()
  })

  it('falha mostra aviso com o nome do arquivo por alguns segundos', async () => {
    const wrapper = mount(VideoCompatBanner)
    emit({ state: 'converting', file: 'C:\\v\\Aviso.wmv', percent: 10 })
    emit({ state: 'error', file: 'C:\\v\\Aviso.wmv' })
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-test="video-compat-failed"]').text()).toContain('"name":"Aviso.wmv"')
    vi.advanceTimersByTime(8000)
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-test="video-compat-failed"]').exists()).toBe(false)
  })

  it('fora do desktop não quebra', () => {
    delete (window as unknown as { louvorja?: unknown }).louvorja
    expect(() => mount(VideoCompatBanner).unmount()).not.toThrow()
  })
})

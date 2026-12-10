import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

/**
 * Repro Rafael (05/12/2026): vozes Homens/Mulheres (auxLyric) não
 * renderizaram na projeção. Mount REAL do MediaProjectionView com
 * runtime contendo auxLyric — valida o elo render da popup
 * (localStorage + BroadcastChannel, mesmos canais do app real).
 */
import MediaProjectionView from '../../views/MediaProjectionView.vue'
import { MEDIA_RUNTIME_STORAGE_KEY, MEDIA_RUNTIME_CHANNEL } from '../../services/media-runtime'
import { DEFAULT_MEDIA_PROJECTION } from '../../types/media'

const base = {
  ...DEFAULT_MEDIA_PROJECTION,
  active: true,
  title: 'A Minha Esperança',
  lyric: 'Se a vida apresenta\nmotivos pra desanimar',
  auxLyric: 'Mulheres:',
  seq: 1,
}

describe('MediaProjectionView: RF-3 vozes (auxLyric)', () => {
  it('renderiza linha de vozes abaixo da letra quando auxLyric presente', async () => {
    localStorage.setItem(MEDIA_RUNTIME_STORAGE_KEY, JSON.stringify(base))
    const wrapper = mount(MediaProjectionView)
    const ch = new BroadcastChannel(MEDIA_RUNTIME_CHANNEL)
    ch.postMessage({ ...base, seq: 2 })
    ch.close()
    await new Promise((r) => setTimeout(r, 200))
    await wrapper.vm.$nextTick()
    const aux = wrapper.find('.media-projection__lyric-aux')
    expect(aux.exists()).toBe(true)
    expect(aux.text()).toContain('Mulheres:')
  })
})

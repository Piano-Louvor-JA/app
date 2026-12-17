import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string) => k, locale: { value: 'pt-BR' } }) }))

const loadMediaTrack = vi.hoisted(() => vi.fn())
vi.mock('@modules/media/services/media-catalog', () => ({ loadMediaTrack }))
vi.mock('@modules/media/services/custom-catalog', () => ({ customFileUrl: (p: string) => `/files/${p}` }))

import ListenPreview, { stanzaAt } from '../components/ListenPreview.vue'

const proposed = [
  { lyric: 'um', time: 1 },
  { lyric: 'dois', time: 5.5 },
  { lyric: 'três', time: '00:09.000' },
]

describe('stanzaAt — estrofe ativa em memória', () => {
  it('antes da 1ª = -1; entre marcas = a anterior; depois da última = última', () => {
    expect(stanzaAt(proposed, 0)).toBe(-1)
    expect(stanzaAt(proposed, 1)).toBe(0)
    expect(stanzaAt(proposed, 5.4)).toBe(0)
    expect(stanzaAt(proposed, 5.5)).toBe(1)
    expect(stanzaAt(proposed, 99)).toBe(2)
  })
})

describe('ListenPreview ("ouvir com a correção")', () => {
  it('sem áudio oficial: mensagem, nada toca', async () => {
    loadMediaTrack.mockResolvedValueOnce({ audioUrl: null })
    const w = mount(ListenPreview, { props: { musicId: 1, proposed } })
    await flushPromises()
    expect(w.find('[data-testid="listen-no-audio"]').exists()).toBe(true)
    expect(w.find('audio').exists()).toBe(false)
  })

  it('com áudio: toca o áudio OFICIAL e destaca a estrofe do tempo PROPOSTO', async () => {
    loadMediaTrack.mockResolvedValueOnce({ audioUrl: 'https://cdn.test/a.mp3' })
    const w = mount(ListenPreview, { props: { musicId: 1, proposed } })
    await flushPromises()
    const audio = w.find('audio')
    expect(audio.attributes('src')).toBe('https://cdn.test/a.mp3')
    Object.defineProperty(audio.element, 'currentTime', { value: 6, configurable: true })
    await audio.trigger('timeupdate')
    expect(w.find('[data-testid="listen-line-1"]').classes()).toContain('listen__line--active')
    expect(w.find('[data-testid="listen-line-0"]').classes()).not.toContain('listen__line--active')
  })

  it('NÃO persiste: nenhum local-edit, nenhuma rede', async () => {
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    loadMediaTrack.mockResolvedValueOnce({ audioUrl: 'https://cdn.test/a.mp3' })
    mount(ListenPreview, { props: { musicId: 1, proposed } })
    await flushPromises()
    expect(window.localStorage.getItem('louvorja.local-edits.v1')).toBeNull()
    expect(f).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('Parar emite stop', async () => {
    loadMediaTrack.mockResolvedValueOnce({ audioUrl: 'x.mp3' })
    const w = mount(ListenPreview, { props: { musicId: 1, proposed } })
    await flushPromises()
    await w.find('[data-testid="listen-stop"]').trigger('click')
    expect(w.emitted('stop')).toHaveLength(1)
  })
})

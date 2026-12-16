import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@shared/services/workspace-api', () => ({
  resolveMediaUrl: (path: string) => `local://media/${path}`,
}))

const prefs = vi.hoisted(() => ({ data: {} as Record<string, unknown> }))
vi.mock('@shared/services/user-preferences', () => ({
  getUserPreference: (key: string, fallback: unknown = null) =>
    key in prefs.data ? prefs.data[key] : fallback,
  setUserPreference: (key: string, value: unknown) => {
    prefs.data[key] = value
    return { ...prefs.data }
  },
}))

import {
  FUNDOS_CROSSFADE_MS,
  FUNDOS_EQUALIZE_RAMP_MS,
  useFundosMusicaisPlayerStore,
} from '../useFundosMusicaisPlayerStore'
import { resetLoudnessCache } from '../../services/fundos-loudness'

class FakeAudio {
  static instances: FakeAudio[] = []
  src = ''
  preload = ''
  volume = 1
  currentTime = 0
  duration = 120
  paused = true
  private listeners = new Map<string, Set<() => void>>()

  constructor(src?: string) {
    if (src) this.src = src
    FakeAudio.instances.push(this)
  }

  addEventListener(type: string, handler: () => void) {
    const set = this.listeners.get(type) ?? new Set()
    set.add(handler)
    this.listeners.set(type, set)
  }

  play() {
    this.paused = false
    return Promise.resolve()
  }

  pause() {
    this.paused = true
  }

  emit(type: string) {
    // Como no navegador: ao terminar, o elemento fica pausado.
    if (type === 'ended') this.paused = true
    for (const handler of this.listeners.get(type) ?? []) handler()
  }
}

describe('useFundosMusicaisPlayerStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    prefs.data = {}
    resetLoudnessCache()
    FakeAudio.instances = []
    vi.stubGlobal('Audio', FakeAudio as unknown as typeof Audio)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('mantém a sessão após stop só quando stop é chamado', async () => {
    const store = useFundosMusicaisPlayerStore()
    await store.toggleTrack({ scope: 'system', fileName: 'a.mp3', title: 'A' })
    expect(store.hasSession).toBe(true)
    expect(store.playingTitle).toBe('A')
    store.stop()
    expect(store.hasSession).toBe(false)
  })

  it('pausa e retoma sem perder a faixa ativa', async () => {
    const store = useFundosMusicaisPlayerStore()
    await store.toggleTrack({ scope: 'user', fileName: 'b.mp3', title: 'B' })
    await store.togglePause()
    expect(store.playing).toBe(false)
    expect(store.hasSession).toBe(true)
    await store.togglePause()
    expect(store.playing).toBe(true)
  })

  it('volume escolhido vale para a próxima faixa da playlist e para a escolhida à mão', async () => {
    const store = useFundosMusicaisPlayerStore()
    const a = { scope: 'system' as const, fileName: 'a.mp3', title: 'A' }
    const b = { scope: 'system' as const, fileName: 'b.mp3', title: 'B' }
    const c = { scope: 'system' as const, fileName: 'c.mp3', title: 'C' }
    await store.playAll([a, b], 'system')
    store.setVolumePercent(30)
    expect(FakeAudio.instances[0]!.volume).toBeCloseTo(0.3)

    FakeAudio.instances[0]!.emit('ended')
    await Promise.resolve()
    expect(FakeAudio.instances).toHaveLength(2)
    expect(FakeAudio.instances[1]!.volume).toBeCloseTo(0.3)

    vi.useFakeTimers()
    await store.toggleTrack(c)
    vi.advanceTimersByTime(FUNDOS_CROSSFADE_MS + 100)
    expect(FakeAudio.instances[2]!.volume).toBeCloseTo(0.3)
  })

  it('mudo também vale para a próxima faixa', async () => {
    const store = useFundosMusicaisPlayerStore()
    await store.toggleTrack({ scope: 'system', fileName: 'a.mp3', title: 'A' })
    store.toggleMute()
    await store.toggleTrack({ scope: 'system', fileName: 'b.mp3', title: 'B' })
    expect(FakeAudio.instances[1]!.volume).toBe(0)
  })

  it('volume sobrevive a fechar e abrir o app (preferência)', async () => {
    const first = useFundosMusicaisPlayerStore()
    first.setVolumePercent(40)

    setActivePinia(createPinia())
    const reopened = useFundosMusicaisPlayerStore()
    expect(reopened.volumePercent).toBe(40)
    await reopened.toggleTrack({ scope: 'system', fileName: 'a.mp3', title: 'A' })
    expect(FakeAudio.instances.at(-1)!.volume).toBeCloseTo(0.4)
  })

  it('preferência inválida cai no volume padrão', () => {
    prefs.data['fundosMusicais.volume'] = 'alto'
    expect(useFundosMusicaisPlayerStore().volumePercent).toBe(85)
  })

  describe('crossfade', () => {
    const a = { scope: 'system' as const, fileName: 'a.mp3', title: 'A' }
    const b = { scope: 'system' as const, fileName: 'b.mp3', title: 'B' }

    it('troca manual: a anterior desce e a nova sobe até o volume escolhido', async () => {
      vi.useFakeTimers()
      const store = useFundosMusicaisPlayerStore()
      store.setVolumePercent(80)
      await store.toggleTrack(a)
      const [oldAudio] = FakeAudio.instances
      expect(oldAudio!.volume).toBeCloseTo(0.8)

      await store.toggleTrack(b)
      const newAudio = FakeAudio.instances[1]!
      expect(newAudio.volume).toBe(0)
      expect(oldAudio!.paused).toBe(false)

      vi.advanceTimersByTime(FUNDOS_CROSSFADE_MS / 2)
      expect(newAudio.volume).toBeGreaterThan(0.3)
      expect(newAudio.volume).toBeLessThan(0.5)
      expect(oldAudio!.volume).toBeGreaterThan(0.3)
      expect(oldAudio!.volume).toBeLessThan(0.5)

      vi.advanceTimersByTime(FUNDOS_CROSSFADE_MS)
      expect(newAudio.volume).toBeCloseTo(0.8)
      expect(oldAudio!.paused).toBe(true)
      expect(oldAudio!.src).toBe('')
      expect(store.playingTitle).toBe('B')
    })

    it('mexer no volume durante o crossfade respeita o novo volume', async () => {
      vi.useFakeTimers()
      const store = useFundosMusicaisPlayerStore()
      await store.toggleTrack(a)
      await store.toggleTrack(b)
      store.setVolumePercent(50)
      vi.advanceTimersByTime(FUNDOS_CROSSFADE_MS + 100)
      expect(FakeAudio.instances[1]!.volume).toBeCloseTo(0.5)
    })

    it('playlist: a próxima entra nos últimos segundos da atual', async () => {
      vi.useFakeTimers()
      const store = useFundosMusicaisPlayerStore()
      await store.playAll([a, b], 'system')
      const first = FakeAudio.instances[0]!
      first.currentTime = first.duration - 10
      first.emit('timeupdate')
      expect(FakeAudio.instances).toHaveLength(1)

      first.currentTime = first.duration - FUNDOS_CROSSFADE_MS / 1000 + 0.5
      first.emit('timeupdate')
      await Promise.resolve()
      expect(FakeAudio.instances).toHaveLength(2)
      expect(store.playingTitle).toBe('B')
      // Novos eventos da faixa que está saindo não avançam de novo.
      first.emit('timeupdate')
      first.emit('ended')
      await Promise.resolve()
      expect(FakeAudio.instances).toHaveLength(2)
      expect(store.playingTitle).toBe('B')
    })

    it('última faixa e "repetir" tocam até o fim, sem entrar outra antes', async () => {
      const store = useFundosMusicaisPlayerStore()
      await store.playAll([a], 'system')
      const only = FakeAudio.instances[0]!
      only.currentTime = only.duration - 1
      only.emit('timeupdate')
      expect(FakeAudio.instances).toHaveLength(1)

      await store.playAll([a, b], 'system')
      store.toggleLoop('system', 'a.mp3')
      const looping = FakeAudio.instances.at(-1)!
      looping.currentTime = looping.duration - 1
      looping.emit('timeupdate')
      expect(store.playingTitle).toBe('A')
    })

    it('pausar no meio do crossfade cala também a faixa que estava saindo', async () => {
      vi.useFakeTimers()
      const store = useFundosMusicaisPlayerStore()
      await store.toggleTrack(a)
      await store.toggleTrack(b)
      await store.togglePause()
      expect(FakeAudio.instances[0]!.paused).toBe(true)
      expect(FakeAudio.instances[1]!.paused).toBe(true)
    })

    it('parar no meio do crossfade cala as duas', async () => {
      vi.useFakeTimers()
      const store = useFundosMusicaisPlayerStore()
      await store.toggleTrack(a)
      await store.toggleTrack(b)
      store.stop()
      expect(FakeAudio.instances.every((audio) => audio.paused)).toBe(true)
      vi.advanceTimersByTime(FUNDOS_CROSSFADE_MS * 2)
      expect(FakeAudio.instances[0]!.src).toBe('')
    })

    it('primeira faixa (nada tocando) entra direto no volume, sem fade', async () => {
      const store = useFundosMusicaisPlayerStore()
      await store.toggleTrack(a)
      expect(FakeAudio.instances[0]!.volume).toBeCloseTo(0.85)
    })
  })

  describe('reprodução contínua', () => {
    const list = ['a', 'b', 'c', 'd'].map((name) => ({
      scope: 'system' as const,
      fileName: `${name}.mp3`,
      title: name.toUpperCase(),
    }))

    async function finishCurrent(store: ReturnType<typeof useFundosMusicaisPlayerStore>) {
      FakeAudio.instances.at(-1)!.emit('ended')
      await Promise.resolve()
      return store.playingTitle
    }

    it('sequencial: começa na faixa escolhida e segue a lista, dando a volta', async () => {
      const store = useFundosMusicaisPlayerStore()
      await store.toggleTrack(list[2]!, { entries: list, shuffled: false })
      expect(store.playingTitle).toBe('C')
      expect(store.playlistScope).toBe('system')
      expect(await finishCurrent(store)).toBe('D')
      expect(await finishCurrent(store)).toBe('A')
      expect(await finishCurrent(store)).toBe('B')
      await finishCurrent(store)
      expect(store.hasSession).toBe(false)
    })

    it('aleatório: começa na escolhida e toca cada outra uma vez', async () => {
      const store = useFundosMusicaisPlayerStore()
      await store.toggleTrack(list[0]!, { entries: list, shuffled: true })
      expect(store.playlistShuffled).toBe(true)
      const played = [store.playingTitle]
      for (let i = 0; i < 3; i += 1) played.push(await finishCurrent(store))
      expect(played[0]).toBe('A')
      expect([...played].sort()).toEqual(['A', 'B', 'C', 'D'])
    })

    it('sem reprodução contínua, a faixa toca sozinha e para', async () => {
      const store = useFundosMusicaisPlayerStore()
      await store.toggleTrack(list[0]!)
      expect(store.playlistScope).toBeNull()
      await finishCurrent(store)
      expect(store.hasSession).toBe(false)
      expect(FakeAudio.instances).toHaveLength(1)
    })

    it('ligar com a faixa já tocando: ela continua e as próximas seguem', async () => {
      const store = useFundosMusicaisPlayerStore()
      await store.toggleTrack(list[1]!)
      expect(store.continueFrom(list, 'system', false)).toBe(true)
      expect(FakeAudio.instances).toHaveLength(1)
      expect(await finishCurrent(store)).toBe('C')
    })

    it('ligar sem nada do painel tocando não começa a tocar sozinho', async () => {
      const store = useFundosMusicaisPlayerStore()
      expect(store.continueFrom(list, 'system', false)).toBe(false)
      expect(store.hasSession).toBe(false)
      await store.toggleTrack({ scope: 'user', fileName: 'x.mp3', title: 'X' })
      expect(store.continueFrom(list, 'system', false)).toBe(false)
      expect(store.playlistScope).toBeNull()
    })

    it('desligar no meio: a faixa atual termina e para', async () => {
      const store = useFundosMusicaisPlayerStore()
      await store.toggleTrack(list[0]!, { entries: list, shuffled: false })
      store.endContinuous()
      expect(store.playingTitle).toBe('A')
      const current = FakeAudio.instances[0]!
      current.currentTime = current.duration - 1
      current.emit('timeupdate')
      await finishCurrent(store)
      expect(store.hasSession).toBe(false)
      expect(FakeAudio.instances).toHaveLength(1)
    })

    it('clicar de novo na faixa ativa só pausa', async () => {
      const store = useFundosMusicaisPlayerStore()
      await store.toggleTrack(list[0]!, { entries: list, shuffled: false })
      await store.toggleTrack(list[0]!, { entries: list, shuffled: false })
      expect(store.playing).toBe(false)
      expect(FakeAudio.instances).toHaveLength(1)
    })
  })

  describe('equalizar volume', () => {
    const measure = vi.fn()
    const a = { scope: 'system' as const, fileName: 'alto.mp3', title: 'Alto' }
    const b = { scope: 'system' as const, fileName: 'baixo.mp3', title: 'Baixo' }

    beforeEach(() => {
      measure.mockReset()
      // alto: 6 dB acima do alvo (-17) → ganho ~0,5; baixo: no alvo → 1.
      measure.mockImplementation(async (path: string) =>
        path.endsWith('alto.mp3') ? { ok: true, lufs: -11, peak: -0.3 } : { ok: true, lufs: -17, peak: -3 },
      )
      ;(window as unknown as { louvorja?: unknown }).louvorja = { fundosLoudness: { measure } }
    })
    afterEach(() => {
      delete (window as unknown as { louvorja?: unknown }).louvorja
    })

    it('ligado por padrão; medição já conhecida entra direto no volume', async () => {
      const store = useFundosMusicaisPlayerStore()
      expect(store.equalize).toBe(true)
      store.setVolumePercent(80)
      await store.toggleTrack(a)
      await vi.waitFor(() => expect(measure).toHaveBeenCalled())
      store.stop()

      await store.toggleTrack(a)
      expect(FakeAudio.instances.at(-1)!.volume).toBeCloseTo(0.8 * 0.501, 2)
    })

    it('medição que chega com a faixa tocando ajusta suave, sem salto', async () => {
      vi.useFakeTimers()
      const store = useFundosMusicaisPlayerStore()
      store.setVolumePercent(80)
      await store.toggleTrack(a)
      const audio = FakeAudio.instances[0]!
      expect(audio.volume).toBeCloseTo(0.8)
      await vi.advanceTimersByTimeAsync(FUNDOS_EQUALIZE_RAMP_MS / 2)
      expect(audio.volume).toBeLessThan(0.8)
      expect(audio.volume).toBeGreaterThan(0.8 * 0.501)
      await vi.advanceTimersByTimeAsync(FUNDOS_EQUALIZE_RAMP_MS)
      expect(audio.volume).toBeCloseTo(0.8 * 0.501, 2)
    })

    it('duas faixas de alturas diferentes saem no mesmo nível', async () => {
      const store = useFundosMusicaisPlayerStore()
      store.setVolumePercent(50)
      await Promise.all([store.toggleTrack(a)])
      await vi.waitFor(() => expect(measure).toHaveBeenCalledTimes(1))
      store.stop()
      await store.toggleTrack(b)
      await vi.waitFor(() => expect(measure).toHaveBeenCalledTimes(2))
      store.stop()

      await store.toggleTrack(a)
      const alto = FakeAudio.instances.at(-1)!.volume
      store.stop()
      await store.toggleTrack(b)
      const baixo = FakeAudio.instances.at(-1)!.volume
      // O alto (6 dB acima) toca com metade do volume do que está no alvo.
      expect(alto / baixo).toBeCloseTo(0.501, 2)
    })

    it('desligar volta ao volume original suavemente e fica salvo', async () => {
      vi.useFakeTimers()
      const store = useFundosMusicaisPlayerStore()
      store.setVolumePercent(80)
      await store.toggleTrack(a)
      await vi.advanceTimersByTimeAsync(FUNDOS_EQUALIZE_RAMP_MS + 100)
      expect(FakeAudio.instances[0]!.volume).toBeCloseTo(0.4, 1)

      store.setEqualize(false)
      expect(prefs.data['fundosMusicais.equalize']).toBe(false)
      await vi.advanceTimersByTimeAsync(FUNDOS_EQUALIZE_RAMP_MS + 100)
      expect(FakeAudio.instances[0]!.volume).toBeCloseTo(0.8)

      store.setEqualize(true)
      await vi.advanceTimersByTimeAsync(FUNDOS_EQUALIZE_RAMP_MS + 100)
      expect(FakeAudio.instances[0]!.volume).toBeCloseTo(0.4, 1)

      setActivePinia(createPinia())
      store.setEqualize(false)
      expect(useFundosMusicaisPlayerStore().equalize).toBe(false)
    })

    it('desligado: não mede nem ajusta', async () => {
      prefs.data['fundosMusicais.equalize'] = false
      const store = useFundosMusicaisPlayerStore()
      store.setVolumePercent(80)
      await store.toggleTrack(a)
      expect(measure).not.toHaveBeenCalled()
      expect(FakeAudio.instances[0]!.volume).toBeCloseTo(0.8)
    })

    it('sem medição possível (sem FFmpeg) toca no volume normal', async () => {
      measure.mockResolvedValue({ ok: false, reason: 'no-ffmpeg' })
      const store = useFundosMusicaisPlayerStore()
      store.setVolumePercent(80)
      await store.toggleTrack(a)
      await vi.waitFor(() => expect(measure).toHaveBeenCalled())
      await Promise.resolve()
      expect(FakeAudio.instances[0]!.volume).toBeCloseTo(0.8)
    })
  })
})

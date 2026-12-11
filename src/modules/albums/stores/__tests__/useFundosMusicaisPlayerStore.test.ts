import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@shared/services/workspace-api', () => ({
  resolveMediaUrl: (path: string) => `local://media/${path}`,
}))

import { useFundosMusicaisPlayerStore } from '../useFundosMusicaisPlayerStore'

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
    for (const handler of this.listeners.get(type) ?? []) handler()
  }
}

describe('useFundosMusicaisPlayerStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    FakeAudio.instances = []
    vi.stubGlobal('Audio', FakeAudio as unknown as typeof Audio)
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
})

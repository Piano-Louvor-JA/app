import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { resolveMediaUrl } from '@shared/services/workspace-api'

export type FundoScope = 'system' | 'user'
export type FundoEntry = { scope: FundoScope; fileName: string; title: string }

function previewKey(scope: FundoScope, fileName: string): string {
  return `${scope}:${fileName}`
}

function relativePathFor(scope: FundoScope, fileName: string): string {
  return scope === 'system'
    ? `modulos/fundos-musicais/${fileName}`
    : `modulos/fundos-musicais/usuario/${fileName}`
}

function shuffleEntries<T>(items: T[]): T[] {
  const next = [...items]
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = next[i]!
    next[i] = next[j]!
    next[j] = tmp
  }
  return next
}

export const useFundosMusicaisPlayerStore = defineStore('fundos-musicais-player', () => {
  const playingKey = ref<string | null>(null)
  const playingTitle = ref('')
  const playing = ref(false)
  const playlistScope = ref<FundoScope | null>(null)
  const playlistShuffled = ref(false)
  const loopKey = ref<string | null>(null)
  const currentTime = ref(0)
  const duration = ref(0)
  const volume = ref(0.85)
  const muted = ref(false)
  const seeking = ref(false)
  const lastError = ref('')

  let previewAudio: HTMLAudioElement | null = null
  let playlist: FundoEntry[] = []
  let playlistIndex = -1

  const hasSession = computed(() => Boolean(playingKey.value))
  const volumePercent = computed(() => Math.round(volume.value * 100))
  const progressMax = computed(() => (duration.value > 0 ? duration.value : 0))

  function clearAudioElement() {
    if (previewAudio) {
      previewAudio.pause()
      previewAudio.src = ''
      previewAudio = null
    }
  }

  function resetTransport() {
    currentTime.value = 0
    duration.value = 0
    seeking.value = false
  }

  function stop() {
    playlist = []
    playlistIndex = -1
    playlistScope.value = null
    playlistShuffled.value = false
    clearAudioElement()
    playingKey.value = null
    playingTitle.value = ''
    playing.value = false
    lastError.value = ''
    resetTransport()
  }

  function applyVolumeToAudio() {
    if (!previewAudio) return
    previewAudio.volume = muted.value ? 0 : volume.value
  }

  function attachTransportListeners(audio: HTMLAudioElement, key: string) {
    applyVolumeToAudio()
    audio.addEventListener('timeupdate', () => {
      if (playingKey.value !== key || seeking.value) return
      currentTime.value = audio.currentTime || 0
    })
    const syncDuration = () => {
      if (playingKey.value !== key) return
      duration.value = Number.isFinite(audio.duration) ? audio.duration : 0
    }
    audio.addEventListener('loadedmetadata', syncDuration)
    audio.addEventListener('durationchange', syncDuration)
  }

  async function playEntry(entry: FundoEntry, advanceOnEnd: boolean) {
    const key = previewKey(entry.scope, entry.fileName)
    clearAudioElement()
    resetTransport()
    lastError.value = ''
    const audio = new Audio(resolveMediaUrl(relativePathFor(entry.scope, entry.fileName)))
    audio.preload = 'auto'
    attachTransportListeners(audio, key)
    audio.addEventListener('ended', () => {
      if (playingKey.value !== key) return
      if (loopKey.value === key) {
        audio.currentTime = 0
        currentTime.value = 0
        void audio
          .play()
          .then(() => {
            playing.value = true
          })
          .catch(() => {
            lastError.value = 'Não foi possível repetir este fundo.'
            stop()
          })
        return
      }
      if (advanceOnEnd) {
        void playNextInPlaylist()
        return
      }
      playing.value = false
      playingKey.value = null
      playingTitle.value = ''
      previewAudio = null
      resetTransport()
    })
    audio.addEventListener('error', () => {
      if (playingKey.value !== key) return
      if (advanceOnEnd) {
        void playNextInPlaylist()
        return
      }
      lastError.value = 'Não foi possível tocar este fundo.'
      stop()
    })
    previewAudio = audio
    playingKey.value = key
    playingTitle.value = entry.title
    try {
      await audio.play()
      playing.value = true
    } catch {
      if (advanceOnEnd) {
        void playNextInPlaylist()
        return
      }
      lastError.value = 'Não foi possível tocar este fundo.'
      stop()
    }
  }

  async function playNextInPlaylist() {
    playlistIndex += 1
    const next = playlist[playlistIndex]
    if (!next) {
      stop()
      return
    }
    await playEntry(next, true)
  }

  async function togglePause() {
    if (!previewAudio || !playingKey.value) return
    if (playing.value) {
      previewAudio.pause()
      playing.value = false
      return
    }
    try {
      await previewAudio.play()
      playing.value = true
    } catch {
      lastError.value = 'Não foi possível retomar a reprodução.'
    }
  }

  async function toggleTrack(entry: FundoEntry) {
    const key = previewKey(entry.scope, entry.fileName)
    if (playingKey.value === key && previewAudio) {
      await togglePause()
      return
    }
    playlist = []
    playlistIndex = -1
    playlistScope.value = null
    playlistShuffled.value = false
    await playEntry(entry, false)
  }

  async function playAll(entries: FundoEntry[], scope: FundoScope, shuffled = false) {
    if (entries.length === 0) return false
    const list = shuffled ? shuffleEntries(entries) : [...entries]
    playlist = list
    playlistIndex = 0
    playlistScope.value = scope
    playlistShuffled.value = shuffled
    await playEntry(list[0]!, true)
    return true
  }

  function toggleLoop(scope: FundoScope, fileName: string) {
    const key = previewKey(scope, fileName)
    loopKey.value = loopKey.value === key ? null : key
  }

  function isLooping(scope: FundoScope, fileName: string): boolean {
    return loopKey.value === previewKey(scope, fileName)
  }

  function isTrackPlaying(scope: FundoScope, fileName: string): boolean {
    return playing.value && playingKey.value === previewKey(scope, fileName)
  }

  function isActiveTrack(scope: FundoScope, fileName: string): boolean {
    return playingKey.value === previewKey(scope, fileName)
  }

  function onSeekInput(value: number) {
    if (!previewAudio || !Number.isFinite(value)) return
    seeking.value = true
    currentTime.value = value
  }

  function onSeekCommit(value: number) {
    if (!previewAudio) {
      seeking.value = false
      return
    }
    if (!Number.isFinite(value)) {
      seeking.value = false
      return
    }
    previewAudio.currentTime = value
    currentTime.value = value
    seeking.value = false
  }

  function setVolumePercent(raw: number) {
    if (!Number.isFinite(raw)) return
    const next = Math.min(1, Math.max(0, raw / 100))
    volume.value = next
    if (next > 0) muted.value = false
    applyVolumeToAudio()
  }

  function toggleMute() {
    muted.value = !muted.value
    applyVolumeToAudio()
  }

  function updatePlayingTitle(fileName: string, title: string) {
    if (!playingKey.value) return
    const activeName = playingKey.value.slice(playingKey.value.indexOf(':') + 1)
    if (activeName === fileName) playingTitle.value = title
  }

  return {
    playingKey,
    playingTitle,
    playing,
    playlistScope,
    playlistShuffled,
    loopKey,
    currentTime,
    duration,
    volume,
    muted,
    seeking,
    lastError,
    hasSession,
    volumePercent,
    progressMax,
    stop,
    togglePause,
    toggleTrack,
    playAll,
    toggleLoop,
    isLooping,
    isTrackPlaying,
    isActiveTrack,
    onSeekInput,
    onSeekCommit,
    setVolumePercent,
    toggleMute,
    updatePlayingTitle,
    previewKey,
  }
})

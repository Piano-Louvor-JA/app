import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'
import { getUserPreference, setUserPreference } from '@shared/services/user-preferences'
import { resolveMediaUrl } from '@shared/services/workspace-api'

import {
  createFundoAudio,
  createFundoOutput,
  type FundoAudioOutput,
} from '../services/fundos-audio-output'
import { loudnessGainFor, peekLoudnessGain } from '../services/fundos-loudness'

const DEFAULT_VOLUME = 0.85
/** Duração do crossfade entre faixas (troca manual e próxima da playlist). */
export const FUNDOS_CROSSFADE_MS = 3000
const FADE_STEP_MS = 50
/** Ajuste suave quando a medição chega com a faixa já tocando (ou ao ligar/desligar). */
export const FUNDOS_EQUALIZE_RAMP_MS = 1500

/**
 * Rampa de 0→1 por deadline absoluto (Date.now), não por frames: rAF congela
 * com a janela em segundo plano e os fundos tocam com o app minimizado.
 */
function runRamp(durationMs: number, onStep: (progress: number) => void, onDone?: () => void) {
  const startedAt = Date.now()
  onStep(0)
  const timer = setInterval(() => {
    const progress = Math.min(1, (Date.now() - startedAt) / durationMs)
    onStep(progress)
    if (progress >= 1) {
      clearInterval(timer)
      onDone?.()
    }
  }, FADE_STEP_MS)
  return () => clearInterval(timer)
}

function loadVolume(): number {
  const saved = getUserPreference<unknown>(USER_PREFERENCE_KEYS.fundosMusicaisVolume)
  return typeof saved === 'number' && Number.isFinite(saved)
    ? Math.min(1, Math.max(0, saved))
    : DEFAULT_VOLUME
}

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
  /** Tocando pela liturgia: o "Vídeo automático" não entra, só a setinha do player projeta. */
  const manualVideo = ref(false)
  const loopKey = ref<string | null>(null)
  const currentTime = ref(0)
  const duration = ref(0)
  const volume = ref(loadVolume())
  const muted = ref(getUserPreference<unknown>(USER_PREFERENCE_KEYS.fundosMusicaisMuted) === true)
  /** Equalizar volume (todos na mesma altura). Padrão: ligado. */
  const equalize = ref(getUserPreference<unknown>(USER_PREFERENCE_KEYS.fundosMusicaisEqualize) !== false)
  const seeking = ref(false)
  const lastError = ref('')

  let previewAudio: HTMLAudioElement | null = null
  /** Ganho do fade-in da faixa atual (0–1), multiplicado pelo volume. */
  let fadeInGain = 1
  let cancelFadeIn: (() => void) | null = null
  /** Faixas saindo em fade-out (podem ser cortadas por pausa/stop). */
  const fadingOut = new Map<HTMLAudioElement, () => void>()
  /** Saída (Web Audio ou volume) de cada faixa viva. */
  const outputs = new Map<HTMLAudioElement, FundoAudioOutput>()
  /** Ganho de equalização da faixa atual (1 = sem ajuste). */
  let equalizeGain = 1
  let cancelEqualizeRamp: (() => void) | null = null
  let currentRelativePath: string | null = null
  let playlist: FundoEntry[] = []
  let playlistIndex = -1

  const hasSession = computed(() => Boolean(playingKey.value))
  const volumePercent = computed(() => Math.round(volume.value * 100))
  const progressMax = computed(() => (duration.value > 0 ? duration.value : 0))

  function outputFor(audio: HTMLAudioElement): FundoAudioOutput {
    let output = outputs.get(audio)
    if (!output) {
      output = createFundoOutput(audio)
      outputs.set(audio, output)
    }
    return output
  }

  function disposeAudio(audio: HTMLAudioElement) {
    audio.pause()
    audio.src = ''
    outputs.get(audio)?.dispose()
    outputs.delete(audio)
  }

  function stopFades() {
    cancelFadeIn?.()
    cancelFadeIn = null
    fadeInGain = 1
    cancelEqualizeRamp?.()
    cancelEqualizeRamp = null
    for (const [audio, cancel] of fadingOut) {
      cancel()
      disposeAudio(audio)
    }
    fadingOut.clear()
  }

  function clearAudioElement() {
    stopFades()
    if (previewAudio) {
      disposeAudio(previewAudio)
      previewAudio = null
    }
  }

  /** Tira a faixa atual de cena: com fade-out se ela estiver tocando. */
  function releaseCurrent(crossfade: boolean): boolean {
    const old = previewAudio
    previewAudio = null
    cancelFadeIn?.()
    cancelFadeIn = null
    if (!old) return false
    if (!crossfade || old.paused) {
      disposeAudio(old)
      return false
    }
    const oldOutput = outputFor(old)
    const startLevel = oldOutput.level()
    const cancel = runRamp(
      FUNDOS_CROSSFADE_MS,
      (progress) => {
        oldOutput.setLevel(startLevel * (1 - progress))
      },
      () => {
        fadingOut.delete(old)
        disposeAudio(old)
      },
    )
    fadingOut.set(old, cancel)
    return true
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
    manualVideo.value = false
    clearAudioElement()
    currentRelativePath = null
    playingKey.value = null
    playingTitle.value = ''
    playing.value = false
    lastError.value = ''
    resetTransport()
  }

  // Recebe o elemento: na troca de faixa o novo áudio ainda não é o
  // previewAudio, e sem isso cada faixa começava em 100%.
  function applyVolumeToAudio(audio: HTMLAudioElement | null = previewAudio) {
    if (!audio) return
    outputFor(audio).setLevel(muted.value ? 0 : volume.value * fadeInGain * equalizeGain)
  }

  /** Leva o ganho de equalização da faixa atual até `target`, sem salto. */
  function rampEqualizeGain(target: number, audio: HTMLAudioElement) {
    cancelEqualizeRamp?.()
    const from = equalizeGain
    cancelEqualizeRamp = runRamp(
      FUNDOS_EQUALIZE_RAMP_MS,
      (progress) => {
        if (previewAudio !== audio) return
        equalizeGain = from + (target - from) * progress
        applyVolumeToAudio(audio)
      },
      () => {
        cancelEqualizeRamp = null
      },
    )
  }

  /**
   * Ganho da faixa que vai começar: já conhecido entra direto; senão começa
   * sem ajuste e corrige suavemente quando a medição chegar.
   */
  function startEqualization(audio: HTMLAudioElement, relativePath: string) {
    cancelEqualizeRamp?.()
    cancelEqualizeRamp = null
    if (!equalize.value) {
      equalizeGain = 1
      return
    }
    const knownGain = peekLoudnessGain(relativePath)
    equalizeGain = knownGain ?? 1
    if (knownGain !== undefined) return
    void loudnessGainFor(relativePath).then((gain) => {
      if (gain === null || previewAudio !== audio || !equalize.value) return
      rampEqualizeGain(gain, audio)
    })
  }

  function setEqualize(on: boolean) {
    equalize.value = on
    setUserPreference(USER_PREFERENCE_KEYS.fundosMusicaisEqualize, on)
    const audio = previewAudio
    if (!audio || !currentRelativePath) return
    if (!on) {
      rampEqualizeGain(1, audio)
      return
    }
    const relativePath = currentRelativePath
    void loudnessGainFor(relativePath).then((gain) => {
      if (gain === null || previewAudio !== audio || !equalize.value) return
      rampEqualizeGain(gain, audio)
    })
  }

  function attachTransportListeners(audio: HTMLAudioElement, key: string) {
    applyVolumeToAudio(audio)
    audio.addEventListener('timeupdate', () => {
      if (previewAudio !== audio || playingKey.value !== key || seeking.value) return
      currentTime.value = audio.currentTime || 0
      // Playlist: a próxima entra nos últimos segundos (crossfade), sem
      // esperar o fim. Na última faixa e no "repetir" toca até o fim.
      const remainingMs = (audio.duration - audio.currentTime) * 1000
      if (
        playlist.length > 0 &&
        loopKey.value !== key &&
        Number.isFinite(remainingMs) &&
        remainingMs > 0 &&
        remainingMs <= FUNDOS_CROSSFADE_MS &&
        playlistIndex + 1 < playlist.length
      ) {
        void playNextInPlaylist()
      }
    })
    const syncDuration = () => {
      if (playingKey.value !== key) return
      duration.value = Number.isFinite(audio.duration) ? audio.duration : 0
    }
    audio.addEventListener('loadedmetadata', syncDuration)
    audio.addEventListener('durationchange', syncDuration)
  }

  /**
   * `playlist` não vazia = reprodução contínua: ao terminar (ou falhar) segue
   * para a próxima. Lido na hora do evento, então ligar/desligar a reprodução
   * contínua vale também para a faixa que já está tocando.
   */
  async function playEntry(entry: FundoEntry) {
    const key = previewKey(entry.scope, entry.fileName)
    const crossfading = releaseCurrent(true)
    resetTransport()
    lastError.value = ''
    const relativePath = relativePathFor(entry.scope, entry.fileName)
    const audio = createFundoAudio(resolveMediaUrl(relativePath))
    audio.preload = 'auto'
    fadeInGain = crossfading ? 0 : 1
    currentRelativePath = relativePath
    startEqualization(audio, relativePath)
    attachTransportListeners(audio, key)
    if (crossfading) {
      cancelFadeIn = runRamp(
        FUNDOS_CROSSFADE_MS,
        (progress) => {
          fadeInGain = progress
          applyVolumeToAudio(audio)
        },
        () => {
          cancelFadeIn = null
        },
      )
    }
    audio.addEventListener('ended', () => {
      if (previewAudio !== audio || playingKey.value !== key) return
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
      if (playlist.length > 0) {
        void playNextInPlaylist()
        return
      }
      playing.value = false
      playingKey.value = null
      playingTitle.value = ''
      previewAudio = null
      currentRelativePath = null
      disposeAudio(audio)
      resetTransport()
    })
    audio.addEventListener('error', () => {
      if (previewAudio !== audio || playingKey.value !== key) return
      if (playlist.length > 0) {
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
      if (playlist.length > 0) {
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
    await playEntry(next)
  }

  async function togglePause() {
    if (!previewAudio || !playingKey.value) return
    if (playing.value) {
      previewAudio.pause()
      for (const [audio, cancel] of fadingOut) {
        cancel()
        disposeAudio(audio)
      }
      fadingOut.clear()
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

  async function toggleTrack(
    entry: FundoEntry,
    continuous?: { entries: FundoEntry[]; shuffled: boolean },
    options?: { manualVideo?: boolean },
  ) {
    const key = previewKey(entry.scope, entry.fileName)
    if (playingKey.value === key && previewAudio) {
      await togglePause()
      return
    }
    manualVideo.value = options?.manualVideo === true
    if (continuous) {
      setPlaylist(orderFrom(entry, continuous.entries, continuous.shuffled), entry.scope, continuous.shuffled)
    } else {
      endContinuous()
    }
    await playEntry(entry)
  }

  function setPlaylist(list: FundoEntry[], scope: FundoScope, shuffled: boolean) {
    playlist = list
    playlistIndex = 0
    playlistScope.value = scope
    playlistShuffled.value = shuffled
  }

  /** A faixa escolhida primeiro; depois as outras (em ordem a partir dela, ou embaralhadas). */
  function orderFrom(entry: FundoEntry, entries: FundoEntry[], shuffled: boolean): FundoEntry[] {
    const key = previewKey(entry.scope, entry.fileName)
    const index = entries.findIndex((item) => previewKey(item.scope, item.fileName) === key)
    const others =
      index < 0
        ? entries.filter((item) => previewKey(item.scope, item.fileName) !== key)
        : [...entries.slice(index + 1), ...entries.slice(0, index)]
    return [entry, ...(shuffled ? shuffleEntries(others) : others)]
  }

  /**
   * Liga a reprodução contínua sem interromper a faixa atual: se ela é deste
   * painel, as próximas seguem a ordem pedida. Devolve false se nada do
   * painel estiver tocando (aí vale no próximo play).
   */
  function continueFrom(entries: FundoEntry[], scope: FundoScope, shuffled: boolean): boolean {
    if (!playingKey.value || !previewAudio) return false
    const current = entries.find((item) => previewKey(item.scope, item.fileName) === playingKey.value)
    if (!current) return false
    setPlaylist(orderFrom(current, entries, shuffled), scope, shuffled)
    return true
  }

  /** Desliga a reprodução contínua: a faixa atual toca até o fim e para. */
  function endContinuous() {
    playlist = []
    playlistIndex = -1
    playlistScope.value = null
    playlistShuffled.value = false
  }

  async function playAll(entries: FundoEntry[], scope: FundoScope, shuffled = false) {
    if (entries.length === 0) return false
    manualVideo.value = false
    const list = shuffled ? shuffleEntries(entries) : [...entries]
    setPlaylist(list, scope, shuffled)
    await playEntry(list[0]!)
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
    setUserPreference(USER_PREFERENCE_KEYS.fundosMusicaisVolume, next)
    setUserPreference(USER_PREFERENCE_KEYS.fundosMusicaisMuted, muted.value)
  }

  function toggleMute() {
    muted.value = !muted.value
    applyVolumeToAudio()
    setUserPreference(USER_PREFERENCE_KEYS.fundosMusicaisMuted, muted.value)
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
    manualVideo,
    loopKey,
    currentTime,
    duration,
    volume,
    muted,
    equalize,
    seeking,
    lastError,
    hasSession,
    volumePercent,
    progressMax,
    stop,
    togglePause,
    toggleTrack,
    playAll,
    continueFrom,
    endContinuous,
    toggleLoop,
    isLooping,
    isTrackPlaying,
    isActiveTrack,
    onSeekInput,
    onSeekCommit,
    setVolumePercent,
    toggleMute,
    setEqualize,
    updatePlayingTitle,
    previewKey,
  }
})

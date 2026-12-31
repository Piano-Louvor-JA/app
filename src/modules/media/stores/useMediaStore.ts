import { detectObsBeforeProjection } from '@modules/settings/services/obs-detection'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { loadProjectionSettings } from '@modules/settings/services/projection-preferences'
import {
  appendQueueToQueue,
  type QueueItem,
  resolveNext,
  resolvePrevious,
} from '../services/media-queue'
import { getPalcoRoute, isPalcoTvOnlyRoute } from '@modules/settings/services/palco-routing'
import { palcoSession } from '@modules/settings/services/palco-session'
import { useLocalLibraryStore } from '@modules/sync/stores/useLocalLibraryStore'
import {
  closeProjectionModule,
  isProjectionModuleOpen,
  openProjectionModule,
} from '@shared/composables/useProjectionWindow'
import { isDesktopApp } from '@shared/services/desktop-bridge'
import {
  downloadTrackMedia,
  isTrackMediaDownloaded,
} from '@shared/services/track-media'

import {
  attachMediaAudioListeners,
  detachMediaAudioListeners,
  fadeInMediaAudio,
  fadeOutMediaAudio,
  fadeVolumeMediaAudio,
  formatMediaClock,
  getMediaAudioElement,
  pauseMediaAudio,
  playMediaAudio,
  resolveMusicAudioUrl,
  resolveSlideImageUrl,
  stopAllMediaAudio,
  switchMediaAudioElement,
} from '../services/media-audio'
import {
  loadCustomMusicTrack,
  isCustomMusicId,
  fromCustomMusicId,
} from '../services/custom-catalog'
import {
  loadMediaTrack,
  resolveAlbumSubtitle,
} from '../services/media-catalog'
import { resolveHymnNumber } from '../services/hymn-number'
import {
  clearMediaRuntime,
  publishMediaRuntime,
} from '../services/media-runtime'
import {
  buildMediaSlides,
  buildSlideTimesSec,
  hasDistinctSlideTimes,
  lyricPreviewSnippet,
  resolveSlideIndexForTime,
  stripHtmlBreaks,
} from '../services/media-slides'
import type {
  MediaOpenParams,
  MediaOpenResult,
  MediaPlaybackMode,
  MediaPlayerStatus,
  MediaProjectionRuntime,
  MediaSession,
} from '../types/media'
import { DEFAULT_MEDIA_PROJECTION } from '../types/media'

export const useMediaStore = defineStore('media', () => {
  const session = ref<MediaSession | null>(null)
  const status = ref<MediaPlayerStatus>('idle')
  const lastErrorKey = ref<string | null>(null)
  const minimized = ref(true)
  const isProjectingRaw = ref(false)
  // Fila de reprodução (spec playlist RF-03): vazia = comportamento atual.
  const queue = ref<QueueItem[]>([])
  let originalQueue: QueueItem[] = []
  const queueShuffled = ref(false)
  const queueIndex = ref(-1)
  /** Nome da fila (playlist) para o título do player; null = coletânea do hino. */
  const queueLabel = ref<string | null>(null)
  let queueManualProjection = false
  const isProjecting = computed({
    get: () => isProjectingRaw.value,
    set: (v: boolean) => {
      if (v !== isProjectingRaw.value) {
      }
      isProjectingRaw.value = v
    },
  })
  /** Projetando somente nas TVs (sem janela cabeada). */
  const projectingTvsOnly = ref(false)
  const showPlaylist = ref(true)
  const closeConfirmOpen = ref(false)

  const slideIndex = ref(0)
  const currentTimeSec = ref(0)
  const durationSec = ref(0)
  const volume = ref(1)
  const resolvedSlideImageUrl = ref<string | null>(null)
  /**
   * Sessão com mídia completa no disco: resolve áudio/slide só local:// —
   * nunca CDN/API (evita lag com internet lenta na igreja).
   */
  const sessionLocalOnly = ref(false)
  /** Progresso do download sob demanda (null = barra inativa). */
  const ondemandDownloadPercent = ref<number | null>(null)
  /** Download PRÉ-play: player mostra 'baixando' e toca ao concluir. */
  const preplayDownloadMusicId = ref<number | null>(null)
  /** Mantém a mensagem visível até fechar o player. */
  const ondemandNoticeVisible = ref(false)
  /** Download sob demanda concluído com sucesso nesta sessão. */
  const ondemandDownloadDone = ref(false)

  let projectionWatchTimer: ReturnType<typeof setInterval> | null = null
  /** Avanço automático da fila: bloqueia close() e o watch que derruba isProjecting. */
  let queueAdvanceInProgress = 0
  let boundAudioElement: HTMLAudioElement | null = null
  let playPauseSeq = 0
  let ondemandGen = 0
  let ondemandAbort = false
  let ondemandNoticeMusicId: number | null = null
  let audioHandlers: {
    onTimeUpdate: () => void
    onLoadedMetadata: () => void
    onPlay: () => void
    onPause: () => void
    onEnded: () => void
    onError: () => void
  } | null = null

  const hasSession = computed(() => session.value != null)
  const isPlaying = computed(() => status.value === 'playing')
  const isPaused = computed(() => status.value === 'paused')
  const hasAudio = computed(() => Boolean(session.value?.audioUrl))

  const currentSlide = computed(() => {
    const slides = session.value?.slides ?? []
    return slides[slideIndex.value] ?? null
  })

  const previewSnippet = computed(() => {
    const lyric = currentSlide.value?.lyric ?? ''
    if (lyric.trim()) return lyricPreviewSnippet(lyric)
    return session.value?.title ?? ''
  })

  const previewReference = computed(() => {
    const track = session.value
    if (!track) return ''
    const parts = [track.title]
    if (track.subtitle) parts.push(track.subtitle)
    return parts.join(' · ')
  })

  const progressRatio = computed(() => {
    if (durationSec.value <= 0) return 0
    return Math.min(1, Math.max(0, currentTimeSec.value / durationSec.value))
  })

  /** Progresso da frase atual até o início da próxima frase. */
  const slideProgressRatio = computed(() => {
    if (!hasAudio.value || !session.value) return 0

    const times = session.value.slideTimesSec
    const start = times[slideIndex.value] ?? 0
    let end = durationSec.value

    // Ignora marcas repetidas (ex.: capa e primeira frase em 00:00).
    for (let index = slideIndex.value + 1; index < times.length; index += 1) {
      const candidate = times[index] ?? 0
      if (candidate > start) {
        end = candidate
        break
      }
    }

    if (end <= start) return 0
    return Math.min(
      1,
      Math.max(0, (currentTimeSec.value - start) / (end - start)),
    )
  })

  const currentTimeLabel = computed(() => formatMediaClock(currentTimeSec.value))
  const durationLabel = computed(() => formatMediaClock(durationSec.value))

  const slideCount = computed(() => session.value?.slides.length ?? 0)

  let lastRuntimePublishAt = 0
  const RUNTIME_PUBLISH_MIN_MS = 80

  function stopProjectionWatch() {
    // v8 ignore next 3 -- window sempre definido (store roda só no browser/app; SSR não existe)
    if (typeof window !== 'undefined') {
      window.removeEventListener('louvorja:projection-reapplied', onProjectionReapplied)
    }
    if (!projectionWatchTimer) return
    clearInterval(projectionWatchTimer)
    projectionWatchTimer = null
  }

  function onProjectionReapplied(event: Event) {
    const detail = (event as CustomEvent<{ moduleId?: string; open?: boolean }>).detail
    if (detail?.moduleId !== 'media') return
    if (detail.open) {
      isProjecting.value = true
      // v8 ignore next 1 -- listener e timer vivem/morrem juntos (stopProjectionWatch remove ambos): com listener ativo o timer sempre existe
      if (!projectionWatchTimer) startProjectionWatch()
      publishProjectionState()
      return
    }
    isProjecting.value = false
    stopProjectionWatch()
    publishProjectionState()
  }

  function startProjectionWatch() {
    stopProjectionWatch()
    // v8 ignore next 3 -- window sempre definido (store roda só no browser/app; SSR não existe)
    if (typeof window !== 'undefined') {
      window.addEventListener('louvorja:projection-reapplied', onProjectionReapplied)
    }
    projectionWatchTimer = setInterval(() => {
      if (queueAdvanceInProgress > 0) return
      if (projectingTvsOnly.value) return // só-TVs: sem janela pra vigiar
      if (!isProjectionModuleOpen('media')) {
        isProjecting.value = false
        projectingTvsOnly.value = false
        stopProjectionWatch()
      }
    }, 400)
  }

  function buildRuntime(): MediaProjectionRuntime {
    const active = session.value != null && isProjecting.value
    const slide = currentSlide.value
    if (!session.value || !slide) {
      return { ...DEFAULT_MEDIA_PROJECTION, active: false }
    }

    const nextSlide = session.value.slides[slideIndex.value + 1] ?? null

    return {
      active,
      title: session.value.title,
      subtitle: session.value.subtitle,
      lyric: stripHtmlBreaks(slide.lyric),
      // Offline-first: nunca publicar CDN/HTTPS como interim. Enquanto o
      // resolve async não chega, null — a TV/popup usa último local ou
      // fallback visual; path cru/`https` na internet lenta travava a letra.
      imageUrl: resolvedSlideImageUrl.value,
      imagePosition: slide.imagePosition,
      // Frame PDF/PPT (frame-slide): data:image/ direto, sem véu (paridade receiver).
      frameDataUrl: slide.frameDataUrl ?? null,
      isCover: slide.isCover,
      hymnNumber: session.value.hymnNumber ?? null,
      slideIndex: slideIndex.value,
      slideCount: session.value.slides.length,
      nextLyric: nextSlide ? stripHtmlBreaks(nextSlide.lyric) : '',
      nextIsCover: nextSlide?.isCover === true,
      progressRatio: progressRatio.value,
      slideProgressRatio: slideProgressRatio.value,
      isRepeated: slide.isRepeated === true,
      isPause: slide.isPause === true,
      auxLyric: slide.auxLyric ?? '',
    }
  }

  function publishProjectionState() {
    publishMediaRuntime(buildRuntime())
  }

  async function refreshResolvedSlideImage() {
    const slide = currentSlide.value
    if (!slide?.imageUrl) {
      resolvedSlideImageUrl.value = null
      publishProjectionState()
      return
    }
    resolvedSlideImageUrl.value = await resolveSlideImageUrl(slide.imageUrl, {
      localOnly: sessionLocalOnly.value,
    })
    publishProjectionState()
  }

  function cancelOndemandDownload() {
    ondemandAbort = true
    ondemandGen += 1
    ondemandDownloadPercent.value = null
    ondemandNoticeVisible.value = false
    ondemandDownloadDone.value = false
    ondemandNoticeMusicId = null
  }

  async function startOndemandDownload(musicId: number) {
    /* v8 ignore next 1 -- única chamada é maybeStartOndemandDownload (já garante desktop) */
    if (!isDesktopApp()) return
    /* v8 ignore next 1 -- musicId já validado (>0) pelo open */
    if (!Number.isFinite(musicId) || musicId <= 0) return

    // Cancela qualquer download sob demanda anterior desta sessão do player.
    const gen = ++ondemandGen
    ondemandAbort = false

    try {
      if (await isTrackMediaDownloaded(musicId)) {
        if (gen !== ondemandGen) return
        // Mesma faixa que baixou sob demanda: mantém a mensagem até fechar o player.
        if (ondemandNoticeMusicId === musicId && ondemandNoticeVisible.value) {
          ondemandDownloadPercent.value = 100
          ondemandDownloadDone.value = true
          return
        }
        ondemandDownloadPercent.value = null
        ondemandNoticeVisible.value = false
        ondemandDownloadDone.value = false
        ondemandNoticeMusicId = null
        return
      }
    } catch {
      // segue com o download
    }

    if (gen !== ondemandGen) return
    ondemandNoticeMusicId = musicId
    ondemandNoticeVisible.value = true
    ondemandDownloadDone.value = false
    ondemandDownloadPercent.value = 0

    const result = await downloadTrackMedia(musicId, {
      onProgress: (percent) => {
        if (gen !== ondemandGen) return
        ondemandDownloadPercent.value = percent
      },
      shouldAbort: () => gen !== ondemandGen || ondemandAbort,
    })

    if (gen !== ondemandGen) return

    if (result.status === 'downloaded') {
      ondemandDownloadPercent.value = 100
      ondemandNoticeVisible.value = true
      ondemandDownloadDone.value = true
      void useLocalLibraryStore().reconcileAlbumsForMusic(musicId)
      return
    }

    ondemandDownloadPercent.value = null
    ondemandNoticeVisible.value = false
    ondemandDownloadDone.value = false
    ondemandNoticeMusicId = null
  }

  async function maybeStartOndemandDownload(musicId: number) {
    if (!isDesktopApp()) return
    void startOndemandDownload(musicId)
  }

  /** Faixa oficial sem cópia no disco (desktop): precisa do download pré-play. */
  async function needsPreplayDownload(musicId: number): Promise<boolean> {
    if (!isDesktopApp()) return false // web: sempre stream remoto
    // Música local (id negativo): o áudio já está no data: URL. O download
    // oficial consultaria `music_-N` no catálogo remoto antes de tocar.
    if (musicId < 0) return false
    try {
      // priority: o clique do operador não espera a fila das linhas da lista.
      return !(await isTrackMediaDownloaded(musicId, { priority: true }))
    } catch {
      return false // sem certeza: segue fluxo antigo (stream)
    }
  }

  /**
   * Download PRÉ-play: baixa a faixa com o player JÁ aberto (progresso no
   * player). Retorna false se outra faixa/fechar cancelou (não tocar);
   * true quando pode tocar (baixou, ou falhou e segue por stream remoto).
   */
  async function runPreplayDownload(musicId: number): Promise<boolean> {
    const gen = ++ondemandGen
    ondemandAbort = false
    preplayDownloadMusicId.value = musicId
    ondemandNoticeMusicId = musicId
    ondemandNoticeVisible.value = true
    ondemandDownloadDone.value = false
    ondemandDownloadPercent.value = 0

    const result = await downloadTrackMedia(musicId, {
      onProgress: (percent) => {
        if (gen !== ondemandGen) return
        ondemandDownloadPercent.value = percent
      },
      shouldAbort: () => gen !== ondemandGen || ondemandAbort,
    })

    if (gen !== ondemandGen) return false

    if (result.status === 'downloaded') {
      ondemandDownloadPercent.value = 100
      ondemandDownloadDone.value = true
      void useLocalLibraryStore().reconcileAlbumsForMusic(musicId)
      preplayDownloadMusicId.value = null
      // feedback some sozinho após um instante; caller já pode tocar
      return true
    }

    // falhou/abortado: limpa e segue fluxo antigo (stream remoto)
    preplayDownloadMusicId.value = null
    ondemandDownloadPercent.value = null
    ondemandNoticeVisible.value = false
    ondemandDownloadDone.value = false
    ondemandNoticeMusicId = null
    return true
  }

  function unbindAudio() {
    if (!audioHandlers || !boundAudioElement) {
      audioHandlers = null
      boundAudioElement = null
      return
    }
    try {
      detachMediaAudioListeners(boundAudioElement, audioHandlers)
    } catch {
      // Audio API pode não existir em SSR
    }
    audioHandlers = null
    boundAudioElement = null
  }

  function bindAudio() {
    unbindAudio()
    const audio = getMediaAudioElement()
    boundAudioElement = audio

    audioHandlers = {
      onTimeUpdate: () => {
        currentTimeSec.value = audio.currentTime
        const times = session.value?.slideTimesSec ?? []
        if (times.length > 0 && hasAudio.value && hasDistinctSlideTimes(times, session.value?.slides[0]?.isCover === true)) {
          const nextIndex = resolveSlideIndexForTime(times, audio.currentTime)
          if (nextIndex !== slideIndex.value) {
            slideIndex.value = nextIndex
            void refreshResolvedSlideImage()
            return
          }
        }
        if (!isProjecting.value) return
        const now =
          typeof performance !== 'undefined' ? performance.now() : Date.now()
        if (now - lastRuntimePublishAt < RUNTIME_PUBLISH_MIN_MS) return
        lastRuntimePublishAt = now
        publishProjectionState()
      },
      onLoadedMetadata: () => {
        durationSec.value = Number.isFinite(audio.duration) ? audio.duration : 0
      },
      onPlay: () => {
        status.value = 'playing'
      },
      onPause: () => {
        if (status.value === 'loading') return
        status.value = session.value ? 'paused' : 'idle'
      },
      onEnded: () => {
        // Fila (spec playlist RF-03): acabou a faixa, vem a próxima.
        const nextItem = resolveNext({ items: queue.value, index: queueIndex.value })
        if (nextItem) {
          // Desanexa já: open() demora (loadMediaTrack) e antes zerava a fila
          // com o listener ainda ativo — 2º ended via stop/load chamava close().
          unbindAudio()
          void playQueueItem(nextItem)
          return
        }
        status.value = 'paused'
        currentTimeSec.value = durationSec.value
        close()
      },
      onError: () => {
        status.value = 'error'
        lastErrorKey.value = 'media.messages.playbackFailed'
      },
    }

    attachMediaAudioListeners(audio, audioHandlers)
  }

  function pickSourceUrl(
    mode: MediaPlaybackMode,
    audioUrl: string | null,
    instrumentalUrl: string | null,
  ): string | null {
    /* v8 ignore next 1 -- ambos os call sites (open e switchMode) retornam cedo para no_audio antes de chamar pickSourceUrl */
    if (mode === 'no_audio') return null
    if (mode === 'instrumental') return instrumentalUrl ?? audioUrl
    return audioUrl ?? instrumentalUrl
  }

  async function open(params: MediaOpenParams): Promise<MediaOpenResult> {
    const musicId = params.musicId
    // app#331: negativo = música LOCAL (import .slja sem login) — válido.
    // Só 0/NaN (sem música) continua fora.
    if (!Number.isFinite(musicId) || musicId === 0) {
      return { ok: false, messageKey: 'media.messages.trackMissing' }
    }

    const requestedMode: MediaPlaybackMode = params.mode ?? 'audio'

    // Música avulsa (fora da fila): zera a fila. Avanço automático mantém estado.
    if (!params.keepQueue) {
      queue.value = []
      queueIndex.value = -1
      queueLabel.value = null
      queueManualProjection = false
    }

    // Mesma faixa: troca de modo sem reset (legado Media.open + isSameSong).
    if (session.value?.musicId === musicId) {
      minimized.value = params.minimized ?? minimized.value
      if (session.value.mode === requestedMode) {
        // Reabrir o mesmo modo: garante volume audível e retomada.
        if (requestedMode !== 'no_audio' && session.value.audioUrl) {
          try {
            const audio = getMediaAudioElement()
            if (audio.volume <= 0) {
              audio.volume = volume.value
            }
            if (audio.paused) {
              const played = await playMediaAudio(audio)
              status.value = played ? 'playing' : 'paused'
            } else {
              status.value = 'playing'
            }
          } catch {
            // ignore
          }
        }
        if (params.project !== false) {
          await startProjection()
        }
        return { ok: true }
      }

      const result = await switchMode(requestedMode)
      if (params.project !== false) {
        await startProjection()
      }
      return result
    }

    status.value = 'loading'
    lastErrorKey.value = null

    // Dispatcher custom vs oficial (mesmo contrato do web): id >= 1M é
    // música custom de Minhas Coletâneas. app#331: negativo é música LOCAL
    // (import .slja sem login) — vai pro MESMO loader custom, que lê o
    // localStorage (isLocalId) e monta data: URL do áudio.
    const track = isCustomMusicId(musicId) || musicId < 0
      ? await loadCustomMusicTrack(
          musicId < 0 ? musicId : fromCustomMusicId(musicId),
        )
      : await loadMediaTrack(musicId)
    if (!track) {
      status.value = 'error'
      lastErrorKey.value = 'media.messages.trackMissing'
      return { ok: false, messageKey: 'media.messages.trackMissing' }
    }

    let mode: MediaPlaybackMode = requestedMode
    let playbackUrl = ''
    let warningKey: string | undefined
    // Áudio do catálogo a tocar quando o download pré-play terminar.
    let preplayAudio: string | null = null
    const needsPreplay = mode !== 'no_audio' && (await needsPreplayDownload(musicId))
    // Disco completo → localOnly; pré-play ainda baixa, depois vira localOnly.
    sessionLocalOnly.value = !needsPreplay

    if (mode !== 'no_audio') {
      const catalogAudio = pickSourceUrl(mode, track.audioUrl, track.instrumentalUrl)
      if (needsPreplay) {
        // Sem cópia local: abre o player JÁ (progresso nele) e toca ao fim do
        // download. Antes o download inteiro rodava com o operador parado na
        // lista, sem retorno (caso real de usuário).
        preplayAudio = catalogAudio
      } else {
        const resolved = await resolveMusicAudioUrl(catalogAudio, {
          localOnly: true,
        })
        if (resolved.ok) {
          playbackUrl = resolved.url
        } else {
          // Sem path de áudio no catálogo / disco: segue só com slides.
          mode = 'no_audio'
          warningKey = 'media.messages.slidesOnlyNoAudio'
        }
      }
    }

    const slides = buildMediaSlides(track)
    const slideTimesSec = buildSlideTimesSec(slides, mode)
    const albumId = params.albumId ?? null
    const subtitle = resolveAlbumSubtitle(track, albumId)
    const hymnNumber = resolveHymnNumber(track, albumId)

    unbindAudio()
    try {
      stopAllMediaAudio()
    } catch {
      // ignore
    }

    session.value = {
      musicId,
      albumId,
      mode,
      title: track.name,
      subtitle,
      hymnNumber,
      coverUrl: track.coverUrl,
      audioUrl: playbackUrl,
      hasInstrumental: Boolean(track.instrumentalUrl?.trim()),
      slides,
      slideTimesSec,
    }

    showPlaylist.value = true
    slideIndex.value = 0
    currentTimeSec.value = 0
    durationSec.value = 0
    resolvedSlideImageUrl.value = null
    // Troca de música na fila: o player fica como a pessoa deixou. Voltar a
    // "maximizado" fora da tela do player escondia o flutuante com a música tocando.
    minimized.value =
      params.minimized ??
      (params.keepQueue
        ? minimized.value
        : loadProjectionSettings().autoMinimizePlayer === true)

    // Resolve slide LOCAL antes de qualquer publish/projeção — evita race que
    // mandava HTTPS/CDN pro Palco/popup com a mídia já no disco.
    await refreshResolvedSlideImage()

    const shouldProject = params.project !== false
    const retainProjection = shouldProject && Boolean(params.keepQueue) && isProjecting.value

    if (preplayAudio !== null) {
      status.value = 'loading'
      void playAfterPreplayDownload(musicId, mode, preplayAudio)
    } else if (playbackUrl) {
      const played = await startSessionAudio(playbackUrl)
      if (!played) {
        warningKey = warningKey ?? 'media.messages.playbackFailed'
      }
    } else {
      status.value = 'ready'
    }

    // No pré-play o download já está em curso (não iniciar outro: cancelaria).
    if (preplayAudio === null) void maybeStartOndemandDownload(musicId)

    // Hino tocando = PROJETANDO, sempre (decisão Rafael 27/08): destino vem
    // do seletor na biblioteca (Espelhar/TV individual). Antes: minimizado
    // não projetava — operador tinha que clicar Projetar a cada hino.
    if (retainProjection) {
      // Fila: janela já está aberta — não chamar startProjection de novo
      // (window.open sem gesto do usuário falha e zera isProjecting).
      isProjecting.value = true
      publishProjectionState()
      if (!projectionWatchTimer) startProjectionWatch()
    } else if (shouldProject) {
      await startProjection()
      publishProjectionState()
    }

    return { ok: true, warningKey }
  }

  async function startSessionAudio(url: string): Promise<boolean> {
    bindAudio()
    const audio = getMediaAudioElement()
    audio.volume = volume.value
    audio.src = url
    audio.load()
    const played = await playMediaAudio(audio)
    status.value = played ? 'playing' : 'paused'
    return played
  }

  function isCurrentSession(musicId: number, mode: MediaPlaybackMode): boolean {
    return session.value?.musicId === musicId && session.value.mode === mode
  }

  /**
   * Continuação do open() sem cópia local: baixa com o player aberto e toca
   * ao fim. Fechar o player, trocar de faixa ou de modo no meio cancela.
   */
  async function playAfterPreplayDownload(
    musicId: number,
    mode: MediaPlaybackMode,
    catalogAudio: string,
  ): Promise<void> {
    const canPlay = await runPreplayDownload(musicId)
    if (!canPlay || !isCurrentSession(musicId, mode)) return

    // Download concluído (ou falhou e segue stream): após sucesso no disco,
    // trava em localOnly. Se falhou, canPlay ainda é true com stream — aí
    // localOnly fica false até o check achar arquivo.
    const onDisk = await isTrackMediaDownloaded(musicId, { priority: true }).catch(
      () => false,
    )
    sessionLocalOnly.value = onDisk

    const resolved = await resolveMusicAudioUrl(catalogAudio, {
      localOnly: onDisk,
    })
    const current = session.value
    if (!current || !isCurrentSession(musicId, mode)) return

    if (!resolved.ok) {
      // Sem path de áudio no catálogo: segue só com slides.
      session.value = {
        ...current,
        mode: 'no_audio',
        audioUrl: '',
        slideTimesSec: buildSlideTimesSec(current.slides, 'no_audio'),
      }
      status.value = 'ready'
      return
    }

    session.value = { ...current, audioUrl: resolved.url }
    await startSessionAudio(resolved.url)
    await refreshResolvedSlideImage()
    void maybeStartOndemandDownload(musicId)
  }

  async function play(): Promise<void> {
    if (!session.value?.audioUrl) return
    const seq = ++playPauseSeq
    const audio = getMediaAudioElement()

    // Modo TV: áudio local fica MUTED, mas toca como relógio da letra.
    // Sem esse clock, timeupdate não dispara e os slides atrasam/congelam.
    if (audioOnTv.value) {
      audio.volume = 0
      const played = await playMediaAudio(audio)
      if (seq !== playPauseSeq) return
      status.value = played ? 'playing' : 'paused'
      return
    }

    // Sem áudio: retoma o fluxo mudo, sem fade audível.
    if (session.value.mode === 'no_audio') {
      audio.volume = 0
      const played = await playMediaAudio(audio)
      if (seq !== playPauseSeq) return
      status.value = played ? 'playing' : 'paused'
      return
    }

    const played = await fadeInMediaAudio(audio, volume.value)
    if (seq !== playPauseSeq) return
    status.value = played ? 'playing' : 'paused'
  }

  async function pause(): Promise<void> {
    if (!session.value?.audioUrl) return
    const seq = ++playPauseSeq
    const audio = getMediaAudioElement()
    status.value = 'paused'

    // Modo TV: status acima sinaliza a TV; o elemento local também pausa
    // (pode estar tocando se o open() rodou antes da rota mudar, ex.:
    // localStorage 'tv' + abertura de faixa nova).
    if (audioOnTv.value) {
      pauseMediaAudio(audio)
      return
    }

    // Sem áudio / já mudo: pausa direta.
    if (session.value.mode === 'no_audio' || audio.volume <= 0) {
      pauseMediaAudio(audio)
      return
    }

    await fadeVolumeMediaAudio(audio, 0)
    if (seq !== playPauseSeq) return
    pauseMediaAudio(audio)
  }

  async function togglePlay(): Promise<void> {
    if (isPlaying.value) await pause()
    else await play()
  }

  /**
   * Rota de áudio PC ↔ TV ↔ Ambos (paridade APK routesToTv).
   * 'pc'   → espelho padrão: PC toca, TV sincronizada junto (ambos soam)
   * 'tv'   → player local pausa/silencia; a TV é a caixa
   * 'both' → idem 'pc' (alias explícito; a TV é 2ª caixa sincronizada)
   * O envio à TV é feito pela palco-bridge; projeção via cabo NÃO é afetada.
   */
  type AudioRoute = 'pc' | 'tv' | 'both'
  const savedRoute = localStorage.getItem('louvorja-audio-route')
  const audioRoute = ref<AudioRoute>(savedRoute === 'tv' || savedRoute === 'both' ? savedRoute : 'pc')

  function persistRoute() {
    try { localStorage.setItem('louvorja-audio-route', audioRoute.value) } catch { /* ignore */ }
  }

  /** Compat: consumers legados tratam como boolean (tv ou não). */
  const audioOnTv = computed(() => audioRoute.value === 'tv')

  async function setAudioRoute(route: AudioRoute): Promise<void> {
    if (audioRoute.value === route) return
    const wasTv = audioRoute.value === 'tv'
    audioRoute.value = route
    persistRoute()
    if (route === 'tv') {
      // TV recebe o som; local continua muted como clock de letras/slides.
      const audio = getMediaAudioElement()
      audio.volume = 0
      // Se já tocava no PC, preserva a timeline; a bridge espelha na TV.
      status.value = audio.paused ? 'paused' : 'playing'
    } else if (wasTv) {
      // saiu do modo TV → local retoma de onde parou
      await play()
    }
  }

  async function setAudioOnTv(on: boolean): Promise<void> {
    await setAudioRoute(on ? 'tv' : 'pc')
  }

  function seekTo(seconds: number): void {
    if (!session.value?.audioUrl) return
    const audio = getMediaAudioElement()
    const clamped = Math.min(
      Math.max(0, seconds),
      Number.isFinite(audio.duration) ? audio.duration : seconds,
    )
    audio.currentTime = clamped
    currentTimeSec.value = clamped
  }

  function seekRatio(ratio: number): void {
    if (durationSec.value <= 0) return
    seekTo(durationSec.value * Math.min(1, Math.max(0, ratio)))
  }

  async function goToSlide(index: number): Promise<void> {
    const slides = session.value?.slides ?? []
    if (slides.length === 0) return

    const next = Math.min(Math.max(0, index), slides.length - 1)
    slideIndex.value = next

    /* v8 ignore next 1 -- session null já retornou no guard de slides; slideTimesSec é sempre array quando session existe */
    const times = session.value?.slideTimesSec ?? []
    if (hasAudio.value && times.length > next && hasDistinctSlideTimes(times, slides[0]?.isCover === true)) {
      seekTo(times[next] ?? 0)
    }

    await refreshResolvedSlideImage()
    // FIX (06/12/2026): goToSlide não publicava o runtime — navegação manual
    // (next/previous/clique em slide) deixava a projeção defasada; só o
    // auto-advance do áudio (timeupdate) publicava. Publica AQUI, depois de
    // resolver a imagem do slide, para projeção e receivers ficarem em sync.
    publishProjectionState()
  }

  // ===== Fila (spec playlist RF-03) =====

  /** Toca um item da fila pelo fluxo completo (open → auto-projeção). */
  async function playQueueItem(
    item: QueueItem,
    mode?: MediaPlaybackMode,
    project?: boolean,
    startMinimized?: boolean,
  ): Promise<void> {
    const target = mode ?? session.value?.mode ?? 'audio'
    if (project === false && isProjecting.value) stopProjection()
    const shouldProject = project ?? (queueManualProjection ? isProjecting.value : undefined)
    const keepProjecting = shouldProject !== false && isProjecting.value
    if (keepProjecting) {
      queueAdvanceInProgress += 1
    }
    try {
      await open({
        musicId: item.musicId,
        mode: target,
        albumId: item.albumId,
        // undefined = contrato 27/08; keepQueue + isProjecting evita reabrir janela
        project: shouldProject,
        keepQueue: true,
        minimized: startMinimized,
      })
      queueIndex.value = queue.value.findIndex((q) => q.musicId === item.musicId)
      if (keepProjecting) {
        isProjecting.value = true
      }
      publishProjectionState()
    } finally {
      if (keepProjecting) {
        queueAdvanceInProgress = Math.max(0, queueAdvanceInProgress - 1)
      }
    }
  }

  /** Substitui a fila e toca a partir de startIndex. */
  async function playQueue(
    items: QueueItem[],
    startIndex = 0,
    mode?: MediaPlaybackMode,
    label: string | null = null,
    options?: { minimized?: boolean; originalOrder?: QueueItem[]; shuffled?: boolean; project?: boolean },
  ): Promise<void> {
    queue.value = [...items]
    originalQueue = [...(options?.originalOrder ?? items)]
    queueShuffled.value = options?.shuffled ?? false
    queueLabel.value = label
    queueManualProjection = options?.project !== undefined
    const first = items[startIndex]
    if (!first) return
    await playQueueItem(
      first,
      mode,
      options?.project,
      options?.minimized ?? loadProjectionSettings().autoMinimizePlayer === true,
    )
  }

  /** Reordena somente as próximas faixas, preservando a reprodução e o histórico. */
  function playQueueInOrder(shuffled: boolean): void {
    if (queue.value.length < 2) return
    const currentIndex = queueIndex.value
    if (currentIndex < 0 || currentIndex >= queue.value.length) return
    const history = queue.value.slice(0, currentIndex + 1)
    const upcoming = queue.value.slice(currentIndex + 1)
    if (shuffled) {
      for (let i = upcoming.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[upcoming[i], upcoming[j]] = [upcoming[j]!, upcoming[i]!]
      }
    } else {
      const originalIndex = (item: QueueItem) => originalQueue.findIndex((entry) =>
        entry.musicId === item.musicId && entry.albumId === item.albumId)
      upcoming.sort((a, b) => originalIndex(a) - originalIndex(b))
    }
    queue.value = [...history, ...upcoming]
    queueShuffled.value = shuffled
  }

  /** Fila inteira de um álbum (ordenada por track — caller já ordena). */
  async function playAlbumQueue(
    items: Array<{ musicId: number; albumId: number | null; title: string }>,
    mode?: MediaPlaybackMode,
  ): Promise<void> {
    await playQueue(items, 0, mode)
  }

  function moveQueueItem(from: number, to: number): void {
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 ||
      from >= queue.value.length || to >= queue.value.length || from === to) return
    const next = [...queue.value]
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item!)
    const current = queueIndex.value
    if (current === from) queueIndex.value = to
    else if (from < current && to >= current) queueIndex.value -= 1
    else if (from > current && to <= current) queueIndex.value += 1
    queue.value = next
    originalQueue = [...next]
    queueShuffled.value = false
  }

  /** Acrescenta à fila sem alterar a reprodução atual. */
  function appendQueue(items: QueueItem[]): void {
    const next = appendQueueToQueue(queue.value, items, queueIndex.value)
    originalQueue = [...originalQueue, ...next.items.slice(queue.value.length)]
    queue.value = next.items
    queueIndex.value = next.index
    if (items.length > 0) queueLabel.value = null
  }

  function nextTrack(): void {
    const item = resolveNext({ items: queue.value, index: queueIndex.value })
    if (item) void playQueueItem(item)
  }

  function jumpToQueue(index: number): void {
    const item = queue.value[index]
    if (item) void playQueueItem(item)
  }

  function previousTrack(): void {
    const item = resolvePrevious({ items: queue.value, index: queueIndex.value })
    if (item) void playQueueItem(item)
  }

  function clearQueue(): void {
    queueManualProjection = false
    queue.value = []
    queueIndex.value = -1
    queueLabel.value = null
  }

  /** Há fila ativa? (UI: next/prev do player = faixa; sem fila = slides) */
  function hasQueue(): boolean {
    return queue.value.length > 1
  }

  async function nextSlide(): Promise<void> {
    await goToSlide(slideIndex.value + 1)
  }

  async function previousSlide(): Promise<void> {
    await goToSlide(slideIndex.value - 1)
  }

  function setVolume(value: number): void {
    volume.value = Math.min(1, Math.max(0, value))
    // Em Sem áudio o elemento permanece mudo; só guarda a preferência.
    if (session.value?.mode === 'no_audio') return
    try {
      getMediaAudioElement().volume = volume.value
    } catch {
      // ignore
    }
  }

  function minimize(): void {
    minimized.value = true
  }

  function maximize(): void {
    minimized.value = false
  }

  function togglePlaylist(): void {
    showPlaylist.value = !showPlaylist.value
  }

  function setPlaylistOpen(value: boolean): void {
    showPlaylist.value = value
  }

  function requestClose(): void {
    closeConfirmOpen.value = true
  }

  function cancelClose(): void {
    closeConfirmOpen.value = false
  }

  async function switchMode(mode: MediaPlaybackMode): Promise<MediaOpenResult> {
    if (!session.value) {
      return { ok: false, messageKey: 'media.messages.trackMissing' }
    }
    if (session.value.mode === mode) return { ok: true }

    const current = session.value
    const wasPlaying = status.value === 'playing'
    const savedSlide = slideIndex.value

    let savedTime = currentTimeSec.value
    if (current.audioUrl) {
      try {
        const live = getMediaAudioElement().currentTime
        if (Number.isFinite(live)) savedTime = live
      } catch {
        // ignore
      }
    } else {
      savedTime = current.slideTimesSec[savedSlide] ?? 0
    }

    status.value = 'loading'
    lastErrorKey.value = null

    const musicId = current.musicId
    const track = isCustomMusicId(musicId) || musicId < 0
      ? await loadCustomMusicTrack(
          musicId < 0 ? musicId : fromCustomMusicId(musicId),
        )
      : await loadMediaTrack(musicId)
    if (!track) {
      status.value = 'error'
      lastErrorKey.value = 'media.messages.trackMissing'
      return { ok: false, messageKey: 'media.messages.trackMissing' }
    }

    const hasInstrumental = Boolean(track.instrumentalUrl?.trim())

    // Sem áudio: só silencia (fade) e mantém o fluxo de tempo/slides.
    if (mode === 'no_audio') {
      const slideTimesSec = buildSlideTimesSec(current.slides, 'no_audio')
      session.value = {
        ...current,
        mode: 'no_audio',
        audioUrl: current.audioUrl,
        hasInstrumental,
        slideTimesSec,
      }

      if (current.audioUrl) {
        try {
          const audio = getMediaAudioElement()
          if (audio.volume > 0) {
            await fadeVolumeMediaAudio(audio, 0)
          } else {
            audio.volume = 0
          }
          status.value = audio.paused ? 'paused' : 'playing'
        } catch {
          status.value = wasPlaying ? 'playing' : 'paused'
        }
      } else {
        currentTimeSec.value = savedTime
        durationSec.value = 0
        slideIndex.value = savedSlide
        status.value = 'ready'
      }

      await refreshResolvedSlideImage()
      publishProjectionState()
      return { ok: true }
    }

    let nextMode: MediaPlaybackMode = mode
    let playbackUrl = ''
    let warningKey: string | undefined

    const catalogAudio = pickSourceUrl(nextMode, track.audioUrl, track.instrumentalUrl)
    const resolved = await resolveMusicAudioUrl(catalogAudio, {
      localOnly: sessionLocalOnly.value,
    })
    if (resolved.ok) {
      playbackUrl = resolved.url
    } else {
      nextMode = 'no_audio'
      warningKey = 'media.messages.slidesOnlyNoAudio'
    }

    const slideTimesSec = buildSlideTimesSec(current.slides, nextMode)

    // Mesma fonte já carregada (ex.: sair de Sem áudio): só restaura o volume.
    if (
      playbackUrl &&
      current.audioUrl === playbackUrl &&
      current.mode === 'no_audio'
    ) {
      session.value = {
        ...current,
        mode: nextMode,
        audioUrl: playbackUrl,
        hasInstrumental,
        slideTimesSec,
      }

      try {
        const audio = getMediaAudioElement()
        const shouldPlay = wasPlaying || !audio.paused
        if (shouldPlay) {
          if (audio.paused) {
            const played = await fadeInMediaAudio(audio, volume.value)
            status.value = played ? 'playing' : 'paused'
            if (!played) {
              warningKey = warningKey ?? 'media.messages.playbackFailed'
            }
          } else {
            await fadeVolumeMediaAudio(audio, volume.value)
            status.value = 'playing'
          }
        } else {
          audio.volume = volume.value
          status.value = 'paused'
        }
      } catch {
        status.value = wasPlaying ? 'playing' : 'paused'
      }

      await refreshResolvedSlideImage()
      publishProjectionState()
      return { ok: true, warningKey }
    }

    session.value = {
      ...current,
      mode: nextMode,
      audioUrl: playbackUrl,
      hasInstrumental,
      slideTimesSec,
    }

    if (playbackUrl) {
      if (current.audioUrl) {
        try {
          const outgoing = getMediaAudioElement()
          unbindAudio()
          if (wasPlaying && !outgoing.paused && outgoing.volume > 0) {
            // Crossfade legado: fade-out no elemento atual enquanto o outro carrega.
            void fadeOutMediaAudio(outgoing)
          } else if (!outgoing.paused && outgoing.volume <= 0) {
            // Já estava silenciado (Sem áudio): só pausa o elemento antigo.
            pauseMediaAudio(outgoing)
          } else {
            pauseMediaAudio(outgoing)
          }
          switchMediaAudioElement()
        } catch {
          // ignore
        }
      }

      bindAudio()
      const audio = getMediaAudioElement()
      audio.volume = wasPlaying ? 0 : volume.value
      audio.src = playbackUrl
      audio.load()

      await new Promise<void>((resolve) => {
        if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
          resolve()
          return
        }
        const done = () => resolve()
        audio.addEventListener('loadedmetadata', done, { once: true })
        audio.addEventListener('error', done, { once: true })
      })

      durationSec.value = Number.isFinite(audio.duration) ? audio.duration : 0
      const clamped = Math.min(
        Math.max(0, savedTime),
        durationSec.value > 0 ? durationSec.value : savedTime,
      )
      audio.currentTime = clamped
      currentTimeSec.value = clamped
      slideIndex.value = hasDistinctSlideTimes(slideTimesSec, current.slides[0]?.isCover === true)
        ? resolveSlideIndexForTime(slideTimesSec, clamped)
        : savedSlide

      if (wasPlaying) {
        const played = await fadeInMediaAudio(audio, volume.value)
        status.value = played ? 'playing' : 'paused'
        if (!played) {
          audio.volume = volume.value
          warningKey = warningKey ?? 'media.messages.playbackFailed'
        }
      } else {
        audio.volume = volume.value
        status.value = 'paused'
      }
    } else {
      unbindAudio()
      try {
        const audio = getMediaAudioElement()
        if (wasPlaying && !audio.paused && audio.volume > 0) {
          await fadeVolumeMediaAudio(audio, 0)
        }
        stopAllMediaAudio()
      } catch {
        // ignore
      }
      currentTimeSec.value = savedTime
      durationSec.value = 0
      slideIndex.value = savedSlide
      status.value = 'ready'
    }

    await refreshResolvedSlideImage()
    publishProjectionState()
    void maybeStartOndemandDownload(current.musicId)

    return { ok: true, warningKey }
  }

  /** TVs Palco vivas (receiver conectado) — contam como tela ativa. */
  async function hasLivePalcoTvs(): Promise<boolean> {
    try {
      const slots = await palcoSession.slots()
      return slots.some((s) => s.running && s.clients > 0)
    } catch {
      return false
    }
  }

  async function startProjection(): Promise<boolean> {
    await detectObsBeforeProjection()
    if (!session.value) return false

    // Ocultar conteúdo deixa as janelas abertas com runtime inativo.
    // Reprojetar só republica o slide — reabrir chama closeUrl e fecha tudo.
    const windowsOpen = isProjectionModuleOpen('media')
    if (windowsOpen || projectingTvsOnly.value) {
      isProjecting.value = true
      if (windowsOpen) projectingTvsOnly.value = false
      startProjectionWatch()
      publishProjectionState()
      return true
    }

    // Sem NENHUM destino (sem monitor estendido e sem TV Palco conectada)
    // a projeção não liga — não há pra onde projetar. TV viva = tela ativa
    // (decisão Rafael/Elias 27/08: mecanismo ligava só com múltiplas telas
    // FÍSICAS; TVs WS agora entram na conta).
    const hasTvs = await hasLivePalcoTvs()
    // Rota individual de TV (spec multi-telas): só TV, sem janela no cabo
    // — paridade com Bíblia/Sorteio. Espelhar mantém cabo + TVs.
    if (isPalcoTvOnlyRoute('hymns')) {
      const settings = loadProjectionSettings()
      const returnOnly =
        settings.openReturnScreen && settings.returnDisplayId != null
          ? [settings.returnDisplayId]
          : []
      await openProjectionModule('media', returnOnly)
      isProjecting.value = true
      projectingTvsOnly.value = true
      startProjectionWatch()
      publishProjectionState()
      return true
    }
    // Publica o slide antes de mostrar a janela aquecida, para ela já
    // abrir com a capa em vez de esperar o boot.
    isProjecting.value = true
    publishProjectionState()
    const opened = await openProjectionModule('media')
    if (opened) {
      projectingTvsOnly.value = false
    } else if (hasTvs) {
      // Sem monitor cabeado mas COM TVs Palco vivas: a projeção segue nas
      // TVs (espelho da bridge). projectingTvsOnly segura o watch 400ms.
      projectingTvsOnly.value = true
    } else {
      // Nenhum destino: não liga.
      isProjecting.value = false
      stopProjectionWatch()
      publishProjectionState()
      return false
    }
    isProjecting.value = true
    startProjectionWatch()
    publishProjectionState()
    return true
  }

  function clearProjection(): void {
    isProjecting.value = false
    stopProjectionWatch()
    publishProjectionState()
  }

  async function toggleProjection(): Promise<void> {
    if (isProjecting.value) {
      clearProjection()
      return
    }
    await startProjection()
  }

  function stopProjection(): void {
    const hasMediaWindow = isProjectionModuleOpen('media')
    clearProjection()
    projectingTvsOnly.value = false
    if (hasMediaWindow) closeProjectionModule()
  }

  function close(): void {
    if (queueAdvanceInProgress > 0) return

    closeConfirmOpen.value = false
    cancelOndemandDownload()
    unbindAudio()
    try {
      stopAllMediaAudio()
    } catch {
      // ignore
    }

    const shouldCloseCableWindow = isProjectionModuleOpen('media')

    if (isProjecting.value) {
      clearProjection()
    } else {
      clearMediaRuntime()
    }

    // Fim da faixa / fechar player: clearProjection só limpa o runtime;
    // a janela cabeada precisa fechar de verdade (paridade clock/bíblia).
    if (shouldCloseCableWindow) {
      closeProjectionModule()
    }

    session.value = null
    sessionLocalOnly.value = false
    status.value = 'idle'
    lastErrorKey.value = null
    slideIndex.value = 0
    currentTimeSec.value = 0
    durationSec.value = 0
    resolvedSlideImageUrl.value = null
    minimized.value = true
    showPlaylist.value = true
  }

  function clearError(): void {
    lastErrorKey.value = null
  }

  function syncProjectionFlag(): void {
    // Modo só-TVs NÃO tem janela cabeada — isProjectionModuleOpen é false
    // por definição e matava a projeção que o startProjection acabou de
    // ligar (bug real 27/08: hino ligava e syncProjectionFlag desligava
    // em seguida; stack do log apontou exatamente aqui).
    if (projectingTvsOnly.value) {
      publishProjectionState()
      return
    }
    isProjecting.value = isProjectionModuleOpen('media')
    if (isProjecting.value) startProjectionWatch()
    publishProjectionState()
  }

  const hasInstrumental = computed(
    () => Boolean(session.value?.hasInstrumental),
  )
  const playbackMode = computed(() => session.value?.mode ?? 'audio')

  return {
    session,
    status,
    lastErrorKey,
    minimized,
    isProjecting,
    showPlaylist,
    closeConfirmOpen,
    slideIndex,
    currentTimeSec,
    durationSec,
    volume,
    resolvedSlideImageUrl,
    ondemandDownloadPercent,
    preplayDownloadMusicId,
    ondemandNoticeVisible,
    ondemandDownloadDone,
    hasSession,
    isPlaying,
    isPaused,
    hasAudio,
    hasInstrumental,
    playbackMode,
    currentSlide,
    previewSnippet,
    previewReference,
    progressRatio,
    slideProgressRatio,
    currentTimeLabel,
    durationLabel,
    slideCount,
    open,
    play,
    pause,
    togglePlay,
    audioOnTv,
    audioRoute,
    setAudioRoute,
    setAudioOnTv,
    seekTo,
    seekRatio,
    goToSlide,
    nextSlide,
    previousSlide,
    queue,
    queueIndex,
    queueLabel,
    playQueue,
    playQueueInOrder,
    moveQueueItem,
    queueShuffled,
    playAlbumQueue,
    appendQueue,
    playQueueItem,
    nextTrack,
    jumpToQueue,
    previousTrack,
    clearQueue,
    hasQueue,
    setVolume,
    minimize,
    maximize,
    togglePlaylist,
    setPlaylistOpen,
    requestClose,
    cancelClose,
    switchMode,
    startProjection,
    clearProjection,
    stopProjection,
    toggleProjection,
    close,
    clearError,
    syncProjectionFlag,
    publishProjectionState,
  }
})

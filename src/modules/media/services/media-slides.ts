import type { MediaLyricSlide, MediaPlaybackMode, MediaTrackRecord } from '../types/media'

/** Converte `HH:MM:SS` / `MM:SS` / segundos em número de segundos. */
export function parseSlideTimeToSeconds(raw: string | null | undefined): number {
  if (raw == null) return 0
  const trimmed = raw.trim()
  if (!trimmed) return 0

  if (trimmed.includes(':')) {
    const parts = trimmed.split(':').map((part) => Number(part))
    if (parts.some((part) => !Number.isFinite(part))) return 0
    if (parts.length === 3) {
      return (parts[0] as number) * 3600 + (parts[1] as number) * 60 + (parts[2] as number)
    }
    if (parts.length === 2) {
      return (parts[0] as number) * 60 + (parts[1] as number)
    }
    return 0
  }

  const asNumber = Number(trimmed)
  return Number.isFinite(asNumber) && asNumber >= 0 ? asNumber : 0
}

export function buildMediaSlides(
  track: MediaTrackRecord,
  options?: { showTitleSlide?: boolean },
): MediaLyricSlide[] {
  const showTitle = options?.showTitleSlide !== false
  // BG 16:9 da projeção (ex: 1º asset do .slja) — DISTINTO da cover quadrada:
  // fallback track.backgroundUrl ?? coverUrl preserva legado (BG em coverUrl).
  const backgroundUrl = track.backgroundUrl ?? track.coverUrl
  const cover: MediaLyricSlide = {
    order: -1,
    lyric: showTitle ? track.name : '',
    showSlide: true,
    time: '00:00:00',
    instrumentalTime: '00:00:00',
    // Slide de título: BG 16:9 (ex: 1º asset do .slja) desde o primeiro slide;
    // a cover QUADRADA é só artwork da faixa na listagem, nunca na projeção.
    imageUrl: backgroundUrl,
    imagePosition: track.coverPosition,
    isCover: true,
  }

  let prevImage = backgroundUrl
  let prevPosition = track.coverPosition
  // RF-1: regra alternante do Delphi (fmMusica.pas:770-787) — texto igual ao
  // anterior imediato marca repetição alternando a cada match consecutivo.
  let prevText = ''
  let repeatedToggle = false

  const lyricSlides = track.lyrics
    .filter((slide) => slide.showSlide)
    // RF-2: pausas do upstream são slides de texto vazio. Regra antiga
    // (pitfall 76) descartava tudo vazio porque o fallback mostrava o TÍTULO
    // no meio do hino. Agora: vazio com time real vira slide de PAUSA (só
    // fundo, sem texto e sem título); vazio com time 00:00:00 (ghost/intro)
    // continua descartado.
    .filter((slide) => {
      const text = (slide.lyric ?? '').trim()
      if (text.length > 0) return true
      return parseSlideTimeToSeconds(slide.time) > 0
    })
    .map((slide) => {
      if (slide.imageUrl) {
        prevImage = slide.imageUrl
        prevPosition = slide.imagePosition
      }
      const text = (slide.lyric ?? '').trim()
      const isPause = text.length === 0
      // Pausa não entra na comparação de repetição (texto vazio nunca repete).
      let isRepeated = false
      if (!isPause) {
        isRepeated = prevText !== '' && prevText === text && !repeatedToggle ? true : false
        // alternância: match consecutivo alterna a flag; texto novo reseta
        if (prevText === text) {
          repeatedToggle = !repeatedToggle
        } else {
          repeatedToggle = false
        }
        prevText = text
      }
      return {
        ...slide,
        imageUrl: prevImage,
        imagePosition: prevPosition,
        isCover: false,
        ...(isPause ? { isPause: true, lyric: '' } : {}),
        isRepeated,
      }
    })

  return [cover, ...lyricSlides]
}

export function buildSlideTimesSec(
  slides: MediaLyricSlide[],
  mode: MediaPlaybackMode,
): number[] {
  return slides.map((slide) =>
    parseSlideTimeToSeconds(
      mode === 'instrumental' ? slide.instrumentalTime : slide.time,
    ),
  )
}

/** Vários slides no mesmo instante não têm progressão: o player não deve
 * avançar sozinho (import .slja sem tempo_hms cai inteiro em 00:00:00). */
export function hasDistinctSlideTimes(timesSec: number[], hasSyntheticCover = false): boolean {
  if (hasSyntheticCover && timesSec.length === 2) {
    const lyricTime = timesSec[1]
    return typeof lyricTime === 'number' && Number.isFinite(lyricTime) && lyricTime >= 0
  }
  if (hasSyntheticCover) timesSec = timesSec.slice(1)
  if (timesSec.length < 2) return false
  for (let index = 1; index < timesSec.length; index += 1) {
    if ((timesSec[index] ?? 0) <= (timesSec[index - 1] ?? 0)) return false
  }
  return true
}

export function resolveSlideIndexForTime(
  timesSec: number[],
  currentTimeSec: number,
): number {
  if (timesSec.length === 0) return 0

  let index = 0
  for (let i = 0; i < timesSec.length; i += 1) {
    if (currentTimeSec >= (timesSec[i] as number)) {
      index = i
    } else {
      break
    }
  }
  return index
}

export function stripHtmlBreaks(lyric: string): string {
  let text = lyric.replace(/<br\s*\/?>/gi, '\n')
  // Repete até não sobrar tag: remoção de uma passada deixa marcação aninhada.
  let previous: string
  do {
    previous = text
    text = text.replace(/<[^>]+>/g, '')
  } while (text !== previous)
  return text.trim()
}

export function lyricPreviewSnippet(lyric: string, maxLength = 120): string {
  const plain = stripHtmlBreaks(lyric).replace(/\s+/g, ' ').trim()
  if (plain.length <= maxLength) return plain
  return `${plain.slice(0, maxLength - 1).trimEnd()}…`
}

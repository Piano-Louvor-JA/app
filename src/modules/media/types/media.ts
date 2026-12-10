/** Modos de reprodução alinhados ao catálogo (vocal / instrumental / só slides). */
export type MediaPlaybackMode = 'audio' | 'instrumental' | 'no_audio'

export type MediaOpenParams = {
  musicId: number
  mode?: MediaPlaybackMode
  albumId?: number | null
  /** Quando true, mantém o chrome flutuante sem navegar para a view maximizada. */
  minimized?: boolean
  /** Quando true, abre projeção nas telas configuradas após carregar. */
  project?: boolean
  /** Avanço automático da fila: não zera queue/queueIndex no open(). */
  keepQueue?: boolean
}

export type MediaLyricSlide = {
  order: number
  lyric: string
  showSlide: boolean
  time: string
  /** Fim da frase (MM:SS.mmm) — quando presente, define a duração explícita do
   * slide (início → fim). Ausente = vai até o início do próximo. */
  timeEnd?: string | null
  instrumentalTime: string
  imageUrl: string | null
  imagePosition: string | null
  /** Frame PDF/PPT capturado (data:image/) — slide de frame, sem véu. */
  frameDataUrl?: string
  isCover: boolean
  /** RF-1 (SPEC rep-pausas-vozes v1.0.0): estrofe repetida (texto == anterior, regra alternante Delphi). */
  isRepeated?: boolean
  /** RF-2: slide de pausa instrumental (texto vazio + time > 0) — só fundo, sem texto. */
  isPause?: boolean
  /** RF-3: texto auxiliar de vozes (HOMENS:/MULHERES:/TODOS:) renderizado abaixo da letra. */
  auxLyric?: string | null
}

export type MediaAlbumRef = {
  id: number
  name: string
  track: number | null
  imageUrl: string | null
}

export type MediaTrackRecord = {
  id: number
  name: string
  durationLabel: string
  audioUrl: string | null
  instrumentalUrl: string | null
  coverUrl: string | null
  coverPosition: string | null
  /** BG 16:9 da projeção (ex: 1º asset do .slja) — NUNCA é a cover quadrada.
   * Ausente (tracks remotos) = fallback para coverUrl (comportamento legado). */
  backgroundUrl?: string | null
  albums: MediaAlbumRef[]
  categories: string[]
  lyrics: MediaLyricSlide[]
  /** Estado de trabalho local (SPEC t_deed74b5) — ausente/remoto = published. */
  status?: 'draft' | 'published'
}

export type MediaSession = {
  musicId: number
  albumId: number | null
  mode: MediaPlaybackMode
  title: string
  subtitle: string
  /** Hinário: número do hino (capa). null fora do hinário. */
  hymnNumber?: number | null
  coverUrl: string | null
  audioUrl: string
  hasInstrumental: boolean
  slides: MediaLyricSlide[]
  slideTimesSec: number[]
}

export type MediaPlayerStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'error'

export type MediaProjectionRuntime = {
  active: boolean
  title: string
  subtitle: string
  lyric: string
  imageUrl: string | null
  imagePosition: string | null
  frameDataUrl: string | null
  isCover: boolean
  /** Hinário: número do hino, mostrado grande acima do título na capa. */
  hymnNumber: number | null
  slideIndex: number
  slideCount: number
  nextLyric: string
  nextIsCover: boolean
  progressRatio: number
  slideProgressRatio: number
  seq?: number
  /** RF-1: slide atual é repetição (cor repetido na projeção). */
  isRepeated: boolean
  /** RF-2: slide atual é pausa instrumental — só fundo, sem texto e sem título. */
  isPause: boolean
  /** RF-3: linha auxiliar de vozes (HOMENS:/MULHERES:/TODOS:) abaixo da letra. */
  auxLyric: string
}

export type MediaOpenResult =
  | { ok: true; warningKey?: string }
  | { ok: false; messageKey: string }

export const DEFAULT_MEDIA_PROJECTION: MediaProjectionRuntime = {
  active: false,
  title: '',
  subtitle: '',
  lyric: '',
  imageUrl: null,
  imagePosition: null,
  frameDataUrl: null,
  isCover: false,
  hymnNumber: null,
  slideIndex: 0,
  slideCount: 0,
  nextLyric: '',
  nextIsCover: false,
  progressRatio: 0,
  slideProgressRatio: 0,
  isRepeated: false,
  isPause: false,
  auxLyric: '',
}

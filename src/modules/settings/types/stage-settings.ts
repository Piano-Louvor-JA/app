/**
 * Personalização do Palco — modelo UNIFICADO (paridade com o APK).
 *
 * Fonte da verdade: APK `StageSettings`
 * (lib/core/services/dlna/stage_slide_painter.dart + stage_settings_repository.dart).
 * As chaves do JSON são EXATAMENTE as mesmas do APK (bg/fg/size/weight/...)
 * para permitir sync futuro via pacote .louvorja sem conversão.
 */

/**
 * Escopos de módulo com personalização de Palco. Derivados DINAMICAMENTE
 * das views de projeção existentes (glob em src/modules, padrão
 * "views/XptoProjectionView.vue") — módulo novo com projeção entra
 * sozinho na lista de abas.
 *
 * Mapeamento nome-da-view → scope:
 *   MediaProjectionView → hymns (projeção de hinos/mídia)
 *   MediaReturnProjectionView → (ignorado; reusa hymns)
 *   LiturgyWebProjectionView → liturgy
 *   <X>ProjectionView → <x> (bible, timer, random, clock, countdown…)
 */
const projectionViewModules = import.meta.glob('/src/modules/*/views/*ProjectionView.vue')

function viewNameToScope(fileName: string): string | null {
  const m = fileName.match(/^(\w+)ProjectionView\.vue$/)
  if (!m) return null
  const name = m[1]
  if (name === 'Media') return 'hymns'
  if (name === 'LiturgyWeb') return 'liturgy'
  // Tela de retorno reusa o palco de hinos — não cria aba própria.
  if (name === 'MediaReturn') return null
  return name.charAt(0).toLowerCase() + name.slice(1)
}

/**
 * Escopos extras sem *ProjectionView própria.
 * Escola Sabatina projeta pela tela de contagem, mas o fundo/palco é
 * independente do Timer (countdown) — não pode herdar o mesmo storage.
 */
const EXTRA_STAGE_MODULE_SCOPES = ['sabbathSchool'] as const

/** Scopes descobertos (ordenados), sem duplicatas. */
export const STAGE_MODULE_SCOPES: readonly string[] = [
  ...new Set([
    ...Object.keys(projectionViewModules)
      .map((p) => viewNameToScope(p.split('/').pop() ?? ''))
      .filter((s): s is string => Boolean(s)),
    ...EXTRA_STAGE_MODULE_SCOPES
  ])
].sort()

export type StageModuleScope = (typeof STAGE_MODULE_SCOPES)[number]

export type StageAlign = 'left' | 'center' | 'right'
export type StageVerticalAlign = 'top' | 'middle' | 'bottom'

/** Peso da fonte do texto principal (mesmos passos do APK). */
export type StageFontWeight = 400 | 600 | 800
export type StageTextTransform = 'none' | 'uppercase' | 'capitalize'

/** Tamanho máximo da fonte (px @1920) no slider dos módulos de texto. */
export const STAGE_FONT_SIZE_MAX_TEXT = 160
/** Temporizadores (relógio, timer, contagem, Escola Sabatina): número ocupa a tela. */
export const STAGE_FONT_SIZE_MAX = 600
/** Escopos de temporizador que aceitam fonte acima de 160px. */
export const STAGE_TIMER_SCOPES: readonly string[] = [
  'clock',
  'timer',
  'countdown',
  'sabbathSchool'
]

export type StageSettings = {
  /**
   * Cor de fundo do palco. null = NÃO SETADO (padrão de fábrica):
   * sem escolha explícita do usuário, a IMAGEM da projeção (capa/bg da
   * música, asset oficial) vence — cor setada sufoca a imagem (05/10
   * Rafael: "as fontes estão todas configuradas logo por padrão nem as
   * cores vão vir setadas a não ser se o usuário selecione").
   * Presets recebem a cor explícita ao serem clicados.
   */
  backgroundColor: string | null
  /**
   * Cores de TEXTO null-first (13/10 Rafael): null = usuário NÃO escolheu —
   * render usa o padrão dele (branco na projeção/palco); cor só vai ao
   * storage/palco se for escolha explícita. Mesmo contrato do backgroundColor.
   */
  textColor: string | null
  fontSize: number // px @1920 (60–160; temporizadores até STAGE_FONT_SIZE_MAX)
  fontWeight: StageFontWeight
  margin: number
  textShadow: boolean
  shadowBlur: number // vh (0.5–5)
  shadowIntensity: number // 0–1
  textBox: boolean
  boxOpacity: number // 0.1–0.9
  boxBorder: boolean
  textAlign: StageAlign
  textVerticalAlign: StageVerticalAlign
  footerRefColor: string | null
  footerRefWeight: number
  /** null = 40% do tamanho do versículo (proporção visual de fábrica). */
  refFontSize: number | null
  refTextTransform: StageTextTransform
  /**
   * Título (1º slide / capa): personalização própria. `null`/`undefined`
   * = herda o estilo geral da letra (compatibilidade com salvos antigos).
   */
  titleFontSize: number | null // px @1920 (60–160); null = herda fontSize
  titleFontWeight: StageFontWeight | null
  titleTextColor: string | null
  titleUpperCase: boolean
  titleTextShadow: boolean | null
  /** Caixa atrás do título (1º slide). Default false = capa clássica sem caixa (14/10). */
  titleTextBox: boolean
  /** Hinário: número do hino grande acima do título na capa (1º slide). */
  hymnNumberShow: boolean
  hymnNumberSize: number // px @1920 (80–400)
  /** Hinário: nome do hinário (ex.: HINÁRIO ADVENTISTA) acima do número na capa. */
  hymnalNameShow: boolean
  hymnalNameSize: number // px @1920 (16–80)
  /** null = branco (padrão); só vai ao storage se escolhida. */
  hymnalNameColor: string | null
  /**
   * Estrofes (slides de letra): personalização própria. `null`/`undefined`
   * = usa o estilo geral (que JÁ É o das estrofes) — espelha title*.
   */
  lyricFontSize: number | null // px @1920 (60–160); null = herda fontSize
  lyricFontWeight: StageFontWeight | null
  lyricTextColor: string | null
  lyricUpperCase: boolean
  lyricTextShadow: boolean | null
  /**
   * Estrofe que se repete logo em seguida (ex.: refrão cantado duas vezes).
   * `null` = mesma cor do título da capa (1º slide).
   */
  repeatedTextColor: string | null
  /** Liga as animações de transição ao trocar o slide da música (padrão: desligado). */
  lyricTransitionEnabled: boolean
  /** Transição ao trocar o slide da música (só vale com `lyricTransitionEnabled`). */
  lyricTransition: StageTransition
  lyricTransitionSpeed: 'fast' | 'normal' | 'slow'
  /**
   * Label de voz (aux_lyric "Homens:/Mulheres:...") — SPEC-voz-label-personalizavel v1.0.0.
   * `voiceAbove=true` → voz ACIMA da letra (default false = abaixo, como sempre foi).
   */
  voiceAbove: boolean
  /** Label de voz: tamanho % RELATIVO à fonte da letra (30–100; default 55 = CSS atual). */
  voiceScalePercent: number
  /** Cor do label de voz null-first: null = mesma cor do título da capa. */
  voiceTextColor: string | null
  /** Peso do label de voz (mesmos passos do segmento Normal/Média/Forte; default 700 = atual). */
  voiceWeight: 400 | 600 | 700
  /** Liga as animações ao trocar o texto da anotação da Liturgia (padrão: desligado). */
  textTransitionEnabled: boolean
  /** Transição ao trocar a anotação (só vale com `textTransitionEnabled`). */
  textTransition: StageTransition
  textTransitionSpeed: 'fast' | 'normal' | 'slow'
  showBibleVersion: boolean
  bibleFontSize: number // px @1920 (50–140)
  bibleFontWeight: 400 | 500 | 700
  bibleTextColor: string | null
  /** Capitalização do versículo (paridade web — mesmo campo/serde `bTransform`). */
  bibleTextTransform: StageTextTransform
  /** Referência: abaixo da caixa do texto (esquerda/centro/direita) ou no canto inferior direito da tela. */
  bibleRefPosition: 'below-left' | 'below-center' | 'below-right' | 'corner'
  /** Liga as animações de transição ao trocar o versículo (padrão: desligado). */
  bibleTransitionEnabled: boolean
  /** Transição ao trocar o versículo projetado (só vale com `bibleTransitionEnabled`). */
  bibleTransition: StageTransition
  bibleTransitionSpeed: 'fast' | 'normal' | 'slow'
  /** Data URL da imagem de fundo do escopo (1 ativa por escopo). */
  backgroundImage: string | null
  /**
   * Características PRÓPRIAS de cada módulo (aditivas — não subscrevem a base).
   * Sub-objeto existe apenas no escopo do módulo correspondente.
   */
  clock?: { style: 'digital' | 'analog'; showSeconds: boolean; format24h: boolean }
  timer?: { timeFormat: 'hh:mm:ss.ms' | 'hh:mm:ss' | 'mm:ss.ms' | 'mm:ss' }
  countdown?: { timeFormat: 'hh:mm:ss' | 'mm:ss'; allowNegative?: boolean }
  random?: {
    fontSizePc: number
    textTransform: 'none' | 'uppercase' | 'lowercase'
    animationSpeed: 'slow' | 'normal' | 'fast'
  }
  /**
   * Hinos: por padrão o bg da projeção é o ASSET da música (capa/slide).
   * override=true → o backgroundImage configurado aqui vence o asset
   * (usuário pode definir um fundo próprio pra todas as músicas —
   * preferência do ESCOPO hymns, nunca global).
   */
  hymns?: { overrideBg: boolean }
  /**
   * Tela de retorno (monitor dos músicos), só no escopo hymns. Campo `null`
   * = igual aos slides de música; sem o sub-objeto, tudo segue os slides.
   */
  returnScreen?: ReturnScreenSettings
}

export type ReturnScreenSettings = {
  /** px @1920 da frase atual; null = tamanho da letra dos slides. */
  fontSize: number | null
  textColor: string | null
  fontWeight: StageFontWeight | null
  upperCase: boolean | null
  /** px @1920 da próxima estrofe (independente da atual); null = 58% da letra dos slides. */
  nextFontSize: number | null
  /** slides = mesmo fundo dos slides; color = só a cor; image = imagem própria. */
  bgMode: 'slides' | 'color' | 'image'
  bgColor: string
  /** Imagem própria (bgMode = image): data URL ou fundo oficial (`official:bg-01`). */
  bgImage: string | null
  /** null = cor da referência (padrão dourado). */
  barColor: string | null
}

export const DEFAULT_RETURN_SCREEN_SETTINGS: ReturnScreenSettings = {
  fontSize: null,
  textColor: null,
  fontWeight: null,
  upperCase: null,
  nextFontSize: null,
  bgMode: 'slides',
  bgColor: '#000000',
  bgImage: null,
  barColor: null
}

export const RETURN_FONT_SIZE_MIN = 60
export const RETURN_FONT_SIZE_MAX = 200
export const RETURN_NEXT_FONT_SIZE_MIN = 30
/** Próxima estrofe sem tamanho próprio: 58% da letra dos slides (como sempre foi). */
export const RETURN_NEXT_SCALE = 0.58

/** Tamanho efetivo (px @1920) da próxima estrofe do retorno. */
export function returnNextFontSize(
  ret: ReturnScreenSettings,
  stage: Pick<StageSettings, 'fontSize'>
): number {
  return ret.nextFontSize ?? Math.round(stage.fontSize * RETURN_NEXT_SCALE * 100) / 100
}

/** Sub-objeto `returnScreen` lido com segurança (defaults no que faltar). */
export function resolveReturnScreen(s: Pick<StageSettings, 'returnScreen'>): ReturnScreenSettings {
  return { ...DEFAULT_RETURN_SCREEN_SETTINGS, ...(s.returnScreen ?? {}) }
}

function parseReturnScreen(raw: unknown): ReturnScreenSettings | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  const d = DEFAULT_RETURN_SCREEN_SETTINGS
  const color = (v: unknown) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : null)
  const weight = Number(r['fontWeight'])
  return {
    fontSize:
      typeof r['fontSize'] === 'number' && Number.isFinite(r['fontSize'])
        ? Math.min(RETURN_FONT_SIZE_MAX, Math.max(RETURN_FONT_SIZE_MIN, r['fontSize']))
        : null,
    textColor: color(r['textColor']),
    fontWeight: weight === 400 || weight === 600 || weight === 800 ? weight : null,
    upperCase: typeof r['upperCase'] === 'boolean' ? r['upperCase'] : null,
    nextFontSize:
      typeof r['nextFontSize'] === 'number' && Number.isFinite(r['nextFontSize'])
        ? Math.min(RETURN_FONT_SIZE_MAX, Math.max(RETURN_NEXT_FONT_SIZE_MIN, r['nextFontSize']))
        : null,
    bgMode: r['bgMode'] === 'color' || r['bgMode'] === 'image' ? r['bgMode'] : 'slides',
    bgColor: color(r['bgColor']) ?? d.bgColor,
    bgImage:
      typeof r['bgImage'] === 'string' &&
      (r['bgImage'].startsWith('data:image/') || r['bgImage'].startsWith(OFFICIAL_BG_PREFIX))
        ? r['bgImage']
        : null,
    barColor: color(r['barColor'])
  }
}

export const DEFAULT_CLOCK_MODULE_SETTINGS: NonNullable<StageSettings['clock']> = {
  style: 'digital',
  showSeconds: true,
  format24h: true
}

export const DEFAULT_TIMER_MODULE_SETTINGS: NonNullable<StageSettings['timer']> = {
  timeFormat: 'hh:mm:ss.ms'
}

export const DEFAULT_COUNTDOWN_MODULE_SETTINGS: NonNullable<StageSettings['countdown']> = {
  timeFormat: 'hh:mm:ss',
  allowNegative: false
}

export const DEFAULT_RANDOM_MODULE_SETTINGS: NonNullable<StageSettings['random']> = {
  fontSizePc: 8,
  textTransform: 'none',
  animationSpeed: 'normal'
}

export const RANDOM_TEXT_TRANSFORM_OPTIONS: NonNullable<
  StageSettings['random']
>['textTransform'][] = ['none', 'uppercase', 'lowercase']

export const RANDOM_ANIMATION_SPEED_OPTIONS: NonNullable<
  StageSettings['random']
>['animationSpeed'][] = ['slow', 'normal', 'fast']

export const TIMER_TIME_FORMAT_OPTIONS: NonNullable<StageSettings['timer']>['timeFormat'][] = [
  'hh:mm:ss.ms',
  'hh:mm:ss',
  'mm:ss.ms',
  'mm:ss'
]

export const COUNTDOWN_TIME_FORMAT_OPTIONS: NonNullable<
  StageSettings['countdown']
>['timeFormat'][] = ['hh:mm:ss', 'mm:ss']

export const DEFAULT_STAGE_SETTINGS: StageSettings = {
  backgroundColor: null,
  textColor: null,
  fontSize: 96,
  fontWeight: 600,
  margin: 120,
  textShadow: true,
  shadowBlur: 2.2,
  shadowIntensity: 0.8,
  textBox: true,
  boxOpacity: 0.45,
  boxBorder: true,
  textAlign: 'center',
  textVerticalAlign: 'middle',
  footerRefColor: null,
  footerRefWeight: 600,
  refFontSize: null,
  refTextTransform: 'none',
  showBibleVersion: true,
  bibleFontSize: 84,
  bibleFontWeight: 500,
  bibleTextColor: null,
  bibleTextTransform: 'none',
  bibleRefPosition: 'below-right',
  bibleTransitionEnabled: false,
  bibleTransition: 'fade',
  bibleTransitionSpeed: 'normal',
  titleFontSize: null,
  titleFontWeight: null,
  titleTextColor: null,
  titleUpperCase: false,
  titleTextShadow: null,
  titleTextBox: false,
  hymnNumberShow: true,
  hymnNumberSize: 200,
  hymnalNameShow: true,
  hymnalNameSize: 28,
  hymnalNameColor: null,
  lyricFontSize: null,
  lyricFontWeight: null,
  lyricTextColor: null,
  lyricUpperCase: false,
  lyricTextShadow: null,
  repeatedTextColor: null,
  lyricTransitionEnabled: false,
  lyricTransition: 'fade',
  lyricTransitionSpeed: 'normal',
  voiceAbove: false,
  voiceScalePercent: 55,
  voiceTextColor: null,
  voiceWeight: 700,
  textTransitionEnabled: false,
  textTransition: 'fade',
  textTransitionSpeed: 'normal',
  backgroundImage: null
}

/**
 * Alinhamento do Palco → flexbox.
 * Em coluna (padrão das telas de palco) o eixo principal é o vertical:
 * Esquerda/Direita = align-items, Em cima/Em baixo = justify-content.
 */
export function stageFlexAlign(
  settings: Pick<StageSettings, 'textAlign' | 'textVerticalAlign'>,
  direction: 'row' | 'column' = 'column'
): { alignItems: string; justifyContent: string } {
  const horizontal =
    settings.textAlign === 'left'
      ? 'flex-start'
      : settings.textAlign === 'right'
        ? 'flex-end'
        : 'center'
  const vertical =
    settings.textVerticalAlign === 'top'
      ? 'flex-start'
      : settings.textVerticalAlign === 'bottom'
        ? 'flex-end'
        : 'center'
  if (direction === 'row') {
    return { alignItems: vertical, justifyContent: horizontal }
  }
  return { alignItems: horizontal, justifyContent: vertical }
}

/**
 * Presets de fundo — mesmos do APK. Clicar SETA a cor explicitamente
 * (entra no storage); nenhum é default (05/10 Rafael).
 */
export const STAGE_BG_PRESETS = [
  { color: '#0A0E1A', label: 'Azul-noite' },
  { color: '#000000', label: 'Preto' },
  { color: '#1B2A1F', label: 'Verde-pastoral' },
  { color: '#2A1B1B', label: 'Vinho' }
] as const

/**
 * Backgrounds oficiais — mesmos assets do casting DLNA do APK
 * (src/assets/backgrounds), servidos em /backgrounds no web.
 * A lista é DINÂMICA: qualquer bg-*.png novo em public/backgrounds
 * entra automaticamente na galeria (sem hardcode).
 * backgroundImage = null → cor; `official:bg-01` → asset oficial.
 */
const officialBgModules = import.meta.glob('../../../assets/backgrounds/bg-*.webp', {
  eager: true,
  query: '?url',
  import: 'default'
}) as Record<string, string>

/** IDs dos bgs oficiais (ex.: 'bg-01'), ordenados. Piano (bg-11) vai primeiro na galeria. */
const GALLERY_LEAD_BACKGROUND = 'bg-11'

export const STAGE_OFFICIAL_BACKGROUNDS: readonly string[] = Object.keys(officialBgModules)
  .map((path) => path.match(/(bg-[\w-]+)\.webp$/)?.[1])
  .filter((id): id is string => Boolean(id))
  .sort((a, b) => {
    if (a === GALLERY_LEAD_BACKGROUND) return -1
    if (b === GALLERY_LEAD_BACKGROUND) return 1
    return a.localeCompare(b, undefined, { numeric: true })
  })

/** Prefixo que marca um bg oficial (vs dataURL do usuário). */
export const OFFICIAL_BG_PREFIX = 'official:'

/** URL pública de um bg oficial (hash de build via import.meta.glob). */
export function officialBgUrl(id: string): string {
  return officialBgModules[`../../../assets/backgrounds/${id}.webp`] ?? `/backgrounds/${id}.webp`
}

/** Resolve o backgroundImage salvo para URL usável em <img>/CSS. */
export function resolveBackgroundImage(backgroundImage: string | null): string | null {
  if (!backgroundImage) return null
  if (backgroundImage.startsWith(OFFICIAL_BG_PREFIX)) {
    return officialBgUrl(backgroundImage.slice(OFFICIAL_BG_PREFIX.length))
  }
  return backgroundImage
}

/**
 * Cor de fundo pronta pra CSS (style binding). null (não setado) →
 * 'transparent': a camada de IMAGEM (capa/bg da música) aparece por cima
 * do preto do palco; onde não há imagem, preto puro (05/10 Rafael).
 */
export function stageBgCss(backgroundColor: string | null): string {
  return backgroundColor ?? 'transparent'
}

/** Presets de cor do texto — mesmos do APK. */
export const STAGE_FG_PRESETS = [
  { color: '#FFFFFF', label: 'Branco' },
  { color: '#FFE9A8', label: 'Amarelo suave' },
  { color: '#B8E0FF', label: 'Azul claro' }
] as const

/** Cores da referência da Bíblia (rodapé) — mesmas do APK. */
export const STAGE_REF_PRESETS = [
  { color: '#FCCE02', label: 'Dourado' },
  { color: '#FFFFFF', label: 'Branco' },
  { color: '#00C1E6', label: 'Ciano' },
  { color: '#FFE9A8', label: 'Amarelo suave' }
] as const

const WEIGHTS: StageFontWeight[] = [400, 600, 800]
const BIBLE_WEIGHTS: StageSettings['bibleFontWeight'][] = [400, 500, 700]
const VOICE_WEIGHTS: StageSettings['voiceWeight'][] = [400, 600, 700]

/** Opções do segmento de peso do label de voz (Normal/Média/Forte). */
export const VOICE_WEIGHT_OPTIONS: StageSettings['voiceWeight'][] = [400, 600, 700]

/** Opções de capitalização do versículo (bíblia) — paridade web. */
export const BIBLE_TEXT_TRANSFORM_OPTIONS: StageSettings['bibleTextTransform'][] = [
  'none',
  'uppercase',
  'capitalize'
]

export const BIBLE_REF_POSITION_OPTIONS: StageSettings['bibleRefPosition'][] = [
  'below-left',
  'below-center',
  'below-right',
  'corner'
]

/** Catálogo de transições de tela (`none` = troca seca). */
export const STAGE_TRANSITION_OPTIONS = [
  'none',
  'fade',
  'slide',
  'slide-down',
  'slide-left',
  'slide-right',
  'zoom',
  'zoom-out',
  'blur',
  'wipe',
  'iris',
  'curtain',
  'flip',
  'drop',
  'rotate',
  'swing',
  'flip-h',
  'pop',
  'stretch',
  'cinema',
  'wipe-up',
  'wipe-down',
  'diagonal',
  'glow',
  'float',
  'zoom-blur'
] as const

export type StageTransition = (typeof STAGE_TRANSITION_OPTIONS)[number]

export const BIBLE_TRANSITION_OPTIONS: StageSettings['bibleTransition'][] = [
  ...STAGE_TRANSITION_OPTIONS
]

/** Transição dos slides de música que de fato roda: desligada → `none`. */
export function effectiveLyricTransition(
  s: Pick<StageSettings, 'lyricTransitionEnabled' | 'lyricTransition'>
): StageTransition {
  return s.lyricTransitionEnabled ? (s.lyricTransition ?? 'fade') : 'none'
}

/** Transição da anotação da Liturgia que de fato roda: desligada → `none`. */
export function effectiveTextTransition(
  s: Pick<StageSettings, 'textTransitionEnabled' | 'textTransition'>
): StageTransition {
  return s.textTransitionEnabled ? (s.textTransition ?? 'fade') : 'none'
}

/** Transição que de fato roda: desligada → `none`. */
export function effectiveBibleTransition(
  s: Pick<StageSettings, 'bibleTransitionEnabled' | 'bibleTransition'>
): StageTransition {
  return s.bibleTransitionEnabled ? (s.bibleTransition ?? 'fade') : 'none'
}

export const BIBLE_TRANSITION_SPEED_OPTIONS: StageSettings['bibleTransitionSpeed'][] = [
  'fast',
  'normal',
  'slow'
]

const BIBLE_TRANSITION_MS: Record<StageSettings['bibleTransitionSpeed'], number> = {
  fast: 150,
  normal: 250,
  slow: 450
}

/** Duração de cada fase (saída e entrada) da transição do versículo. */
export function bibleTransitionMs(
  speed: StageSettings['bibleTransitionSpeed'] | undefined
): number {
  return BIBLE_TRANSITION_MS[speed ?? 'normal'] ?? BIBLE_TRANSITION_MS.normal
}

function asColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback
}

/** Cor opcional: só aceita hex válido; ausente/inválida → null (13/10). */
function asColorOrNull(value: unknown): string | null {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : null
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * Parse do JSON no formato do APK. Chaves idênticas às do
 * StageSettingsRepository (bg/fg/size/weight/tsOn/tsBlur/tsInt/boxOn/
 * boxBg/boxBorder/tAlign/tVAlign/refColor/refWeight/showVer/bSize/
 * bWeight/bFg). O background (dataURL no web) vai em `bgImg`.
 */
export function parseStageSettings(raw: unknown): StageSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_STAGE_SETTINGS }
  const s = raw as Record<string, unknown>
  const weight = asNumber(s['weight'], 600) as StageFontWeight
  const bibleWeight = asNumber(s['bWeight'], 500) as StageSettings['bibleFontWeight']
  return {
    backgroundColor:
      typeof s['bg'] === 'string' && /^#[0-9a-fA-F]{6}$/.test(s['bg']) ? s['bg'] : null,
    textColor: asColorOrNull(s['fg']),
    fontSize: clamp(asNumber(s['size'], 96), 60, STAGE_FONT_SIZE_MAX),
    fontWeight: WEIGHTS.includes(weight) ? weight : 600,
    margin: clamp(asNumber(s['margin'], 120), 0, 480),
    textShadow: typeof s['tsOn'] === 'boolean' ? s['tsOn'] : true,
    shadowBlur: clamp(asNumber(s['tsBlur'], 2.2), 0.5, 5),
    shadowIntensity: clamp(asNumber(s['tsInt'], 0.8), 0.2, 1),
    textBox: typeof s['boxOn'] === 'boolean' ? s['boxOn'] : DEFAULT_STAGE_SETTINGS.textBox,
    boxOpacity: clamp(asNumber(s['boxBg'], 0.45), 0.1, 0.9),
    boxBorder: typeof s['boxBorder'] === 'boolean' ? s['boxBorder'] : true,
    textAlign: s['tAlign'] === 'left' || s['tAlign'] === 'right' ? s['tAlign'] : 'center',
    textVerticalAlign:
      s['tVAlign'] === 'top' || s['tVAlign'] === 'bottom' ? s['tVAlign'] : 'middle',
    footerRefColor: asColorOrNull(s['refColor']),
    footerRefWeight: clamp(Math.round(asNumber(s['refWeight'], 600)), 100, 900),
    refFontSize: s['rSize'] == null ? null : clamp(asNumber(s['rSize'], 50), 50, 140),
    refTextTransform: BIBLE_TEXT_TRANSFORM_OPTIONS.includes(s['rUpper'] as StageTextTransform)
      ? (s['rUpper'] as StageTextTransform)
      : 'none',
    showBibleVersion: typeof s['showVer'] === 'boolean' ? s['showVer'] : true,
    bibleFontSize: clamp(asNumber(s['bSize'], 84), 50, 140),
    bibleFontWeight: BIBLE_WEIGHTS.includes(bibleWeight) ? bibleWeight : 500,
    bibleTextColor: asColorOrNull(s['bFg']),
    bibleTextTransform: BIBLE_TEXT_TRANSFORM_OPTIONS.includes(
      s['bTransform'] as StageSettings['bibleTextTransform']
    )
      ? (s['bTransform'] as StageSettings['bibleTextTransform'])
      : 'none',
    bibleRefPosition: BIBLE_REF_POSITION_OPTIONS.includes(
      s['refPos'] as StageSettings['bibleRefPosition']
    )
      ? (s['refPos'] as StageSettings['bibleRefPosition'])
      : DEFAULT_STAGE_SETTINGS.bibleRefPosition,
    bibleTransitionEnabled:
      typeof s['bTransOn'] === 'boolean'
        ? s['bTransOn']
        : DEFAULT_STAGE_SETTINGS.bibleTransitionEnabled,
    bibleTransition: BIBLE_TRANSITION_OPTIONS.includes(
      s['bTrans'] as StageSettings['bibleTransition']
    )
      ? (s['bTrans'] as StageSettings['bibleTransition'])
      : DEFAULT_STAGE_SETTINGS.bibleTransition,
    bibleTransitionSpeed: BIBLE_TRANSITION_SPEED_OPTIONS.includes(
      s['bTransSpd'] as StageSettings['bibleTransitionSpeed']
    )
      ? (s['bTransSpd'] as StageSettings['bibleTransitionSpeed'])
      : DEFAULT_STAGE_SETTINGS.bibleTransitionSpeed,
    titleFontSize: s['tSize'] == null ? null : clamp(asNumber(s['tSize'], 96), 60, 160),
    titleFontWeight:
      s['tWeight'] == null
        ? null
        : WEIGHTS.includes(asNumber(s['tWeight'], 600) as StageFontWeight)
          ? (asNumber(s['tWeight'], 600) as StageFontWeight)
          : null,
    titleTextColor: s['tFg'] == null ? null : asColorOrNull(s['tFg']),
    titleUpperCase: typeof s['tUpper'] === 'boolean' ? s['tUpper'] : false,
    titleTextShadow: typeof s['tsOnT'] === 'boolean' ? s['tsOnT'] : null,
    titleTextBox: typeof s['tBox'] === 'boolean' ? s['tBox'] : false,
    hymnNumberShow:
      typeof s['hnOn'] === 'boolean' ? s['hnOn'] : DEFAULT_STAGE_SETTINGS.hymnNumberShow,
    hymnNumberSize: clamp(asNumber(s['hnSize'], DEFAULT_STAGE_SETTINGS.hymnNumberSize), 80, 400),
    hymnalNameShow:
      typeof s['hkOn'] === 'boolean' ? s['hkOn'] : DEFAULT_STAGE_SETTINGS.hymnalNameShow,
    hymnalNameSize: clamp(asNumber(s['hkSize'], DEFAULT_STAGE_SETTINGS.hymnalNameSize), 16, 80),
    hymnalNameColor: s['hkFg'] == null ? null : asColorOrNull(s['hkFg']),
    lyricFontSize: s['lSize'] == null ? null : clamp(asNumber(s['lSize'], 84), 60, 160),
    lyricFontWeight:
      s['lWeight'] == null
        ? null
        : WEIGHTS.includes(asNumber(s['lWeight'], 600) as StageFontWeight)
          ? (asNumber(s['lWeight'], 600) as StageFontWeight)
          : null,
    lyricTextColor: s['lFg'] == null ? null : asColorOrNull(s['lFg']),
    lyricUpperCase: typeof s['lUpper'] === 'boolean' ? s['lUpper'] : false,
    lyricTextShadow: typeof s['tsOnL'] === 'boolean' ? s['tsOnL'] : null,
    repeatedTextColor: s['rFg'] == null ? null : asColorOrNull(s['rFg']),
    lyricTransitionEnabled:
      typeof s['lTransOn'] === 'boolean'
        ? s['lTransOn']
        : DEFAULT_STAGE_SETTINGS.lyricTransitionEnabled,
    lyricTransition: BIBLE_TRANSITION_OPTIONS.includes(s['lTrans'] as StageTransition)
      ? (s['lTrans'] as StageTransition)
      : DEFAULT_STAGE_SETTINGS.lyricTransition,
    lyricTransitionSpeed: BIBLE_TRANSITION_SPEED_OPTIONS.includes(
      s['lTransSpd'] as StageSettings['lyricTransitionSpeed']
    )
      ? (s['lTransSpd'] as StageSettings['lyricTransitionSpeed'])
      : DEFAULT_STAGE_SETTINGS.lyricTransitionSpeed,
    voiceAbove: s['vAbove'] === true,
    voiceScalePercent: clamp(
      asNumber(s['vSize'], DEFAULT_STAGE_SETTINGS.voiceScalePercent),
      30,
      100
    ),
    voiceTextColor: asColorOrNull(s['vFg']),
    voiceWeight: VOICE_WEIGHTS.includes(asNumber(s['vWeight'], 700) as StageSettings['voiceWeight'])
      ? (asNumber(s['vWeight'], 700) as StageSettings['voiceWeight'])
      : 700,
    textTransitionEnabled:
      typeof s['xTransOn'] === 'boolean'
        ? s['xTransOn']
        : DEFAULT_STAGE_SETTINGS.textTransitionEnabled,
    textTransition: BIBLE_TRANSITION_OPTIONS.includes(s['xTrans'] as StageTransition)
      ? (s['xTrans'] as StageTransition)
      : DEFAULT_STAGE_SETTINGS.textTransition,
    textTransitionSpeed: BIBLE_TRANSITION_SPEED_OPTIONS.includes(
      s['xTransSpd'] as StageSettings['textTransitionSpeed']
    )
      ? (s['xTransSpd'] as StageSettings['textTransitionSpeed'])
      : DEFAULT_STAGE_SETTINGS.textTransitionSpeed,
    backgroundImage:
      typeof s['bgImg'] === 'string' &&
      (s['bgImg'].startsWith('data:') || s['bgImg'].startsWith(OFFICIAL_BG_PREFIX))
        ? s['bgImg']
        : null,
    ...(s['clock'] && typeof s['clock'] === 'object'
      ? {
          clock: {
            style:
              (s['clock'] as Record<string, unknown>)['style'] === 'analog'
                ? ('analog' as const)
                : ('digital' as const),
            showSeconds: (s['clock'] as Record<string, unknown>)['showSeconds'] === true,
            format24h: (s['clock'] as Record<string, unknown>)['format24h'] !== false
          } satisfies StageSettings['clock']
        }
      : {}),
    ...(s['timer'] && typeof s['timer'] === 'object'
      ? {
          timer: {
            timeFormat: TIMER_TIME_FORMAT_OPTIONS.includes(
              (s['timer'] as Record<string, unknown>)['timeFormat'] as NonNullable<
                StageSettings['timer']
              >['timeFormat']
            )
              ? ((s['timer'] as Record<string, unknown>)['timeFormat'] as NonNullable<
                  StageSettings['timer']
                >['timeFormat'])
              : DEFAULT_TIMER_MODULE_SETTINGS.timeFormat
          } satisfies StageSettings['timer']
        }
      : {}),
    ...(s['countdown'] && typeof s['countdown'] === 'object'
      ? {
          countdown: {
            timeFormat: COUNTDOWN_TIME_FORMAT_OPTIONS.includes(
              (s['countdown'] as Record<string, unknown>)['timeFormat'] as NonNullable<
                StageSettings['countdown']
              >['timeFormat']
            )
              ? ((s['countdown'] as Record<string, unknown>)['timeFormat'] as NonNullable<
                  StageSettings['countdown']
                >['timeFormat'])
              : DEFAULT_COUNTDOWN_MODULE_SETTINGS.timeFormat
          } satisfies StageSettings['countdown']
        }
      : {}),
    ...(parseReturnScreen(s['ret']) ? { returnScreen: parseReturnScreen(s['ret']) } : {}),
    ...(s['random'] && typeof s['random'] === 'object'
      ? {
          random: {
            fontSizePc: clamp(
              asNumber((s['random'] as Record<string, unknown>)['fontSizePc'], 8),
              4,
              50
            ),
            textTransform: RANDOM_TEXT_TRANSFORM_OPTIONS.includes(
              (s['random'] as Record<string, unknown>)['textTransform'] as NonNullable<
                StageSettings['random']
              >['textTransform']
            )
              ? ((s['random'] as Record<string, unknown>)['textTransform'] as NonNullable<
                  StageSettings['random']
                >['textTransform'])
              : 'none',
            animationSpeed: RANDOM_ANIMATION_SPEED_OPTIONS.includes(
              (s['random'] as Record<string, unknown>)['animationSpeed'] as NonNullable<
                StageSettings['random']
              >['animationSpeed']
            )
              ? ((s['random'] as Record<string, unknown>)['animationSpeed'] as NonNullable<
                  StageSettings['random']
                >['animationSpeed'])
              : 'normal'
          } satisfies StageSettings['random']
        }
      : {}),
    ...(s['hymns'] && typeof s['hymns'] === 'object'
      ? {
          hymns: {
            overrideBg: (s['hymns'] as Record<string, unknown>)['overrideBg'] === true
          } satisfies StageSettings['hymns']
        }
      : {})
  }
}

/** Serializa no formato do APK (simétrico ao parse). */
export function serializeStageSettings(s: StageSettings): Record<string, unknown> {
  return {
    // null = não setado: chave AUSENTE no storage (05/10 Rafael — cor só
    // existe se o usuário escolher; parse trata ausente como null).
    ...(s.backgroundColor ? { bg: s.backgroundColor } : {}),
    // Cores de texto null-first: chave AUSENTE = não setado (13/10 Rafael —
    // cor só existe se o usuário escolher; parse trata ausente como null).
    ...(s.textColor ? { fg: s.textColor } : {}),
    size: s.fontSize,
    weight: s.fontWeight,
    margin: s.margin,
    tsOn: s.textShadow,
    tsBlur: s.shadowBlur,
    tsInt: s.shadowIntensity,
    boxOn: s.textBox,
    boxBg: s.boxOpacity,
    boxBorder: s.boxBorder,
    tAlign: s.textAlign,
    tVAlign: s.textVerticalAlign,
    ...(s.footerRefColor ? { refColor: s.footerRefColor } : {}),
    refWeight: s.footerRefWeight,
    ...(s.refFontSize != null ? { rSize: s.refFontSize } : {}),
    rUpper: s.refTextTransform,
    showVer: s.showBibleVersion,
    bSize: s.bibleFontSize,
    bWeight: s.bibleFontWeight,
    ...(s.bibleTextColor ? { bFg: s.bibleTextColor } : {}),
    bTransform: s.bibleTextTransform,
    refPos: s.bibleRefPosition,
    bTransOn: s.bibleTransitionEnabled,
    bTrans: s.bibleTransition,
    bTransSpd: s.bibleTransitionSpeed,
    ...(s.titleFontSize != null ? { tSize: s.titleFontSize } : {}),
    ...(s.titleFontWeight != null ? { tWeight: s.titleFontWeight } : {}),
    ...(s.titleTextColor != null ? { tFg: s.titleTextColor } : {}),
    ...(s.titleUpperCase ? { tUpper: true } : {}),
    ...(s.titleTextShadow != null ? { tsOnT: s.titleTextShadow } : {}),
    ...(s.titleTextBox ? { tBox: true } : {}),
    hnOn: s.hymnNumberShow,
    hnSize: s.hymnNumberSize,
    hkOn: s.hymnalNameShow,
    hkSize: s.hymnalNameSize,
    ...(s.hymnalNameColor ? { hkFg: s.hymnalNameColor } : {}),
    ...(s.lyricFontSize != null ? { lSize: s.lyricFontSize } : {}),
    ...(s.lyricFontWeight != null ? { lWeight: s.lyricFontWeight } : {}),
    ...(s.lyricTextColor != null ? { lFg: s.lyricTextColor } : {}),
    ...(s.lyricUpperCase ? { lUpper: true } : {}),
    ...(s.lyricTextShadow != null ? { tsOnL: s.lyricTextShadow } : {}),
    ...(s.repeatedTextColor != null ? { rFg: s.repeatedTextColor } : {}),
    lTransOn: s.lyricTransitionEnabled,
    lTrans: s.lyricTransition,
    lTransSpd: s.lyricTransitionSpeed,
    ...(s.voiceAbove ? { vAbove: true } : {}),
    vSize: s.voiceScalePercent,
    ...(s.voiceTextColor ? { vFg: s.voiceTextColor } : {}),
    vWeight: s.voiceWeight,
    xTransOn: s.textTransitionEnabled,
    xTrans: s.textTransition,
    xTransSpd: s.textTransitionSpeed,
    bgImg: s.backgroundImage,
    ...(s.clock ? { clock: s.clock } : {}),
    ...(s.timer ? { timer: s.timer } : {}),
    ...(s.countdown ? { countdown: s.countdown } : {}),
    ...(s.random ? { random: s.random } : {}),
    ...(s.returnScreen ? { ret: s.returnScreen } : {}),
    ...(s.hymns ? { hymns: s.hymns } : {})
  }
}

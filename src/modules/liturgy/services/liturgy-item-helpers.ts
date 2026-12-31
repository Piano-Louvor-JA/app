import {
  EXECUTABLE_ITEM_TYPES,
  getTypeDotColor,
  INTERNAL_FILE_TYPES,
  LITURGY_ITEM_TYPE_META,
  LITURGY_ITEM_TYPES,
  LITURGY_TIMER_TOOLS,
  MOMENT_DURATION_MAX_MS,
  MOMENT_DURATION_MIN_MS,
  TYPES_WITHOUT_DURATION,
  type LiturgyItem,
  type LiturgyItemDraft,
  type LiturgyItemType,
  type LiturgyTimerTool,
  type LiturgyMusicOption,
  type LiturgyBibleBookOption,
} from '../types/liturgy'
import { normalizeLiturgyTimeHHmm, pad2 } from './liturgy-format'
import { normalizeTitleColor, notesHtmlToPlainText, sanitizeNotesHtml } from './rich-notes'

export function createLiturgyItemId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

/** Categoria preferida ao adicionar item (seleção atual ou última sessão). */
export function resolvePreferredCategoryId(
  items: LiturgyItem[],
  selected: LiturgyItem | null | undefined,
): string | null {
  if (selected?.type === 'category') return selected.id
  if (selected?.categoryId) return selected.categoryId

  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index]
    if (item?.type === 'category') return item.id
  }
  return null
}

/**
 * Índice de inserção: imediatamente após o último filho da categoria
 * (necessário para a timeline aninhar por sequência contígua).
 */
export function findCategoryInsertIndex(
  items: LiturgyItem[],
  categoryId: string,
): number {
  const categoryIndex = items.findIndex(
    (item) => item.type === 'category' && item.id === categoryId,
  )
  if (categoryIndex < 0) return items.length

  let insertAt = categoryIndex + 1
  while (insertAt < items.length) {
    const child = items[insertAt]
    if (!child || child.type === 'category') break
    if (child.categoryId !== categoryId) break
    insertAt += 1
  }
  return insertAt
}

/** Fim exclusivo do bloco categoria + filhos contíguos. */
export function getCategoryBlockEnd(
  items: LiturgyItem[],
  categoryIndex: number,
): number {
  const category = items[categoryIndex]
  if (!category || category.type !== 'category') return categoryIndex + 1
  return findCategoryInsertIndex(items, category.id)
}

/**
 * Resolve o índice da categoria-alvo ao soltar sobre um filho
 * (ou o próprio índice se já for categoria / item solto).
 */
function resolveDropCategoryIndex(
  items: LiturgyItem[],
  toIndex: number,
): number {
  const target = items[toIndex]
  if (target.type === 'category') return toIndex
  if (!target.categoryId) return toIndex
  const parentIndex = items.findIndex(
    (item) => item.type === 'category' && item.id === target.categoryId,
  )
  return parentIndex >= 0 ? parentIndex : toIndex
}

/**
 * Reordena itens. Categorias movem com todos os subitens contíguos.
 */
export function reorderLiturgyItems(
  items: LiturgyItem[],
  fromIndex: number,
  toIndex: number,
): LiturgyItem[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length
  ) {
    return items
  }

  const moved = items[fromIndex]
  if (!moved) return items

  if (moved.type !== 'category') {
    const next = [...items]
    const [item] = next.splice(fromIndex, 1)
    next.splice(toIndex, 0, item!)
    return next
  }

  const blockEnd = getCategoryBlockEnd(items, fromIndex)
  if (toIndex >= fromIndex && toIndex < blockEnd) return items

  const targetCategoryIndex = resolveDropCategoryIndex(items, toIndex)
  const target = items[targetCategoryIndex]

  let insertAt: number
  if (target?.type === 'category') {
    const targetEnd = getCategoryBlockEnd(items, targetCategoryIndex)
    insertAt =
      fromIndex < targetCategoryIndex ? targetEnd : targetCategoryIndex
  } else {
    insertAt = fromIndex < toIndex ? toIndex + 1 : toIndex
  }

  const block = items.slice(fromIndex, blockEnd)
  const next = [...items.slice(0, fromIndex), ...items.slice(blockEnd)]
  let dest = insertAt
  if (insertAt > fromIndex) {
    dest = insertAt - (blockEnd - fromIndex)
  }
  dest = Math.max(0, Math.min(dest, next.length))
  next.splice(dest, 0, ...block)
  return next
}

/** Copia itens com novos IDs, remapeando categoryId e limpando done. */
export function cloneLiturgyItems(items: LiturgyItem[]): LiturgyItem[] {
  const idMap = new Map<string, string>()
  for (const item of items) {
    idMap.set(item.id, createLiturgyItemId())
  }

  return items.map((item) => {
    const nextCategoryId =
      item.categoryId != null ? (idMap.get(item.categoryId) ?? null) : null
    return {
      ...item,
      id: idMap.get(item.id)!,
      categoryId: nextCategoryId,
      done: false,
    }
  })
}

/**
 * Clona um subitem mantendo o mesmo categoryId (e demais campos),
 * com novo id e done=false. Não serve para categorias.
 */
export function duplicateLiturgyItem(item: LiturgyItem): LiturgyItem | null {
  if (!item || item.type === 'category') return null
  return {
    ...item,
    id: createLiturgyItemId(),
    done: false,
    filePaths: item.filePaths ? [...item.filePaths] : item.filePaths,
  }
}

export function isExecutableItem(item: Pick<LiturgyItem, 'type'>): boolean {
  return EXECUTABLE_ITEM_TYPES.includes(item.type)
}

/** Tipos de mídia que, ao tocar, marcam a linha da liturgia como concluída. */
const MEDIA_PLAY_DONE_TYPES: readonly LiturgyItemType[] = [
  'music',
  'playlist',
  'audio',
  'video',
  'online_video',
  'images',
  'pdf',
  'presentation',
  'background_music',
  'timers',
  'sabbath_school',
  'announcement',
]

export function isLiturgyMediaPlayType(type: LiturgyItemType): boolean {
  return MEDIA_PLAY_DONE_TYPES.includes(type)
}

export function getItemTypeIcon(type: LiturgyItemType): string {
  return LITURGY_ITEM_TYPE_META.find((entry) => entry.value === type)?.icon ?? 'ti-help'
}

export function getItemTypeTone(type: LiturgyItemType): string {
  return LITURGY_ITEM_TYPE_META.find((entry) => entry.value === type)?.tone ?? 'grey'
}

/** Normaliza aliases antigos para o vocabulário Stitch atual. */
export function normalizeItemType(raw: unknown): LiturgyItemType | null {
  if (raw === 'media' || raw === 'files') return 'other_files'
  if (raw === 'link') return 'site'
  if (typeof raw === 'string' && (LITURGY_ITEM_TYPES as readonly string[]).includes(raw)) {
    return raw as LiturgyItemType
  }
  return null
}

export function normalizeTimerTool(raw: unknown): LiturgyTimerTool | null {
  return LITURGY_TIMER_TOOLS.find((tool) => tool === raw) ?? null
}

export function getSectionItemNumber(
  items: LiturgyItem[],
  index: number,
): number | null {
  if (!items[index] || items[index].type === 'category') return null

  let count = 0
  for (let i = 0; i <= index; i += 1) {
    const item = items[i]
    if (item.type === 'category') {
      count = 0
    } else {
      count += 1
    }
  }
  return count
}

export function clampMomentDurationMs(value: number): number {
  if (value <= 0) return 0
  const stepped = Math.round(value / 1000) * 1000
  return Math.min(
    MOMENT_DURATION_MAX_MS,
    Math.max(MOMENT_DURATION_MIN_MS, stepped),
  )
}

export function formatMomentDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(totalSec / 60)
  const seconds = totalSec % 60
  return `${pad2(minutes)}:${pad2(seconds)}`
}

/** Aceita http(s) com host válido (ex.: youtube.com, vimeo.com). */
export function isValidLiturgyUrl(raw: string): boolean {
  const value = raw.trim()
  if (!value) return false

  try {
    const withProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`
    const parsed = new URL(withProtocol)
    const host = parsed.hostname.toLowerCase()
    if (!host || host.startsWith('.') || host.endsWith('.')) return false
    if (host === 'localhost') return true
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true
    return host.includes('.') && /[a-z0-9-]/i.test(host)
  } catch {
    return false
  }
}

export function isLiturgyItemDraftValid(draft: LiturgyItemDraft): boolean {
  if (draft.type == null) return false
  if (draft.name.trim().length === 0) return false
  if (draft.type === 'category') {
    // SPEC t_50c9ac95 (A2): startTime obrigatório; endTime OPCIONAL —
    // vazio é válido, mas se preenchido precisa ser um horário válido.
    if (!normalizeLiturgyTimeHHmm(draft.startTime)) return false
    if (draft.endTime && !normalizeLiturgyTimeHHmm(draft.endTime)) return false
  }
  if (draft.type === 'music' && draft.musicId == null) return false
  if (draft.type === 'playlist' && !draft.playlistId?.trim()) return false
  if (draft.type === 'background_music' && !draft.fundoKey) return false
  if (draft.type === 'announcement' && !draft.announcementId) return false
  if (draft.type === 'timers') {
    if (!draft.timerTool) return false
    if (draft.timerTool === 'countdown' && draft.durationMs <= 0) return false
  }
  // Categoria é OPCIONAL (paridade web ff8b481): item pode viver na raiz da
  // timeline sem pai — quem porta a liturgia do classic não tem categoria
  // obrigatória e sem isso não conseguia editar/salvar.
  if (draft.type === 'images') {
    const paths =
      draft.filePaths.length > 0
        ? draft.filePaths
        : draft.filePath.trim()
          ? [draft.filePath]
          : []
    if (paths.length === 0) return false
  }
  if (
    (draft.type === 'video' ||
      draft.type === 'pdf' ||
      draft.type === 'presentation') &&
    !draft.filePath.trim()
  ) {
    return false
  }
  if (
    (draft.type === 'site' || draft.type === 'online_video') &&
    !isValidLiturgyUrl(draft.url)
  ) {
    return false
  }
  return true
}

export function buildLiturgyItemFromDraft(
  draft: LiturgyItemDraft,
  context: {
    musicList: LiturgyMusicOption[]
    bibleBooks: LiturgyBibleBookOption[]
    existingId?: string
    done?: boolean
  },
): LiturgyItem {
  if (draft.type == null) {
    throw new Error('Liturgy item draft requires a type')
  }

  const type = draft.type
  const details = draft.subtitle.trim()
  const item: LiturgyItem = {
    id: context.existingId ?? createLiturgyItemId(),
    type,
    name: draft.name.trim(),
    subtitle: details,
    done: context.done ?? false,
    durationMs:
      TYPES_WITHOUT_DURATION.includes(type)
        ? 0
        : type === 'music'
          ? draft.durationMs > 0
            ? clampMomentDurationMs(draft.durationMs)
            : 0
          : clampMomentDurationMs(draft.durationMs),
    accentColor: getTypeDotColor(type),
    categoryId: type === 'category' ? null : draft.categoryId,
    scheduledRotationId: type === 'scheduled' ? draft.scheduledRotationId : null,
    playlistId: type === 'playlist' ? draft.playlistId : null,
    startTime:
      type === 'category' ? normalizeLiturgyTimeHHmm(draft.startTime) : null,
    endTime:
      type === 'category' ? normalizeLiturgyTimeHHmm(draft.endTime) : null,
  }

  if (type === 'playlist') {
    item.playlistId = draft.playlistId?.trim() || null
    // Nome e subtítulo já vêm do diálogo (nome da playlist + "N músicas").
  }

  if (type === 'music') {
    item.musicId = draft.musicId
    item.musicMode = draft.musicMode
    const complementary = draft.name.trim()
    const music = context.musicList.find((entry) => entry.id === draft.musicId)
    if (music) {
      item.name = music.displayLabel
      // Título igual ao nome da música não é título próprio (evita repetir o nome).
      item.complementaryTitle =
        complementary && complementary !== music.displayLabel ? complementary : undefined
      item.subtitle = music.albumNames
      item.notes = details || undefined
    } else {
      item.name = complementary || 'Música'
      item.complementaryTitle = undefined
      item.subtitle = ''
      item.notes = details || undefined
    }
  }

  if (type === 'background_music') {
    item.fundoKey = draft.fundoKey ?? null
    item.fundoTitle = draft.fundoTitle ?? ''
  }

  if (type === 'announcement') item.announcementId = draft.announcementId ?? null

  if (type === 'timers') {
    item.timerTool = draft.timerTool ?? null
    // Só a contagem regressiva tem tempo definido.
    if (item.timerTool !== 'countdown') item.durationMs = 0
  }

  if (type === 'verse') {
    item.verseBookId = draft.verseBookId
    item.verseChapter = draft.verseChapter
    item.verseNumbers = draft.verseNumbers.trim()
    const book = context.bibleBooks.find((entry) => entry.id === draft.verseBookId)
    if (book && !details) {
      const verses = item.verseNumbers ? `:${item.verseNumbers}` : ''
      item.subtitle = `${book.name} ${draft.verseChapter}${verses}`
    }
  }

  if (INTERNAL_FILE_TYPES.includes(type)) {
    const paths =
      type === 'images'
        ? (draft.filePaths.length > 0
            ? draft.filePaths
            : draft.filePath.trim()
              ? [draft.filePath.trim()]
              : []
          ).map((entry) => entry.trim()).filter(Boolean)
        : draft.filePath.trim()
          ? [draft.filePath.trim()]
          : []

    item.filePath = paths[0] ?? ''
    if (type === 'presentation') {
      // Mesma semântica do player: só persiste engine se for escolha
      // EXPLÍCITA do usuário no modal. 'auto' no select = sem override —
      // o global das Configurações vale na execução.
      if (
        draft.presentationEngine &&
        draft.presentationEngine !== 'auto'
      ) {
        item.presentationEngine = draft.presentationEngine
      } else {
        delete item.presentationEngine
      }
    }
    if (type === 'video' || type === 'audio') {
      // 'default' = herda o global das Configurações; não persiste no item.
      if (draft.playerId && draft.playerId !== 'default') {
        item.playerId = draft.playerId
      } else {
        delete item.playerId
      }
    }
    // Itens de arquivo sem anotação ficam sem subtítulo: o nome do arquivo
    // (ou "N imagens") poluía a linha da liturgia (feedback 25/11).
    if (type === 'images' && paths.length > 0) {
      item.filePaths = paths
    }
  }

  if (type === 'site' || type === 'online_video') {
    // Site e YouTube/vídeo online sem anotação ficam sem subtítulo (a URL poluía a linha).
    item.url = draft.url.trim()
  }

  if (type === 'annotation') {
    const html = sanitizeNotesHtml(draft.notesHtml)
    if (html) {
      item.notesHtml = html
      item.subtitle = notesHtmlToPlainText(html)
    }
    const titleColor = normalizeTitleColor(draft.titleColor)
    if (titleColor) item.titleColor = titleColor
  }

  return item
}

/**
 * Sem anotação, o item guarda no subtítulo o nome do arquivo, a contagem de
 * imagens ou o link (só para a linha da liturgia). Isso não é anotação do
 * operador: ao editar, "Anotações e Detalhes" vem vazio.
 */
export function notesFromSubtitle(item: LiturgyItem): string {
  const subtitle = item.subtitle ?? ''
  const value = subtitle.trim()
  if (!value) return subtitle
  const baseName = (path: string | null | undefined) => (path ? path.split(/[\\/]/).pop() ?? '' : '')
  const paths = item.filePaths ?? []
  const auto = new Set<string>([
    baseName(item.filePath),
    ...(paths.length === 1 ? [baseName(paths[0])] : []),
    ...(paths.length > 1 ? [`${paths.length} imagens`] : []),
    (item.url ?? '').trim(),
  ])
  auto.delete('')
  return auto.has(value) ? '' : subtitle
}

export function draftFromLiturgyItem(item: LiturgyItem): LiturgyItemDraft {
  return {
    type: item.type,
    name:
      item.type === 'music'
        ? // Cascata: título complementar → nome do item (import .slja grava
          // o título da música em item.name) → vazio. Sem isso, itens
          // importados abriam o editor com o campo obrigatório vazio
          // (feedback Ezequias/Rafael 02/10).
          ((item.complementaryTitle ?? '').trim() ||
            item.name.trim())
        : item.name,
    subtitle:
      item.type === 'music' ? (item.notes ?? '').trim() : notesFromSubtitle(item),
    durationMs:
      TYPES_WITHOUT_DURATION.includes(item.type)
        ? 0
        : item.type === 'music'
          ? item.durationMs > 0
            ? clampMomentDurationMs(item.durationMs)
            : 0
          : clampMomentDurationMs(item.durationMs),
    accentColor: getTypeDotColor(item.type),
    categoryId: item.type === 'category' ? null : (item.categoryId ?? null),
    scheduledRotationId:
      item.type === 'scheduled' ? (item.scheduledRotationId ?? null) : null,
    playlistId: item.type === 'playlist' ? (item.playlistId ?? null) : null,
    fundoKey: item.type === 'background_music' ? (item.fundoKey ?? null) : null,
    fundoTitle: item.type === 'background_music' ? (item.fundoTitle ?? '') : '',
    timerTool: item.type === 'timers' ? (item.timerTool ?? null) : null,
    announcementId: item.type === 'announcement' ? (item.announcementId ?? null) : null,
    startTime:
      item.type === 'category'
        ? (normalizeLiturgyTimeHHmm(item.startTime) ?? '')
        : '',
    endTime:
      item.type === 'category'
        ? (normalizeLiturgyTimeHHmm(item.endTime) ?? '')
        : '',
    musicId: item.musicId ?? null,
    musicMode: item.musicMode ?? 'audio',
    verseBookId: item.verseBookId ?? null,
    verseChapter: item.verseChapter ?? null,
    verseNumbers: item.verseNumbers ?? '',
    filePath: item.filePath ?? '',
    filePaths:
      item.filePaths && item.filePaths.length > 0
        ? [...item.filePaths]
        : item.filePath
          ? [item.filePath]
          : [],
    playerId: item.playerId ?? 'default',
    url: item.url ?? '',
    presentationEngine: item.presentationEngine ?? 'auto',
    notesHtml: item.type === 'annotation' ? (item.notesHtml ?? '') : '',
    titleColor: item.type === 'annotation' ? normalizeTitleColor(item.titleColor) : '',
  }
}

/** Alinha nome/álbum da música ao catálogo e separa anotações do subtítulo. */
export function reconcileMusicItemTitles(
  items: LiturgyItem[],
  musicList: LiturgyMusicOption[],
): LiturgyItem[] {
  if (musicList.length === 0) return items

  let changed = false
  const next = items.map((item) => {
    if (item.type !== 'music' || item.musicId == null) return item
    const music = musicList.find((entry) => entry.id === item.musicId)
    if (!music) return item

    let nextItem = item
    const complementary = item.complementaryTitle?.trim()

    if (!complementary && item.name !== music.displayLabel) {
      changed = true
      nextItem = {
        ...nextItem,
        complementaryTitle: item.name,
        name: music.displayLabel,
      }
    } else if (item.name !== music.displayLabel) {
      changed = true
      nextItem = { ...nextItem, name: music.displayLabel }
    }

    const existingNotes = nextItem.notes?.trim()
    const subtitle = nextItem.subtitle.trim()
    if (subtitle !== music.albumNames) {
      changed = true
      nextItem = {
        ...nextItem,
        subtitle: music.albumNames,
        notes: existingNotes || subtitle || undefined,
      }
    } else if (nextItem.notes && !existingNotes) {
      changed = true
      nextItem = { ...nextItem, notes: undefined }
    }

    return nextItem
  })

  return changed ? next : items
}

export function clearDoneFlags(items: LiturgyItem[]): LiturgyItem[] {
  return items.map((item) => ({ ...item, done: false }))
}

/* ---------- Estimativa transparente (SPEC t_50c9ac95 B) ---------- */

/**
 * Duração estimada de uma categoria sem endTime (SPEC t_50c9ac95 B1/B3):
 * soma dos durationMs dos filhos. Sem nenhum filho com duração → null
 * (nunca inventa número).
 */
export function estimateCategoryDurationMs(
  _category: LiturgyItem,
  children: LiturgyItem[],
): number | null {
  const total = children.reduce<number>(
    (acc, c) => acc + (typeof c.durationMs === 'number' && c.durationMs > 0 ? c.durationMs : 0),
    0,
  )
  return total > 0 ? total : null
}

/** Minutos inteiros cobertos por ms (arredonda pra cima: melhor superestimar). */
function msToMinutesCeil(ms: number): number {
  return Math.ceil(ms / 60_000)
}

/** Soma HH:MM + minutos com wrap de 24h. */
function addMinutesToHHmm(hhmm: string, minutes: number): string {
  const [h, m] = hhmm.split(':').map((p) => Number(p))
  if (!Number.isFinite(h) || !Number.isFinite(m)) return ''
  const total = ((h * 60 + m + minutes) % (24 * 60) + 24 * 60) % (24 * 60)
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`
}

/**
 * Fim da categoria: end real vence (B5); sem end → estimado pelo start +
 * duração dos filhos; sem dados → null (sem invenção).
 */
export function resolveCategoryEndTime(
  category: LiturgyItem,
  children: LiturgyItem[],
): string | null {
  const real = normalizeLiturgyTimeHHmm(category.endTime ?? null)
  if (real) return real
  const start = normalizeLiturgyTimeHHmm(category.startTime ?? null)
  if (!start) return null
  const ms = estimateCategoryDurationMs(category, children)
  if (ms == null) return null
  return addMinutesToHHmm(start, msToMinutesCeil(ms))
}

/**
 * Rótulo de duração da categoria (B2): "estimado" explícito quando derivado,
 * exato quando vem de end real. Retorna '' quando não dá pra calcular.
 */
export function formatEstimatedDuration(
  durationMs: number,
  estimated: boolean,
): string {
  const minutes = Math.round(durationMs / 60_000)
  const label = minutes >= 60
    ? `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}min` : ''}`
    : `${minutes}min`
  return estimated ? `~${label} (estimado)` : label
}

/* ---------- Integração UI (SPEC t_50c9ac95 B2/B4 na tela) ---------- */

/**
 * Rótulo de duração da categoria na timeline (B2): end real → exato
 * (HH:MM - HH:MM); sem end + filhos com duração → "~HH:MM (estimado)";
 * sem dados → só o start (B3). Retorno pronto pro categoryTimeRange.
 */
export function categoryTimeRangeWithEstimate(
  category: Pick<LiturgyItem, 'startTime' | 'endTime'>,
  children: LiturgyItem[],
): string {
  const start = normalizeLiturgyTimeHHmm(category.startTime ?? null)
  const end = normalizeLiturgyTimeHHmm(category.endTime ?? null)
  if (start && end) return `${start} - ${end}`
  if (!start) return end ? end : '—'
  const ms = estimateCategoryDurationMs(category as LiturgyItem, children)
  if (ms == null) return start
  return `${start} - ${formatEstimatedDuration(ms, true)}`
}

/**
 * Fim estimado da sessão para o resumo (B4): maior entre end real e
 * estimado das categorias; sem nenhum → null (UI mostra '—').
 */
export function estimatedSessionEnd(
  items: LiturgyItem[],
  childrenByCategory: (id: string) => LiturgyItem[],
): string | null {
  let latest = ''
  for (const cat of items) {
    if (cat.type !== 'category') continue
    const end = resolveCategoryEndTime(cat, childrenByCategory(cat.id))
    if (end && end > latest) latest = end
  }
  return latest || null
}

/* ---------- Fix review (review deleg_3ba5e284): wrap meia-noite ---------- */

/** Converte HH:MM → minutos do dia. */
function hhmmToMinutes(hhmm: string): number | null {
  const norm = normalizeLiturgyTimeHHmm(hhmm)
  if (!norm) return null
  const [h, m] = norm.split(':').map(Number)
  return h * 60 + m
}

/**
 * Chave de comparação de fim de categoria com wrap de meia-noite:
 * fim < início → pertence ao dia seguinte (+24h). Retorna minutos absolutos.
 */
export function categoryEndSortKey(
  category: LiturgyItem,
  children: LiturgyItem[],
): number | null {
  const end = resolveCategoryEndTime(category, children)
  if (!end) return null
  const endMin = hhmmToMinutes(end)
  if (endMin == null) return null
  const startMin = hhmmToMinutes(category.startTime ?? '')
  if (startMin != null && endMin < startMin) return endMin + 24 * 60
  return endMin
}

/** Versão wrap-aware de estimatedSessionEnd (maior fim absoluto). */
export function estimatedSessionEndSafe(
  items: LiturgyItem[],
  childrenByCategory: (id: string) => LiturgyItem[],
): string | null {
  let latest = -1
  let latestHHmm: string | null = null
  for (const cat of items) {
    if (cat.type !== 'category') continue
    const key = categoryEndSortKey(cat, childrenByCategory(cat.id))
    if (key != null && key > latest) {
      latest = key
      latestHHmm = resolveCategoryEndTime(cat, childrenByCategory(cat.id))
    }
  }
  return latestHHmm
}

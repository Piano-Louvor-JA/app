<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'

import { appConfirm } from '@shared/composables/useAppConfirm'
import { resolveMediaUrl } from '@shared/services/workspace-api'
import { getDesktopBridge } from '@shared/services/desktop-bridge'
import { loadLocalFont } from '@shared/services/font-loader'
import {
  DEFAULT_FONT_FAMILY,
  FONT_CATALOG,
  findFont,
  type CatalogFont,
  type FontCategory,
} from '../data/font-catalog'
import { useFontStore } from '../stores/useFontStore'
import { useWallpaperProjectionStore } from '../stores/useWallpaperProjectionStore'
import {
  addGradientStop,
  cloneDefaultWallpaperGradient,
  normalizeWallpaperGradient,
  paintWallpaperGradient,
  removeGradientStop,
  wallpaperGradientToCss,
  type WallpaperGradient,
} from '../services/wallpaper-gradient'
import SettingsToggle from './SettingsToggle.vue'

type LayerKind = 'text' | 'logo' | 'clock'
type EditorLayer = {
  id: string
  kind: LayerKind
  text?: string
  fontFamily: string
  fontId?: string | null
  fontSize: number
  bold?: boolean
  color: string
  logoRelativePath?: string
  x: number
  y: number
  scale: number
  /** Relógio: exibir segundos. */
  showSeconds?: boolean
  /** Relógio: true = 24h, false = 12h. */
  format24h?: boolean
}
type LayerBounds = { left: number; top: number; width: number; height: number }
type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
type DragState =
  | { mode: 'move'; id: string; startX: number; startY: number; origX: number; origY: number }
  | {
      mode: 'resize'
      id: string
      handle: ResizeHandle
      startDist: number
      origScale: number
      origFontSize: number
      centerX: number
      centerY: number
    }

const CANVAS_W = 1920
const CANVAS_H = 1080
const SCALE_MIN = 0.3
const SCALE_MAX = 2.5
const FONT_SIZE_MIN = 18
const FONT_SIZE_MAX = 180
const HANDLE_KEYS: ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

const props = defineProps<{
  open: boolean
  editFileName?: string | null
}>()

const emit = defineEmits<{
  close: []
  saved: [fileName: string]
}>()

const store = useWallpaperProjectionStore()
const fontStore = useFontStore()
const { logoFiles, systemFiles, userFiles, galleryFiles } = storeToRefs(store)

const title = ref('Meu papel de parede')
const bgRelativePath = ref('')
/** Usado quando não há imagem de fundo (`bgRelativePath` vazio). */
const gradient = ref<WallpaperGradient>(cloneDefaultWallpaperGradient())
const layers = ref<EditorLayer[]>([])
const selectedId = ref<string | null>(null)
const isGradientBackground = computed(() => !bgRelativePath.value.trim())
const gradientThumbStyle = computed(() => ({
  background: wallpaperGradientToCss(gradient.value),
}))
const canAddGradientStop = computed(() => gradient.value.stops.length < 3)
const canRemoveGradientStop = computed(() => gradient.value.stops.length > 2)
const saving = ref(false)
const importingBg = ref(false)
const importingLogo = ref(false)
const error = ref('')
const canvasEl = ref<HTMLCanvasElement | null>(null)
const stageEl = ref<HTMLElement | null>(null)
const previewBox = ref<HTMLElement | null>(null)
const boundsById = ref<Record<string, LayerBounds>>({})
const drag = ref<DragState | null>(null)
const fontModalOpen = ref(false)
const fontSearch = ref('')
const fontCategory = ref<FontCategory | ''>('')
const fontPicking = ref(false)
const fontApplyStatus = ref('')
const fontPreviews = ref<Record<string, string>>({})
const hoveredFontId = ref<string | null>(null)
const pendingFontId = ref<string | null>(null)
const FONT_CATEGORIES: FontCategory[] = ['sans', 'serif', 'display', 'handwriting']
const FONT_CATEGORY_LABEL: Record<FontCategory, string> = {
  sans: 'Sem serifa',
  serif: 'Com serifa',
  display: 'Destaque',
  handwriting: 'Manuscrita',
}
let paintGen = 0
let fontPreviewGen = 0
let clockTimer: ReturnType<typeof setInterval> | null = null
const fontPreviewJobs = new Map<string, string>()
const clockNow = ref(Date.now())

const selectedLayer = computed(() => layers.value.find((l) => l.id === selectedId.value) ?? null)
const logoLayers = computed(() => layers.value.filter((l) => l.kind === 'logo'))
const textLayers = computed(() => layers.value.filter((l) => l.kind === 'text'))
const clockLayers = computed(() => layers.value.filter((l) => l.kind === 'clock'))
const selectedLogo = computed(() =>
  selectedLayer.value?.kind === 'logo' ? selectedLayer.value : null,
)
const selectedText = computed(() =>
  selectedLayer.value?.kind === 'text' ? selectedLayer.value : null,
)
const selectedClock = computed(() =>
  selectedLayer.value?.kind === 'clock' ? selectedLayer.value : null,
)
const selectedTypography = computed(() => selectedText.value ?? selectedClock.value ?? null)

const selectedFontLabel = computed(() => {
  const layer = selectedTypography.value
  if (!layer) return 'Escolher fonte'
  const catalogName = findFont(layer.fontId)?.family
  if (catalogName) return catalogName
  return layer.fontFamily.split(',')[0]?.trim() || 'Escolher fonte'
})

function formatClockLabel(
  layer?: Pick<EditorLayer, 'showSeconds' | 'format24h'> | null,
  at = clockNow.value,
) {
  const showSeconds = layer?.showSeconds === true
  const hour12 = layer?.format24h === false
  return new Date(at).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: showSeconds ? '2-digit' : undefined,
    hour12,
  })
}

const clockEnabled = computed(() => clockLayers.value.length > 0)
const primaryClock = computed(() => clockLayers.value[0] ?? null)

const filteredCatalogFonts = computed(() => {
  const q = fontSearch.value.trim().toLocaleLowerCase()
  return FONT_CATALOG.filter((font) => {
    if (fontCategory.value && font.category !== fontCategory.value) return false
    if (!q) return true
    return font.family.toLocaleLowerCase().includes(q)
  })
})

const installedFontIds = computed(() => new Set(fontStore.installed.map((font) => font.id)))

const fontPreviewPhrase = computed(() => {
  // Só usa o horário se a camada selecionada for o relógio.
  if (selectedClock.value) return formatClockLabel(selectedClock.value)
  const text = selectedText.value?.text?.trim()
  return text || 'Nova frase'
})

const draftFontId = computed(
  () => hoveredFontId.value ?? pendingFontId.value ?? selectedTypography.value?.fontId ?? null,
)

const liveFontPreviewFamily = computed(() => {
  const id = draftFontId.value
  if (id && fontPreviews.value[id]) return fontPreviews.value[id]
  return selectedTypography.value?.fontFamily || DEFAULT_FONT_FAMILY
})

const liveFontPreviewName = computed(() => {
  const id = draftFontId.value
  return findFont(id)?.family ?? selectedFontLabel.value
})

const canApplyPendingFont = computed(() => Boolean(pendingFontId.value) && !fontPicking.value)

function selectLayer(id: string) {
  selectedId.value = id
  void paint()
}

const selectedBoundsStyle = computed(() => {
  const id = selectedId.value
  if (!id) return null
  const b = boundsById.value[id]
  if (!b) return null
  return {
    left: `${b.left * 100}%`,
    top: `${b.top * 100}%`,
    width: `${b.width * 100}%`,
    height: `${b.height * 100}%`,
  }
})

async function loadFontPreview(fontId: string) {
  if (fontPreviews.value[fontId]) return
  const installed = fontStore.installed.find((item) => item.id === fontId)
  // Já instalada: carrega local sem ocupar slot de job IPC.
  if (installed) {
    try {
      const family = await loadLocalFont(fontId, installed)
      fontPreviews.value = { ...fontPreviews.value, [fontId]: family }
    } catch {
      // prévia opcional
    }
    return
  }

  const jobId = crypto.randomUUID()
  fontPreviewJobs.set(jobId, fontId)
  try {
    const manifest = await fontStore.api().preview(fontId, jobId)
    const family = await loadLocalFont(fontId, manifest)
    fontPreviews.value = { ...fontPreviews.value, [fontId]: family }
  } catch {
    // prévia opcional — a lista continua utilizável
  } finally {
    fontPreviewJobs.delete(jobId)
    try {
      await fontStore.api().cancel(jobId)
    } catch {
      // best effort
    }
    try {
      await fontStore.api().release(jobId)
    } catch {
      // best effort
    }
  }
}

async function loadVisibleFontPreviews() {
  const gen = ++fontPreviewGen
  // No máx. 8 prévias por vez (IPC aceita só 4 jobs; 1 de cada vez evita limite).
  const batch = filteredCatalogFonts.value.slice(0, 8)
  for (const font of batch) {
    if (!fontModalOpen.value || gen !== fontPreviewGen || fontPicking.value) return
    await loadFontPreview(font.id)
  }
}

async function cancelFontPreviewJobs() {
  fontPreviewGen += 1
  hoveredFontId.value = null
  const ids = [...fontPreviewJobs.keys()]
  fontPreviewJobs.clear()
  await Promise.all(
    ids.map(async (jobId) => {
      try {
        await fontStore.api().cancel(jobId)
      } catch {
        // ignore
      }
      try {
        await fontStore.api().release(jobId)
      } catch {
        // ignore
      }
    }),
  )
}

async function openFontModal() {
  fontModalOpen.value = true
  fontSearch.value = ''
  fontCategory.value = ''
  pendingFontId.value = selectedTypography.value?.fontId ?? null
  hoveredFontId.value = pendingFontId.value
  try {
    await fontStore.refresh()
  } catch {
    // catálogo ainda funciona; download pode falhar se preload antigo
  }
  void loadVisibleFontPreviews()
}

function closeFontModal() {
  if (fontPicking.value) return
  fontModalOpen.value = false
  pendingFontId.value = null
  void cancelFontPreviewJobs()
}

function selectPendingFont(font: CatalogFont) {
  pendingFontId.value = font.id
  hoveredFontId.value = font.id
  if (!fontPicking.value) void loadFontPreview(font.id)
}

async function resolveLayerFontFamily(layer: EditorLayer): Promise<string> {
  if (layer.fontId) {
    try {
      const family = await loadLocalFont(layer.fontId)
      layer.fontFamily = family
      return family
    } catch {
      return layer.fontFamily || DEFAULT_FONT_FAMILY
    }
  }
  return layer.fontFamily || DEFAULT_FONT_FAMILY
}

async function applyPendingFont() {
  const target = selectedTypography.value
  const fontId = pendingFontId.value
  const font = findFont(fontId)
  if (!target || !font || fontPicking.value) return
  fontPicking.value = true
  fontApplyStatus.value = ''
  error.value = ''
  // Libera slots IPC ocupados pelas prévias antes do download (limite de 4).
  await cancelFontPreviewJobs()
  const jobId = crypto.randomUUID()
  try {
    const alreadyInstalled = installedFontIds.value.has(font.id)
    let family: string
    if (!alreadyInstalled) {
      fontApplyStatus.value = 'Baixando fonte…'
      await fontStore.prepare(font.id, jobId)
      family = await loadLocalFont(font.id)
    } else {
      fontApplyStatus.value = 'Aplicando fonte…'
      try {
        family = await loadLocalFont(font.id)
      } catch {
        fontApplyStatus.value = 'Baixando fonte…'
        await fontStore.prepare(font.id, jobId)
        family = await loadLocalFont(font.id)
      }
    }
    target.fontId = font.id
    target.fontFamily = family
    fontPreviews.value = { ...fontPreviews.value, [font.id]: family }
    fontModalOpen.value = false
    pendingFontId.value = null
    fontApplyStatus.value = ''
    await paint()
  } catch (err) {
    console.error('[WallpaperEditor] apply font failed', err)
    fontApplyStatus.value = ''
    const detail = err instanceof Error ? err.message : String(err)
    error.value = detail.includes('font-job-limit')
      ? 'Muitas fontes em andamento. Feche o modal, abra de novo e tente aplicar.'
      : 'Não foi possível baixar/aplicar a fonte. Verifique a conexão e tente de novo.'
  } finally {
    try {
      await fontStore.api().release(jobId)
    } catch {
      // reservation do download precisa ser liberada
    }
    fontPicking.value = false
  }
}

function uid() {
  return `L${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

function addText() {
  const layer: EditorLayer = {
    id: uid(),
    kind: 'text',
    text: 'Nova frase',
    fontFamily: DEFAULT_FONT_FAMILY,
    fontId: null,
    fontSize: 48,
    bold: false,
    color: '#f5ebe0',
    x: 0.5,
    y: 0.72,
    scale: 1, // frases usam só fontSize; scale permanece 1
  }
  layers.value.push(layer)
  selectedId.value = layer.id
  void paint()
}

function normalizeTextLayerSize(layer: EditorLayer) {
  if (layer.kind !== 'text' && layer.kind !== 'clock') return
  const baked = Math.round(layer.fontSize * (layer.scale || 1))
  layer.fontSize = clamp(baked, FONT_SIZE_MIN, FONT_SIZE_MAX)
  layer.scale = 1
}

function ensureClockLayer(): EditorLayer {
  const existing = primaryClock.value
  if (existing) return existing
  const layer: EditorLayer = {
    id: uid(),
    kind: 'clock',
    fontFamily: DEFAULT_FONT_FAMILY,
    fontId: null,
    fontSize: 72,
    bold: false,
    color: '#f5ebe0',
    x: 0.5,
    y: 0.18,
    scale: 1,
    showSeconds: false,
    format24h: true,
  }
  layers.value.push(layer)
  return layer
}

function setClockEnabled(enabled: boolean) {
  if (enabled) {
    const layer = ensureClockLayer()
    selectedId.value = layer.id
    void paint()
    return
  }
  layers.value = layers.value.filter((l) => l.kind !== 'clock')
  if (selectedLayer.value?.kind === 'clock') {
    selectedId.value = layers.value[0]?.id ?? null
  }
  void paint()
}

function addLogo(relativePath: string) {
  const layer: EditorLayer = {
    id: uid(),
    kind: 'logo',
    logoRelativePath: relativePath,
    fontFamily: DEFAULT_FONT_FAMILY,
    fontSize: 48,
    color: '#ffffff',
    x: 0.5,
    y: 0.4,
    scale: 1,
  }
  layers.value.push(layer)
  selectedId.value = layer.id
  void paint()
}

function removeSelected() {
  if (!selectedId.value) return
  layers.value = layers.value.filter((l) => l.id !== selectedId.value)
  selectedId.value = layers.value[0]?.id ?? null
  void paint()
}

function onDeleteSelected(event?: Event) {
  event?.preventDefault()
  event?.stopPropagation()
  removeSelected()
}

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  )
}

function onEditorKeyDown(event: KeyboardEvent) {
  if (!props.open) return
  if (event.key === 'Escape' && fontModalOpen.value) {
    event.preventDefault()
    closeFontModal()
    return
  }
  if (!selectedId.value) return
  if (event.key !== 'Delete' && event.key !== 'Backspace') return
  if (isTypingTarget(event.target)) return
  if (fontModalOpen.value) return
  event.preventDefault()
  removeSelected()
}

const imageCache = new Map<string, HTMLImageElement>()

function loadImage(url: string): Promise<HTMLImageElement> {
  const hit = imageCache.get(url)
  if (hit?.complete) return Promise.resolve(hit)
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      imageCache.set(url, img)
      resolve(img)
    }
    img.onerror = () => reject(new Error('image'))
    img.src = url
  })
}

function padBounds(left: number, top: number, width: number, height: number): LayerBounds {
  const padX = 0.01
  const padY = 0.012
  return {
    left: clamp(left - padX, 0, 1),
    top: clamp(top - padY, 0, 1),
    width: clamp(width + padX * 2, 0.02, 1),
    height: clamp(height + padY * 2, 0.02, 1),
  }
}

async function paintTypographyLayer(
  ctx: CanvasRenderingContext2D,
  layer: EditorLayer,
  label: string,
  W: number,
  H: number,
  nextBounds: Record<string, LayerBounds>,
  gen: number,
) {
  const fontPx = Math.round(layer.fontSize)
  const family = await resolveLayerFontFamily(layer)
  if (gen !== paintGen) return
  const weight = layer.bold ? 'bold' : 'normal'
  ctx.save()
  ctx.fillStyle = layer.color
  ctx.font = `${weight} ${fontPx}px ${family}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.shadowColor = 'rgba(0,0,0,0.45)'
  ctx.shadowBlur = 8
  ctx.fillText(label, W * layer.x, H * layer.y)
  const metrics = ctx.measureText(label || '00:00')
  const tw = Math.max(metrics.width, fontPx * 1.8)
  const th = fontPx * 1.3
  nextBounds[layer.id] = padBounds(
    (W * layer.x - tw / 2) / W,
    (H * layer.y - th / 2) / H,
    tw / W,
    th / H,
  )
  ctx.restore()
}

/** includeClock=false no save: horário é overlay ao vivo na projeção. */
async function paint(options: { includeClock?: boolean } = {}) {
  const includeClock = options.includeClock !== false
  const canvas = canvasEl.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const gen = ++paintGen
  const W = CANVAS_W
  const H = CANVAS_H
  canvas.width = W
  canvas.height = H

  ctx.fillStyle = '#1a1410'
  ctx.fillRect(0, 0, W, H)

  if (bgRelativePath.value.trim()) {
    try {
      const bg = await loadImage(resolveMediaUrl(bgRelativePath.value))
      if (gen !== paintGen) return
      ctx.drawImage(bg, 0, 0, W, H)
    } catch {
      // keep solid bg
    }
  } else {
    paintWallpaperGradient(ctx, W, H, gradient.value)
  }

  const nextBounds: Record<string, LayerBounds> = {}

  for (const layer of layers.value) {
    if (layer.kind === 'text') {
      await paintTypographyLayer(ctx, layer, layer.text || '', W, H, nextBounds, gen)
      if (gen !== paintGen) return
    } else if (layer.kind === 'clock') {
      if (includeClock) {
        await paintTypographyLayer(ctx, layer, formatClockLabel(layer), W, H, nextBounds, gen)
        if (gen !== paintGen) return
      }
    } else if (layer.kind === 'logo' && layer.logoRelativePath) {
      try {
        const logo = await loadImage(resolveMediaUrl(layer.logoRelativePath))
        if (gen !== paintGen) return
        const targetW = W * 0.22 * layer.scale
        const ratio = targetW / logo.width
        const tw = targetW
        const th = logo.height * ratio
        ctx.drawImage(logo, W * layer.x - tw / 2, H * layer.y - th / 2, tw, th)
        nextBounds[layer.id] = padBounds(
          (W * layer.x - tw / 2) / W,
          (H * layer.y - th / 2) / H,
          tw / W,
          th / H,
        )
      } catch {
        // skip
      }
    }
  }

  if (gen !== paintGen) return
  boundsById.value = nextBounds
}

function clientToNorm(event: PointerEvent) {
  const canvas = canvasEl.value
  if (!canvas) return null
  const rect = canvas.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return null
  return {
    x: (event.clientX - rect.left) / rect.width,
    y: (event.clientY - rect.top) / rect.height,
  }
}

function pointInBounds(x: number, y: number, b: LayerBounds) {
  return x >= b.left && x <= b.left + b.width && y >= b.top && y <= b.top + b.height
}

function hitHandle(x: number, y: number, b: LayerBounds): ResizeHandle | null {
  const canvas = canvasEl.value
  if (!canvas) return null
  const rect = canvas.getBoundingClientRect()
  const tolX = 12 / rect.width
  const tolY = 12 / rect.height
  const points: Record<ResizeHandle, { x: number; y: number }> = {
    nw: { x: b.left, y: b.top },
    n: { x: b.left + b.width / 2, y: b.top },
    ne: { x: b.left + b.width, y: b.top },
    e: { x: b.left + b.width, y: b.top + b.height / 2 },
    se: { x: b.left + b.width, y: b.top + b.height },
    s: { x: b.left + b.width / 2, y: b.top + b.height },
    sw: { x: b.left, y: b.top + b.height },
    w: { x: b.left, y: b.top + b.height / 2 },
  }
  for (const key of HANDLE_KEYS) {
    const p = points[key]
    if (Math.abs(x - p.x) <= tolX && Math.abs(y - p.y) <= tolY) return key
  }
  return null
}

function hitLayerId(x: number, y: number): string | null {
  for (let i = layers.value.length - 1; i >= 0; i -= 1) {
    const layer = layers.value[i]
    if (!layer) continue
    const b = boundsById.value[layer.id]
    if (b && pointInBounds(x, y, b)) return layer.id
  }
  return null
}

function distFromCenter(x: number, y: number, cx: number, cy: number) {
  const dx = (x - cx) * CANVAS_W
  const dy = (y - cy) * CANVAS_H
  return Math.max(Math.hypot(dx, dy), 1)
}

function onPointerMove(event: PointerEvent) {
  const state = drag.value
  if (!state) return
  const norm = clientToNorm(event)
  if (!norm) return
  const layer = layers.value.find((l) => l.id === state.id)
  if (!layer) return

  if (state.mode === 'move') {
    layer.x = clamp(state.origX + (norm.x - state.startX), 0.02, 0.98)
    layer.y = clamp(state.origY + (norm.y - state.startY), 0.02, 0.98)
  } else {
    const dist = distFromCenter(norm.x, norm.y, state.centerX, state.centerY)
    const ratio = dist / state.startDist
    if (layer.kind === 'text' || layer.kind === 'clock') {
      layer.fontSize = clamp(Math.round(state.origFontSize * ratio), FONT_SIZE_MIN, FONT_SIZE_MAX)
      layer.scale = 1
    } else {
      layer.scale = clamp(state.origScale * ratio, SCALE_MIN, SCALE_MAX)
    }
  }
}

function endDrag() {
  if (!drag.value) return
  drag.value = null
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', endDrag)
  window.removeEventListener('pointercancel', endDrag)
}

function beginDrag(state: DragState, event: PointerEvent) {
  endDrag()
  drag.value = state
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', endDrag)
  window.addEventListener('pointercancel', endDrag)
  event.preventDefault()
}

function onStagePointerDown(event: PointerEvent) {
  if (event.button !== 0) return
  const norm = clientToNorm(event)
  if (!norm) return

  if (selectedId.value) {
    const selectedBounds = boundsById.value[selectedId.value]
    if (selectedBounds) {
      const handle = hitHandle(norm.x, norm.y, selectedBounds)
      if (handle) {
        const layer = layers.value.find((l) => l.id === selectedId.value)
        if (!layer) return
        beginDrag(
          {
            mode: 'resize',
            id: layer.id,
            handle,
            startDist: distFromCenter(norm.x, norm.y, layer.x, layer.y),
            origScale: layer.scale,
            origFontSize: layer.fontSize,
            centerX: layer.x,
            centerY: layer.y,
          },
          event,
        )
        return
      }
    }
  }

  const hitId = hitLayerId(norm.x, norm.y)
  if (hitId) {
    selectedId.value = hitId
    const layer = layers.value.find((l) => l.id === hitId)
    if (!layer) return
    beginDrag(
      {
        mode: 'move',
        id: layer.id,
        startX: norm.x,
        startY: norm.y,
        origX: layer.x,
        origY: layer.y,
      },
      event,
    )
    return
  }

  selectedId.value = null
}

function onResizeHandleDown(event: PointerEvent, handle: ResizeHandle) {
  if (event.button !== 0 || !selectedLayer.value) return
  const norm = clientToNorm(event)
  if (!norm) return
  const layer = selectedLayer.value
  beginDrag(
    {
      mode: 'resize',
      id: layer.id,
      handle,
      startDist: distFromCenter(norm.x, norm.y, layer.x, layer.y),
      origScale: layer.scale,
      origFontSize: layer.fontSize,
      centerX: layer.x,
      centerY: layer.y,
    },
    event,
  )
}

function onSelectionMoveDown(event: PointerEvent) {
  if (event.button !== 0 || !selectedLayer.value) return
  const norm = clientToNorm(event)
  if (!norm) return
  const layer = selectedLayer.value
  beginDrag(
    {
      mode: 'move',
      id: layer.id,
      startX: norm.x,
      startY: norm.y,
      origX: layer.x,
      origY: layer.y,
    },
    event,
  )
}

function stopClockTimer() {
  if (!clockTimer) return
  clearInterval(clockTimer)
  clockTimer = null
}

function syncClockTimer() {
  const need = props.open && clockLayers.value.length > 0
  if (need) {
    if (!clockTimer) {
      clockNow.value = Date.now()
      clockTimer = setInterval(() => {
        clockNow.value = Date.now()
        void paint()
      }, 1000)
    }
    return
  }
  stopClockTimer()
}

watch(
  () => props.open,
  (open) => {
    if (open) window.addEventListener('keydown', onEditorKeyDown)
    else {
      window.removeEventListener('keydown', onEditorKeyDown)
      stopClockTimer()
    }
    syncClockTimer()
  },
)

watch(clockLayers, () => {
  syncClockTimer()
})

watch([fontModalOpen, filteredCatalogFonts], () => {
  if (fontModalOpen.value) void loadVisibleFontPreviews()
})

onBeforeUnmount(() => {
  endDrag()
  stopClockTimer()
  void cancelFontPreviewJobs()
  window.removeEventListener('keydown', onEditorKeyDown)
})

function selectBackground(relativePath: string) {
  bgRelativePath.value = relativePath
  if (!relativePath.trim()) {
    gradient.value = normalizeWallpaperGradient(gradient.value)
  }
  void paint()
}

function setGradientKind(kind: WallpaperGradient['kind']) {
  gradient.value = normalizeWallpaperGradient({ ...gradient.value, kind })
}

function setGradientAngle(angle: number) {
  gradient.value = normalizeWallpaperGradient({ ...gradient.value, angle })
}

function updateGradientStop(
  index: number,
  patch: Partial<WallpaperGradient['stops'][number]>,
) {
  const stops = gradient.value.stops.map((stop, i) =>
    i === index ? { ...stop, ...patch } : stop,
  )
  gradient.value = normalizeWallpaperGradient({ ...gradient.value, stops })
}

function onAddGradientStop() {
  gradient.value = addGradientStop(gradient.value)
}

function onRemoveGradientStop(index: number) {
  gradient.value = removeGradientStop(gradient.value, index)
}

function resetGradientToDefault() {
  gradient.value = cloneDefaultWallpaperGradient()
}

async function addCustomBackground() {
  importingBg.value = true
  error.value = ''
  try {
    const imported = await store.importUser({ selectAsActive: false })
    if (!imported) return
    bgRelativePath.value = imported.relativePath
    await paint()
  } catch {
    error.value = 'Não foi possível adicionar o fundo.'
  } finally {
    importingBg.value = false
  }
}

async function onDeleteUserBackground(fileName: string, relativePath: string) {
  const ok = await appConfirm({
    title: 'Excluir imagem',
    message: `Excluir “${fileName}” da galeria?`,
    confirmLabel: 'Excluir',
    cancelLabel: 'Cancelar',
    danger: true,
    zIndex: 4500,
  })
  if (!ok) return

  error.value = ''
  try {
    await store.deleteUser(fileName)
    if (bgRelativePath.value === relativePath) {
      bgRelativePath.value = systemFiles.value[0]?.relativePath ?? ''
      await paint()
    }
  } catch {
    error.value = 'Não foi possível excluir a imagem.'
  }
}

async function addLogoFromDisk() {
  importingLogo.value = true
  error.value = ''
  try {
    const imported = await store.importLogo()
    if (!imported) {
      if (store.message.includes('Reinicie') || store.message.includes('Falha') || store.message.includes('Use PNG')) {
        error.value = store.message
      }
      return
    }
    addLogo(imported.relativePath)
  } catch {
    error.value = 'Não foi possível importar o logo.'
  } finally {
    importingLogo.value = false
  }
}

async function save() {
  const api = getDesktopBridge()?.papelDeParede
  if (!api?.saveComposed) {
    error.value = 'Reinicie o app para salvar (preload desatualizado).'
    return
  }
  saving.value = true
  error.value = ''
  try {
    // Configuração completa no JSON; miniatura gerada no main (evita canvas tainted).
    const design = JSON.parse(
      JSON.stringify({
        title: title.value,
        bgRelativePath: bgRelativePath.value || null,
        gradient: normalizeWallpaperGradient(gradient.value),
        layers: layers.value,
      }),
    ) as {
      title: string
      bgRelativePath: string | null
      gradient: WallpaperGradient
      layers: EditorLayer[]
    }
    const result = await api.saveComposed({
      title: title.value.trim() || 'papel-composto',
      fileName: props.editFileName || undefined,
      design,
    })
    if (!result?.ok || !result.fileName) {
      error.value =
        result?.reason === 'missing_design'
          ? 'Configuração inválida ao salvar.'
          : 'Não foi possível salvar.'
      return
    }
    emit('saved', result.fileName)
    emit('close')
  } catch (err) {
    console.error('[WallpaperEditor] save failed', err)
    error.value = 'Falha ao salvar o papel de parede.'
  } finally {
    saving.value = false
  }
}

async function hydrateEdit() {
  if (!props.editFileName) return
  const api = getDesktopBridge()?.papelDeParede
  const result = await api?.readComposedDesign?.(props.editFileName)
  if (!result?.ok || !result.design || typeof result.design !== 'object') return
  const design = result.design as {
    title?: string
    bgRelativePath?: string | null
    gradient?: WallpaperGradient | null
    layers?: EditorLayer[]
  }
  title.value = result.title || design.title || title.value
  bgRelativePath.value = design.bgRelativePath ?? ''
  gradient.value = normalizeWallpaperGradient(design.gradient)
  layers.value = Array.isArray(design.layers) ? design.layers : []
  const firstClock = layers.value.find((l) => l.kind === 'clock')
  layers.value = layers.value.filter((l) => l.kind !== 'clock' || l === firstClock)
  for (const layer of layers.value) {
    normalizeTextLayerSize(layer)
    if (layer.kind === 'clock') {
      if (layer.showSeconds == null) layer.showSeconds = false
      if (layer.format24h == null) layer.format24h = true
    }
  }
  selectedId.value = layers.value[0]?.id ?? null
}

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    error.value = ''
    if (props.editFileName) await hydrateEdit()
    else {
      title.value = 'Meu papel de parede'
      bgRelativePath.value = systemFiles.value[0]?.relativePath ?? ''
      gradient.value = cloneDefaultWallpaperGradient()
      layers.value = []
      selectedId.value = null
      addText()
    }
    await nextTick()
    void paint()
  },
)

watch([bgRelativePath, gradient, layers], () => {
  void paint()
}, { deep: true })

onMounted(() => {
  if (props.open) void paint()
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="wp-editor"
      role="dialog"
      aria-modal="true"
      aria-label="Editor de papel de parede"
    >
      <div class="wp-editor__panel">
        <header class="wp-editor__head">
          <h3>Editor de papel de parede</h3>
          <button type="button" class="wp-editor__icon" aria-label="Fechar" @click="emit('close')">
            <i class="ti ti-x" aria-hidden="true" />
          </button>
        </header>

      <div class="wp-editor__body">
        <div ref="previewBox" class="wp-editor__preview">
          <div
            ref="stageEl"
            class="wp-editor__stage"
            @pointerdown="onStagePointerDown"
          >
            <canvas
              ref="canvasEl"
              class="wp-editor__canvas"
            />
            <div
              v-if="selectedBoundsStyle"
              class="wp-editor__sel"
              :style="selectedBoundsStyle"
              @pointerdown.stop="onSelectionMoveDown"
            >
              <button
                type="button"
                class="wp-editor__sel-delete"
                title="Remover camada (Delete)"
                aria-label="Remover camada"
                @pointerdown.stop
                @click.stop="onDeleteSelected"
              >
                <i class="ti ti-trash" aria-hidden="true" />
              </button>
              <span
                v-for="handle in HANDLE_KEYS"
                :key="handle"
                class="wp-editor__handle"
                :class="`wp-editor__handle--${handle}`"
                @pointerdown.stop="onResizeHandleDown($event, handle)"
              />
            </div>
          </div>
          <p class="wp-editor__hint">
            Arraste para mover · alças para redimensionar · Delete ou ícone da lixeira para remover
          </p>

          <section class="wp-editor__bg-section" aria-label="Fundos padrão">
            <h4>Fundos padrão</h4>
            <div class="wp-editor__thumbs">
              <button
                type="button"
                class="wp-editor__thumb"
                :class="{ 'is-on': !bgRelativePath }"
                title="Gradiente suave"
                @click="selectBackground('')"
              >
                <span
                  class="wp-editor__thumb-grad"
                  aria-hidden="true"
                  :style="gradientThumbStyle"
                />
                <span class="wp-editor__thumb-label">Gradiente</span>
              </button>
              <button
                v-for="item in systemFiles"
                :key="item.id"
                type="button"
                class="wp-editor__thumb"
                :class="{ 'is-on': bgRelativePath === item.relativePath }"
                :title="item.fileName"
                @click="selectBackground(item.relativePath)"
              >
                <img :src="resolveMediaUrl(item.relativePath)" :alt="item.fileName">
              </button>
            </div>
          </section>

          <section
            class="wp-editor__bg-section"
            aria-label="Galeria"
          >
            <h4>Galeria</h4>
            <div class="wp-editor__thumbs">
              <button
                type="button"
                class="wp-editor__thumb wp-editor__thumb--action"
                :disabled="importingBg"
                title="Importar imagem do disco"
                @click="addCustomBackground"
              >
                <span class="wp-editor__thumb-action">
                  <i class="ti ti-folder-open" aria-hidden="true" />
                  <span>{{ importingBg ? 'Abrindo…' : 'Do disco' }}</span>
                </span>
              </button>
              <div
                v-for="item in userFiles"
                :key="item.id"
                class="wp-editor__thumb-wrap"
              >
                <button
                  type="button"
                  class="wp-editor__thumb"
                  :class="{ 'is-on': bgRelativePath === item.relativePath }"
                  :title="item.fileName"
                  @click="selectBackground(item.relativePath)"
                >
                  <img :src="resolveMediaUrl(item.relativePath)" :alt="item.fileName">
                </button>
                <button
                  type="button"
                  class="wp-editor__thumb-delete"
                  title="Excluir imagem"
                  aria-label="Excluir imagem"
                  @click.stop="onDeleteUserBackground(item.fileName, item.relativePath)"
                >
                  <i class="ti ti-trash" aria-hidden="true" />
                </button>
              </div>
              <button
                v-for="item in galleryFiles"
                :key="item.id"
                type="button"
                class="wp-editor__thumb"
                :class="{ 'is-on': bgRelativePath === item.relativePath }"
                :title="item.fileName"
                @click="selectBackground(item.relativePath)"
              >
                <img
                  :src="resolveMediaUrl(item.relativePath)"
                  :alt="item.fileName.replace(/\.[^.]+$/, '')"
                >
              </button>
            </div>
          </section>
        </div>

        <aside class="wp-editor__side">
          <label class="wp-editor__field">
            <span>Nome</span>
            <input v-model="title" type="text">
          </label>

          <section
            v-if="isGradientBackground"
            class="wp-editor__block"
            aria-label="Degradê"
          >
            <div class="wp-editor__block-head">
              <h4>Degradê</h4>
              <button
                type="button"
                class="wp-editor__btn wp-editor__btn--tiny"
                :disabled="!canAddGradientStop"
                title="Adicionar cor (máx. 3)"
                @click="onAddGradientStop"
              >
                + Cor
              </button>
            </div>

            <div class="wp-editor__format-row" role="group" aria-label="Tipo do degradê">
              <button
                type="button"
                :aria-pressed="gradient.kind === 'linear'"
                @click="setGradientKind('linear')"
              >
                Linear
              </button>
              <button
                type="button"
                :aria-pressed="gradient.kind === 'radial'"
                @click="setGradientKind('radial')"
              >
                Radial
              </button>
            </div>

            <label
              v-if="gradient.kind === 'linear'"
              class="wp-editor__field"
            >
              <span>Ângulo ({{ Math.round(gradient.angle) }}°)</span>
              <input
                type="range"
                min="0"
                max="360"
                step="1"
                :value="gradient.angle"
                @input="setGradientAngle(Number(($event.target as HTMLInputElement).value))"
              >
            </label>

            <div
              v-for="(stop, index) in gradient.stops"
              :key="`grad-stop-${index}`"
              class="wp-editor__grad-stop"
            >
              <div class="wp-editor__grad-stop-head">
                <span>Cor {{ index + 1 }}</span>
                <button
                  v-if="canRemoveGradientStop"
                  type="button"
                  class="wp-editor__btn wp-editor__btn--tiny wp-editor__btn--danger"
                  title="Remover cor"
                  @click="onRemoveGradientStop(index)"
                >
                  Remover
                </button>
              </div>
              <div class="wp-editor__grad-stop-row">
                <label class="wp-editor__field wp-editor__field--inline">
                  <span>Cor</span>
                  <input
                    type="color"
                    :value="stop.color"
                    @input="updateGradientStop(index, { color: ($event.target as HTMLInputElement).value })"
                  >
                </label>
                <label class="wp-editor__field wp-editor__field--grow">
                  <span>Transparência ({{ Math.round((1 - stop.opacity) * 100) }}%)</span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    :value="Math.round((1 - stop.opacity) * 100)"
                    @input="updateGradientStop(index, { opacity: 1 - Number(($event.target as HTMLInputElement).value) / 100 })"
                  >
                </label>
              </div>
              <label class="wp-editor__field">
                <span>Posição ({{ Math.round(stop.position * 100) }}%)</span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  :value="Math.round(stop.position * 100)"
                  @input="updateGradientStop(index, { position: Number(($event.target as HTMLInputElement).value) / 100 })"
                >
              </label>
            </div>

            <button
              type="button"
              class="wp-editor__btn wp-editor__btn--tiny"
              title="Restaurar degradê padrão"
              @click="resetGradientToDefault"
            >
              Resetar ao padrão
            </button>
          </section>

          <section class="wp-editor__block" aria-label="Logo">
            <div class="wp-editor__block-head">
              <h4>Logo</h4>
              <div class="wp-editor__block-actions">
                <button
                  type="button"
                  class="wp-editor__btn wp-editor__btn--tiny"
                  :disabled="importingLogo"
                  @click="addLogoFromDisk"
                >
                  <i class="ti ti-folder-open" aria-hidden="true" />
                  {{ importingLogo ? 'Abrindo…' : 'Do disco' }}
                </button>
                <button
                  type="button"
                  class="wp-editor__btn wp-editor__btn--tiny"
                  :disabled="!logoFiles.length"
                  @click="logoFiles[0] && addLogo(logoFiles[0].relativePath)"
                >
                  + Logo
                </button>
              </div>
            </div>
            <div class="wp-editor__logos">
              <button
                v-for="logo in logoFiles"
                :key="logo.id"
                type="button"
                class="wp-editor__logo-btn"
                :title="logo.fileName"
                @click="addLogo(logo.relativePath)"
              >
                <img :src="resolveMediaUrl(logo.relativePath)" alt="">
              </button>
            </div>
            <div v-if="selectedLogo" class="wp-editor__layer">
              <label class="wp-editor__field">
                <span>Escala ({{ selectedLogo.scale.toFixed(2) }})</span>
                <input v-model.number="selectedLogo.scale" type="range" min="0.3" max="2.5" step="0.05">
              </label>
              <button type="button" class="wp-editor__btn wp-editor__btn--danger" @click="removeSelected">
                Remover logo
              </button>
            </div>
            <ul v-if="logoLayers.length" class="wp-editor__layers">
              <li v-for="(layer, index) in logoLayers" :key="layer.id">
                <button
                  type="button"
                  :class="{ 'is-on': layer.id === selectedId }"
                  @click="selectLayer(layer.id)"
                >
                  Logo {{ index + 1 }}
                </button>
              </li>
            </ul>
          </section>

          <section class="wp-editor__block" aria-label="Frase">
            <div class="wp-editor__block-head">
              <h4>Frase</h4>
              <button type="button" class="wp-editor__btn wp-editor__btn--tiny" @click="addText">
                + Frase
              </button>
            </div>
            <div v-if="selectedText" class="wp-editor__layer">
              <label class="wp-editor__field">
                <span>Texto</span>
                <textarea v-model="selectedText.text" rows="2" />
              </label>
              <div class="wp-editor__field">
                <span>Fonte</span>
                <div class="wp-editor__font-row">
                  <button
                    type="button"
                    class="wp-editor__font-trigger"
                    :disabled="fontPicking"
                    @click="openFontModal"
                  >
                    <span class="wp-editor__font-trigger-sample" :style="{ fontFamily: selectedText.fontFamily }">Aa</span>
                    <span>{{ selectedFontLabel }}</span>
                    <i class="ti ti-chevron-down" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    class="wp-editor__bold-btn"
                    :aria-pressed="selectedText.bold === true"
                    title="Negrito"
                    @click="selectedText.bold = !selectedText.bold; paint()"
                  >
                    B
                  </button>
                </div>
              </div>
              <label class="wp-editor__field">
                <span>Tamanho ({{ selectedText.fontSize }})</span>
                <input
                  v-model.number="selectedText.fontSize"
                  type="range"
                  :min="FONT_SIZE_MIN"
                  :max="FONT_SIZE_MAX"
                >
              </label>
              <label class="wp-editor__field">
                <span>Cor</span>
                <input v-model="selectedText.color" type="color">
              </label>
              <button type="button" class="wp-editor__btn wp-editor__btn--danger" @click="removeSelected">
                Remover frase
              </button>
            </div>
            <p v-else class="wp-editor__block-hint">Selecione uma frase no palco ou adicione com + Frase.</p>
            <ul v-if="textLayers.length" class="wp-editor__layers">
              <li v-for="layer in textLayers" :key="layer.id">
                <button
                  type="button"
                  :class="{ 'is-on': layer.id === selectedId }"
                  @click="selectLayer(layer.id)"
                >
                  {{ layer.text || 'Texto' }}
                </button>
              </li>
            </ul>
          </section>

          <section class="wp-editor__block" aria-label="Horário">
            <div class="wp-editor__block-head">
              <h4>Horário</h4>
              <div class="wp-editor__toggle-row">
                <span>Habilitar</span>
                <SettingsToggle
                  :model-value="clockEnabled"
                  label="Habilitar horário"
                  @update:model-value="setClockEnabled"
                />
              </div>
            </div>

            <template v-if="primaryClock">
              <p
                class="wp-editor__clock-sample"
                :style="{
                  fontFamily: primaryClock.fontFamily,
                  color: primaryClock.color,
                  fontWeight: primaryClock.bold ? 700 : 400,
                }"
              >
                {{ formatClockLabel(primaryClock) }}
              </p>

              <div class="wp-editor__toggle-row">
                <span>Habilitar segundos</span>
                <SettingsToggle
                  :model-value="primaryClock.showSeconds === true"
                  label="Habilitar segundos"
                  @update:model-value="(v) => { primaryClock.showSeconds = v; void paint() }"
                />
              </div>

              <div class="wp-editor__format-row" role="group" aria-label="Formato do horário">
                <button
                  type="button"
                  :aria-pressed="primaryClock.format24h !== false"
                  @click="primaryClock.format24h = true; paint()"
                >
                  24 horas
                </button>
                <button
                  type="button"
                  :aria-pressed="primaryClock.format24h === false"
                  @click="primaryClock.format24h = false; paint()"
                >
                  12 horas
                </button>
              </div>

              <div class="wp-editor__layer">
                <div class="wp-editor__field">
                  <span>Fonte</span>
                  <div class="wp-editor__font-row">
                    <button
                      type="button"
                      class="wp-editor__font-trigger"
                      :disabled="fontPicking"
                      @click="selectLayer(primaryClock.id); openFontModal()"
                    >
                      <span
                        class="wp-editor__font-trigger-sample"
                        :style="{ fontFamily: primaryClock.fontFamily }"
                      >Aa</span>
                      <span>{{
                        findFont(primaryClock.fontId)?.family
                          || primaryClock.fontFamily.split(',')[0]?.trim()
                          || 'Escolher fonte'
                      }}</span>
                      <i class="ti ti-chevron-down" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      class="wp-editor__bold-btn"
                      :aria-pressed="primaryClock.bold === true"
                      title="Negrito"
                      @click="primaryClock.bold = !primaryClock.bold; paint()"
                    >
                      B
                    </button>
                  </div>
                </div>
                <label class="wp-editor__field">
                  <span>Tamanho ({{ primaryClock.fontSize }})</span>
                  <input
                    v-model.number="primaryClock.fontSize"
                    type="range"
                    :min="FONT_SIZE_MIN"
                    :max="FONT_SIZE_MAX"
                  >
                </label>
                <label class="wp-editor__field">
                  <span>Cor</span>
                  <input v-model="primaryClock.color" type="color">
                </label>
              </div>
            </template>
            <p v-else class="wp-editor__block-hint">
              Ative para exibir o relógio ao vivo no papel e na projeção.
            </p>
          </section>

          <p v-if="error" class="wp-editor__error">{{ error }}</p>

          <div class="wp-editor__footer">
            <button type="button" class="wp-editor__btn" @click="emit('close')">Cancelar</button>
            <button
              type="button"
              class="wp-editor__btn wp-editor__btn--primary"
              :disabled="saving"
              @click="save"
            >
              {{ saving ? 'Salvando…' : 'Salvar papel' }}
            </button>
          </div>
        </aside>
      </div>
      </div>

      <div
        v-if="fontModalOpen"
        class="wp-font-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Escolher fonte"
        @click.self="closeFontModal"
      >
        <div class="wp-font-modal__panel">
          <header class="wp-font-modal__head">
            <div>
              <h4>Fontes</h4>
              <p>{{ filteredCatalogFonts.length }} no catálogo de Aparência</p>
            </div>
            <button
              type="button"
              class="wp-editor__icon"
              aria-label="Fechar"
              :disabled="fontPicking"
              @click="closeFontModal"
            >
              <i class="ti ti-x" aria-hidden="true" />
            </button>
          </header>

          <label class="wp-font-modal__search">
            <i class="ti ti-search" aria-hidden="true" />
            <input
              v-model="fontSearch"
              type="search"
              placeholder="Buscar fonte"
              :disabled="fontPicking"
            >
          </label>

          <div class="wp-font-modal__filters" role="group" aria-label="Categorias de fontes">
            <button
              type="button"
              :aria-pressed="fontCategory === ''"
              :disabled="fontPicking"
              @click="fontCategory = ''"
            >
              Todas
            </button>
            <button
              v-for="item in FONT_CATEGORIES"
              :key="item"
              type="button"
              :aria-pressed="fontCategory === item"
              :disabled="fontPicking"
              @click="fontCategory = item"
            >
              {{ FONT_CATEGORY_LABEL[item] }}
            </button>
          </div>

          <div class="wp-font-modal__live" aria-live="polite">
            <p
              class="wp-font-modal__live-text"
              :style="{ fontFamily: liveFontPreviewFamily, fontSynthesis: 'none' }"
            >
              {{ fontPreviewPhrase }}
            </p>
            <span class="wp-font-modal__live-name">{{ liveFontPreviewName }}</span>
          </div>

          <ul class="wp-font-modal__list" :aria-busy="fontPicking">
            <li v-if="!filteredCatalogFonts.length" class="wp-font-modal__empty">
              Nenhuma fonte encontrada.
            </li>
            <li v-for="font in filteredCatalogFonts" :key="font.id">
              <button
                type="button"
                class="wp-font-modal__item"
                :class="{ 'is-on': pendingFontId === font.id }"
                :disabled="fontPicking"
                @mouseenter="hoveredFontId = font.id"
                @focus="hoveredFontId = font.id"
                @click="selectPendingFont(font)"
              >
                <span
                  class="wp-font-modal__phrase"
                  :style="{
                    fontFamily: fontPreviews[font.id] || 'inherit',
                    fontSynthesis: 'none',
                  }"
                >
                  {{ fontPreviewPhrase }}
                </span>
                <span class="wp-font-modal__meta">
                  <strong>{{ font.family }}</strong>
                  <span>
                    <i
                      class="ti"
                      :class="installedFontIds.has(font.id) ? 'ti-circle-check' : 'ti-cloud-download'"
                      aria-hidden="true"
                    />
                    {{ installedFontIds.has(font.id) ? 'Disponível offline' : 'Ainda não baixada' }}
                  </span>
                </span>
                <i v-if="pendingFontId === font.id" class="ti ti-check" aria-hidden="true" />
              </button>
            </li>
          </ul>

          <div class="wp-font-modal__footer">
            <p v-if="fontApplyStatus || error" class="wp-font-modal__status" role="status">
              {{ fontApplyStatus || error }}
            </p>
            <div class="wp-font-modal__footer-actions">
              <button
                type="button"
                class="wp-editor__btn"
                :disabled="fontPicking"
                @click="closeFontModal"
              >
                Cancelar
              </button>
              <button
                type="button"
                class="wp-editor__btn wp-editor__btn--primary"
                :disabled="!canApplyPendingFont"
                @click="applyPendingFont"
              >
                <template v-if="fontPicking">
                  {{ fontApplyStatus || 'Aplicando…' }}
                </template>
                <template v-else-if="pendingFontId && !installedFontIds.has(pendingFontId)">
                  Baixar e aplicar
                </template>
                <template v-else>
                  Aplicar fonte
                </template>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.wp-editor {
  position: fixed;
  inset: 0;
  z-index: 4000;
  background: rgb(0 0 0 / 0.62);
  display: grid;
  place-items: center;
  padding: 0;
  box-sizing: border-box;
}

.wp-editor__panel {
  width: 96vw;
  height: 92vh;
  max-width: none;
  max-height: none;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: color-mix(in srgb, var(--ds-color-surface-card) 96%, #000);
  border: 1px solid color-mix(in srgb, #fff 12%, transparent);
  border-radius: 0.85rem;
  box-shadow: 0 24px 60px rgb(0 0 0 / 0.45);
}

.wp-editor__head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.9rem 1.25rem;
  border-bottom: 1px solid color-mix(in srgb, #fff 10%, transparent);

  h3 {
    margin: 0;
    font-size: 1.15rem;
  }
}

.wp-editor__body {
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1.85fr) minmax(280px, 0.85fr);
  gap: 1.25rem;
  padding: 1.1rem 1.25rem 1.25rem;

  @media (max-width: 960px) {
    grid-template-columns: 1fr;
    overflow: auto;
  }
}

.wp-editor__preview {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  overflow: auto;
}

.wp-editor__stage {
  position: relative;
  width: 100%;
  max-height: calc(92vh - 16rem);
  flex: 0 0 auto;
  touch-action: none;
  user-select: none;
}

.wp-editor__canvas {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 16 / 9;
  max-height: calc(92vh - 16rem);
  border-radius: 0.75rem;
  background: #111;
  cursor: default;
}

.wp-editor__sel {
  position: absolute;
  box-sizing: border-box;
  border: 2px solid #4caf50;
  cursor: move;
  pointer-events: auto;
}

.wp-editor__sel-delete {
  position: absolute;
  top: 0;
  right: 0;
  z-index: 2;
  transform: translate(50%, -50%);
  width: 1.55rem;
  height: 1.55rem;
  display: grid;
  place-items: center;
  border: none;
  border-radius: 999px;
  background: #c62828;
  color: #fff;
  cursor: pointer;
  box-shadow: 0 2px 8px rgb(0 0 0 / 0.35);

  i {
    font-size: 0.85rem;
    line-height: 1;
  }

  &:hover {
    background: #e53935;
  }
}

.wp-editor__handle {
  position: absolute;
  width: 10px;
  height: 10px;
  background: #fff;
  border: 2px solid #4caf50;
  border-radius: 1px;
  box-sizing: border-box;
  z-index: 1;

  &--nw { left: 0; top: 0; transform: translate(-50%, -50%); cursor: nwse-resize; }
  &--n { left: 50%; top: 0; transform: translate(-50%, -50%); cursor: ns-resize; }
  &--ne { left: 100%; top: 0; transform: translate(-50%, -50%); cursor: nesw-resize; }
  &--e { left: 100%; top: 50%; transform: translate(-50%, -50%); cursor: ew-resize; }
  &--se { left: 100%; top: 100%; transform: translate(-50%, -50%); cursor: nwse-resize; }
  &--s { left: 50%; top: 100%; transform: translate(-50%, -50%); cursor: ns-resize; }
  &--sw { left: 0; top: 100%; transform: translate(-50%, -50%); cursor: nesw-resize; }
  &--w { left: 0; top: 50%; transform: translate(-50%, -50%); cursor: ew-resize; }
}

.wp-editor__hint {
  margin: 0;
  font-size: 0.8rem;
  opacity: 0.75;
  flex: 0 0 auto;
}

.wp-editor__bg-section {
  flex: 0 0 auto;

  h4 {
    margin: 0 0 0.4rem;
    font-size: 0.85rem;
    font-weight: 600;
  }
}

.wp-editor__bg-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.35rem;

  h4 {
    margin: 0;
  }
}

.wp-editor__thumbs {
  display: flex;
  flex-wrap: nowrap;
  gap: 0.45rem;
  overflow-x: auto;
  padding-bottom: 0.25rem;
}

.wp-editor__thumb-wrap {
  position: relative;
  flex: 0 0 auto;
  width: 6.5rem;
}

.wp-editor__thumb {
  flex: 0 0 auto;
  width: 6.5rem;
  border: 2px solid transparent;
  border-radius: 0.5rem;
  overflow: hidden;
  padding: 0;
  background: #111;
  color: inherit;
  cursor: pointer;
  text-align: left;

  .wp-editor__thumb-wrap & {
    width: 100%;
  }

  img,
  .wp-editor__thumb-grad {
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    object-fit: cover;
  }

  &.is-on {
    border-color: color-mix(in srgb, var(--ds-color-primary) 80%, #fff);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--ds-color-primary) 35%, transparent);
  }

  &--action {
    border-color: color-mix(in srgb, #fff 14%, transparent);
    background: color-mix(in srgb, #000 28%, transparent);

    &:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
  }
}

.wp-editor__thumb-delete {
  position: absolute;
  top: 0.2rem;
  right: 0.2rem;
  z-index: 2;
  width: 1.45rem;
  height: 1.45rem;
  display: grid;
  place-items: center;
  border: none;
  border-radius: 999px;
  background: #c62828;
  color: #fff;
  cursor: pointer;
  box-shadow: 0 2px 8px rgb(0 0 0 / 0.35);

  i {
    font-size: 0.85rem;
    line-height: 1;
  }

  &:hover {
    background: #b71c1c;
  }
}

.wp-editor__thumb-action {
  display: grid;
  place-items: center;
  gap: 0.25rem;
  width: 100%;
  aspect-ratio: 16 / 9;
  font-size: 0.7rem;
  line-height: 1.15;
  text-align: center;
  padding: 0.35rem;

  i {
    font-size: 1.15rem;
    opacity: 0.9;
  }
}

.wp-editor__thumb-grad {
  background: linear-gradient(180deg, #2a1f1a 0%, #5c3d2e 100%);
}

.wp-editor__grad-stop {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.55rem 0.6rem;
  border: 1px solid color-mix(in srgb, #fff 10%, transparent);
  border-radius: 0.55rem;
  background: color-mix(in srgb, #000 18%, transparent);
}

.wp-editor__grad-stop-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.8rem;
  opacity: 0.9;
}

.wp-editor__grad-stop-row {
  display: flex;
  align-items: flex-end;
  gap: 0.55rem;
}

.wp-editor__field--inline {
  flex: 0 0 auto;

  input[type='color'] {
    width: 2.6rem;
    height: 2.1rem;
    padding: 0.15rem;
    cursor: pointer;
  }
}

.wp-editor__field--grow {
  flex: 1 1 auto;
  min-width: 0;
}

.wp-editor__thumb-label {
  display: block;
  padding: 0.2rem 0.35rem 0.35rem;
  font-size: 0.65rem;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.wp-editor__side {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  padding-right: 0.2rem;
}

.wp-editor__field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  font-size: 0.85rem;

  input, select, textarea {
    border: 1px solid color-mix(in srgb, #fff 16%, transparent);
    border-radius: 0.5rem;
    background: color-mix(in srgb, #000 25%, transparent);
    color: inherit;
    padding: 0.45rem 0.55rem;
  }
}

.wp-editor__font-row {
  display: flex;
  align-items: stretch;
  gap: 0.4rem;
}

.wp-editor__bold-btn {
  flex: 0 0 2.4rem;
  border: 1px solid color-mix(in srgb, #fff 16%, transparent);
  border-radius: 0.5rem;
  background: color-mix(in srgb, #000 25%, transparent);
  color: inherit;
  font-weight: 800;
  font-size: 0.95rem;
  cursor: pointer;

  &[aria-pressed='true'] {
    border-color: color-mix(in srgb, var(--ds-color-primary) 50%, transparent);
    background: color-mix(in srgb, var(--ds-color-primary) 24%, transparent);
  }
}

.wp-editor__font-trigger {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  flex: 1;
  min-width: 0;
  border: 1px solid color-mix(in srgb, #fff 16%, transparent);
  border-radius: 0.5rem;
  background: color-mix(in srgb, #000 25%, transparent);
  color: inherit;
  padding: 0.4rem 0.55rem;
  text-align: left;
  cursor: pointer;

  > span:nth-child(2) {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  > i {
    opacity: 0.7;
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
}

.wp-editor__font-trigger-sample {
  display: grid;
  place-items: center;
  width: 1.85rem;
  height: 1.85rem;
  border-radius: 0.4rem;
  background: color-mix(in srgb, #fff 8%, transparent);
  font-size: 0.95rem;
  flex-shrink: 0;
}

.wp-font-modal {
  position: absolute;
  inset: 0;
  z-index: 5;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgb(0 0 0 / 0.55);
}

.wp-font-modal__panel {
  width: min(34rem, 100%);
  max-height: min(82vh, 44rem);
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.95rem 1rem 1rem;
  border: 1px solid color-mix(in srgb, #fff 12%, transparent);
  border-radius: 0.85rem;
  background: color-mix(in srgb, var(--ds-color-surface-card) 96%, #000);
  box-shadow: 0 18px 48px rgb(0 0 0 / 0.45);
}

.wp-font-modal__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;

  h4 {
    margin: 0;
    font-size: 1rem;
  }

  p {
    margin: 0.2rem 0 0;
    font-size: 0.78rem;
    opacity: 0.7;
  }
}

.wp-font-modal__search {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.45rem 0.65rem;
  border: 1px solid color-mix(in srgb, #fff 14%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, #000 22%, transparent);

  input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    background: transparent;
    color: inherit;
  }
}

.wp-font-modal__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;

  button {
    border: 1px solid transparent;
    border-radius: 999px;
    background: color-mix(in srgb, #fff 8%, transparent);
    color: inherit;
    padding: 0.3rem 0.65rem;
    font-size: 0.75rem;
    cursor: pointer;

    &[aria-pressed='true'] {
      border-color: color-mix(in srgb, var(--ds-color-primary) 45%, transparent);
      background: color-mix(in srgb, var(--ds-color-primary) 20%, transparent);
    }

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  }
}

.wp-font-modal__live {
  display: grid;
  gap: 0.35rem;
  padding: 0.85rem 0.9rem;
  border: 1px solid color-mix(in srgb, #fff 12%, transparent);
  border-radius: 0.7rem;
  background: color-mix(in srgb, #000 28%, transparent);
  min-height: 4.5rem;
}

.wp-font-modal__live-text {
  margin: 0;
  font-size: 1.45rem;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.wp-font-modal__live-name {
  font-size: 0.75rem;
  opacity: 0.7;
}

.wp-font-modal__list {
  list-style: none;
  margin: 0;
  padding: 0;
  overflow: auto;
  min-height: 0;
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.wp-font-modal__empty {
  padding: 1.5rem 0.5rem;
  text-align: center;
  opacity: 0.7;
  font-size: 0.85rem;
}

.wp-font-modal__item {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 0.9fr) auto;
  align-items: center;
  gap: 0.65rem;
  width: 100%;
  border: 1px solid transparent;
  border-radius: 0.55rem;
  background: color-mix(in srgb, #000 18%, transparent);
  color: inherit;
  padding: 0.55rem 0.6rem;
  text-align: left;
  cursor: pointer;

  &.is-on {
    border-color: color-mix(in srgb, var(--ds-color-primary) 50%, transparent);
    background: color-mix(in srgb, var(--ds-color-primary) 18%, transparent);
  }

  &:disabled {
    opacity: 0.55;
    cursor: wait;
  }
}

.wp-font-modal__phrase {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-width: 0;
  font-size: 1.05rem;
  line-height: 1.3;
}

.wp-font-modal__meta {
  display: grid;
  gap: 0.15rem;
  min-width: 0;

  strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.82rem;
  }

  span {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.7rem;
    opacity: 0.72;
  }
}

.wp-font-modal__footer {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding-top: 0.45rem;
  border-top: 1px solid color-mix(in srgb, #fff 10%, transparent);
}

.wp-font-modal__footer-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.wp-font-modal__status {
  margin: 0;
  font-size: 0.8rem;
  opacity: 0.85;
}

.wp-editor__block {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 0.7rem 0.75rem 0.8rem;
  border: 1px solid color-mix(in srgb, #fff 10%, transparent);
  border-radius: 0.7rem;
  background: color-mix(in srgb, #000 16%, transparent);
}

.wp-editor__block-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;

  h4 {
    margin: 0;
    font-size: 0.9rem;
    font-weight: 650;
  }
}

.wp-editor__block-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  justify-content: flex-end;
}

.wp-editor__block-hint {
  margin: 0;
  font-size: 0.78rem;
  opacity: 0.7;
}

.wp-editor__clock-sample {
  margin: 0;
  font-size: 1.6rem;
  line-height: 1.2;
  letter-spacing: 0.04em;
}

.wp-editor__toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  font-size: 0.85rem;
}

.wp-editor__format-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.4rem;

  button {
    border: 1px solid color-mix(in srgb, #fff 14%, transparent);
    border-radius: 0.5rem;
    background: color-mix(in srgb, #000 18%, transparent);
    color: inherit;
    padding: 0.45rem 0.5rem;
    font-size: 0.82rem;
    cursor: pointer;

    &[aria-pressed='true'] {
      border-color: color-mix(in srgb, var(--ds-color-primary) 50%, transparent);
      background: color-mix(in srgb, var(--ds-color-primary) 22%, transparent);
    }
  }
}

.wp-editor__layer {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.wp-editor__footer {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: auto;
}

.wp-editor__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  border: 1px solid color-mix(in srgb, #fff 18%, transparent);
  border-radius: 0.55rem;
  background: color-mix(in srgb, var(--ds-color-surface-card) 80%, #000);
  color: inherit;
  padding: 0.45rem 0.75rem;
  cursor: pointer;

  &--block {
    width: 100%;
  }

  &--tiny {
    padding: 0.25rem 0.5rem;
    font-size: 0.75rem;
  }

  &--primary {
    background: color-mix(in srgb, var(--ds-color-primary) 55%, #2a211c);
    border-color: color-mix(in srgb, var(--ds-color-primary) 50%, transparent);
  }

  &--danger {
    border-color: #b77b76;
    color: #ffd4d0;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.wp-editor__icon {
  width: 2rem;
  height: 2rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, #fff 16%, transparent);
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.wp-editor__logos {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.wp-editor__logo-btn {
  width: 3rem;
  height: 3rem;
  border-radius: 0.45rem;
  border: 1px solid color-mix(in srgb, #fff 14%, transparent);
  background: #111;
  padding: 0.2rem;
  cursor: pointer;

  img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
}

.wp-editor__layers {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;

  button {
    width: 100%;
    text-align: left;
    border: 1px solid transparent;
    border-radius: 0.45rem;
    background: color-mix(in srgb, #000 18%, transparent);
    color: inherit;
    padding: 0.4rem 0.55rem;
    cursor: pointer;

    &.is-on {
      border-color: color-mix(in srgb, var(--ds-color-primary) 55%, transparent);
      background: color-mix(in srgb, var(--ds-color-primary) 22%, transparent);
    }
  }
}

.wp-editor__error {
  margin: 0;
  color: #ffb4a8;
  font-size: 0.85rem;
}
</style>

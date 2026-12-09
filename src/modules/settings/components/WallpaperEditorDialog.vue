<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'

import { resolveMediaUrl } from '@shared/services/workspace-api'
import { getDesktopBridge } from '@shared/services/desktop-bridge'
import { useWallpaperProjectionStore } from '../stores/useWallpaperProjectionStore'

type LayerKind = 'text' | 'logo'
type EditorLayer = {
  id: string
  kind: LayerKind
  text?: string
  fontFamily: string
  fontSize: number
  color: string
  logoRelativePath?: string
  x: number
  y: number
  scale: number
}

const props = defineProps<{
  open: boolean
  editFileName?: string | null
}>()

const emit = defineEmits<{
  close: []
  saved: [fileName: string]
}>()

const store = useWallpaperProjectionStore()
const { logoFiles, systemFiles, userFiles, galleryFiles } = storeToRefs(store)

const title = ref('Meu papel de parede')
const bgRelativePath = ref('')
const layers = ref<EditorLayer[]>([])
const selectedId = ref<string | null>(null)
const saving = ref(false)
const importingBg = ref(false)
const error = ref('')
const canvasEl = ref<HTMLCanvasElement | null>(null)
const previewBox = ref<HTMLElement | null>(null)

const selectedLayer = computed(() => layers.value.find((l) => l.id === selectedId.value) ?? null)

const fonts = [
  'Georgia, serif',
  'Palatino Linotype, Palatino, serif',
  'Trebuchet MS, sans-serif',
  'Segoe UI, sans-serif',
  'Courier New, monospace',
]

function uid() {
  return `L${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function addText() {
  const layer: EditorLayer = {
    id: uid(),
    kind: 'text',
    text: 'Nova frase',
    fontFamily: fonts[0]!,
    fontSize: 48,
    color: '#f5ebe0',
    x: 0.5,
    y: 0.72,
    scale: 1,
  }
  layers.value.push(layer)
  selectedId.value = layer.id
  void paint()
}

function addLogo(relativePath: string) {
  const layer: EditorLayer = {
    id: uid(),
    kind: 'logo',
    logoRelativePath: relativePath,
    fontFamily: fonts[0]!,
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

async function paint() {
  const canvas = canvasEl.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const W = 1920
  const H = 1080
  canvas.width = W
  canvas.height = H

  ctx.fillStyle = '#1a1410'
  ctx.fillRect(0, 0, W, H)

  if (bgRelativePath.value.trim()) {
    try {
      const bg = await loadImage(resolveMediaUrl(bgRelativePath.value))
      ctx.drawImage(bg, 0, 0, W, H)
    } catch {
      // keep solid bg
    }
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, H)
    g.addColorStop(0, '#2a1f1a')
    g.addColorStop(1, '#5c3d2e')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
  }

  for (const layer of layers.value) {
    if (layer.kind === 'text') {
      ctx.save()
      ctx.fillStyle = layer.color
      ctx.font = `${Math.round(layer.fontSize * layer.scale)}px ${layer.fontFamily}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.shadowColor = 'rgba(0,0,0,0.45)'
      ctx.shadowBlur = 8
      ctx.fillText(layer.text || '', W * layer.x, H * layer.y)
      ctx.restore()
    } else if (layer.kind === 'logo' && layer.logoRelativePath) {
      try {
        const logo = await loadImage(resolveMediaUrl(layer.logoRelativePath))
        const targetW = W * 0.22 * layer.scale
        const ratio = targetW / logo.width
        const tw = targetW
        const th = logo.height * ratio
        ctx.drawImage(logo, W * layer.x - tw / 2, H * layer.y - th / 2, tw, th)
      } catch {
        // skip
      }
    }
  }
}

function onCanvasPointer(event: PointerEvent) {
  const canvas = canvasEl.value
  const box = previewBox.value
  if (!canvas || !box || !selectedLayer.value) return
  const rect = canvas.getBoundingClientRect()
  const x = (event.clientX - rect.left) / rect.width
  const y = (event.clientY - rect.top) / rect.height
  selectedLayer.value.x = Math.min(0.98, Math.max(0.02, x))
  selectedLayer.value.y = Math.min(0.98, Math.max(0.02, y))
  void paint()
}

function selectBackground(relativePath: string) {
  bgRelativePath.value = relativePath
  void paint()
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

async function save() {
  const api = getDesktopBridge()?.papelDeParede
  if (!api?.saveComposed) {
    error.value = 'Reinicie o app para salvar (preload desatualizado).'
    return
  }
  saving.value = true
  error.value = ''
  try {
    await paint()
    const pngBase64 = canvasEl.value?.toDataURL('image/png') ?? ''
    const result = await api.saveComposed({
      title: title.value.trim() || 'papel-composto',
      pngBase64,
      fileName: props.editFileName || undefined,
      design: {
        title: title.value,
        bgRelativePath: bgRelativePath.value || null,
        layers: layers.value,
      },
    })
    if (!result?.ok || !result.fileName) {
      error.value = 'Não foi possível salvar.'
      return
    }
    emit('saved', result.fileName)
    emit('close')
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
    layers?: EditorLayer[]
  }
  title.value = result.title || design.title || title.value
  bgRelativePath.value = design.bgRelativePath ?? ''
  layers.value = Array.isArray(design.layers) ? design.layers : []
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
      layers.value = []
      selectedId.value = null
      addText()
    }
    await nextTick()
    void paint()
  },
)

watch([bgRelativePath, layers], () => {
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
          <canvas
            ref="canvasEl"
            class="wp-editor__canvas"
            @pointerdown="onCanvasPointer"
          />
          <p class="wp-editor__hint">Clique no preview para posicionar a camada selecionada</p>

          <section class="wp-editor__bg-section" aria-label="Fundos padrão">
            <div class="wp-editor__bg-head">
              <h4>Fundos padrão</h4>
              <button
                type="button"
                class="wp-editor__btn wp-editor__btn--tiny"
                :disabled="importingBg"
                @click="addCustomBackground"
              >
                <i class="ti ti-folder-open" aria-hidden="true" />
                {{ importingBg ? 'Abrindo…' : 'Do disco' }}
              </button>
            </div>
            <div class="wp-editor__thumbs">
              <button
                type="button"
                class="wp-editor__thumb"
                :class="{ 'is-on': !bgRelativePath }"
                title="Gradiente suave"
                @click="selectBackground('')"
              >
                <span class="wp-editor__thumb-grad" aria-hidden="true" />
                <span class="wp-editor__thumb-label">Gradiente</span>
              </button>
              <button
                v-for="item in [...systemFiles, ...userFiles]"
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
            v-if="galleryFiles.length"
            class="wp-editor__bg-section"
            aria-label="Galeria"
          >
            <h4>Galeria</h4>
            <div class="wp-editor__thumbs">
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

          <div class="wp-editor__actions-row">
            <button type="button" class="wp-editor__btn" @click="addText">+ Frase</button>
            <button
              type="button"
              class="wp-editor__btn"
              :disabled="!logoFiles.length"
              @click="logoFiles[0] && addLogo(logoFiles[0].relativePath)"
            >
              + Logo
            </button>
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

          <div v-if="selectedLayer" class="wp-editor__layer">
            <template v-if="selectedLayer.kind === 'text'">
              <label class="wp-editor__field">
                <span>Texto</span>
                <textarea v-model="selectedLayer.text" rows="2" />
              </label>
              <label class="wp-editor__field">
                <span>Fonte</span>
                <select v-model="selectedLayer.fontFamily">
                  <option v-for="f in fonts" :key="f" :value="f">{{ f.split(',')[0] }}</option>
                </select>
              </label>
              <label class="wp-editor__field">
                <span>Tamanho ({{ selectedLayer.fontSize }})</span>
                <input v-model.number="selectedLayer.fontSize" type="range" min="18" max="120">
              </label>
              <label class="wp-editor__field">
                <span>Cor</span>
                <input v-model="selectedLayer.color" type="color">
              </label>
            </template>
            <label class="wp-editor__field">
              <span>Escala ({{ selectedLayer.scale.toFixed(2) }})</span>
              <input v-model.number="selectedLayer.scale" type="range" min="0.3" max="2.5" step="0.05">
            </label>
            <button type="button" class="wp-editor__btn wp-editor__btn--danger" @click="removeSelected">
              Remover camada
            </button>
          </div>

          <ul class="wp-editor__layers">
            <li
              v-for="layer in layers"
              :key="layer.id"
            >
              <button
                type="button"
                :class="{ 'is-on': layer.id === selectedId }"
                @click="selectedId = layer.id; paint()"
              >
                {{ layer.kind === 'text' ? (layer.text || 'Texto') : 'Logo' }}
              </button>
            </li>
          </ul>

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
  /* Tamanho pedido (retângulo de referência na tela). */
  width: 90vw;
  height: 80vh;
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

.wp-editor__canvas {
  width: 100%;
  height: auto;
  aspect-ratio: 16 / 9;
  max-height: calc(80vh - 16rem);
  border-radius: 0.75rem;
  background: #111;
  cursor: crosshair;
  touch-action: none;
  flex: 0 0 auto;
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
}

.wp-editor__thumb-grad {
  background: linear-gradient(180deg, #2a1f1a 0%, #5c3d2e 100%);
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

.wp-editor__actions-row,
.wp-editor__footer {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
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

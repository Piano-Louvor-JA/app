<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { getDesktopBridge } from '@shared/services/desktop-bridge'
import PageBackStack from '@shared/components/PageBackStack.vue'
import { FUNDOS_MUSICAIS_DEFAULTS } from '../services/fundos-musicais-manifest'

type ListedFile = { fileName: string; bytes: number; modifiedAt: number }

const router = useRouter()
const bridge = getDesktopBridge()
const loading = ref(false)
const busyId = ref<string | null>(null)
const youtubeUrl = ref('')
const message = ref('')
const systemFiles = ref<ListedFile[]>([])
const userFiles = ref<ListedFile[]>([])

const systemSet = computed(() => new Set(systemFiles.value.map((f) => f.fileName)))
const pendingDefaults = computed(() =>
  FUNDOS_MUSICAIS_DEFAULTS.filter((item) => !systemSet.value.has(item.fileName)),
)

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0 B'
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / (1024 * 1024)).toFixed(1)} MB`
}

async function reload() {
  if (!bridge?.fundosMusicais?.list) return
  loading.value = true
  try {
    const result = await bridge.fundosMusicais.list()
    if (result?.ok) {
      systemFiles.value = result.systemFiles ?? []
      userFiles.value = result.userFiles ?? []
    }
  } finally {
    loading.value = false
  }
}

async function downloadOne(fileName: string, remotePath: string) {
  if (!bridge?.fundosMusicais?.downloadSystem) return
  busyId.value = fileName
  message.value = ''
  try {
    const result = await bridge.fundosMusicais.downloadSystem(remotePath, fileName)
    message.value = result?.ok ? `Baixado: ${fileName}` : `Falha ao baixar ${fileName}`
    await reload()
  } finally {
    busyId.value = null
  }
}

async function downloadAll() {
  if (!bridge?.fundosMusicais?.downloadSystem) return
  busyId.value = 'all'
  message.value = ''
  try {
    for (const item of pendingDefaults.value) {
      // Sequencial para não sobrecarregar a API local em conexões lentas.
      const result = await bridge.fundosMusicais.downloadSystem(item.remotePath, item.fileName)
      if (!result?.ok) {
        message.value = `Falhou em: ${item.fileName}`
        break
      }
    }
    if (!message.value) message.value = 'Download concluído.'
    await reload()
  } finally {
    busyId.value = null
  }
}

async function importUserFile() {
  if (!bridge?.fundosMusicais?.importUserFile) return
  busyId.value = 'import-file'
  message.value = ''
  try {
    const result = await bridge.fundosMusicais.importUserFile()
    if (!result?.ok) {
      if (result?.reason === 'cancelled') return
      message.value = 'Falha ao importar arquivo.'
      return
    }
    message.value = result.fileName ? `Importado: ${result.fileName}` : 'Arquivo importado.'
    await reload()
  } finally {
    busyId.value = null
  }
}

async function importYoutube() {
  if (!bridge?.fundosMusicais?.importUserYoutube) return
  const value = youtubeUrl.value.trim()
  if (!value) {
    message.value = 'Cole uma URL do YouTube.'
    return
  }
  busyId.value = 'import-youtube'
  message.value = ''
  try {
    const result = await bridge.fundosMusicais.importUserYoutube(value)
    if (!result?.ok) {
      message.value = `Falha ao importar YouTube (${result?.reason ?? 'erro'}).`
      return
    }
    youtubeUrl.value = ''
    message.value = 'YouTube importado para os fundos do usuário.'
    await reload()
  } finally {
    busyId.value = null
  }
}

onMounted(() => {
  void reload()
})
</script>

<template>
  <section class="fundos-view">
    <header class="fundos-view__header">
      <PageBackStack>
        <button type="button" class="fundos-view__back" @click="router.push({ name: 'albums' })">
          <i class="ti ti-arrow-left" aria-hidden="true" />
        </button>
      </PageBackStack>
      <div>
        <h1 class="fundos-view__title">Fundos Musicais</h1>
        <p class="fundos-view__subtitle">Defaults do sistema e fundos personalizados do usuário.</p>
      </div>
    </header>

    <div class="fundos-view__actions">
      <button type="button" class="fundos-view__btn" :disabled="busyId !== null || pendingDefaults.length === 0" @click="downloadAll">
        <i class="ti ti-cloud-download" aria-hidden="true" />
        Baixar todos os defaults
      </button>
      <button type="button" class="fundos-view__btn" :disabled="busyId !== null" @click="importUserFile">
        <i class="ti ti-file-import" aria-hidden="true" />
        Adicionar arquivo do computador
      </button>
    </div>

    <div class="fundos-view__youtube">
      <input v-model="youtubeUrl" type="url" placeholder="https://www.youtube.com/watch?v=..." />
      <button type="button" class="fundos-view__btn" :disabled="busyId !== null" @click="importYoutube">
        <i class="ti ti-brand-youtube" aria-hidden="true" />
        Adicionar do YouTube
      </button>
    </div>

    <p v-if="message" class="fundos-view__message">{{ message }}</p>
    <p v-if="loading" class="fundos-view__loading">Atualizando lista...</p>

    <div class="fundos-view__grid">
      <article class="fundos-view__card">
        <h2>Fundos padrões (sistema)</h2>
        <ul class="fundos-view__list">
          <li v-for="item in FUNDOS_MUSICAIS_DEFAULTS" :key="item.id">
            <div>
              <strong>{{ item.title }}</strong>
              <small>{{ item.fileName }}</small>
            </div>
            <button
              v-if="!systemSet.has(item.fileName)"
              type="button"
              class="fundos-view__mini-btn"
              :disabled="busyId !== null"
              @click="downloadOne(item.fileName, item.remotePath)"
            >
              Baixar
            </button>
            <span v-else class="fundos-view__done">Disponível</span>
          </li>
        </ul>
      </article>

      <article class="fundos-view__card">
        <h2>Fundos do usuário</h2>
        <ul class="fundos-view__list">
          <li v-for="file in userFiles" :key="file.fileName">
            <div>
              <strong>{{ file.fileName }}</strong>
              <small>{{ formatBytes(file.bytes) }}</small>
            </div>
          </li>
          <li v-if="userFiles.length === 0">
            <small>Nenhum fundo personalizado ainda.</small>
          </li>
        </ul>
      </article>
    </div>
  </section>
</template>

<style scoped>
.fundos-view { padding: 16px; display: grid; gap: 16px; }
.fundos-view__header { display: flex; align-items: center; gap: 12px; }
.fundos-view__title { margin: 0; }
.fundos-view__subtitle { margin: 0; opacity: .8; }
.fundos-view__actions, .fundos-view__youtube { display: flex; gap: 8px; flex-wrap: wrap; }
.fundos-view__youtube input { min-width: 280px; padding: 8px 10px; border-radius: 8px; border: 1px solid #3a3a4f; background: #171723; color: #fff; }
.fundos-view__btn, .fundos-view__mini-btn, .fundos-view__back { border: 1px solid #3a3a4f; background: #1f1f2c; color: #fff; border-radius: 8px; padding: 8px 12px; cursor: pointer; }
.fundos-view__btn:disabled, .fundos-view__mini-btn:disabled { opacity: .6; cursor: not-allowed; }
.fundos-view__message { margin: 0; color: #8fd1ff; }
.fundos-view__loading { margin: 0; opacity: .8; }
.fundos-view__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 12px; }
.fundos-view__card { border: 1px solid #2f2f45; border-radius: 12px; padding: 12px; background: #141420; }
.fundos-view__card h2 { margin: 0 0 8px; font-size: 1rem; }
.fundos-view__list { margin: 0; padding: 0; list-style: none; display: grid; gap: 8px; }
.fundos-view__list li { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.fundos-view__list strong { display: block; }
.fundos-view__list small { opacity: .75; }
.fundos-view__done { font-size: .8rem; color: #7fd391; }
</style>

<script setup lang="ts">
import { ref } from 'vue'
import { storeToRefs } from 'pinia'

import { appConfirm } from '@shared/composables/useAppConfirm'
import { resolveMediaUrl } from '@shared/services/workspace-api'

import { useFundosVideoStore, type FundoVideoItem } from '../stores/useFundosVideoStore'

defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const store = useFundosVideoStore()
const { systemItems, userItems, downloading, importing, message, projectingPath } = storeToRefs(store)
const youtubeUrl = ref('')

function thumbUrl(item: FundoVideoItem) {
  // #t=: o navegador mostra um quadro do meio do loop, não o primeiro (preto).
  // ?v=: arquivo trocado (ex.: reconvertido) não reaproveita o cache antigo.
  return `${resolveMediaUrl(item.relativePath)}?v=${Math.round(item.modifiedAt)}#t=4`
}

function isDownloading(item: FundoVideoItem) {
  return item.fileName in downloading.value
}

function downloadLabel(item: FundoVideoItem) {
  const percent = downloading.value[item.fileName]
  return percent == null ? 'Baixando…' : `Baixando ${percent}%`
}

async function onDelete(item: FundoVideoItem) {
  const confirmed = await appConfirm({
    title: `Excluir "${item.title}"?`,
    message:
      item.scope === 'system'
        ? 'O vídeo sai só deste computador. Você pode baixar de novo quando quiser.'
        : 'O vídeo será apagado deste computador.',
    confirmLabel: 'Excluir',
    cancelLabel: 'Cancelar',
    danger: true,
  })
  if (confirmed) await store.remove(item)
}

async function onYoutube() {
  const url = youtubeUrl.value.trim()
  if (!url) return
  const fileName = await store.importYoutube(url)
  if (fileName) youtubeUrl.value = ''
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fundo-video-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fundo-video-dialog-title"
      data-testid="fundos-video-dialog"
      @click.self="emit('close')"
      @keydown.esc="emit('close')"
    >
      <div class="fundo-video-dialog__panel">
        <header class="fundo-video-dialog__head">
          <div>
            <h2 id="fundo-video-dialog-title" class="fundo-video-dialog__title">
              <i class="ti ti-movie" aria-hidden="true" />
              Vídeo de fundo
            </h2>
            <p class="fundo-video-dialog__hint">
              Projetado em loop e sem som, por baixo do que estiver na tela, enquanto o fundo musical toca.
            </p>
          </div>
          <button type="button" class="fundo-video-dialog__close" aria-label="Fechar" @click="emit('close')">
            <i class="ti ti-x" aria-hidden="true" />
          </button>
        </header>

        <div class="fundo-video-dialog__body">
          <h3 class="fundo-video-dialog__section">
            Padrões do sistema
          </h3>
          <ul class="fundo-video-dialog__grid">
            <li
              v-for="item in systemItems"
              :key="item.key"
              class="fundo-video-card"
              :class="{ 'fundo-video-card--active': projectingPath === item.relativePath }"
              :data-testid="`fundo-video-${item.key}`"
            >
              <div class="fundo-video-card__thumb" :style="item.downloaded ? undefined : { background: item.swatch ?? undefined }">
                <video
                  v-if="item.downloaded"
                  :src="thumbUrl(item)"
                  muted
                  preload="metadata"
                  playsinline
                />
                <span v-if="projectingPath === item.relativePath" class="fundo-video-card__live">
                  <i class="ti ti-broadcast" aria-hidden="true" /> Projetando
                </span>
              </div>
              <div class="fundo-video-card__info">
                <strong>{{ item.title }}</strong>
                <div class="fundo-video-card__actions">
                  <template v-if="item.downloaded">
                    <button
                      type="button"
                      class="fundo-video-card__btn fundo-video-card__btn--primary"
                      data-testid="fundo-video-toggle"
                      @click="store.toggle(item)"
                    >
                      <i :class="projectingPath === item.relativePath ? 'ti ti-player-stop' : 'ti ti-device-tv'" aria-hidden="true" />
                      {{ projectingPath === item.relativePath ? 'Parar' : 'Projetar' }}
                    </button>
                    <button
                      type="button"
                      class="fundo-video-card__icon"
                      title="Excluir do computador"
                      aria-label="Excluir do computador"
                      @click="onDelete(item)"
                    >
                      <i class="ti ti-trash" aria-hidden="true" />
                    </button>
                  </template>
                  <template v-else-if="isDownloading(item)">
                    <span class="fundo-video-card__status">{{ downloadLabel(item) }}</span>
                    <button
                      type="button"
                      class="fundo-video-card__icon"
                      title="Cancelar download"
                      aria-label="Cancelar download"
                      @click="store.cancelDownload(item)"
                    >
                      <i class="ti ti-x" aria-hidden="true" />
                    </button>
                  </template>
                  <button
                    v-else
                    type="button"
                    class="fundo-video-card__btn"
                    data-testid="fundo-video-download"
                    @click="store.downloadSystem(item)"
                  >
                    <i class="ti ti-cloud-download" aria-hidden="true" />
                    Baixar
                  </button>
                </div>
              </div>
            </li>
          </ul>

          <h3 class="fundo-video-dialog__section">
            Meus vídeos
          </h3>
          <ul v-if="userItems.length" class="fundo-video-dialog__grid">
            <li
              v-for="item in userItems"
              :key="item.key"
              class="fundo-video-card"
              :class="{ 'fundo-video-card--active': projectingPath === item.relativePath }"
              :data-testid="`fundo-video-${item.key}`"
            >
              <div class="fundo-video-card__thumb">
                <video :src="thumbUrl(item)" muted preload="metadata" playsinline />
                <span v-if="projectingPath === item.relativePath" class="fundo-video-card__live">
                  <i class="ti ti-broadcast" aria-hidden="true" /> Projetando
                </span>
              </div>
              <div class="fundo-video-card__info">
                <strong :title="item.title">{{ item.title }}</strong>
                <div class="fundo-video-card__actions">
                  <button
                    type="button"
                    class="fundo-video-card__btn fundo-video-card__btn--primary"
                    data-testid="fundo-video-toggle"
                    @click="store.toggle(item)"
                  >
                    <i :class="projectingPath === item.relativePath ? 'ti ti-player-stop' : 'ti ti-device-tv'" aria-hidden="true" />
                    {{ projectingPath === item.relativePath ? 'Parar' : 'Projetar' }}
                  </button>
                  <button
                    type="button"
                    class="fundo-video-card__icon"
                    title="Excluir"
                    aria-label="Excluir"
                    @click="onDelete(item)"
                  >
                    <i class="ti ti-trash" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </li>
          </ul>
          <p v-else class="fundo-video-dialog__empty">
            Nenhum vídeo seu ainda.
          </p>

          <div class="fundo-video-dialog__add">
            <button
              type="button"
              class="fundo-video-dialog__add-btn"
              :disabled="importing"
              data-testid="fundo-video-import-file"
              @click="store.importFile()"
            >
              <i class="ti ti-file-plus" aria-hidden="true" />
              Adicionar vídeo do computador
            </button>
            <form class="fundo-video-dialog__yt" @submit.prevent="onYoutube">
              <input
                v-model="youtubeUrl"
                type="url"
                class="fundo-video-dialog__input"
                placeholder="https://www.youtube.com/watch?v=…"
                aria-label="Link do YouTube"
                :disabled="importing"
              >
              <button
                type="submit"
                class="fundo-video-dialog__add-btn"
                :disabled="importing || !youtubeUrl.trim()"
                data-testid="fundo-video-import-youtube"
              >
                <i class="ti ti-brand-youtube" aria-hidden="true" />
                Adicionar do YouTube
              </button>
            </form>
          </div>

          <p v-if="message" class="fundo-video-dialog__message" role="status">
            {{ message }}
          </p>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.fundo-video-dialog {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: grid;
  place-items: center;
  padding: 1.5rem;
  background: rgb(0 0 0 / 0.55);
  backdrop-filter: blur(4px);
}

.fundo-video-dialog__panel {
  width: min(960px, 100%);
  max-height: min(86vh, 820px);
  display: flex;
  flex-direction: column;
  border: 1px solid var(--ds-color-outline, rgb(255 255 255 / 0.08));
  border-radius: 1rem;
  background: var(--ds-color-surface-card, #201f1f);
  color: var(--ds-color-on-surface, #e8e4df);
  box-shadow: 0 24px 60px rgb(0 0 0 / 0.5);
  overflow: hidden;
}

.fundo-video-dialog__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  padding: 1rem 1.25rem 0.75rem;
  border-bottom: 1px solid var(--ds-color-outline, rgb(255 255 255 / 0.08));
}

.fundo-video-dialog__title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  font-size: 1.15rem;
  font-weight: 700;

  .ti {
    color: var(--ds-color-primary);
  }
}

.fundo-video-dialog__hint {
  margin: 0.25rem 0 0;
  font-size: 0.85rem;
  color: var(--ds-color-on-surface-variant, #bdb6ae);
}

.fundo-video-dialog__close {
  border: 0;
  background: transparent;
  color: inherit;
  font-size: 1.25rem;
  cursor: pointer;
  padding: 0.25rem;
  border-radius: 0.5rem;

  &:hover {
    background: rgb(255 255 255 / 0.06);
  }
}

.fundo-video-dialog__body {
  overflow: auto;
  padding: 0.75rem 1.25rem 1.25rem;
}

.fundo-video-dialog__section {
  margin: 0.5rem 0 0.6rem;
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ds-color-on-surface-variant, #bdb6ae);
}

.fundo-video-dialog__grid {
  list-style: none;
  margin: 0 0 1rem;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 0.75rem;
}

.fundo-video-card {
  display: flex;
  flex-direction: column;
  height: 100%;
  border: 1px solid var(--ds-color-outline, rgb(255 255 255 / 0.08));
  border-radius: 0.75rem;
  overflow: hidden;
  background: rgb(0 0 0 / 0.15);

  &--active {
    border-color: var(--ds-color-primary);
    box-shadow: 0 0 0 1px var(--ds-color-primary);
  }
}

.fundo-video-card__thumb {
  position: relative;
  flex-shrink: 0;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  background: #000;

  /* Absoluto: o tamanho do vídeo (antes de carregar) não altera o card. */
  video {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
}

.fundo-video-card__live {
  position: absolute;
  z-index: 1;
  left: 0.5rem;
  top: 0.5rem;
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.15rem 0.5rem;
  border-radius: 999px;
  background: var(--ds-color-primary);
  color: var(--ds-color-on-primary, #1b1b1b);
  font-size: 0.72rem;
  font-weight: 700;
}

.fundo-video-card__info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.6rem 0.7rem 0.7rem;

  strong {
    font-size: 0.92rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.fundo-video-card__actions {
  margin-top: auto;
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.fundo-video-card__btn,
.fundo-video-dialog__add-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.35rem 0.7rem;
  border: 1px solid var(--ds-color-outline, rgb(255 255 255 / 0.12));
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.85rem;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: rgb(255 255 255 / 0.06);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.fundo-video-card__btn--primary {
  border-color: color-mix(in srgb, var(--ds-color-primary) 40%, transparent);
  background: color-mix(in srgb, var(--ds-color-primary) 14%, transparent);
  color: var(--ds-color-primary);
}

.fundo-video-card__icon {
  margin-left: auto;
  border: 0;
  background: transparent;
  color: var(--ds-color-on-surface-variant, #bdb6ae);
  padding: 0.3rem;
  border-radius: 0.5rem;
  cursor: pointer;

  &:hover {
    background: rgb(255 255 255 / 0.06);
    color: inherit;
  }
}

.fundo-video-card__status {
  font-size: 0.82rem;
  color: var(--ds-color-on-surface-variant, #bdb6ae);
}

.fundo-video-dialog__empty {
  margin: 0 0 1rem;
  font-size: 0.85rem;
  color: var(--ds-color-on-surface-variant, #bdb6ae);
}

.fundo-video-dialog__add {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}

.fundo-video-dialog__yt {
  flex: 1 1 360px;
  display: flex;
  gap: 0.5rem;
}

.fundo-video-dialog__input {
  flex: 1;
  min-width: 0;
  padding: 0.4rem 0.75rem;
  border: 1px solid var(--ds-color-outline, rgb(255 255 255 / 0.12));
  border-radius: 0.6rem;
  background: rgb(0 0 0 / 0.2);
  color: inherit;
  font: inherit;
  font-size: 0.88rem;
}

.fundo-video-dialog__message {
  margin: 0.75rem 0 0;
  font-size: 0.85rem;
  color: var(--ds-color-on-surface-variant, #bdb6ae);
}
</style>

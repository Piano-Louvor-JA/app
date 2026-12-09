<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'

import { GlassCard } from '@design-system/index'
import { resolveMediaUrl } from '@shared/services/workspace-api'
import { appConfirm } from '@shared/composables/useAppConfirm'
import SettingsToggle from './SettingsToggle.vue'
import WallpaperEditorDialog from './WallpaperEditorDialog.vue'
import { useWallpaperProjectionStore } from '../stores/useWallpaperProjectionStore'
import type { PapelDeParedeFileInfo } from '@shared/types/desktop-bridge'

const store = useWallpaperProjectionStore()
const {
  systemFiles,
  userFiles,
  composedFiles,
  prefs,
  loading,
  message,
  selected,
  isProjecting,
} = storeToRefs(store)

const editorOpen = ref(false)
const editFileName = ref<string | null>(null)

onMounted(() => {
  void store.reload()
})

async function onSelect(item: PapelDeParedeFileInfo) {
  await store.selectWallpaper(item)
}

async function onDeleteUser(item: PapelDeParedeFileInfo) {
  const ok = await appConfirm({
    title: 'Excluir papel de parede',
    message: `Excluir “${item.fileName}”?`,
    confirmLabel: 'Excluir',
    cancelLabel: 'Cancelar',
    danger: true,
  })
  if (!ok) return
  await store.deleteUser(item.fileName)
}

async function onDeleteComposed(item: PapelDeParedeFileInfo) {
  const ok = await appConfirm({
    title: 'Excluir papel composto',
    message: `Excluir “${item.fileName}”?`,
    confirmLabel: 'Excluir',
    cancelLabel: 'Cancelar',
    danger: true,
  })
  if (!ok) return
  await store.deleteComposed(item.fileName)
}

function openEditor(fileName?: string | null) {
  editFileName.value = fileName ?? null
  editorOpen.value = true
}

async function onSaved(fileName: string) {
  await store.reload()
  const item = composedFiles.value.find((f) => f.fileName === fileName)
  if (item) {
    await store.selectWallpaper(item)
    store.message = `Salvo em Criados no editor: ${item.fileName}`
  } else {
    store.message = 'Papel salvo, mas a lista não atualizou. Clique em Atualizar.'
  }
}
</script>

<template>
  <GlassCard class="wallpaper-card" elevated>
    <div class="wallpaper-card__accent" aria-hidden="true" />

    <div class="wallpaper-card__header">
      <div class="wallpaper-card__heading">
        <i class="ti ti-photo wallpaper-card__icon" aria-hidden="true" />
        <div>
          <h3 class="wallpaper-card__title">Papel de parede</h3>
          <p class="wallpaper-card__subtitle">
            Camada base da projeção. Outros módulos ficam por cima; o papel permanece até você retirar.
          </p>
        </div>
      </div>
    </div>

    <div class="wallpaper-card__row">
      <button
        type="button"
        class="wallpaper-card__label-btn"
        @click="store.setAutoStart(!prefs.autoStart)"
      >
        Projetar ao iniciar o Piano
      </button>
      <SettingsToggle
        :model-value="prefs.autoStart"
        label="Projetar ao iniciar o Piano"
        @update:model-value="store.setAutoStart"
      />
    </div>

    <div class="wallpaper-card__toolbar">
      <button
        type="button"
        class="wallpaper-card__btn"
        :class="isProjecting ? 'wallpaper-card__btn--stop' : 'wallpaper-card__btn--primary'"
        :disabled="!selected || loading"
        :aria-pressed="isProjecting"
        @click="store.toggleWallpaper()"
      >
        <i
          class="ti"
          :class="isProjecting ? 'ti-projector-off' : 'ti-projector'"
          aria-hidden="true"
        />
        {{ isProjecting ? 'Retirar projeção' : 'Projetar agora' }}
      </button>
      <button type="button" class="wallpaper-card__btn" :disabled="loading" @click="store.importUser()">
        <i class="ti ti-upload" aria-hidden="true" />
        Adicionar imagem
      </button>
      <button type="button" class="wallpaper-card__btn" :disabled="loading" @click="openEditor()">
        <i class="ti ti-palette" aria-hidden="true" />
        Criar / editar
      </button>
      <button type="button" class="wallpaper-card__btn" :disabled="loading" @click="store.reload()">
        Atualizar
      </button>
    </div>

    <p v-if="message" class="wallpaper-card__message">{{ message }}</p>
    <p v-if="loading" class="wallpaper-card__message">Carregando…</p>

    <section class="wallpaper-card__section">
      <h4>Padrões</h4>
      <div class="wallpaper-card__grid">
        <button
          v-for="item in systemFiles"
          :key="item.id"
          type="button"
          class="wallpaper-card__thumb"
          :class="{ 'is-selected': prefs.selectedId === item.id }"
          @click="onSelect(item)"
        >
          <img :src="resolveMediaUrl(item.relativePath)" :alt="item.fileName">
          <span>{{ item.fileName.replace(/\.[^.]+$/, '') }}</span>
        </button>
      </div>
    </section>

    <section class="wallpaper-card__section">
      <h4>Seus papéis</h4>
      <div v-if="!userFiles.length" class="wallpaper-card__empty">Nenhuma imagem do usuário ainda.</div>
      <div v-else class="wallpaper-card__grid">
        <div
          v-for="item in userFiles"
          :key="item.id"
          class="wallpaper-card__thumb-wrap"
        >
          <button
            type="button"
            class="wallpaper-card__thumb"
            :class="{ 'is-selected': prefs.selectedId === item.id }"
            @click="onSelect(item)"
          >
            <img :src="resolveMediaUrl(item.relativePath)" :alt="item.fileName">
            <span>{{ item.fileName }}</span>
          </button>
          <button
            type="button"
            class="wallpaper-card__mini-danger"
            title="Excluir"
            aria-label="Excluir"
            @click="onDeleteUser(item)"
          >
            <i class="ti ti-trash" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>

    <section class="wallpaper-card__section">
      <h4>Criados no editor</h4>
      <div v-if="!composedFiles.length" class="wallpaper-card__empty">Nenhum papel composto ainda.</div>
      <div v-else class="wallpaper-card__grid">
        <div
          v-for="item in composedFiles"
          :key="item.id"
          class="wallpaper-card__thumb-wrap"
        >
          <button
            type="button"
            class="wallpaper-card__thumb"
            :class="{ 'is-selected': prefs.selectedId === item.id }"
            @click="onSelect(item)"
          >
            <img :src="resolveMediaUrl(item.relativePath)" :alt="item.fileName">
            <span>{{ item.fileName }}</span>
          </button>
          <button
            type="button"
            class="wallpaper-card__mini"
            title="Editar"
            aria-label="Editar"
            @click="openEditor(item.fileName)"
          >
            <i class="ti ti-pencil" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="wallpaper-card__mini-danger"
            title="Excluir"
            aria-label="Excluir"
            @click="onDeleteComposed(item)"
          >
            <i class="ti ti-trash" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>

    <WallpaperEditorDialog
      :open="editorOpen"
      :edit-file-name="editFileName"
      @close="editorOpen = false"
      @saved="onSaved"
    />
  </GlassCard>
</template>

<style scoped lang="scss">
.wallpaper-card {
  position: relative;
  padding: 1.5rem 1.5rem 1.25rem;
  overflow: hidden;
}

.wallpaper-card__accent {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 4px;
  background: color-mix(in srgb, var(--ds-color-primary) 80%, #fff);
}

.wallpaper-card__header {
  margin-bottom: 1rem;
}

.wallpaper-card__heading {
  display: flex;
  gap: 0.75rem;
  align-items: flex-start;
}

.wallpaper-card__icon {
  font-size: 1.4rem;
  margin-top: 0.15rem;
  color: color-mix(in srgb, var(--ds-color-primary) 80%, #fff);
}

.wallpaper-card__title {
  margin: 0;
  font-size: 1.15rem;
}

.wallpaper-card__subtitle {
  margin: 0.25rem 0 0;
  opacity: 0.8;
  font-size: 0.9rem;
  line-height: 1.4;
}

.wallpaper-card__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1rem;
}

.wallpaper-card__label-btn {
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  font-size: 0.95rem;
}

.wallpaper-card__toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-bottom: 1rem;
}

.wallpaper-card__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  border: 1px solid color-mix(in srgb, #fff 16%, transparent);
  border-radius: 0.55rem;
  background: color-mix(in srgb, var(--ds-color-surface-card) 85%, #000);
  color: inherit;
  padding: 0.5rem 0.8rem;
  cursor: pointer;

  &--primary {
    background: color-mix(in srgb, var(--ds-color-primary) 42%, #2a211c);
    border-color: color-mix(in srgb, var(--ds-color-primary) 55%, transparent);
  }

  &--stop {
    background: color-mix(in srgb, #8b3a32 55%, #2a211c);
    border-color: color-mix(in srgb, #c87a72 55%, transparent);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.wallpaper-card__message {
  margin: 0 0 0.75rem;
  font-size: 0.85rem;
  opacity: 0.85;
}

.wallpaper-card__section {
  margin-top: 1rem;

  h4 {
    margin: 0 0 0.6rem;
    font-size: 0.95rem;
  }
}

.wallpaper-card__empty {
  font-size: 0.85rem;
  opacity: 0.7;
}

.wallpaper-card__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
  gap: 0.65rem;
}

.wallpaper-card__thumb-wrap {
  position: relative;
}

.wallpaper-card__thumb {
  width: 100%;
  border: 2px solid transparent;
  border-radius: 0.65rem;
  overflow: hidden;
  background: #111;
  color: inherit;
  padding: 0;
  cursor: pointer;
  text-align: left;

  img {
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    object-fit: cover;
  }

  span {
    display: block;
    padding: 0.35rem 0.45rem 0.5rem;
    font-size: 0.72rem;
    line-height: 1.25;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &.is-selected {
    border-color: color-mix(in srgb, var(--ds-color-primary) 75%, #fff);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--ds-color-primary) 40%, transparent);
  }
}

.wallpaper-card__mini,
.wallpaper-card__mini-danger {
  position: absolute;
  top: 0.35rem;
  width: 1.7rem;
  height: 1.7rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, #fff 20%, transparent);
  background: rgb(0 0 0 / 0.55);
  color: #fff;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.wallpaper-card__mini {
  right: 2.2rem;
}

.wallpaper-card__mini-danger {
  right: 0.35rem;
  border-color: #b77b76;
}
</style>

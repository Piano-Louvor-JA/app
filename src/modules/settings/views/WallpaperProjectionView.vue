<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

import { getDesktopBridge } from '@shared/services/desktop-bridge'
import { resolveMediaUrl } from '@shared/services/workspace-api'

const PREFS_RECORD = 'papel-de-parede-prefs'
const imageUrl = ref('')
const title = ref('Papel de parede')
let pollTimer: ReturnType<typeof setInterval> | null = null

async function refresh() {
  const bridge = getDesktopBridge()
  const prefs = await bridge?.workspace?.getRecord<{
    selectedRelativePath?: string | null
  }>(PREFS_RECORD)
  const relative = prefs?.selectedRelativePath?.trim()
  if (!relative) {
    imageUrl.value = ''
    return
  }
  imageUrl.value = resolveMediaUrl(relative)
  const name = relative.split('/').pop() ?? ''
  title.value = name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ')
}

onMounted(() => {
  void refresh()
  pollTimer = setInterval(() => {
    void refresh()
  }, 1500)
})

onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer)
})
</script>

<template>
  <div class="wallpaper-projection" aria-label="Papel de parede de projeção">
    <img
      v-if="imageUrl"
      class="wallpaper-projection__img"
      :src="imageUrl"
      :alt="title"
    >
    <div
      v-else
      class="wallpaper-projection__empty"
    >
      Sem papel de parede selecionado
    </div>
  </div>
</template>

<style scoped lang="scss">
.wallpaper-projection {
  width: 100vw;
  height: 100vh;
  margin: 0;
  background: #000;
  overflow: hidden;
}

.wallpaper-projection__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.wallpaper-projection__empty {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  color: #bbb;
  font-family: Georgia, 'Times New Roman', serif;
  font-size: clamp(1rem, 2.4vw, 1.6rem);
}
</style>

<script lang="ts">
import { parseTimeMs } from '../services/edit-diff'

type TimedSlide = { lyric: string; time?: string | number | null }

const toSec = (t: string | number | null | undefined): number => {
  if (typeof t === 'number') return t
  const ms = parseTimeMs(t ?? '')
  return ms == null ? Number.POSITIVE_INFINITY : ms / 1000
}

/** Estrofe ativa no instante `sec` segundo os tempos PROPOSTOS (-1 = antes da primeira). */
export function stanzaAt(slides: ReadonlyArray<TimedSlide>, sec: number): number {
  let idx = -1
  for (let i = 0; i < slides.length; i++) {
    if (toSec(slides[i]!.time) <= sec) idx = i
    else break
  }
  return idx
}
</script>

<script setup lang="ts">
// RF-9 "Ouvir com a correção": toca o áudio OFICIAL e destaca a estrofe pelo tempo PROPOSTO.
// Tudo em memória — não usa media store/projeção, não grava local-edit, não decide.
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { customFileUrl } from '@modules/media/services/custom-catalog'
import { loadMediaTrack } from '@modules/media/services/media-catalog'

const props = defineProps<{ musicId: number; proposed: TimedSlide[] }>()
const emit = defineEmits<{ stop: [] }>()
const { t } = useI18n()

const src = ref<string | null>(null)
const ready = ref(false)
const active = ref(-1)

onMounted(async () => {
  try {
    const track = await loadMediaTrack(props.musicId)
    const url = track?.audioUrl ?? null
    src.value = url ? (/^(https?:|blob:|data:)/.test(url) ? url : customFileUrl(url)) : null
  } catch {
    src.value = null
  } finally {
    ready.value = true
  }
})

function onTime(e: Event): void {
  active.value = stanzaAt(props.proposed, (e.target as HTMLAudioElement).currentTime)
}
</script>

<template>
  <section class="listen" data-testid="listen-preview">
    <p v-if="ready && !src" class="listen__none" data-testid="listen-no-audio" role="status">
      {{ t('media.editor.catalog.gm.listenNoAudio') }}
    </p>
    <audio
      v-else-if="src"
      :src="src"
      controls
      autoplay
      class="listen__audio"
      @timeupdate="onTime"
    />
    <ol class="listen__lines">
      <li
        v-for="(s, i) in proposed"
        :key="i"
        class="listen__line"
        :class="{ 'listen__line--active': i === active }"
        :data-testid="`listen-line-${i}`"
      >
        {{ s.lyric }}
      </li>
    </ol>
    <button type="button" class="listen__stop" data-testid="listen-stop" @click="emit('stop')">
      <i class="ti ti-player-stop" aria-hidden="true" />{{ t('media.editor.catalog.gm.stopListen') }}
    </button>
  </section>
</template>

<style scoped>
.listen { display: grid; gap: 0.5rem; }
.listen__audio { width: 100%; }
.listen__none { margin: 0; opacity: 0.8; }
.listen__lines { margin: 0; padding-left: 1.25rem; display: grid; gap: 0.2rem; max-height: 14rem; overflow: auto; }
.listen__line { opacity: 0.6; }
.listen__line--active { opacity: 1; font-weight: 700; color: var(--ds-accent, #3b82f6); }
.listen__stop { justify-self: start; display: inline-flex; gap: 0.35rem; align-items: center; padding: 0.3rem 0.7rem; border-radius: 6px; border: 1px solid var(--ds-border, rgba(255,255,255,.25)); background: transparent; color: inherit; font: inherit; cursor: pointer; }
</style>

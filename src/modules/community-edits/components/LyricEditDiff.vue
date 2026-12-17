<script setup lang="ts">
// RF-6: comparador "Original × Sua versão" — compartilhado por autor, hub e fila GM.
// Sem v-html: palavras são renderizadas como texto (escapado pelo Vue).
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { diffSlides, normalizeSlides, type DiffRow } from '../services/edit-diff'

type RawSlide = { lyric: string; time?: string | number | null; timeEnd?: string | number | null }
const props = defineProps<{ official: RawSlide[]; proposed: RawSlide[] }>()
const { t } = useI18n()

const onlyChanged = ref(false)
const rows = computed<DiffRow[]>(() => diffSlides(normalizeSlides(props.official), normalizeSlides(props.proposed)))
const shown = computed(() => (onlyChanged.value ? rows.value.filter((r) => r.kind !== 'same') : rows.value))

const sign = (ms: number): string => (ms > 0 ? `+${ms}` : String(ms))

function onKey(e: KeyboardEvent): void {
  const dir = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
  if (!dir) return
  const list = Array.from((e.currentTarget as HTMLElement).parentElement?.querySelectorAll<HTMLElement>('[data-testid="diff-row"]') ?? [])
  const i = list.indexOf(e.currentTarget as HTMLElement)
  list[i + dir]?.focus()
  e.preventDefault()
}
</script>

<template>
  <section class="diff" data-testid="lyric-edit-diff" :aria-label="t('media.editor.catalog.diff.title')">
    <header class="diff__head">
      <h3 class="diff__title">{{ t('media.editor.catalog.diff.title') }}</h3>
      <label class="diff__filter">
        <input v-model="onlyChanged" type="checkbox" data-testid="diff-only-changed">
        {{ t('media.editor.catalog.diff.onlyChanged') }}
      </label>
    </header>
    <div class="diff__cols" aria-hidden="true">
      <span>{{ t('media.editor.catalog.diff.official') }}</span>
      <span>{{ t('media.editor.catalog.diff.proposed') }}</span>
    </div>
    <ol class="diff__list">
      <li
        v-for="(r, i) in shown"
        :key="i"
        class="diff__row"
        :class="`diff__row--${r.kind}`"
        data-testid="diff-row"
        :data-kind="r.kind"
        tabindex="0"
        @keydown="onKey"
      >
        <div class="diff__cell" data-testid="diff-before">
          <p class="diff__text">{{ r.beforeText }}</p>
        </div>
        <div class="diff__cell" data-testid="diff-after">
          <p class="diff__text">
            <template v-if="r.kind === 'changed' && r.textChanged">
              <template v-for="(w, k) in r.words" :key="k"><mark v-if="w.changed">{{ w.text }}</mark><template v-else>{{ w.text }}</template>{{ ' ' }}</template>
            </template>
            <template v-else>{{ r.afterText }}</template>
          </p>
          <p v-if="r.before || r.after" class="diff__time" data-testid="diff-time">
            <template v-if="r.timeChanged">{{ r.before }} → {{ r.after }} ({{ t('media.editor.catalog.diff.timeDelta') }} {{ sign(r.deltaMs) }} ms)</template>
            <template v-else>{{ r.after }}</template>
          </p>
        </div>
        <span class="diff__tag" :class="`diff__tag--${r.kind}`">
          <i class="ti" :class="r.kind === 'same' ? 'ti-equal' : 'ti-pencil'" aria-hidden="true" />
          {{ t(`media.editor.catalog.diff.${r.kind}`) }}
        </span>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.diff { display: grid; gap: .5rem; }
.diff__head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.diff__title { margin: 0; font-size: 1rem; }
.diff__filter { display: inline-flex; gap: .4rem; align-items: center; font-size: .85rem; }
.diff__cols, .diff__row { display: grid; grid-template-columns: 1fr 1fr auto; gap: .75rem; }
.diff__cols { font-size: .75rem; opacity: .7; text-transform: uppercase; letter-spacing: .04em; }
.diff__list { list-style: none; margin: 0; padding: 0; display: grid; gap: .35rem; }
.diff__row { padding: .5rem .6rem; border-radius: 8px; border: 1px solid var(--ds-border, rgba(255,255,255,.12)); align-items: start; }
.diff__row:focus-visible { outline: 2px solid var(--ds-focus, #5b9dff); outline-offset: 1px; }
.diff__row--same { opacity: .6; }
.diff__row--changed, .diff__row--split, .diff__row--merged, .diff__row--added, .diff__row--removed { border-color: var(--warning, #f5a524); }
.diff__text { margin: 0; white-space: pre-wrap; }
.diff__time { margin: .25rem 0 0; font-size: .8rem; opacity: .8; font-variant-numeric: tabular-nums; }
.diff__tag { font-size: .72rem; padding: .05rem .45rem; border-radius: 999px; border: 1px solid currentColor; white-space: nowrap; }
mark { background: color-mix(in srgb, var(--warning, #f5a524) 35%, transparent); color: inherit; border-radius: 3px; padding: 0 .1em; }
</style>

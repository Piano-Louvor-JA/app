<script setup lang="ts">
// RF-9: fila do concílio. Visível SÓ para GM: o servidor é a autoridade (403 → invisível, fail-closed).
// "Ouvir com a correção" é só um evento em memória — nunca persiste nem decide.
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { decideEdit, getPublicEdit, listQueue } from '../services/edits-api'
import type { PublicEditDetail, QueueEdit } from '../services/edits-types'

import LyricEditDiff from './LyricEditDiff.vue'
import ListenPreview from './ListenPreview.vue'

const props = defineProps<{ token: string | null; resolveName?: (musicId: number) => string | undefined }>()
const emit = defineEmits<{ visible: [boolean] }>()
const { t } = useI18n()

const MIN_REASON = 10
const isGm = ref(false)
const loaded = ref(false)
const queue = ref<QueueEdit[]>([])
const openId = ref<number | null>(null)
const detail = ref<PublicEditDetail | null>(null)
const reason = ref('')
const confirming = ref(false)
const busy = ref(false)
const failed = ref(false)
const listening = ref(false)

const nameOf = (id: number): string =>
  props.resolveName?.(id) ?? t('media.editor.catalog.mine.unknownMusic', { id })
const ageDays = (iso: number | string): number => {
  const ms = Date.now() - new Date(iso).getTime()
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 86_400_000)) : 0
}

async function load(): Promise<void> {
  if (!props.token) {
    isGm.value = false
    emit('visible', false)
    return
  }
  const r = await listQueue(props.token)
  loaded.value = true
  isGm.value = r.ok // 403 / erro → nunca revela o painel
  queue.value = r.ok ? r.edits : []
  emit('visible', isGm.value)
}

const groups = computed(() => {
  const m = new Map<number, QueueEdit[]>()
  for (const e of queue.value) m.set(e.musicId, [...(m.get(e.musicId) ?? []), e])
  return [...m.entries()].map(([musicId, edits]) => ({ musicId, edits }))
})
const oldestDays = computed(() =>
  queue.value.length ? Math.max(...queue.value.map((e) => ageDays(e.createdAt as string))) : 0,
)
const reasonOk = computed(() => reason.value.trim().length >= MIN_REASON)
const current = computed(() => queue.value.find((e) => e.id === openId.value) ?? null)

async function open(id: number): Promise<void> {
  openId.value = id
  reason.value = ''
  confirming.value = false
  failed.value = false
  listening.value = false
  detail.value = await getPublicEdit(id)
}

async function decide(kind: 'approved' | 'rejected'): Promise<void> {
  if (openId.value == null || !props.token || busy.value) return
  if (kind === 'rejected' && !reasonOk.value) return // motivo público ≥10 (o servidor valida de novo)
  busy.value = true
  failed.value = false
  try {
    const body = kind === 'rejected' ? { decision: kind, reason: reason.value.trim() } : { decision: kind }
    const r = await decideEdit(props.token, openId.value, body)
    if (!r.ok) {
      failed.value = true // nunca finge sucesso
      return
    }
    openId.value = null
    detail.value = null
    confirming.value = false
    await load()
  } finally {
    busy.value = false
  }
}

function onListen(): void {
  listening.value = true // só existe com o detalhe aberto (botão dentro de v-if="detail")
}

onMounted(load)
watch(() => props.token, load)
</script>

<template>
  <section v-if="isGm" class="gm" data-testid="gm-queue">
    <h2 class="gm__title">{{ t('media.editor.catalog.gm.title') }}</h2>
    <p v-if="queue.length" class="gm__oldest" data-testid="gm-oldest">
      {{ t('media.editor.catalog.gm.oldest', { n: oldestDays }) }}
    </p>
    <p v-if="loaded && queue.length === 0" class="gm__empty" data-testid="gm-empty">
      {{ t('media.editor.catalog.gm.empty') }}
    </p>

    <div v-for="g in groups" :key="g.musicId" class="gm__group" :data-testid="`gm-group-${g.musicId}`">
      <h3 class="gm__music">{{ nameOf(g.musicId) }}</h3>
      <p v-if="g.edits.length > 1" class="gm__conflict">
        <i class="ti ti-git-merge" aria-hidden="true" />
        {{ t('media.editor.catalog.gm.conflict', { n: g.edits.length }) }}
      </p>
      <ul class="gm__list">
        <li v-for="e in g.edits" :key="e.id" class="gm__item">
          <span>{{ t('media.editor.catalog.tab.by', { name: e.displayName }) }}</span>
          <span v-if="e.stale" class="gm__stale">
            <i class="ti ti-alert-triangle" aria-hidden="true" />{{ t('media.editor.catalog.state.stale') }}
          </span>
          <button type="button" class="gm__btn" :data-testid="`gm-open-${e.id}`" @click="open(e.id)">
            {{ t('media.editor.catalog.tab.seeDiff') }}
          </button>
        </li>
      </ul>
    </div>

    <div v-if="current && detail" class="gm__detail" data-testid="gm-detail">
      <LyricEditDiff :official="detail.official" :proposed="detail.proposed" />
      <div class="gm__actions">
        <button type="button" class="gm__btn" data-testid="gm-listen" @click="onListen">
          <i class="ti ti-headphones" aria-hidden="true" />{{ t('media.editor.catalog.gm.listenWith') }}
        </button>
      </div>
      <ListenPreview
        v-if="listening"
        :music-id="detail.musicId"
        :proposed="detail.proposed"
        @stop="listening = false"
      />

      <label class="gm__reason">
        {{ t('media.editor.catalog.gm.reasonLabel') }}
        <textarea v-model="reason" rows="2" data-testid="gm-reason" />
      </label>
      <p v-if="reason.length > 0 && !reasonOk" class="gm__hint" data-testid="gm-reason-hint">
        {{ t('media.editor.catalog.gm.reasonMin') }}
      </p>

      <div class="gm__actions">
        <button type="button" class="gm__btn gm__btn--danger" data-testid="gm-reject" :disabled="!reasonOk || busy" @click="decide('rejected')">
          {{ t('media.editor.catalog.gm.reject') }}
        </button>
        <button v-if="!confirming" type="button" class="gm__btn gm__btn--primary" data-testid="gm-approve" :disabled="busy" @click="confirming = true">
          {{ t('media.editor.catalog.gm.approve') }}
        </button>
      </div>

      <div v-if="confirming" class="gm__confirm" role="alertdialog">
        <p data-testid="gm-approve-confirm-text">{{ t('media.editor.catalog.gm.approveConfirm') }}</p>
        <p v-if="current.stale" class="gm__stale" data-testid="gm-stale-warn">
          <i class="ti ti-alert-triangle" aria-hidden="true" />{{ t('media.editor.catalog.gm.staleWarn') }}
        </p>
        <button type="button" class="gm__btn" @click="confirming = false">{{ t('media.editor.catalog.cancel') }}</button>
        <button type="button" class="gm__btn gm__btn--primary" data-testid="gm-approve-confirm" :disabled="busy" @click="decide('approved')">
          {{ t('media.editor.catalog.gm.approve') }}
        </button>
      </div>

      <p v-if="failed" class="gm__error" data-testid="gm-error" role="alert">
        {{ t('media.editor.catalog.gm.decideFailed') }}
      </p>
    </div>
  </section>
</template>

<style scoped>
.gm { display: grid; gap: 0.75rem; }
.gm__title { margin: 0; font-size: 1.1rem; }
.gm__oldest, .gm__empty, .gm__hint { margin: 0; opacity: 0.8; font-size: 0.85rem; }
.gm__group { padding: 0.6rem 0.75rem; border-radius: 8px; border: 1px solid var(--ds-border, rgba(255,255,255,.12)); display: grid; gap: 0.4rem; }
.gm__music { margin: 0; font-size: 1rem; }
.gm__conflict, .gm__stale { margin: 0; color: var(--warning, #f5a524); font-size: 0.82rem; display: inline-flex; gap: 0.3rem; align-items: center; }
.gm__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.3rem; }
.gm__item { display: flex; flex-wrap: wrap; gap: 0.3rem 0.75rem; align-items: center; }
.gm__detail { display: grid; gap: 0.6rem; padding: 0.75rem; border-radius: 10px; border: 1px solid var(--ds-border, rgba(255,255,255,.18)); }
.gm__reason { display: grid; gap: 0.25rem; font-size: 0.85rem; }
.gm__reason textarea { padding: 0.45rem; border-radius: 6px; border: 1px solid var(--ds-border, rgba(255,255,255,.25)); background: transparent; color: inherit; font: inherit; }
.gm__actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.gm__confirm { display: flex; gap: 0.6rem; flex-wrap: wrap; align-items: center; padding: 0.6rem; border-radius: 8px; background: var(--ds-surface-2, rgba(255,255,255,.05)); }
.gm__btn { margin-left: auto; display: inline-flex; gap: 0.35rem; align-items: center; padding: 0.35rem 0.8rem; border-radius: 6px; border: 1px solid var(--ds-border, rgba(255,255,255,.25)); background: transparent; color: inherit; font: inherit; cursor: pointer; }
.gm__actions .gm__btn, .gm__confirm .gm__btn { margin-left: 0; }
.gm__btn--primary { background: var(--ds-accent, #3b82f6); border-color: transparent; color: #fff; }
.gm__btn--danger { border-color: var(--danger, #e5484d); color: var(--danger, #e5484d); }
.gm__btn:disabled { opacity: 0.5; cursor: not-allowed; }
.gm__error { margin: 0; color: var(--danger, #e5484d); }
</style>

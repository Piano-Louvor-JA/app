<script setup lang="ts">
/**
 * F5 RF-4.5 — banner de transparência para o AUTOR: strikes ativos, motivo,
 * item do CoC, Recorrer, e aviso de publicação suspensa (prazo). Nada é
 * apagado: a fila do outbox fica preservada. Erro de API nunca vira sucesso.
 */
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { getPublishSuspension } from '@modules/media/services/publish-suspension'
import { cocKey } from '../services/coc-key'
import {
  ModerationApiError,
  appealStrike,
  fetchMyStrikes,
  type PublishBlock,
  type Strike,
} from '../services/moderation-api'

const { t, locale } = useI18n()
const MIN_APPEAL = 20

const strikes = ref<Strike[]>([])
const block = ref<PublishBlock>({ blocked: false })

const visible = computed(() => strikes.value.filter((s) => s.status === 'active' || s.status === 'appealed' || s.status === 'upheld'))
// Servidor manda; se a rede caiu, vale o que o outbox registrou no 403.
const effectiveBlock = computed<PublishBlock>(() => {
  if (block.value.blocked) return block.value
  const s = getPublishSuspension()
  return s ? { blocked: true, level: s.level, until: s.until } : { blocked: false }
})
const show = computed(() => visible.value.length > 0 || effectiveBlock.value.blocked)

/** Data legível no idioma da UI; ISO inválido => '' (nunca 'Invalid Date'). */
function fmtDate(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : null
  if (!d || Number.isNaN(d.getTime())) return ''
  try {
    return new Intl.DateTimeFormat(locale.value, { dateStyle: 'long' }).format(d)
  } catch {
    return d.toLocaleDateString()
  }
}

const appealing = ref<number | null>(null)
const text = ref('')
const errorCode = ref<string | null>(null)
const sentFor = ref<number | null>(null)
const busy = ref(false)
const canSend = computed(() => text.value.trim().length >= MIN_APPEAL && !busy.value)

const KNOWN = new Set(['appeal-rate-limit', 'already-decided', 'not-found', 'text-too-short', 'network'])
const errorKey = computed(() =>
  errorCode.value === null ? '' : KNOWN.has(errorCode.value) ? `moderation.error.${errorCode.value}` : 'moderation.error.generic',
)

async function load(): Promise<void> {
  try {
    const r = await fetchMyStrikes()
    strikes.value = r.items
    block.value = r.block
  } catch {
    strikes.value = []
    block.value = { blocked: false }
  }
}

function startAppeal(id: number): void {
  appealing.value = id
  text.value = ''
  errorCode.value = null
}

async function send(): Promise<void> {
  if (appealing.value === null || !canSend.value) return
  busy.value = true
  errorCode.value = null
  try {
    await appealStrike(appealing.value, text.value.trim())
    sentFor.value = appealing.value
    const s = strikes.value.find((x) => x.id === appealing.value)
    if (s) s.status = 'appealed'
    appealing.value = null
  } catch (e) {
    errorCode.value = e instanceof ModerationApiError ? e.code : 'network'
  } finally {
    busy.value = false
  }
}

onMounted(() => void load())
</script>

<template>
  <section v-if="show" class="strike" data-testid="strike-banner" role="region" :aria-label="t('moderation.strike.title')">
    <h2 class="strike__title"><i class="ti ti-alert-circle" aria-hidden="true" /> {{ t('moderation.strike.title') }}</h2>

    <p v-if="effectiveBlock.blocked" class="strike__block" data-testid="strike-block" role="status">
      <template v-if="fmtDate(effectiveBlock.until)">{{ t('moderation.strike.suspendedUntil', { date: fmtDate(effectiveBlock.until) }) }}</template>
      <template v-else-if="effectiveBlock.until">{{ t('moderation.strike.suspended') }}</template>
      <template v-else>{{ t('moderation.strike.banned') }}</template>
      {{ t('moderation.strike.queueKept') }}
    </p>

    <ul class="strike__list">
      <li v-for="s in visible" :key="s.id" :data-testid="`strike-${s.id}`" class="strike__item">
        <strong>{{ t('moderation.strike.level', { n: s.level }) }}</strong>
        <span class="strike__reason">{{ s.reason }}</span>
        <span v-if="s.coc_item">{{ t(`moderation.coc.${cocKey(s.coc_item)}`) }}</span>
        <span v-if="s.status === 'appealed'" class="strike__review">{{ t('moderation.strike.underReview') }}</span>
        <button v-else-if="s.status === 'active'" type="button" :data-testid="`strike-appeal-${s.id}`" @click="startAppeal(s.id)">
          {{ t('moderation.strike.appeal') }}
        </button>
      </li>
    </ul>

    <form v-if="appealing !== null" class="strike__form" @submit.prevent="send">
      <label>
        {{ t('moderation.strike.appealText', { min: MIN_APPEAL }) }}
        <textarea v-model="text" data-testid="appeal-text" rows="3" maxlength="2000" />
      </label>
      <button type="submit" data-testid="appeal-submit" :disabled="!canSend">{{ t('moderation.strike.appealSend') }}</button>
      <p v-if="errorKey" data-testid="appeal-error" class="strike__error" role="alert">{{ t(errorKey) }}</p>
    </form>
    <p v-if="sentFor !== null" data-testid="appeal-ok" class="strike__ok" role="status">{{ t('moderation.strike.appealSent') }}</p>
  </section>
</template>

<style scoped>
/* alvos de clique >= 40px (UX: controles PARECEM controles) */
.strike button { min-height: 40px; padding-inline: 0.9rem; cursor: pointer; }
.strike { display: flex; flex-direction: column; gap: 0.5rem; padding: 0.9rem 1rem; border-radius: 12px; border: 1px solid rgba(255, 183, 77, 0.5); background: rgba(255, 183, 77, 0.08); }
.strike__title { margin: 0; font-size: 1rem; display: flex; gap: 0.4rem; align-items: center; }
.strike__block { margin: 0; font-weight: 600; }
.strike__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.4rem; }
.strike__item { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: center; }
.strike__form { display: flex; flex-direction: column; gap: 0.4rem; }
.strike__form textarea { width: 100%; }
.strike__error { margin: 0; color: #ff8a80; }
.strike__ok { margin: 0; color: #81c784; }
</style>

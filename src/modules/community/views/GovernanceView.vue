<script setup lang="ts">
/**
 * F5 F5-5 — Governança (admin). 12 cadeiras, carga, alertas, transparência,
 * conceder/pausar/revogar/renovar GM com motivo. Autorização real = servidor
 * (403 → acesso negado). Erro de API NUNCA vira sucesso nem cadeira falsa.
 */
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { GlassCard } from '@design-system/index'

import {
  ModerationApiError,
  fetchOverview,
  fetchTransparency,
  operateRole,
  type GovernanceOverview,
  type RoleAction,
  type Transparency,
} from '../services/moderation-api'

const { t } = useI18n()
const router = useRouter()

const MIN_REASON = 10
const ACTIONS: RoleAction[] = ['grant', 'pause', 'revoke', 'renew']
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const overview = ref<GovernanceOverview | null>(null)
const denied = ref(false)
const loadFailed = ref(false)
const transparency = ref<Transparency | null>(null)
const transparencyFailed = ref(false)

const email = ref('')
const action = ref<RoleAction | ''>('')
const reason = ref('')
const submitting = ref(false)
const errorCode = ref<string | null>(null)
const ok = ref(false)

const TOTAL = 12
const seats = computed(() => {
  const gms = overview.value?.gms ?? []
  return Array.from({ length: overview.value?.seats.total ?? TOTAL }, (_, i) => gms[i] ?? null)
})

const canSubmit = computed(
  () =>
    EMAIL_RE.test(email.value.trim()) &&
    action.value !== '' &&
    reason.value.trim().length >= MIN_REASON &&
    !submitting.value,
)

const pct = (v: number | null): string => (v === null ? '—' : `${Math.round(v * 100)}%`)

async function load(): Promise<void> {
  denied.value = false
  loadFailed.value = false
  try {
    overview.value = await fetchOverview()
  } catch (e) {
    overview.value = null
    if (e instanceof ModerationApiError && e.status === 403) denied.value = true
    else loadFailed.value = true
    return
  }
  transparencyFailed.value = false
  try {
    transparency.value = await fetchTransparency()
  } catch {
    transparency.value = null
    transparencyFailed.value = true
  }
}

const KNOWN = new Set(['seat-limit', 'user-not-found', 'role-not-found', 'forbidden', 'reason-too-short', 'role-not-allowed', 'network'])
const errorKey = computed(() =>
  errorCode.value === null ? '' : KNOWN.has(errorCode.value) ? `moderation.error.${errorCode.value}` : 'moderation.error.generic',
)

async function submit(): Promise<void> {
  if (!canSubmit.value || action.value === '') return
  submitting.value = true
  errorCode.value = null
  ok.value = false
  try {
    await operateRole({ email: email.value.trim(), action: action.value, reason: reason.value.trim() })
    ok.value = true
    reason.value = ''
    await load()
  } catch (e) {
    errorCode.value = e instanceof ModerationApiError ? e.code : 'network'
  } finally {
    submitting.value = false
  }
}

onMounted(() => void load())
</script>

<template>
  <section class="gov" data-testid="gov-view">
    <header class="gov__header">
      <button type="button" class="gov__back" :aria-label="t('community.back')" @click="router.back()">
        <i class="ti ti-arrow-left" aria-hidden="true" />
      </button>
      <div>
        <h1 class="gov__title">{{ t('moderation.governance.title') }}</h1>
        <p class="gov__muted">{{ t('moderation.governance.subtitle') }}</p>
      </div>
    </header>

    <p v-if="denied" data-testid="gov-denied" class="gov__error" role="alert">{{ t('moderation.governance.denied') }}</p>
    <div v-else-if="loadFailed" data-testid="gov-error-load" class="gov__error" role="alert">
      {{ t('moderation.gm.loadError') }}
      <button type="button" @click="load()">{{ t('community.retry') }}</button>
    </div>

    <template v-else-if="overview">
      <GlassCard class="gov__card">
        <h2>{{ t('moderation.governance.seats', { occupied: overview.seats.occupied, total: overview.seats.total }) }}</h2>
        <ul class="gov__seats">
          <li v-for="(g, i) in seats" :key="i" :data-testid="`seat-${i}`" class="gov__seat">
            <template v-if="g">
              <strong>{{ g.display_name }}</strong>
              <span>{{ t(`moderation.governance.status.${g.status}`) }}</span>
              <span>{{ t('moderation.governance.decided', { count: g.decided }) }}</span>
              <span>{{ t('moderation.governance.overdue', { count: g.overdue }) }}</span>
              <span>{{ t('moderation.governance.divergence') }} {{ pct(g.divergence_rate) }}</span>
              <span v-if="g.term_end">{{ t('moderation.governance.term', { date: g.term_end }) }}</span>
            </template>
            <span v-else class="gov__muted">{{ t('moderation.governance.vacant') }}</span>
          </li>
        </ul>
      </GlassCard>

      <GlassCard v-if="overview.alerts.length > 0" class="gov__card">
        <h2>{{ t('moderation.governance.alerts') }}</h2>
        <ul data-testid="gov-alerts" role="status" class="gov__alerts">
          <li v-for="(a, i) in overview.alerts" :key="i">
            <i class="ti ti-alert-triangle" aria-hidden="true" />
            {{ t(`moderation.governance.alert.${a.code}`) }}
          </li>
        </ul>
      </GlassCard>

      <GlassCard class="gov__card">
        <h2>{{ t('moderation.governance.manage') }}</h2>
        <form class="gov__form" @submit.prevent="submit">
          <label>
            {{ t('moderation.governance.email') }}
            <input v-model="email" type="email" data-testid="gov-email" autocomplete="off" />
          </label>
          <fieldset>
            <legend>{{ t('moderation.governance.action') }}</legend>
            <label v-for="a in ACTIONS" :key="a">
              <input v-model="action" type="radio" :value="a" :data-testid="`gov-action-${a}`" />
              {{ t(`moderation.governance.actions.${a}`) }}
            </label>
          </fieldset>
          <label>
            {{ t('moderation.governance.reason') }}
            <textarea v-model="reason" data-testid="gov-reason" rows="3" maxlength="500" />
          </label>
          <p v-if="reason.length > 0 && reason.trim().length < MIN_REASON" class="gov__muted">
            {{ t('moderation.governance.reasonMin', { min: MIN_REASON }) }}
          </p>
          <button type="submit" data-testid="gov-submit" :disabled="!canSubmit">{{ t('moderation.governance.apply') }}</button>
          <p v-if="errorKey" data-testid="gov-error" class="gov__error" role="alert">{{ t(errorKey) }}</p>
          <p v-if="ok" data-testid="gov-ok" class="gov__ok" role="status">{{ t('moderation.governance.done') }}</p>
        </form>
      </GlassCard>

      <GlassCard class="gov__card">
        <h2>{{ t('moderation.governance.transparency') }}</h2>
        <p v-if="transparencyFailed" data-testid="gov-transparency-error" class="gov__muted">{{ t('moderation.governance.transparencyError') }}</p>
        <dl v-else-if="transparency" data-testid="gov-transparency" class="gov__stats">
          <dt>{{ t('moderation.governance.month') }}</dt><dd>{{ transparency.month }}</dd>
          <dt>{{ t('moderation.governance.reports') }}</dt><dd>{{ transparency.reports_total }}</dd>
          <dt>{{ t('moderation.governance.kept') }}</dt><dd>{{ transparency.kept }}</dd>
          <dt>{{ t('moderation.governance.removed') }}</dt><dd>{{ transparency.removed }}</dd>
          <dt>{{ t('moderation.governance.appeals') }}</dt><dd>{{ transparency.appeals }}</dd>
        </dl>
      </GlassCard>
    </template>
  </section>
</template>

<style scoped>
/* alvos de clique >= 40px (UX: controles PARECEM controles) */
.gov button { min-height: 40px; padding-inline: 0.9rem; cursor: pointer; }
.gov input[type='email'], .gov select { min-height: 40px; padding-inline: 0.5rem; }
.gov { display: flex; flex-direction: column; gap: 1rem; padding: 1.25rem; }
.gov__header { display: flex; align-items: center; gap: 0.75rem; }
.gov__title { margin: 0; font-size: 1.25rem; }
.gov__muted { margin: 0; opacity: 0.7; font-size: 0.85rem; }
.gov__back { background: transparent; border: 0; color: inherit; cursor: pointer; font-size: 1.25rem; }
.gov__card { padding: 1rem; display: flex; flex-direction: column; gap: 0.6rem; }
.gov__seats { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 0.5rem; }
.gov__seat { display: flex; flex-direction: column; gap: 0.15rem; padding: 0.6rem; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.12); }
.gov__alerts { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.3rem; }
.gov__form { display: flex; flex-direction: column; gap: 0.6rem; }
.gov__form textarea, .gov__form input[type='email'] { width: 100%; }
.gov__stats { display: grid; grid-template-columns: auto 1fr; gap: 0.25rem 1rem; margin: 0; }
.gov__error { color: #ff8a80; margin: 0; }
.gov__ok { color: #81c784; margin: 0; }
</style>

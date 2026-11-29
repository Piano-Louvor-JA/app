<script setup lang="ts">
// SPEC-B1.2 RF-02: "Reportar problema" — descreve o problema + anexa diagnóstico
// sanitizado + POST /v1/tickets-intake (fila de triagem, protocolo de retorno).
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { GlassCard } from '@design-system/index'
import { getDesktopBridge } from '@shared/services/desktop-bridge'
import { defaultApiOrigin } from '@shared/services/api-env'

const { t } = useI18n()

const bridge = getDesktopBridge()
const available = computed(() => Boolean(bridge?.diagnostics))

const description = ref('')
const running = ref(false)
const sending = ref(false)
const error = ref('')
const protocol = ref('')

const DIAGNOSTIC_FAILED = '__diagnostico_indisponivel__'

async function submit(): Promise<void> {
  error.value = ''
  protocol.value = ''
  if (description.value.trim().length < 3) {
    error.value = t('tickets.report.errorShort')
    return
  }
  sending.value = true
  try {
    let diagnostics: Record<string, unknown> | undefined
    if (bridge?.diagnostics) {
      running.value = true
      try {
        const run = await bridge.diagnostics.run()
        // Proxy do Vue não clona via IPC — JSON round-trip gera plain object
        const parsed: unknown = JSON.parse(JSON.stringify(run.report))
        if (parsed && typeof parsed === 'object') {
          diagnostics = parsed as Record<string, unknown>
        }
      } catch {
        diagnostics = { report_error: DIAGNOSTIC_FAILED }
      } finally {
        running.value = false
      }
    }

    const res = await fetch(`${defaultApiOrigin()}/v1/tickets-intake`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        requester_name: t('tickets.report.requesterName'),
        requester_email: ticketsReportEmail(),
        subject: description.value.trim().slice(0, 150),
        message: description.value.trim().slice(0, 5000),
        consent_lgpd: true,
        ...(diagnostics ? { diagnostics } : {}),
      }),
    })
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`)
    }
    const json = (await res.json()) as { protocol?: string }
    protocol.value = json.protocol ?? ''
    description.value = ''
  } catch (cause) {
    error.value = `${t('tickets.report.errorSend')} ${cause instanceof Error ? cause.message : String(cause)}`
  } finally {
    sending.value = false
  }
}

function ticketsReportEmail(): string {
  // e-mail de origem do report do app (não é PII do usuário — caixa da equipe)
  return 'app-report@louvorja.com.br'
}
</script>

<template>
  <GlassCard class="general-settings__card" elevated>
    <div class="general-settings__accent" aria-hidden="true" />

    <div class="general-settings__header">
      <div class="general-settings__heading">
        <i class="ti ti-lifebuoy general-settings__icon" aria-hidden="true" />
        <h3 class="general-settings__title">
          {{ t('tickets.report.title') }}
        </h3>
      </div>
    </div>

    <p class="general-settings__hint">
      {{ t('tickets.report.hint') }}
    </p>

    <textarea
      v-model="description"
      class="tickets-report__textarea"
      :placeholder="t('tickets.report.placeholder')"
      rows="4"
      :disabled="sending"
    />

    <button
      type="button"
      class="general-settings__btn general-settings__btn--primary"
      :disabled="sending || running || description.trim().length < 3"
      @click="submit"
    >
      <i class="ti ti-send" aria-hidden="true" />
      {{ sending ? t('tickets.report.sending') : t('tickets.report.send') }}
    </button>

    <p v-if="running" class="general-settings__status general-settings__status--info">
      <i class="ti ti-loader" aria-hidden="true" />
      {{ t('tickets.report.collecting') }}
    </p>
    <p v-if="error" class="general-settings__status general-settings__status--error">
      <i class="ti ti-alert-circle" aria-hidden="true" />
      {{ error }}
    </p>
    <p v-if="protocol" class="general-settings__status general-settings__status--success">
      <i class="ti ti-circle-check" aria-hidden="true" />
      {{ t('tickets.report.ok', { protocol }) }}
    </p>
    <p v-if="!available" class="general-settings__status general-settings__status--info">
      <i class="ti ti-info-circle" aria-hidden="true" />
      {{ t('tickets.report.noDiagnostics') }}
    </p>
  </GlassCard>
</template>

<style scoped>
.tickets-report__textarea {
  width: 100%;
  min-height: 96px;
  resize: vertical;
  border-radius: 8px;
  border: 1px solid var(--border-color, #444);
  background: transparent;
  color: inherit;
  padding: 8px 10px;
  font: inherit;
  margin-bottom: 10px;
}
</style>

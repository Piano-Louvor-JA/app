<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { useApiConnectivityLifecycle } from '../composables/useApiConnectivity'

// Issue app#321: mensagem simples e compreensível quando a API está fora —
// "sem conexão com o serviço, tentando reconectar". Some sozinho quando volta.
// X dispensa até reiniciar/reabrir o app (só memória).
const { t } = useI18n()
const { state, dismissed, dismissOfflineBanner } = useApiConnectivityLifecycle()
</script>

<template>
  <div
    v-if="state === 'offline' && !dismissed"
    data-test="api-offline-banner"
    class="api-offline-banner"
    role="status"
  >
    <i class="ti ti-cloud-off" aria-hidden="true" />
    <span class="api-offline-banner__text">{{ t('apiOffline.message') }}</span>
    <span class="api-offline-banner__retry">{{ t('apiOffline.retrying') }}</span>
    <button
      type="button"
      class="api-offline-banner__close"
      data-test="api-offline-dismiss"
      :aria-label="t('common.close')"
      @click="dismissOfflineBanner"
    >
      <i class="ti ti-x" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped lang="scss">
.api-offline-banner {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.4rem 1rem;
  background: var(--warning, #b45309);
  color: #fff;
  font-size: 0.85rem;

  &__text {
    font-weight: 600;
  }

  &__retry {
    opacity: 0.85;
    font-size: 0.78rem;
    flex: 1;
  }

  &__close {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.75rem;
    height: 1.75rem;
    padding: 0;
    border: 1px solid rgba(255, 255, 255, 0.45);
    border-radius: 0.35rem;
    background: rgba(255, 255, 255, 0.12);
    color: inherit;
    cursor: pointer;

    &:hover,
    &:focus-visible {
      background: rgba(255, 255, 255, 0.22);
      outline: none;
    }
  }
}
</style>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

import {
  isAutoProjectOnOpenEnabled,
  setAutoProjectOnOpenEnabled,
} from '@shared/services/auto-project-preference'
import SettingsToggle from './SettingsToggle.vue'

const { t } = useI18n()

const enabled = ref(isAutoProjectOnOpenEnabled())

function onToggle(next: boolean) {
  enabled.value = next
  setAutoProjectOnOpenEnabled(next)
}
</script>

<template>
  <section
    class="auto-project-card"
    data-test="auto-project-card"
  >
    <div class="auto-project-card__head">
      <div class="auto-project-card__text">
        <h3>{{ t('settings.autoProject.title') }}</h3>
        <p class="hint">{{ t('settings.autoProject.description') }}</p>
      </div>
      <SettingsToggle
        :model-value="enabled"
        :label="t('settings.autoProject.title')"
        data-test="auto-project-toggle"
        @update:model-value="onToggle"
      />
    </div>

    <p
      class="auto-project-card__warning"
      role="note"
    >
      <i
        class="ti ti-alert-triangle"
        aria-hidden="true"
      />
      <span>{{ t('settings.autoProject.warning') }}</span>
    </p>
  </section>
</template>

<style scoped lang="scss">
.auto-project-card {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.auto-project-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.auto-project-card__text {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
}

h3 {
  margin: 0;
  font-size: 1rem;
}

.hint {
  margin: 0;
  font-size: 0.8rem;
  opacity: 0.7;
}

.auto-project-card__warning {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  margin: 0;
  padding: 0.6rem 0.75rem;
  border: 1px solid color-mix(in srgb, #f5a524 55%, transparent);
  border-radius: 8px;
  background: color-mix(in srgb, #f5a524 12%, transparent);
  font-size: 0.8rem;
  line-height: 1.4;

  i {
    flex-shrink: 0;
    margin-top: 0.1rem;
    color: #f5a524;
    font-size: 1rem;
  }
}
</style>

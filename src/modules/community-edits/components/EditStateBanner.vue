<script setup lang="ts">
// RF-4: faixa fixa no topo do palco — contexto da correção + estado atual.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

export type BannerState = 'fresh' | 'draft' | 'published' | 'approved' | 'rejected'

const props = defineProps<{
  name: string
  state: BannerState
  reason?: string | null
  /** catálogo oficial mudou desde a abertura (R1) */
  stale?: boolean
}>()
const { t } = useI18n()

const ICON: Record<BannerState, string> = {
  fresh: 'ti-edit',
  draft: 'ti-device-floppy',
  published: 'ti-hourglass',
  approved: 'ti-circle-check',
  rejected: 'ti-circle-x',
}
const stateText = computed(() => t(`media.editor.catalog.banner.${props.state}`, { reason: props.reason ?? '', name: props.name }))
</script>

<template>
  <div class="banner" :class="`banner--${state}`" role="region" data-testid="edit-banner">
    <p class="banner__context" data-testid="edit-banner-context">
      <i class="ti ti-books" aria-hidden="true" />
      {{ t('media.editor.catalog.banner.draft', { name }) }}
    </p>
    <p class="banner__state" data-testid="edit-banner-state" aria-live="polite">
      <i class="ti" :class="ICON[state]" aria-hidden="true" />
      <span v-if="state !== 'draft'">{{ stateText }}</span>
      <span v-else>{{ t('media.editor.catalog.state.draft') }}</span>
    </p>
    <p v-if="stale" class="banner__stale" data-testid="edit-banner-stale">
      <i class="ti ti-alert-triangle" aria-hidden="true" />
      {{ t('media.editor.catalog.banner.stale') }}
    </p>
  </div>
</template>

<style scoped>
.banner { display: flex; flex-wrap: wrap; gap: .25rem 1rem; align-items: center; padding: .5rem .85rem; border-radius: 8px; border: 1px solid var(--ds-border, rgba(255,255,255,.18)); background: var(--ds-surface-2, rgba(255,255,255,.05)); font-size: .88rem; }
.banner p { margin: 0; display: inline-flex; gap: .4rem; align-items: center; }
.banner__state { font-weight: 600; }
.banner--approved .banner__state { color: var(--success, #30a46c); }
.banner--rejected .banner__state { color: var(--danger, #e5484d); }
.banner--published .banner__state { color: var(--warning, #f5a524); }
.banner__stale { color: var(--warning, #f5a524); }
</style>

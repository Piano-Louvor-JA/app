<script setup lang="ts">
/**
 * Minhas Edições (RF-7, SPEC-editor-catalogo): nome da música (não #id), estado com
 * rótulo i18n + ícone, motivo da rejeição e ações Abrir/Enviar/Descartar.
 * Lista = locais ∪ servidor; o servidor vence em approved/rejected.
 */
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { listLocalEdits } from '../services/local-edits-store';

export type ServerEditStatus = { musicId: number; status: string; reason?: string | null; stale?: boolean | null; createdAt?: string };

const props = defineProps<{
  serverStatuses: ServerEditStatus[];
  /** musicId → nome (índice local do catálogo); ausente → rótulo i18n, nunca #id */
  resolveName?: (musicId: number) => string | undefined;
}>();
const emit = defineEmits<{ publish: [musicId: number]; open: [musicId: number]; discard: [musicId: number] }>();
const { t } = useI18n();

type Row = { musicId: number; status: string; reason: string | null; stale: boolean; hasLocalDraft: boolean };

const rows = computed<Row[]>(() => {
  const server = new Map<number, ServerEditStatus>();
  for (const s of props.serverStatuses) server.set(s.musicId, s);
  const out = new Map<number, Row>();
  for (const e of listLocalEdits()) {
    const sv = server.get(e.musicId);
    // servidor vence em approved/rejected; em published/ausente vale o local (rascunho continua editável)
    const decided = sv && (sv.status === 'approved' || sv.status === 'rejected');
    out.set(e.musicId, {
      musicId: e.musicId,
      status: decided ? sv!.status : e.status,
      reason: decided ? (sv!.reason ?? null) : null,
      stale: Boolean(sv?.stale),
      hasLocalDraft: e.status === 'draft',
    });
  }
  for (const sv of server.values()) {
    if (out.has(sv.musicId)) continue;
    out.set(sv.musicId, { musicId: sv.musicId, status: sv.status, reason: sv.reason ?? null, stale: Boolean(sv.stale), hasLocalDraft: false });
  }
  return [...out.values()];
});

const nameOf = (id: number): string =>
  props.resolveName?.(id) ?? t('media.editor.catalog.mine.unknownMusic', { id });

const ICON: Record<string, string> = {
  draft: 'ti-device-floppy', published: 'ti-hourglass', approved: 'ti-circle-check', rejected: 'ti-circle-x',
};
</script>

<template>
  <div class="my-edits" data-testid="my-edits">
    <p v-if="rows.length === 0" data-testid="edits-empty" class="my-edits__empty">
      {{ t('media.editor.catalog.mine.empty') }}
    </p>
    <ul v-else class="my-edits__list">
      <li
        v-for="row in rows"
        :key="row.musicId"
        :data-testid="`edit-item-${row.musicId}`"
        class="my-edits__item"
      >
        <span class="my-edits__music">{{ nameOf(row.musicId) }}</span>
        <span class="my-edits__status" :class="`my-edits__status--${row.status}`">
          <i class="ti" :class="ICON[row.status] ?? 'ti-edit'" aria-hidden="true" />
          {{ t(`media.editor.catalog.state.${row.status}`) }}
        </span>
        <span v-if="row.stale" class="my-edits__stale" :data-testid="`edit-stale-${row.musicId}`">
          <i class="ti ti-alert-triangle" aria-hidden="true" />
          {{ t('media.editor.catalog.mine.stale') }}
        </span>
        <span v-if="row.reason" class="my-edits__reason">{{ row.reason }}</span>
        <span class="my-edits__actions">
          <button type="button" :data-testid="`edit-open-${row.musicId}`" class="my-edits__btn" @click="emit('open', row.musicId)">
            {{ t('media.editor.catalog.mine.open') }}
          </button>
          <button
            v-if="row.status === 'draft'"
            type="button"
            :data-testid="`edit-publish-${row.musicId}`"
            class="my-edits__btn my-edits__btn--primary"
            @click="emit('publish', row.musicId)"
          >
            {{ t('media.editor.catalog.mine.submit') }}
          </button>
          <button
            v-if="row.status === 'draft' && row.hasLocalDraft"
            type="button"
            :data-testid="`edit-discard-${row.musicId}`"
            class="my-edits__btn"
            @click="emit('discard', row.musicId)"
          >
            {{ t('media.editor.catalog.mine.discard') }}
          </button>
        </span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.my-edits__empty { opacity: 0.7; margin: 0; }
.my-edits__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.5rem; }
.my-edits__item { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35rem 0.75rem; }
.my-edits__music { font-weight: 600; }
.my-edits__status { display: inline-flex; gap: 0.3rem; align-items: center; font-size: 0.85rem; }
.my-edits__status--rejected { color: var(--danger, #e5484d); }
.my-edits__status--approved { color: var(--success, #30a46c); }
.my-edits__status--published { color: var(--warning, #f5a524); }
.my-edits__stale { color: var(--warning, #f5a524); font-size: 0.8rem; display: inline-flex; gap: 0.25rem; }
.my-edits__reason { opacity: 0.8; font-size: 0.875rem; }
.my-edits__actions { margin-left: auto; display: inline-flex; gap: 0.4rem; }
.my-edits__btn { padding: 0.25rem 0.65rem; border-radius: 6px; border: 1px solid var(--ds-border, rgba(255,255,255,.25)); background: transparent; color: inherit; font: inherit; font-size: 0.85rem; cursor: pointer; }
.my-edits__btn--primary { background: var(--ds-accent, #3b82f6); border-color: transparent; color: #fff; }
</style>

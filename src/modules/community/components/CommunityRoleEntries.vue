<script setup lang="ts">
/**
 * F5 RF-0.5 — entradas "Painel do GM" / "Governança" na Comunidade. Só quem
 * tem o papel ATIVO vê. Revalida os papéis ao abrir e ao voltar o foco da
 * janela (AC-2: papel revogado some em ≤ 10 min sem novo login). UI é
 * conforto; a barreira real é o 403 do servidor + guard de rota.
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import { onRolesChanged, refreshRoles } from '../services/community-roles'
import { visibleCommunityEntries, type CommunityEntry } from '../services/community-role-guard'

const { t } = useI18n()
const router = useRouter()
const entries = ref<CommunityEntry[]>([])

function sync(): void {
  entries.value = visibleCommunityEntries()
}

async function revalidate(): Promise<void> {
  await refreshRoles() // respeita o TTL de 10 min; falha mantém o último estado
  sync()
}

function onFocus(): void {
  void revalidate()
}

let stopWatching: () => void = () => {}

onMounted(() => {
  sync() // pinta já com o que a sessão tem
  void revalidate()
  window.addEventListener('focus', onFocus)
  // refresh feito em outro lugar (guard de rota/403) também atualiza o menu
  stopWatching = onRolesChanged(sync)
})
onBeforeUnmount(() => {
  window.removeEventListener('focus', onFocus)
  stopWatching()
})
</script>

<template>
  <button
    v-for="e in entries"
    :key="e.key"
    type="button"
    class="community-view__icon-btn"
    :data-test="`community-entry-${e.key}`"
    :aria-label="t(e.labelKey)"
    :title="t(e.labelKey)"
    @click="router.push({ name: e.route })"
  >
    <i :class="['ti', e.icon]" aria-hidden="true" />
  </button>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { computed, watch, onMounted, onUnmounted, ref } from 'vue'
import { startOutboxTriggers, watchAuthSession } from '@modules/sync/services/sync-outbox-service'
import { startSljaMigrationWatch } from '@modules/sync/services/slja-migration-watch'
import { useRoute, useRouter, RouterView } from 'vue-router'
import { useTheme } from 'vuetify'

import OnboardingDialog from '@modules/onboarding/components/OnboardingDialog.vue'
import { useOnboarding } from '@modules/onboarding/composables/useOnboarding'
import { startHeartbeatLoop } from '@modules/telemetry/services/heartbeat-loop'
import { isDesktopApp } from '@shared/services/desktop-bridge'
import StartingOverlay from '@modules/starting/components/StartingOverlay.vue'
import { useStartingStore } from '@modules/starting/stores/useStartingStore'
import { useThemeManager } from '@design-system/composables'
import AppTitlebar from '@layouts/AppTitlebar.vue'
import { prewarmMediaProjection } from '@shared/composables/useProjectionWindow'
import { isProjectionPopupLocation } from '@shared/services/projection-window-location'
import { useOperatorEscapeToCloseProjection } from '@shared/composables/useOperatorEscapeToCloseProjection'
import { useMediaPlayerHotkeys } from '@modules/media/composables/useMediaPlayerHotkeys'
import {
  installCoreModuleShortcutActions,
  useGlobalModuleShortcuts,
} from '@shared/composables/useModuleShortcuts'
import ApiStatusBanner from '@shared/components/ApiStatusBanner.vue'
import VideoCompatBanner from '@shared/components/VideoCompatBanner.vue'
import UpdateBanner from '@shared/components/UpdateBanner.vue'
import UpdateDialog from '@shared/components/UpdateDialog.vue'
import { useUpdateChecker } from '@shared/composables/useUpdateChecker'

const route = useRoute()
const router = useRouter()
const vuetifyTheme = useTheme()
const { currentTheme } = useThemeManager()
const startingStore = useStartingStore()
const { isAppReady } = storeToRefs(startingStore)
const onboarding = useOnboarding()

const isProjectionWindow = computed(
  () =>
    route.meta.projection === true ||
    route.name === 'projection-popup' ||
    isProjectionPopupLocation(),
)

// Popup: libera conteúdo na hora (legado). Sem splash / sem esperar bootstrap.
if (isProjectionPopupLocation()) {
  startingStore.hide()
}

const updateChecker = useUpdateChecker()
const showUpdateDialog = ref(false)

// ESC no operador com projeção ativa → confirma encerrar (spec 30/08,
// monitor único: sem isso o operador não saía da projeção sem fechar o app).
useOperatorEscapeToCloseProjection(() => isProjectionWindow.value)
// ←/→ do player assim que a sessão maximiza (não depende do foco da MediaView).
useMediaPlayerHotkeys(() => isProjectionWindow.value)
// Ctrl+letra/número de módulos: vale em qualquer tela do operador.
useGlobalModuleShortcuts(() => isProjectionWindow.value)
let stopCoreShortcuts: (() => void) | null = null
if (!isProjectionPopupLocation()) {
  onMounted(() => {
    stopCoreShortcuts = installCoreModuleShortcutActions(router)
  })
  onUnmounted(() => {
    stopCoreShortcuts?.()
    stopCoreShortcuts = null
  })
}

watch(
  () => currentTheme.value.mode,
  (mode) => {
    void vuetifyTheme.change(mode === 'dark' ? 'dark' : 'light')
  },
  { immediate: true },
)

// Assistente de primeira execução: uma vez por abertura, quando a janela
// principal fica pronta (depois do splash/first boot). Espelho não abre.
let onboardingChecked = false
watch(
  isAppReady,
  (ready) => {
    if (!ready || onboardingChecked || isProjectionWindow.value) return
    onboardingChecked = true
    onboarding.start({ isFirstBoot: startingStore.isFirstBoot === true })
    // Telemetria de dispositivos: sinal de "online" a cada 5 min (só desktop).
    if (isDesktopApp()) startHeartbeatLoop()
  },
  { immediate: true },
)

watch(
  () => updateChecker.hasUpdate.value,
  (hasUpdate) => {
    if (!hasUpdate) {
      showUpdateDialog.value = false
    }
  },
)

onMounted(() => {
  // S6: serviços de background sobem quando o browser está ocioso —
  // depois da primeira pintura, sem competir com o boot.
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback
  const deferBoot = (fn: () => void): void => {
    if (typeof idle === 'function') idle(fn, { timeout: 3000 })
    else window.setTimeout(fn, 500)
  }
  deferBoot(() => {
    // sync v2 fase 2 (app#336): flush on-online + pull no boot
    startOutboxTriggers()
    // sync v2 (SPEC piano-sync-v2-post-login-pull): pull pós-login — login em
    // app já aberto puxa prefs/liturgia/agendados da conta sem edição local
    watchAuthSession()
    // sync v2 fase 3 (app#336): pós-login, oferece migrar .slja locais pra conta
    void startSljaMigrationWatch()
    updateChecker.init()
    // Palco (cast TV): a bridge sobe no BOOT da janela principal, não quando
    // uma tela de configuração monta. Sem isso, hino/bíblia/timer só
    // espelhavam depois de o operador visitar Configurações.
    if (!isProjectionWindow.value) {
      prewarmMediaProjection()
      import('@modules/settings/services/palco-bridge')
        .then((m) => {
          m.startPalcoBridge()
          console.info('[palco-bridge] subiu no boot')
        })
        .catch((e) => console.error('[palco-bridge] FALHOU ao subir no boot:', e))
    }
  })
})

function handleViewNotes() {
  showUpdateDialog.value = true
}
</script>

<template>
  <div
    class="app-frame"
    :class="{ 'app-frame--projection': isProjectionWindow }"
  >
    <ApiStatusBanner v-if="!isProjectionWindow" />
    <VideoCompatBanner v-if="!isProjectionWindow" />
    <UpdateBanner v-if="!isProjectionWindow" @view-notes="handleViewNotes" />
    <AppTitlebar />
    <div class="app-frame__body">
      <StartingOverlay v-if="!isProjectionWindow" />
      <RouterView v-if="isAppReady || isProjectionWindow" />
    </div>
    <UpdateDialog v-if="!isProjectionWindow" v-model="showUpdateDialog" />
    <OnboardingDialog v-if="!isProjectionWindow" />
  </div>
</template>

<style scoped lang="scss">
.app-frame {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.app-frame--projection {
  background: #000;
}

.app-frame__body {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.app-frame--projection .app-frame__body {
  overflow: hidden;
}
</style>

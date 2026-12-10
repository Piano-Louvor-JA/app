<script setup lang="ts">
import { computed, onMounted, onUnmounted, provide, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import { usePageTransition } from '@design-system/composables'
import ConnectedDevicesButton from '@shared/components/ConnectedDevicesButton.vue'
import ModuleShortcutsMapButton from '@shared/components/ModuleShortcutsMapButton.vue'
import ShortcutBadge from '@shared/components/ShortcutBadge.vue'
import { DockFooter, GradientBackground, HistoryNav, MinimizedPagesBar } from '@design-system/index'
import type { DockNavItem, HistoryNavDot, MinimizedBarItem } from '@design-system/types/navigation'
import { appConfirm } from '@shared/composables/useAppConfirm'
import { useModuleShortcutsState } from '@shared/composables/useModuleShortcuts'
import {
  DOCK_SHORTCUT_IDS,
  formatCtrlShortcut,
  type ModuleShortcutId,
} from '@shared/services/module-shortcuts'
import AuthAccountDialog from '@modules/auth/components/AuthAccountDialog.vue'
import { useAuth, setNotify } from '@modules/auth/composables/useAuth'
import { useBibleStore } from '@modules/bible/stores/useBibleStore'
import BibleChrome from '@modules/bible/components/BibleChrome.vue'
import BibleInAppProjection from '@modules/bible/components/BibleInAppProjection.vue'
import ClockChrome from '@modules/clock/components/ClockChrome.vue'
import ClockProjectionView from '@modules/clock/views/ClockProjectionView.vue'
import { useClockStore } from '@modules/clock/stores/useClockStore'
import CountdownChrome from '@modules/countdown/components/CountdownChrome.vue'
import CountdownProjectionView from '@modules/countdown/views/CountdownProjectionView.vue'
import RandomChrome from '@modules/random/components/RandomChrome.vue'
import RandomProjectionView from '@modules/random/views/RandomProjectionView.vue'
import TimerChrome from '@modules/timer/components/TimerChrome.vue'
import TimerProjectionView from '@modules/timer/views/TimerProjectionView.vue'
import InAppProjectionOverlay from '@shared/components/InAppProjectionOverlay.vue'
import { useCountdownStore } from '@modules/countdown/stores/useCountdownStore'
import SabbathSchoolChrome from '@modules/sabbath-school/components/SabbathSchoolChrome.vue'
import { useSabbathSchoolAlertEngine } from '@modules/sabbath-school/composables/useSabbathSchoolAlertEngine'
import { useSabbathSchoolStore } from '@modules/sabbath-school/stores/useSabbathSchoolStore'
import { useLiturgyStore } from '@modules/liturgy/stores/useLiturgyStore'
import LiturgyAnnotationStage from '@modules/liturgy/components/LiturgyAnnotationStage.vue'
import {
  stopAnnotationProjection,
  useAnnotationProjection,
} from '@modules/liturgy/services/annotation-projection'
import FundosMusicaisChrome from '@modules/albums/components/FundosMusicaisChrome.vue'
import { OVERLAY_PROJECTION_MODULE } from '@modules/announcements/services/overlay-runtime'
import MediaChrome from '@modules/media/components/MediaChrome.vue'
import { useMediaPlayer } from '@modules/media/composables/useMediaPlayer'
import {
  useWallpaperProjectionStore,
  WALLPAPER_MODULE_ID,
} from '@modules/settings/stores/useWallpaperProjectionStore'
import { useRandomStore } from '@modules/random/stores/useRandomStore'
import { useTimerStore } from '@modules/timer/stores/useTimerStore'
import MonitorTargetSelect from '@shared/components/MonitorTargetSelect.vue'
import UiZoomControls from '@shared/components/UiZoomControls.vue'
import DownloadIndicator from '@shared/components/DownloadIndicator.vue'
import {
  closeProjectionModule,
  hasNonWallpaperProjectionOpen,
  syncProjectionAfterDisplayChange,
} from '@shared/composables/useProjectionWindow'
import { subscribeDisplaysChanged } from '@modules/settings/services/display-service'
import { useProjectionStore } from '@modules/settings/stores/useProjectionStore'
import { mainNavRoutes } from '@shared/constants/navigation'
import { useNavigationHistory } from '@shared/composables/useNavigationHistory'
import { useHistoryNavShortcuts } from '@shared/composables/useHistoryNavShortcuts'
import { describeHistoryEntry } from '@shared/services/navigation-history-label'
import { useMinimizedPagesStore } from '@shared/stores/useMinimizedPagesStore'
import {
  requestInstantPageTransition,
  usePageTransitionOverride,
} from '@shared/composables/useInstantPageTransition'
import { findMinimizedItemRect, playGenie, startGenieGhost } from '@shared/services/genie-animation'
import { previewArea } from '@shared/services/page-preview'
import { VIEW_SCROLL_MEMORY, useViewScrollMemory } from '@shared/composables/useViewScrollMemory'
import logoUrl from '@assets/brand/logo-louvor-ja.svg'
import CodenameLogo from '@assets/brand/CodenameLogo.vue'
import { APP_VERSION } from '@shared/constants/app'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const { transitionName } = usePageTransition()
const { shortcuts: moduleShortcuts, assignShortcut } = useModuleShortcutsState()
// minimizar/reabrir pedem troca de página sem fade: o efeito gênio faz o papel
const { name: pageTransitionName, settle: settlePageTransition } =
  usePageTransitionOverride(transitionName)

function dockShortcutIds(key: string): ReadonlyArray<ModuleShortcutId> {
  return DOCK_SHORTCUT_IDS[key] ?? []
}

function shortcutLabel(id: ModuleShortcutId): string {
  return t(`shortcuts.labels.${id}`)
}

async function onDockShortcutChange(id: ModuleShortcutId, key: string) {
  const result = assignShortcut(id, key)
  if (result.ok) return
  if (result.reason === 'conflict' && result.conflictId) {
    await appConfirm({
      title: t('shortcuts.conflictTitle'),
      message: t('shortcuts.conflictMessage', {
        combo: formatCtrlShortcut(key),
        owner: shortcutLabel(result.conflictId),
      }),
      confirmLabel: t('common.ok'),
      cancelLabel: t('common.close'),
    })
    return
  }
  await appConfirm({
    title: t('shortcuts.invalidTitle'),
    message: t('shortcuts.invalidMessage'),
    confirmLabel: t('common.ok'),
    cancelLabel: t('common.close'),
  })
}

// Voltar a uma tela restaura a rolagem de onde o operador parou (sessão).
const mainEl = ref<HTMLElement | null>(null)
const viewScrollMemory = useViewScrollMemory(mainEl)
const restoreViewScroll = viewScrollMemory.restore
// páginas minimizáveis leem/semeiam a rolagem do <main> por aqui
provide(VIEW_SCROLL_MEMORY, viewScrollMemory)

const {
  hasSession: hasMediaSession,
  isProjecting: isMediaProjecting,
  toggleProjection: toggleMediaProjection,
  clearProjection: clearMediaProjection,
  stopProjection: stopMediaProjection,
} = useMediaPlayer()

const bibleStore = useBibleStore()
const {
  isProjecting: isBibleProjecting,
  projection: bibleProjection,
  inAppPreview: bibleInAppPreview,
} = storeToRefs(bibleStore)

const randomStore = useRandomStore()
const {
  isProjecting: isRandomProjecting,
  inAppPreview: randomInAppPreview,
} = storeToRefs(randomStore)

const timerStore = useTimerStore()
const {
  isProjecting: isTimerProjecting,
  inAppPreview: timerInAppPreview,
} = storeToRefs(timerStore)

const countdownStore = useCountdownStore()
useSabbathSchoolAlertEngine()
const {
  isProjecting: isCountdownProjecting,
  inAppPreview: countdownInAppPreview,
} = storeToRefs(countdownStore)

const sabbathSchoolStore = useSabbathSchoolStore()
const {
  isProjecting: isSabbathSchoolProjecting,
  inAppPreview: sabbathSchoolInAppPreview,
} = storeToRefs(sabbathSchoolStore)

const clockStore = useClockStore()
const {
  isProjecting: isClockProjecting,
  inAppPreview: clockInAppPreview,
} = storeToRefs(clockStore)

const wallpaperStore = useWallpaperProjectionStore()

const { inAppPreview: annotationInAppPreview } = useAnnotationProjection()

/** Camadas que o header ignora (como papel de parede): só saem pelo controle próprio. */
const HEADER_IGNORED_PROJECTION_MODULES = new Set([
  WALLPAPER_MODULE_ID,
  OVERLAY_PROJECTION_MODULE,
])

const liturgyStore = useLiturgyStore()
const {
  siteProjectionItemId,
  videoProjectionItemId,
  selectedItemIndex,
  selectedItem,
} = storeToRefs(liturgyStore)

/** Tipos da liturgia que o header Projetar consegue abrir nas telas. */
const LITURGY_PROJECTABLE = new Set([
  'music',
  'site',
  'online_video',
  'video',
  'images',
  'pdf',
  'presentation',
])

/** web#174: conta LouvorJA no header — mesmo padrão do web (AuthAccountDialog). */
const showAccountButton = true
const authDialogOpen = ref(false)
const { isLoggedIn } = useAuth()
setNotify((message: string, isError?: boolean) => {
  // snackbar do app — usa o mesmo canal de avisos das janelas de projeção
  window.dispatchEvent(new CustomEvent('app-notify', { detail: { message, isError } }))
})

const hasBibleContent = computed(
  () =>
    bibleProjection.value.verses.length > 0 &&
    Boolean(bibleProjection.value.text),
)

const isOnRandomRoute = computed(() => route.name === 'utilities-random')
const isOnTimerRoute = computed(() => route.name === 'utilities-timer')
const isOnCountdownRoute = computed(() => route.name === 'utilities-countdown')
const isOnSabbathSchoolRoute = computed(() => route.name === 'utilities-sabbath-school')
const isOnClockRoute = computed(() => route.name === 'utilities-clock')
const isOnLiturgyRoute = computed(() => route.meta.navKey === 'liturgy')


const isLiturgyProjecting = computed(
  () =>
    siteProjectionItemId.value != null || videoProjectionItemId.value != null,
)

const hasLiturgyProjectableSelection = computed(() => {
  const item = selectedItem.value
  return (
    item != null &&
    !item.done &&
    LITURGY_PROJECTABLE.has(item.type)
  )
})

const isProjecting = computed(
  () =>
    isMediaProjecting.value ||
    isBibleProjecting.value ||
    isRandomProjecting.value ||
    isTimerProjecting.value ||
    isCountdownProjecting.value ||
    isSabbathSchoolProjecting.value ||
    isClockProjecting.value ||
    isLiturgyProjecting.value,
)

/** Janelas de módulo abertas (não reativo — poll no mount). Papel de parede não conta. */
const hasModuleScreens = ref(false)
/** Popups/mídia externa no main, ignorando só-papel-de-parede. */
const hasMainPopups = ref(false)
let screensPollTimer: ReturnType<typeof setInterval> | null = null
let unsubscribeDisplaysChanged: (() => void) | undefined = undefined

const hasOpenScreens = computed(
  () => isProjecting.value || hasModuleScreens.value || hasMainPopups.value,
)

const projectionStore = useProjectionStore()
const { hasSelectedAudienceTargets } = storeToRefs(projectionStore)

function refreshOpenScreens() {
  // Papel de parede / overlay transparente: botões globais nunca os detectam.
  hasModuleScreens.value = hasNonWallpaperProjectionOpen()
  void (async () => {
    await wallpaperStore.syncProjectingFromWindows()
    try {
      const bridge = window.louvorja?.projection
      const mods = (await bridge?.listPopupModules?.()) ?? []
      const hasOtherPopup = mods.some((id) => !HEADER_IGNORED_PROJECTION_MODULES.has(id))
      const externalMedia = Boolean(await bridge?.externalMediaAlive?.())
      hasMainPopups.value = hasOtherPopup || externalMedia
    } catch {
      hasMainPopups.value = false
    }
  })()
}

async function onCloseAllScreens() {
  if (isMediaProjecting.value) clearMediaProjection()
  if (isBibleProjecting.value) bibleStore.clearProjectionWindow()
  if (isRandomProjecting.value) randomStore.clearProjection()
  if (isTimerProjecting.value) timerStore.clearProjection()
  if (isCountdownProjecting.value) countdownStore.clearProjection()
  if (isSabbathSchoolProjecting.value) sabbathSchoolStore.clearProjection()
  if (isClockProjecting.value) clockStore.clearProjection()
  if (isLiturgyProjecting.value) await liturgyStore.clearWebProjection()
  // Não chama stopWallpaper nem stopOverlay: saem só pelo controle próprio.
  closeProjectionModule()
  await wallpaperStore.restoreIfDesired()
  refreshOpenScreens()
}

function onProjectionClosedForWallpaper() {
  // Sempre tenta restaurar: stopWallpaper do card zera sessionDesired e o restore vira no-op.
  // Se o header/X fechou o papel por acidente, sessionDesired ainda true → volta.
  void wallpaperStore.restoreIfDesired()
}

onMounted(() => {
  refreshOpenScreens()
  screensPollTimer = setInterval(refreshOpenScreens, 400)

  // Hotplug de monitores (legado onDisplaysChanged)
  void projectionStore.hydrate()
  unsubscribeDisplaysChanged = subscribeDisplaysChanged(() => {
    void (async () => {
      await projectionStore.refreshDisplays()
      await syncProjectionAfterDisplayChange()
      refreshOpenScreens()
    })()
  })

  window.addEventListener('louvorja:projection-closed', onProjectionClosedForWallpaper)
  void wallpaperStore.reload().then(async () => {
    await wallpaperStore.maybeAutostart()
    // Reabre se a sessão pedia papel e o renderer perdeu as janelas (HMR/reload).
    await wallpaperStore.restoreIfDesired()
  })
})

onUnmounted(() => {
/* v8 ignore next -- invariante: onMounted seta o poll timer incondicionalmente; no unmount ele nunca é null */
  if (screensPollTimer) clearInterval(screensPollTimer)
  unsubscribeDisplaysChanged?.()
  window.removeEventListener('louvorja:projection-closed', onProjectionClosedForWallpaper)
})

/**
 * Conteúdo que esta tela pode iniciar (sem residual de outro módulo).
 * Papel de parede nunca entra.
 */
const hasStartableContentHere = computed(() => {
  if (isOnLiturgyRoute.value) return hasLiturgyProjectableSelection.value
  if (route.meta.navKey === 'bible') return hasBibleContent.value
  if (isOnRandomRoute.value || isOnTimerRoute.value) return true
  if (isOnCountdownRoute.value || isOnSabbathSchoolRoute.value) return true
  if (isOnClockRoute.value) return true
  if (hasMediaSession.value) {
    const nav = route.meta.navKey
    return nav === 'albums' || nav === 'media' || nav === 'home' || nav == null
  }
  return false
})

const canStartProjectionHere = computed(
  () => hasStartableContentHere.value && hasSelectedAudienceTargets.value,
)

/** Projetando → pode parar; senão só se esta tela tiver o que iniciar. */
const canToggleProjection = computed(
  () => isProjecting.value || canStartProjectionHere.value,
)

const projectAriaLabel = computed(() => {
  if (
    !isProjecting.value &&
    hasStartableContentHere.value &&
    !hasSelectedAudienceTargets.value
  ) {
    return t('monitors.projectNeedsScreens')
  }
  if (isLiturgyProjecting.value) return t('liturgy.actions.stopSiteProjection')
  if (isClockProjecting.value) return t('clock.clearProjection')
  if (isCountdownProjecting.value || isSabbathSchoolProjecting.value) return t('countdown.clearProjection')
  if (isTimerProjecting.value) return t('timer.clearProjection')
  if (isRandomProjecting.value) return t('random.clearProjection')
  if (isBibleProjecting.value) return t('bible.clearProjection')
  if (isMediaProjecting.value) return t('media.clearProjection')
  if (isOnLiturgyRoute.value) return t('liturgy.actions.project')
  if (isOnClockRoute.value) return t('clock.project')
  if (isOnCountdownRoute.value || isOnSabbathSchoolRoute.value) return t('countdown.project')
  if (isOnTimerRoute.value) return t('timer.project')
  if (isOnRandomRoute.value) return t('random.project')
  if (route.meta.navKey === 'bible') return t('bible.project')
  return t('media.project')
})

async function restoreWallpaperAfterContentStop() {
  await wallpaperStore.restoreIfDesired()
  refreshOpenScreens()
}

async function onToggleProjection() {
  if (!canToggleProjection.value) return

  if (isMediaProjecting.value) {
    // stopProjection fecha as janelas; toggle só limpa o flag e deixava o papel “órfão”.
    stopMediaProjection()
    await restoreWallpaperAfterContentStop()
    return
  }
  if (isBibleProjecting.value) {
    await bibleStore.clearProjectionWindow()
    await restoreWallpaperAfterContentStop()
    return
  }
  if (isRandomProjecting.value) {
    await randomStore.clearProjection()
    await restoreWallpaperAfterContentStop()
    return
  }
  if (isTimerProjecting.value) {
    await timerStore.clearProjection()
    await restoreWallpaperAfterContentStop()
    return
  }
  if (isCountdownProjecting.value) {
    await countdownStore.clearProjection()
    await restoreWallpaperAfterContentStop()
    return
  }
  if (isSabbathSchoolProjecting.value) {
    await sabbathSchoolStore.clearProjection()
    await restoreWallpaperAfterContentStop()
    return
  }
  if (isClockProjecting.value) {
    await clockStore.clearProjection()
    await restoreWallpaperAfterContentStop()
    return
  }
  if (isLiturgyProjecting.value) {
    await liturgyStore.clearWebProjection()
    await restoreWallpaperAfterContentStop()
    return
  }

  // Preferência: módulo atual; senão o que tiver conteúdo.
  // Papel de parede NÃO entra aqui — só o botão do card aplica/remove.
  if (isOnLiturgyRoute.value && hasLiturgyProjectableSelection.value) {
    const index = selectedItemIndex.value
/* v8 ignore next -- invariante: selectedItemIndex null implica selectedItem null implica hasLiturgyProjectableSelection false; este if só avalia com index != null */
    if (index != null) await liturgyStore.playItemOnScreens(index)
    return
  }
  if (isOnClockRoute.value) {
    await clockStore.toggleProjection()
    return
  }
  if (isOnCountdownRoute.value) {
    await countdownStore.toggleProjection()
    return
  }
  if (isOnSabbathSchoolRoute.value) {
    await sabbathSchoolStore.toggleProjection()
    return
  }
  if (isOnTimerRoute.value) {
    await timerStore.toggleProjection()
    return
  }
  if (isOnRandomRoute.value) {
    await randomStore.toggleProjection()
    return
  }
  if (route.meta.navKey === 'bible' && hasBibleContent.value) {
    await bibleStore.toggleProjection()
    return
  }
  if (hasMediaSession.value) {
    await toggleMediaProjection()
    return
  }
/* v8 ignore next -- invariante: sem conteúdo startável nesta tela canToggleProjection já bloqueou */
  if (hasBibleContent.value) {
    await bibleStore.toggleProjection()
  }
}

const activeKey = computed(() => {
  const navKey = route.meta.navKey
  return typeof navKey === 'string' ? navKey : 'home'
})

const showHeaderLogo = computed(() => activeKey.value !== 'home')

const navItems = computed<DockNavItem[]>(() =>
  mainNavRoutes.map((item) => ({
    key: item.key,
    icon: item.icon,
    label: t(item.labelKey),
    to: item.to,
  })),
)

const history = useNavigationHistory()
const {
  entries: historyEntries,
  dots: historyIndexes,
  canGoBack: canGoBackInHistory,
  canGoForward: canGoForwardInHistory,
} = history

useHistoryNavShortcuts({ back: history.back, forward: history.forward })

const minimizedPages = useMinimizedPagesStore()

const minimizedItems = computed<MinimizedBarItem[]>(() =>
  minimizedPages.items.map((page) => ({
    key: page.fullPath,
    title: page.title,
    icon: page.icon,
    summary: page.summary,
    preview: page.preview,
    closeLabel: t('minimize.close', { title: page.title }),
  })),
)

/** De onde a página reaberta "sai" (item da barra) para o efeito gênio. */
let genieFrom: DOMRect | null = null
let genieTimer: ReturnType<typeof setTimeout> | null = null

/** Fade curto da imagem do efeito ao sair, com a página real já pintada por baixo. */
const GHOST_FADE_MS = 120

/** Se a página nova não entrar (navegação cancelada, mesma tela), libera assim mesmo. */
const VIEW_ENTER_LIMIT_MS = 1000

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()))
}

/** Resolve quando a próxima página terminar de entrar (ou no limite de tempo). */
let viewEntered: (() => void) | null = null
function waitViewEnter(): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(done, VIEW_ENTER_LIMIT_MS)
    function done() {
      clearTimeout(timer)
      if (viewEntered === done) viewEntered = null
      resolve()
    }
    viewEntered = done
  })
}

/** Reabre uma página minimizada como estava (rolagem + retrato). */
async function onOpenMinimized(fullPath: string) {
  // já está aberta (item em destaque): nada a fazer
  if (route.fullPath === fullPath) return
  // de onde a página "sai" no efeito de reabrir
  const from = findMinimizedItemRect(fullPath)
  const page = minimizedPages.reopen(fullPath)
  if (!page) return
  viewScrollMemory.seed(fullPath, page.scroll)

  // com miniatura: a IMAGEM cresce do item até a tela (barato, no compositor)
  // e, AO MESMO TEMPO, a página real monta por baixo, transparente; quando as
  // duas coisas acabam, a página aparece e a imagem esmaece rápido
  const main = mainEl.value
  const ghost = startGenieGhost(page.preview, previewArea(main), from, 'restore')
  if (!ghost) {
    // sem miniatura: a própria página cresce a partir do item ao entrar
    genieFrom = from
    // se a tela não for recriada (mesma página por trás), o efeito não fica pendurado
    if (genieTimer) clearTimeout(genieTimer)
    genieTimer = setTimeout(() => {
      genieFrom = null
    }, 2000)
  }
  const entered = ghost ? waitViewEnter() : null
  if (ghost && main) main.style.opacity = '0'
  requestInstantPageTransition()
  await router.push(fullPath)
  if (!ghost) return
  await Promise.all([ghost.finished, entered])
  // um quadro com a página já pintada por baixo antes de trocar
  await nextFrame()
  if (main) main.style.opacity = ''
  void ghost.remove(GHOST_FADE_MS)
}

/** Página nova terminou de entrar: libera a transição e restaura a rolagem. */
function onViewAfterEnter() {
  viewEntered?.()
  settlePageTransition()
  restoreViewScroll(route.fullPath)
}

/** Página nova entrando: se veio da barra, cresce a partir do item. */
function onViewEnter(el: Element) {
  if (!genieFrom) return
  const from = genieFrom
  genieFrom = null
  void playGenie(el, from, 'restore')
}

const historyDots = computed<HistoryNavDot[]>(() =>
  historyIndexes.value.map((dot) => ({
    ...dot,
    label: describeHistoryEntry(historyEntries.value[dot.index], t),
  })),
)

function onNavigate(key: string) {
  const item = mainNavRoutes.find((nav) => nav.key === key)
  if (item) {
    void router.push(item.to)
  }
}

/* v8 ignore start -- :key avalia no mount, mas o remap v8 não casa estes ranges */
function viewKey(viewRoute: typeof route) {
  const navKey = viewRoute.meta.navKey
  return typeof navKey === 'string' ? navKey : String(viewRoute.name ?? viewRoute.path)
}
/* v8 ignore stop */
</script>

<template>
  <GradientBackground
    class="app-shell"
    :class="{ 'app-shell--has-minimized': minimizedPages.hasItems }"
  >
    <header class="app-shell__header">
      <div class="app-shell__brand-group" :aria-label="t('app.name')">
        <img
          v-if="showHeaderLogo"
          class="app-shell__logo"
          :src="logoUrl"
          :alt="t('app.name')"
          width="36"
          height="36"
        >
        <span class="app-shell__brand">
          <span class="app-shell__brand-louvor">{{ t('app.nameLouvor') }}</span>
          <span class="app-shell__brand-ja">{{ t('app.nameJa') }}</span>
        </span>
      </div>
      <div class="app-shell__header-end">
        <DownloadIndicator />
        <UiZoomControls />
        <div class="app-shell__projection">
          <MonitorTargetSelect
            class="app-shell__screens"
            show-label
            persist
          />
          <button
            type="button"
            class="app-shell__project-btn"
            :class="{ 'app-shell__project-btn--on': isProjecting }"
            :disabled="!canToggleProjection"
            :aria-label="projectAriaLabel"
            :title="projectAriaLabel"
            @click="onToggleProjection"
          >
            <i
              class="ti"
              :class="isProjecting ? 'ti-player-stop' : 'ti-presentation'"
              aria-hidden="true"
            />
          </button>
          <button
            v-if="hasOpenScreens"
            type="button"
            class="app-shell__project-btn"
            :aria-label="t('popupControls.closeAll')"
            :title="t('popupControls.closeAll')"
            @click="onCloseAllScreens"
          >
            <i
              class="ti ti-square-x"
              aria-hidden="true"
            />
          </button>
        </div>
        <div class="app-shell__codename-block">
          <CodenameLogo class="app-shell__codename" />
          <span class="app-shell__version" aria-hidden="true">{{ APP_VERSION }}</span>
        </div>
        <!-- v8 ignore start -- login Google desativado; botão nunca renderiza -->
        <button
          v-if="showAccountButton"
          type="button"
          class="app-shell__account"
          :aria-label="t('auth.title')"
          :title="t('auth.title')"
          @click="authDialogOpen = true"
        >
          <i
            class="ti"
            :class="isLoggedIn ? 'ti-user-check' : 'ti-user-circle'"
            aria-hidden="true"
          />
        </button>
        <AuthAccountDialog v-model="authDialogOpen" />
        <!-- v8 ignore stop -->
      </div>
    </header>

    <main ref="mainEl" class="app-shell__main">
      <RouterView v-slot="{ Component, route: viewRoute }">
        <Transition
          :name="pageTransitionName"
          mode="out-in"
          @enter="onViewEnter"
          @after-enter="onViewAfterEnter"
        >
          <component
            :is="Component"
            :key="viewKey(viewRoute)"
          />
        </Transition>
      </RouterView>
    </main>

    <Teleport to="body">
      <MediaChrome />
      <FundosMusicaisChrome />
    </Teleport>

    <BibleChrome />
    <CountdownChrome />
    <SabbathSchoolChrome />
    <TimerChrome />
    <ClockChrome />
    <RandomChrome />

    <BibleInAppProjection
      v-if="bibleInAppPreview"
      @close="bibleStore.clearProjectionWindow"
    />

    <InAppProjectionOverlay
      v-if="randomInAppPreview"
      scope="random"
      :label="t('random.inAppProjection')"
      :close-label="t('random.close')"
      :hint="t('random.projectionHotkeyHint')"
      @close="randomStore.clearProjection"
    >
      <RandomProjectionView embedded />
    </InAppProjectionOverlay>

    <InAppProjectionOverlay
      v-if="timerInAppPreview"
      scope="timer"
      :label="t('timer.inAppProjection')"
      :close-label="t('timer.close')"
      :hint="t('timer.projectionHotkeyHint')"
      @close="timerStore.clearProjection"
    >
      <TimerProjectionView embedded />
    </InAppProjectionOverlay>

    <InAppProjectionOverlay
      v-if="countdownInAppPreview || sabbathSchoolInAppPreview"
      scope="countdown"
      :label="t('countdown.inAppProjection')"
      :close-label="t('countdown.close')"
      :hint="t('countdown.projectionHotkeyHint')"
      @close="sabbathSchoolInAppPreview ? sabbathSchoolStore.clearProjection() : countdownStore.clearProjection()"
    >
      <CountdownProjectionView embedded />
    </InAppProjectionOverlay>

    <InAppProjectionOverlay
      v-if="clockInAppPreview"
      scope="clock"
      :label="t('clock.inAppProjection')"
      :close-label="t('clock.close')"
      :hint="t('clock.projectionHotkeyHint')"
      @close="clockStore.clearProjection"
    >
      <ClockProjectionView embedded />
    </InAppProjectionOverlay>

    <InAppProjectionOverlay
      v-if="annotationInAppPreview"
      scope="liturgy"
      :label="t('liturgy.annotationProjection.inAppProjection')"
      :close-label="t('liturgy.annotationProjection.close')"
      :hint="t('liturgy.annotationProjection.hotkeyHint')"
      @close="stopAnnotationProjection"
    >
      <LiturgyAnnotationStage embedded />
    </InAppProjectionOverlay>

    <div class="app-shell__history">
      <HistoryNav
        :dots="historyDots"
        :can-go-back="canGoBackInHistory"
        :can-go-forward="canGoForwardInHistory"
        :nav-label="t('nav.history.label')"
        :back-label="t('nav.history.back')"
        :forward-label="t('nav.history.forward')"
        @back="history.back"
        @forward="history.forward"
        @go="history.goTo"
      />
    </div>

    <div v-if="minimizedPages.hasItems" class="app-shell__minimized">
      <MinimizedPagesBar
        :items="minimizedItems"
        :current-key="route.fullPath"
        :nav-label="t('minimize.bar')"
        @open="(fullPath: string) => void onOpenMinimized(fullPath)"
        @close="minimizedPages.close"
        @reorder="minimizedPages.move"
      />
    </div>

    <DockFooter
      :items="navItems"
      :active-key="activeKey"
      @select="onNavigate"
    >
      <template #item-badges="{ item }">
        <ShortcutBadge
          v-for="id in dockShortcutIds(item.key)"
          :key="id"
          :shortcut-id="id"
          :shortcut-key="moduleShortcuts[id].key"
          :label="shortcutLabel(id)"
          @change="(key) => onDockShortcutChange(id, key)"
        />
      </template>
    </DockFooter>

    <!-- Mapa de atalhos (Ctrl+letra) — à esquerda dos aparelhos no dock. -->
    <ModuleShortcutsMapButton />
    <!-- Aparelhos ligados a este desktop (remoto, pregador, monitores). -->
    <ConnectedDevicesButton />
  </GradientBackground>
</template>

<style scoped lang="scss">
.app-shell {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.app-shell :deep(.ds-gradient-bg__content) {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.app-shell__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  height: var(--ds-header-height, 5rem);
  padding: 0 var(--ds-spacing-page);
  border-bottom: 1px solid var(--ds-color-outline);
  background: var(--ds-color-surface, #10131a);
  z-index: 40;
}

.app-shell__brand-group {
  display: inline-flex;
  align-items: center;
  gap: 0.75rem;
}

.app-shell__logo {
  width: 36px;
  height: 36px;
  object-fit: contain;
  display: block;
  flex-shrink: 0;
}

.app-shell__brand {
  display: inline-flex;
  align-items: baseline;
  gap: 0.35em;
  font-size: 24px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.app-shell__brand-louvor {
  color: var(--ds-color-on-surface);
}

.app-shell__brand-ja {
  color: var(--ds-color-brand-yellow);
}

.app-shell__header-end {
  display: inline-flex;
  align-items: center;
  gap: 0.75rem;
  margin-left: auto;
}

.app-shell__projection {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  flex-shrink: 0;
}

.app-shell__screens {
  flex-shrink: 0;
}

.app-shell__project-btn {
  display: inline-flex;
  width: 2.25rem;
  height: 2.25rem;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 9999px;
  background: color-mix(in srgb, var(--ds-color-primary) 18%, transparent);
  color: var(--ds-color-primary);
  cursor: pointer;
  transition:
    transform 160ms ease,
    background-color 160ms ease,
    opacity 160ms ease;

  .ti {
    font-size: 1.1rem;
    line-height: 1;
  }

  &:hover:not(:disabled) {
    transform: scale(1.06);
    background: color-mix(in srgb, var(--ds-color-primary) 28%, transparent);
  }

  &--on {
    background: color-mix(in srgb, var(--ds-color-primary) 32%, transparent);
  }

  &:disabled {
    opacity: 0.4;
    cursor: default;
  }
}

.app-shell__codename-block {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 0.75rem;
}

.app-shell__codename {
  display: block;
  height: 2.2rem;
  width: auto;
  flex-shrink: 0;
  opacity: 0.4;
}

:global(html[data-mode='light'] .app-shell__codename) {
  opacity: 1 !important;
}

.app-shell__version {
  color: var(--ds-color-on-surface-variant);
  font-size: 15px;
  font-weight: 500;
  line-height: 1;
}

.app-shell__account {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  background: transparent;
  color: var(--ds-color-on-surface-variant);
  cursor: pointer;
  transition: color 200ms ease, transform 150ms ease;

  .ti {
    font-size: 32px;
    line-height: 1;
  }

  &:hover {
    color: var(--ds-color-primary-soft);
  }

  &:active {
    transform: scale(0.95);
  }
}

/* Faixa voltar/avançar + pontos: logo acima do dock, abaixo das projeções in-app. */
/* Com páginas minimizadas, a barra entra entre a faixa de histórico e o dock. */
.app-shell {
  --app-shell-minimized-offset: 0px;
}

.app-shell--has-minimized {
  --app-shell-minimized-offset: var(--ds-minimized-bar-height);
}

.app-shell__minimized {
  position: fixed;
  left: 0;
  right: 0;
  bottom: var(--ds-dock-height);
  z-index: 45;
  display: flex;
  justify-content: center;
  pointer-events: none;

  > * {
    pointer-events: auto;
  }
}

.app-shell__history {
  position: fixed;
  left: 0;
  right: 0;
  bottom: calc(var(--ds-dock-height) + var(--app-shell-minimized-offset));
  z-index: 45;
  display: flex;
  justify-content: center;
  pointer-events: none;

  > * {
    pointer-events: auto;
  }
}

.app-shell__main {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
  padding-bottom: calc(
    var(--ds-dock-height) + var(--ds-history-nav-height) + var(--app-shell-minimized-offset)
  );

  /* View ativa (RouterView não cria wrapper) preenche a área útil. */
  > * {
    flex: 1 1 auto;
    min-height: 0;
    min-width: 0;
  }
}

/* Desktop médio / 1024×768: chrome mais compacto */
@media (max-width: 1280px) {
  .app-shell__header {
    gap: 0.75rem;
  }

  .app-shell__brand-group {
    gap: 0.5rem;
  }

  .app-shell__logo {
    width: 32px;
    height: 32px;
  }

  .app-shell__brand {
    font-size: 20px;
  }

  .app-shell__codename {
    height: 1.5rem;
  }

  .app-shell__version {
    font-size: 12px;
  }

  .app-shell__account .ti {
    font-size: 26px;
  }

  .app-shell__codename-block {
    gap: 0.35rem;
  }

  .app-shell__header-end {
    gap: 0.5rem;
  }
}
</style>

/**
 * Atalhos Ctrl+letra/número em nível de app (qualquer tela).
 * Views só mostram ShortcutBadge; a ação vive no registry global.
 */
import { onMounted, onUnmounted, ref, type Ref } from 'vue'
import type { Router } from 'vue-router'

import { usePlaylistPanelStore } from '@modules/albums/stores/usePlaylistPanelStore'
import { requestBibleSmartSearch } from '@modules/bible/services/bible-smart-search-bridge'
import { appConfirm } from '@shared/composables/useAppConfirm'
import {
  formatCtrlShortcut,
  getHideShortcutBadges,
  getShortcutsEnabled,
  isTypingTarget,
  loadModuleShortcuts,
  matchCtrlShortcut,
  setHideShortcutBadges,
  setModuleShortcut,
  setShortcutsEnabled,
  type ModuleShortcutBinding,
  type ModuleShortcutId,
  type SetShortcutResult,
} from '@shared/services/module-shortcuts'

type ShortcutAction = () => void | Promise<void>

const actions = new Map<ModuleShortcutId, ShortcutAction>()
const shortcutListeners = new Set<() => void>()

function notifyShortcutListeners() {
  for (const listener of shortcutListeners) {
    try {
      listener()
    } catch {
      /* listener nunca derruba o atalho */
    }
  }
}

export function subscribeModuleShortcuts(listener: () => void): () => void {
  shortcutListeners.add(listener)
  return () => {
    shortcutListeners.delete(listener)
  }
}

export function registerModuleShortcutAction(
  id: ModuleShortcutId,
  action: ShortcutAction,
): () => void {
  actions.set(id, action)
  return () => {
    if (actions.get(id) === action) actions.delete(id)
  }
}

export async function runRegisteredShortcut(id: ModuleShortcutId): Promise<boolean> {
  const action = actions.get(id)
  if (!action) return false
  await action()
  return true
}

/** Avisa quando a recaptura pela bolinha é recusada. */
export async function reportShortcutResult(
  t: (key: string, named?: Record<string, unknown>) => string,
  key: string,
  result: SetShortcutResult,
): Promise<void> {
  if (result.ok) return
  const owner = result.conflictId
  await appConfirm({
    title: t(owner ? 'shortcuts.conflictTitle' : 'shortcuts.invalidTitle'),
    message: owner
      ? t('shortcuts.conflictMessage', {
          combo: formatCtrlShortcut(key),
          owner: t(`shortcuts.labels.${owner}`),
        })
      : t('shortcuts.invalidMessage'),
    confirmLabel: t('common.ok'),
    cancelLabel: t('common.close'),
  })
}

/** Estado reativo compartilhado (badges + listener global). */
export function useModuleShortcutsState(): {
  shortcuts: Ref<Record<ModuleShortcutId, ModuleShortcutBinding>>
  hideBadges: Ref<boolean>
  enabled: Ref<boolean>
  refresh: () => void
  assignShortcut: (id: ModuleShortcutId, key: string) => SetShortcutResult
  setHideBadges: (hidden: boolean) => void
  setEnabled: (on: boolean) => void
} {
  const shortcuts = ref(loadModuleShortcuts())
  const hideBadges = ref(getHideShortcutBadges())
  const enabled = ref(getShortcutsEnabled())
  let stopSubscribe: (() => void) | null = null

  function refresh() {
    shortcuts.value = loadModuleShortcuts()
    hideBadges.value = getHideShortcutBadges()
    enabled.value = getShortcutsEnabled()
  }

  function assignShortcut(id: ModuleShortcutId, key: string): SetShortcutResult {
    const result = setModuleShortcut(id, key)
    if (result.ok) {
      refresh()
      notifyShortcutListeners()
    }
    return result
  }

  function setHideBadges(hidden: boolean) {
    hideBadges.value = setHideShortcutBadges(hidden)
    notifyShortcutListeners()
  }

  function setEnabled(on: boolean) {
    enabled.value = setShortcutsEnabled(on)
    notifyShortcutListeners()
  }

  onMounted(() => {
    stopSubscribe = subscribeModuleShortcuts(refresh)
  })
  onUnmounted(() => {
    stopSubscribe?.()
    stopSubscribe = null
  })

  return { shortcuts, hideBadges, enabled, refresh, assignShortcut, setHideBadges, setEnabled }
}

function isCaptureLegendOpen(): boolean {
  return document.querySelector('[data-testid="shortcut-badge-legend"]') !== null
}

/** Diálogo modal aberto (aria-modal): o teclado é dele — Ctrl+1…7 não navega por trás (guia do editor). */
function isModalDialogOpen(): boolean {
  return document.querySelector('[role="dialog"][aria-modal="true"]') !== null
}

/**
 * Listener único na janela do operador. Chamar em App.vue
 * (junto com useMediaPlayerHotkeys).
 */
export function useGlobalModuleShortcuts(isProjectionWindow: () => boolean): void {
  const map = ref(loadModuleShortcuts())
  const enabled = ref(getShortcutsEnabled())
  let stopSubscribe: (() => void) | null = null

  function onKeyDown(event: KeyboardEvent) {
    // Atalhos desligados no mapa: as teclas seguem o comportamento normal.
    if (!enabled.value) return
    if (isProjectionWindow()) return
    if (isTypingTarget(event.target)) return
    if (isCaptureLegendOpen()) return
    if (isModalDialogOpen()) return

    // Só ids com ação registrada: a mesma tecla muda de dono conforme a tela.
    const id = matchCtrlShortcut(event, map.value, (candidate) => actions.has(candidate))
    if (!id) return

    event.preventDefault()
    event.stopPropagation()
    // Tecla segurada não pode piscar o painel nem reabrir o diálogo.
    if (event.repeat && id.startsWith('liturgy.')) return
    runRegisteredShortcut(id)
  }

  onMounted(() => {
    stopSubscribe = subscribeModuleShortcuts(() => {
      map.value = loadModuleShortcuts()
      enabled.value = getShortcutsEnabled()
    })
    window.addEventListener('keydown', onKeyDown, true)
  })
  onUnmounted(() => {
    stopSubscribe?.()
    stopSubscribe = null
    window.removeEventListener('keydown', onKeyDown, true)
  })
}

/**
 * Ações padrão dos atalhos já existentes (Central de Mídia).
 * Novos prints registram mais ids aqui ou via registerModuleShortcutAction.
 */
export function installCoreModuleShortcutActions(router: Router): () => void {
  const goNav = (path: string) => async () => {
    if (router.currentRoute.value.path !== path) {
      await router.push(path)
    }
  }
  const unsubs = [
    registerModuleShortcutAction('nav.home', goNav('/')),
    registerModuleShortcutAction('nav.albums', goNav('/albums')),
    registerModuleShortcutAction('nav.albumsLetter', goNav('/albums')),
    registerModuleShortcutAction('nav.community', goNav('/community')),
    registerModuleShortcutAction('nav.liturgy', goNav('/liturgy')),
    registerModuleShortcutAction('nav.bible', goNav('/bible')),
    // Ctrl+B: Bíblia já na busca inteligente (de propósito).
    registerModuleShortcutAction('nav.bibleLetter', async () => {
      if (router.currentRoute.value.path !== '/bible') {
        await router.push('/bible')
      }
      requestBibleSmartSearch()
    }),
    registerModuleShortcutAction('nav.utilities', goNav('/utilities')),
    registerModuleShortcutAction('nav.settings', goNav('/settings/appearance')),
    registerModuleShortcutAction('albums.youtube', async () => {
      await router.push({ name: 'albums-youtube' })
    }),
    registerModuleShortcutAction('albums.fundosMusicais', async () => {
      // Rota chega com o módulo Fundos Musicais; até lá cai na Central.
      if (router.hasRoute('albums-fundos-musicais')) {
        await router.push({ name: 'albums-fundos-musicais' })
        return
      }
      await router.push({ name: 'albums' })
    }),
    registerModuleShortcutAction('albums.playlists', async () => {
      usePlaylistPanelStore().open = true
      if (router.currentRoute.value.name !== 'albums') {
        await router.push({ name: 'albums' })
      }
    }),
    registerModuleShortcutAction('utilities.clock', async () => {
      await router.push({ name: 'utilities-clock' })
    }),
    registerModuleShortcutAction('utilities.timer', async () => {
      await router.push({ name: 'utilities-timer' })
    }),
    registerModuleShortcutAction('utilities.countdown', async () => {
      await router.push({ name: 'utilities-countdown' })
    }),
    registerModuleShortcutAction('utilities.random', async () => {
      await router.push({ name: 'utilities-random' })
    }),
    registerModuleShortcutAction('utilities.sabbathSchool', async () => {
      await router.push({ name: 'utilities-sabbath-school' })
    }),
    registerModuleShortcutAction('utilities.announcements', async () => {
      await router.push({ name: 'utilities-announcements' })
    }),
    registerModuleShortcutAction('settings.transmission', async () => {
      await router.push({ name: 'settings-transmission' })
    }),
    registerModuleShortcutAction('settings.remote', async () => {
      await router.push({ name: 'settings-remote' })
    }),
    registerModuleShortcutAction('settings.palco', async () => {
      await router.push({ name: 'settings-palco' })
    }),
  ]
  return () => {
    for (const stop of unsubs) stop()
  }
}

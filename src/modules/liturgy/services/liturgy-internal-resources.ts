import type { Router } from 'vue-router'

import { listFundoOptions } from '@modules/albums/services/fundos-catalog'
import { loadFundoPlayModes } from '@modules/albums/services/fundos-play-mode'
import { useFundosMusicaisPlayerStore } from '@modules/albums/stores/useFundosMusicaisPlayerStore'
import { useClockStore } from '@modules/clock/stores/useClockStore'
import { useCountdownStore } from '@modules/countdown/stores/useCountdownStore'
import { SABBATH_SCHOOL_ROUTE, useSabbathSchoolStore } from '@modules/sabbath-school/stores/useSabbathSchoolStore'
import { useTimerStore } from '@modules/timer/stores/useTimerStore'

import type { LiturgyItem } from '../types/liturgy'
import type { LiturgyActionResult } from './liturgy-actions'

/** Toca o fundo como na tela "Fundos Musicais" (mesma reprodução contínua). */
export async function playLiturgyBackgroundMusic(item: LiturgyItem): Promise<LiturgyActionResult> {
  const options = await listFundoOptions()
  const fundo = options.find((entry) => entry.key === item.fundoKey)
  if (!fundo?.downloaded) return { ok: false, messageKey: 'liturgy.messages.fundoMissing' }

  const player = useFundosMusicaisPlayerStore()
  // Já é o fundo no ar: toggleTrack pausaria.
  if (!player.isTrackPlaying(fundo.scope, fundo.fileName)) {
    const mode = loadFundoPlayModes()[fundo.scope]
    await player.toggleTrack(
      { scope: fundo.scope, fileName: fundo.fileName, title: fundo.title },
      mode.continuous
        ? {
            entries: options.filter((entry) => entry.scope === fundo.scope && entry.downloaded),
            shuffled: mode.order === 'shuffle',
          }
        : undefined,
      // O vídeo de fundo só entra pela setinha do player flutuante.
      { manualVideo: true },
    )
  }
  return player.isTrackPlaying(fundo.scope, fundo.fileName)
    ? { ok: true }
    : { ok: false, messageKey: 'liturgy.messages.fundoMissing' }
}

/** Projeta o temporizador do zero e abre a tela dele, onde ficam os controles. */
export async function startLiturgyTimer(item: LiturgyItem, router: Router): Promise<LiturgyActionResult> {
  switch (item.timerTool) {
    case 'clock': {
      const clock = useClockStore()
      clock.hydrate()
      await clock.syncProjection()
      await router.push({ name: 'utilities-clock' })
      return { ok: true }
    }
    case 'timer': {
      const timer = useTimerStore()
      timer.hydrate()
      timer.pause()
      timer.reset()
      await timer.syncProjection()
      timer.start()
      await router.push({ name: 'utilities-timer' })
      return { ok: true }
    }
    case 'countdown': {
      const countdown = useCountdownStore()
      countdown.hydrate()
      // Com a contagem rodando, a duração não muda.
      countdown.pause()
      countdown.setDurationMs(item.durationMs)
      await countdown.syncProjection()
      countdown.start()
      await router.push({ name: 'utilities-countdown' })
      return { ok: true }
    }
    default:
      return { ok: false, messageKey: 'liturgy.messages.timerMissing' }
  }
}

/** Inicia a contagem com a agenda e os avisos já configurados na tela dela. */
export async function startLiturgySabbathSchool(router: Router): Promise<LiturgyActionResult> {
  const store = useSabbathSchoolStore()
  // Contagem anterior já encerrada (pode estar no negativo): começa outra.
  if (store.runtime.finished) store.stop()
  // Contagem em andamento não recomeça: só volta para a tela e para a projeção.
  const ready = store.isRunning || store.canStart()
  if (ready) {
    await store.syncProjection()
    store.start()
  }
  await router.push({ name: SABBATH_SCHOOL_ROUTE })
  return ready ? { ok: true } : { ok: false, messageKey: 'liturgy.messages.sabbathSchoolNotReady' }
}

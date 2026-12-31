// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Router } from 'vue-router'

const mocks = vi.hoisted(() => ({
  fundos: [] as Array<{ key: string; scope: string; fileName: string; title: string; downloaded: boolean }>,
  player: { active: '', toggleTrack: vi.fn() },
}))

vi.mock('@modules/albums/services/fundos-catalog', () => ({ listFundoOptions: async () => mocks.fundos }))
vi.mock('@modules/albums/stores/useFundosMusicaisPlayerStore', () => ({
  useFundosMusicaisPlayerStore: () => ({
    isTrackPlaying: (scope: string, fileName: string) => mocks.player.active === `${scope}:${fileName}`,
    toggleTrack: mocks.player.toggleTrack,
  }),
}))
vi.mock('@modules/settings/services/obs-detection', () => ({ detectObsBeforeProjection: async () => {} }))
vi.mock('@shared/composables/useProjectionWindow', () => ({
  closeProjectionModule: vi.fn(),
  hasSelectedExtendedProjectionTargets: async () => true,
  isProjectionModuleOpen: () => true,
  openProjectionModule: async () => true,
}))

import { useCountdownStore } from '@modules/countdown/stores/useCountdownStore'

import { DEFAULT_LITURGY_ITEM_DRAFT, type LiturgyItemDraft } from '../../types/liturgy'
import { buildLiturgyItemFromDraft, draftFromLiturgyItem, isLiturgyItemDraftValid } from '../liturgy-item-helpers'
import { playLiturgyBackgroundMusic, startLiturgyTimer } from '../liturgy-internal-resources'
import { normalizeLiturgyState } from '../liturgy-preferences'

const router = { push: vi.fn(async () => {}) } as unknown as Router
const draft = (partial: Partial<LiturgyItemDraft>): LiturgyItemDraft => ({
  ...DEFAULT_LITURGY_ITEM_DRAFT,
  name: 'Item',
  ...partial,
})
const build = (partial: Partial<LiturgyItemDraft>) =>
  buildLiturgyItemFromDraft(draft(partial), { musicList: [], bibleBooks: [] })

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  mocks.player.active = ''
  mocks.player.toggleTrack.mockReset().mockImplementation(async (entry: { scope: string; fileName: string }) => {
    mocks.player.active = `${entry.scope}:${entry.fileName}`
  })
  mocks.fundos = [
    { key: 'user:a.mp3', scope: 'user', fileName: 'a.mp3', title: 'A', downloaded: true },
    { key: 'system:b.mp3', scope: 'system', fileName: 'b.mp3', title: 'B', downloaded: false },
  ]
})

describe('recursos internos na liturgia', () => {
  it('a escolha sobrevive a salvar, reabrir e editar', () => {
    const items = [
      build({ type: 'background_music', fundoKey: 'user:a.mp3', fundoTitle: 'A' }),
      build({ type: 'timers', timerTool: 'countdown', durationMs: 600_000 }),
      build({ type: 'sabbath_school' }),
    ]
    const saved = normalizeLiturgyState(JSON.parse(JSON.stringify({ weekdays: { saturday: items } }))).weekdays.saturday
    expect(saved.map((item) => item.type)).toEqual(['background_music', 'timers', 'sabbath_school'])
    expect(draftFromLiturgyItem(saved[0]!)).toMatchObject({ fundoKey: 'user:a.mp3', fundoTitle: 'A' })
    expect(draftFromLiturgyItem(saved[1]!)).toMatchObject({ timerTool: 'countdown', durationMs: 600_000 })
  })

  it('exige a escolha do fundo, do temporizador e do tempo da contagem', () => {
    expect(isLiturgyItemDraftValid(draft({ type: 'background_music' }))).toBe(false)
    expect(isLiturgyItemDraftValid(draft({ type: 'timers' }))).toBe(false)
    expect(isLiturgyItemDraftValid(draft({ type: 'timers', timerTool: 'countdown' }))).toBe(false)
    expect(isLiturgyItemDraftValid(draft({ type: 'timers', timerTool: 'clock' }))).toBe(true)
  })

  it('toca o fundo escolhido e não pausa se ele já está no ar', async () => {
    const item = build({ type: 'background_music', fundoKey: 'user:a.mp3' })
    expect(await playLiturgyBackgroundMusic(item)).toEqual({ ok: true })
    expect(await playLiturgyBackgroundMusic(item)).toEqual({ ok: true })
    expect(mocks.player.toggleTrack).toHaveBeenCalledOnce()
  })

  it('fundo não baixado avisa em vez de tocar', async () => {
    const item = build({ type: 'background_music', fundoKey: 'system:b.mp3' })
    expect((await playLiturgyBackgroundMusic(item)).ok).toBe(false)
    expect(mocks.player.toggleTrack).not.toHaveBeenCalled()
  })

  it('timer começa com o tempo do item, mesmo com outra contagem rodando', async () => {
    const countdown = useCountdownStore()
    countdown.setDurationMs(60_000)
    countdown.start()
    const item = build({ type: 'timers', timerTool: 'countdown', durationMs: 600_000 })
    expect(await startLiturgyTimer(item, router)).toEqual({ ok: true })
    expect(countdown.runtime.durationMs).toBe(600_000)
    expect(countdown.isRunning).toBe(true)
    expect(router.push).toHaveBeenCalledWith({ name: 'utilities-countdown' })
    countdown.reset()
  })
})

// @vitest-environment node
import { describe, expect, it } from 'vitest'

import {
  formatYoutubeDurationMs,
  youtubeSearchItemFromLink,
} from '../services/youtube-player'

describe('formatYoutubeDurationMs', () => {
  it('formata m:ss e h:mm:ss; ignora inválido', () => {
    expect(formatYoutubeDurationMs(0)).toBe('')
    expect(formatYoutubeDurationMs(-1)).toBe('')
    expect(formatYoutubeDurationMs(65_000)).toBe('1:05')
    expect(formatYoutubeDurationMs(3_725_000)).toBe('1:02:05')
  })
})

describe('youtubeSearchItemFromLink', () => {
  it('monta o card com meta e thumbnail padrão', () => {
    expect(
      youtubeSearchItemFromLink('Q6V92PzabX8', {
        title: 'Hino',
        channel: 'Arautos',
        durationText: '3:10',
      }),
    ).toEqual({
      videoId: 'Q6V92PzabX8',
      title: 'Hino',
      channel: 'Arautos',
      durationText: '3:10',
      viewsText: '',
      publishedText: '',
      thumbnail: 'https://i.ytimg.com/vi/Q6V92PzabX8/hqdefault.jpg',
      live: false,
    })
  })

  it('sem meta usa o id como título', () => {
    expect(youtubeSearchItemFromLink('AAAAAAAAAAA', null).title).toBe('AAAAAAAAAAA')
  })
})

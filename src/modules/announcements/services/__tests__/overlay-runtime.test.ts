import { describe, expect, it } from 'vitest'

import type { OverlayAnnouncement } from '../../types/announcements'
import {
  DEFAULT_OVERLAY_RUNTIME,
  overlayRuntimeFromItem,
  overlayRuntimeHasContent,
  readOverlayRuntime,
} from '../overlay-runtime'

describe('overlay-runtime', () => {
  it('monta runtime composto a partir do aviso', () => {
    const item: OverlayAnnouncement = {
      id: 'o1',
      kind: 'overlay',
      title: 'QR',
      text: 'Inscrição',
      textColor: '#ffffff',
      fontId: null,
      fontFamily: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', system-ui, sans-serif",
      fontSize: 72,
      textX: 0.5,
      textY: 0.2,
      imageFile: { relativePath: 'modulos/avisos/o1/1.png', name: 'qr.png' },
      imageX: 0.9,
      imageY: 0.2,
      imageScale: 1.5,
      videoFile: { relativePath: 'modulos/avisos/o1/2.mp4', name: 'loop.mp4' },
      videoX: 0.3,
      videoY: 0.7,
      videoScale: 0.8,
      loopVideo: true,
      clockEnabled: true,
      clockShowSeconds: false,
      clockFormat24h: true,
      clockFontId: null,
      clockFontFamily: "'Plus Jakarta Sans Variable', system-ui, sans-serif",
      clockFontSize: 64,
      clockColor: '#ffffff',
      clockBold: true,
      clockX: 0.5,
      clockY: 0.08,
    }
    expect(overlayRuntimeFromItem(item)).toMatchObject({
      active: true,
      itemId: 'o1',
      text: 'Inscrição',
      imageRelativePath: 'modulos/avisos/o1/1.png',
      imageX: 0.9,
      imageY: 0.2,
      imageScale: 1.5,
      videoRelativePath: 'modulos/avisos/o1/2.mp4',
      videoX: 0.3,
      videoY: 0.7,
      videoScale: 0.8,
    })
    expect(overlayRuntimeHasContent(overlayRuntimeFromItem(item))).toBe(true)
  })

  it('default sem storage', () => {
    expect(readOverlayRuntime()).toEqual(DEFAULT_OVERLAY_RUNTIME)
  })
})

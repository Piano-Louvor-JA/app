import { describe, it, expect, vi, beforeEach } from 'vitest'
import { shouldReviveRenderer, watchRendererRevive, resetReviveStateForTests } from '../renderer-revive.mjs'

function fakeApp() {
  const listeners = new Map()
  return {
    on: (ev, fn) => { listeners.set(ev, fn) },
    emit: (ev, ...args) => { listeners.get(ev)?.({}, ...args) },
  }
}

function fakeContents(id, { destroyed = false } = {}) {
  const listeners = new Map()
  return {
    id,
    isDestroyed: () => destroyed,
    on: (ev, fn) => { listeners.set(ev, fn) },
    emit: (ev, detail) => { listeners.get(ev)?.({}, detail) },
    reload: vi.fn(),
  }
}

describe('renderer-revive', () => {
  beforeEach(() => resetReviveStateForTests())

  it('recarrega webContents quando o renderer cai', () => {
    const app = fakeApp()
    watchRendererRevive(app)
    const contents = fakeContents(7)
    app.emit('web-contents-created', contents)
    contents.emit('render-process-gone', { reason: 'oom' })
    expect(contents.reload).toHaveBeenCalledTimes(1)
  })

  it('não revive janela destruída', () => {
    const app = fakeApp()
    watchRendererRevive(app)
    const contents = fakeContents(8, { destroyed: true })
    app.emit('web-contents-created', contents)
    contents.emit('render-process-gone', { reason: 'crashed' })
    expect(contents.reload).not.toHaveBeenCalled()
  })

  it('para após 5 quedas em 2 min (anti crash-loop)', () => {
    const app = fakeApp()
    const log = vi.fn()
    watchRendererRevive(app, log)
    const contents = fakeContents(9)
    app.emit('web-contents-created', contents)
    const nowSpy = vi.spyOn(Date, 'now')
    const t0 = 1_000_000
    for (let i = 0; i < 8; i++) {
      nowSpy.mockReturnValue(t0 + i * 1_000)
      contents.emit('render-process-gone', { reason: 'oom' })
    }
    nowSpy.mockRestore()
    expect(contents.reload).toHaveBeenCalledTimes(5)
    expect(log).toHaveBeenCalledWith(expect.stringContaining('crash-loop'))
  })

  it('recupera cota após janela de 2 min', () => {
    const t0 = 1_000_000
    for (let i = 0; i < 5; i++) expect(shouldReviveRenderer(1, t0 + i)).toBe(true)
    expect(shouldReviveRenderer(1, t0 + 60_000)).toBe(false)
    expect(shouldReviveRenderer(1, t0 + 120_001)).toBe(true)
  })
})

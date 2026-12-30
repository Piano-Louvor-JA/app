import { describe, it, expect, vi } from 'vitest'
import { createBootWatchdog } from '../boot-watchdog.mjs'

// Relógio falso: avança tempo sem esperar de verdade.
function fakeClock() {
  let now = 0
  const timers = []
  return {
    now: () => now,
    setTimeout: (fn, ms) => { const t = { at: now + ms, fn, done: false }; timers.push(t); return t },
    clearTimeout: (t) => { if (t) t.done = true },
    advance(ms) {
      const end = now + ms
      for (;;) {
        const next = timers.filter((t) => !t.done && t.at <= end).sort((a, b) => a.at - b.at)[0]
        if (!next) break
        now = next.at
        next.done = true
        next.fn()
      }
      now = end
    },
  }
}

function harness(opts = {}) {
  const clock = fakeClock()
  const events = []
  const wd = createBootWatchdog({
    ...clock,
    stallMs: 30_000,
    progressMs: 15_000,
    maxReloads: 2,
    onSlow: () => events.push('slow'),
    onStalled: () => events.push('stalled'),
    onReload: () => events.push('reload'),
    onFatal: () => events.push('fatal'),
    ...opts,
  })
  return { wd, clock, events }
}

describe('boot-watchdog: lentidão não destrói janela', () => {
  it('renderer atrasado 16s com progresso continua sem falha', () => {
    const { wd, clock, events } = harness()
    wd.start()
    clock.advance(10_000)
    wd.progress('first-paint')
    clock.advance(6_000) // 16s no total, progresso a cada <15s
    wd.progress('vue-mount')
    clock.advance(20_000)
    expect(events).not.toContain('fatal')
    expect(events).not.toContain('reload')
  })

  it('renderer atrasado 30s mostra aviso de progresso (slow), nunca fatal', () => {
    const { wd, clock, events } = harness()
    wd.start()
    clock.advance(30_000)
    expect(events).toContain('slow')
    expect(events).not.toContain('fatal')
  })

  it('travado de verdade: recarrega no máximo maxReloads vezes e depois para (sem loop)', () => {
    const { wd, clock, events } = harness()
    wd.start()
    clock.advance(10 * 60_000)
    expect(events.filter((e) => e === 'reload')).toHaveLength(2)
    expect(events.filter((e) => e === 'fatal')).toHaveLength(1)
    const before = events.length
    clock.advance(10 * 60_000)
    expect(events.length).toBe(before) // nada mais depois do fatal
  })

  it('ready encerra o watchdog sem disparar nada', () => {
    const { wd, clock, events } = harness()
    wd.start()
    clock.advance(5_000)
    wd.ready()
    clock.advance(10 * 60_000)
    expect(events).toEqual([])
  })

  it('nunca expõe destruição de janela (API não tem destroy)', () => {
    const { wd } = harness()
    expect(wd).not.toHaveProperty('destroy')
  })
})

import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import {
  createTimerIndependentRemote,
  isTimerIndependentAction,
  type IndependentMode,
  type IndependentTv,
  type TimerIndependentDeps,
} from '../renderer/timer-independent'
import type { ShareLayoutId } from '@shared/services/share-layout'

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

function setup(overrides: Partial<TimerIndependentDeps> = {}) {
  const monitors = ref<Record<string, number[]>>({})
  const modes = ref<Record<string, IndependentMode>>({})
  const layouts = ref<Record<string, ShareLayoutId>>({})
  const obs = ref<Record<string, string>>({})
  const obsModes = ref<Record<string, IndependentMode>>({})
  const tvAssign = ref<Record<string, string>>({})
  const tvModes = ref<Record<string, IndependentMode>>({})
  const tv: IndependentTv = { uid: 'u1', name: 'TV Sala', slotLabel: 'Palco 1' }
  const deps: TimerIndependentDeps = {
    listDisplays: vi.fn(async () => [
      { id: 1, isPrimary: true, bounds: { width: 1920, height: 1080 } },
      { id: 2, isPrimary: false, bounds: { width: 1280, height: 720 } },
      { id: 3, isPrimary: false, bounds: { width: 3840, height: 2160 } },
    ]),
    enabledMonitorIds: () => [2],
    activeMonitors: (m) => monitors.value[m] ?? [],
    activeMode: (m) => modes.value[m] ?? null,
    activeLayout: (m) => layouts.value[m] ?? null,
    project: vi.fn(async (m, id, mode, layout) => {
      monitors.value = { ...monitors.value, [m]: [...new Set([...(monitors.value[m] ?? []), id])] }
      modes.value = { ...modes.value, [m]: mode }
      if (mode === 'share') layouts.value = { ...layouts.value, [m]: layout }
      return true
    }),
    unproject: vi.fn((m, id) => {
      monitors.value = { ...monitors.value, [m]: (monitors.value[m] ?? []).filter((x) => x !== id) }
    }),
    stop: vi.fn((m) => {
      monitors.value = { ...monitors.value, [m]: [] }
    }),
    listObsOutputs: vi.fn(async () => [{ id: '0', label: 'OBS' }]),
    obsAssignment: (id) => obs.value[id],
    obsMode: (id) => obsModes.value[id],
    assignObs: vi.fn((id, m, mode) => {
      const next = { ...obs.value }
      if (m) next[id] = m
      else delete next[id]
      obs.value = next
      if (m) obsModes.value = { ...obsModes.value, [id]: mode }
    }),
    clearObs: vi.fn(),
    listTvs: vi.fn(async () => [tv]),
    tvKey: (item) => `key-${item.uid}`,
    tvAssignment: (key) => tvAssign.value[key],
    tvMode: (key) => tvModes.value[key],
    assignTv: vi.fn(async (item, m, mode) => {
      const next = { ...tvAssign.value }
      if (m) next[`key-${item.uid}`] = m
      else delete next[`key-${item.uid}`]
      tvAssign.value = next
      if (m) tvModes.value = { ...tvModes.value, [`key-${item.uid}`]: mode }
    }),
    clearTvs: vi.fn(async () => {}),
    detectObs: vi.fn(async () => {}),
    ...overrides,
  }
  const remote = createTimerIndependentRemote(deps)
  return { remote, deps, monitors, modes, obsModes, tvModes }
}

describe('isTimerIndependentAction', () => {
  it('reconhece só as ações de projeção independente dos temporizadores', () => {
    expect(isTimerIndependentAction('clock.setIndependentMode')).toBe(true)
    expect(isTimerIndependentAction('countdown.setIndependentTarget')).toBe(true)
    expect(isTimerIndependentAction('timer.stopIndependent')).toBe(true)
    expect(isTimerIndependentAction('timer.start')).toBe(false)
    expect(isTimerIndependentAction('bible.setIndependentMode')).toBe(false)
  })
})

describe('createTimerIndependentRemote', () => {
  it('lista monitores estendidos, OBS e TVs; monitor fora de "Telas" vem desativado', async () => {
    const { remote } = setup()
    await flush()
    const snap = remote.snapshot('clock')
    expect(snap).toMatchObject({ mode: 'overlay', layout: 'split', live: false })
    expect(snap.layouts).toContain('corner-br')
    expect(snap.monitors).toEqual([
      { id: 'monitor:2', label: 'Monitor 2', detail: '1280 × 720', selected: false, onAir: false, enabled: true },
      { id: 'monitor:3', label: 'Monitor 3', detail: '3840 × 2160', selected: false, onAir: false, enabled: false },
    ])
    expect(snap.remotes.map((r) => r.id)).toEqual(['obs:0', 'tv:u1'])
  })

  it('Sobrepor: marcar o monitor projeta em tela cheia', async () => {
    const { remote, deps } = setup()
    expect(await remote.execute('clock.setIndependentTarget', { targetId: 'monitor:2', enabled: true })).toBe(true)
    expect(deps.detectObs).toHaveBeenCalled()
    expect(deps.project).toHaveBeenCalledWith('clock', 2, 'overlay', 'split')
    expect(remote.snapshot('clock')).toMatchObject({ live: true, mode: 'overlay' })
    expect(remote.snapshot('clock').monitors[0]).toMatchObject({ onAir: true, selected: true })
  })

  it('Compartilhar: usa o formato escolhido no palco', async () => {
    const { remote, deps } = setup()
    await remote.execute('timer.setIndependentMode', { mode: 'share' })
    await remote.execute('timer.setIndependentLayout', { layout: 'corner-br' })
    await remote.execute('timer.setIndependentTarget', { targetId: 'monitor:2', enabled: true })
    expect(deps.project).toHaveBeenCalledWith('timer', 2, 'share', 'corner-br')
    expect(remote.snapshot('timer')).toMatchObject({ mode: 'share', layout: 'corner-br' })
  })

  it('trocar o formato com monitor no ar reaplica o compartilhamento', async () => {
    const { remote, deps } = setup()
    await remote.execute('clock.setIndependentMode', { mode: 'share' })
    await remote.execute('clock.setIndependentTarget', { targetId: 'monitor:2', enabled: true })
    vi.mocked(deps.project).mockClear()
    await remote.execute('clock.setIndependentLayout', { layout: 'footer' })
    expect(deps.project).toHaveBeenCalledWith('clock', 2, 'share', 'footer')
    vi.mocked(deps.project).mockClear()
    await remote.execute('clock.setIndependentLayout', { layout: 'footer' })
    expect(deps.project).not.toHaveBeenCalled()
  })

  it('formato no modo Sobrepor só fica guardado para o próximo Compartilhar', async () => {
    const { remote, deps } = setup()
    await remote.execute('clock.setIndependentTarget', { targetId: 'monitor:2', enabled: true })
    vi.mocked(deps.project).mockClear()
    await remote.execute('clock.setIndependentLayout', { layout: 'header' })
    expect(deps.project).not.toHaveBeenCalled()
    expect(remote.snapshot('clock').layout).toBe('header')
  })

  it('desmarcar o monitor tira só ele; monitor desativado em "Telas" é recusado', async () => {
    const { remote, deps } = setup()
    await remote.execute('clock.setIndependentTarget', { targetId: 'monitor:2', enabled: true })
    expect(await remote.execute('clock.setIndependentTarget', { targetId: 'monitor:2', enabled: false })).toBe(true)
    expect(deps.unproject).toHaveBeenCalledWith('clock', 2)
    expect(await remote.execute('clock.setIndependentTarget', { targetId: 'monitor:3', enabled: true })).toBe(false)
  })

  it('monitor já no ar no mesmo modo não reabre', async () => {
    const { remote, deps } = setup()
    await remote.execute('clock.setIndependentTarget', { targetId: 'monitor:2', enabled: true })
    vi.mocked(deps.project).mockClear()
    expect(await remote.execute('clock.setIndependentTarget', { targetId: 'monitor:2', enabled: true })).toBe(true)
    expect(deps.project).not.toHaveBeenCalled()
  })

  it('conexão OBS e TV do Palco recebem o módulo no modo escolhido', async () => {
    const { remote, deps } = setup()
    await remote.execute('countdown.setIndependentMode', { mode: 'share' })
    expect(await remote.execute('countdown.setIndependentTarget', { targetId: 'obs:0', enabled: true })).toBe(true)
    expect(deps.assignObs).toHaveBeenCalledWith('0', 'countdown', 'share')
    expect(await remote.execute('countdown.setIndependentTarget', { targetId: 'tv:u1', enabled: true })).toBe(true)
    expect(deps.assignTv).toHaveBeenCalledWith(expect.objectContaining({ uid: 'u1' }), 'countdown', 'share')
    const snap = remote.snapshot('countdown')
    expect(snap.live).toBe(true)
    expect(snap.remotes.every((item) => item.onAir)).toBe(true)

    await remote.execute('countdown.setIndependentTarget', { targetId: 'obs:0', enabled: false })
    expect(deps.assignObs).toHaveBeenLastCalledWith('0', null, 'share')
    await remote.execute('countdown.setIndependentTarget', { targetId: 'tv:u1', enabled: false })
    expect(deps.assignTv).toHaveBeenLastCalledWith(expect.objectContaining({ uid: 'u1' }), null, 'share')
  })

  it('o modo da conexão no ar vale quando o celular ainda não escolheu', async () => {
    const { remote, obsModes } = setup()
    await remote.execute('clock.setIndependentTarget', { targetId: 'obs:0', enabled: true })
    obsModes.value = { '0': 'share' }
    expect(remote.snapshot('clock').mode).toBe('share')
  })

  it('destino desconhecido ou comando inválido é recusado', async () => {
    const { remote } = setup()
    await flush()
    expect(await remote.execute('clock.setIndependentTarget', { targetId: 'obs:9', enabled: true })).toBe(false)
    expect(await remote.execute('clock.setIndependentTarget', { targetId: 'tv:x', enabled: true })).toBe(false)
    expect(await remote.execute('clock.setIndependentTarget', { targetId: 'monitor:abc', enabled: true })).toBe(false)
    expect(await remote.execute('clock.setIndependentTarget', { targetId: 'nada', enabled: true })).toBe(false)
    expect(await remote.execute('clock.setIndependentTarget', { targetId: 'monitor:2' })).toBe(false)
    expect(await remote.execute('clock.setIndependentMode', { mode: 'tela-cheia' })).toBe(false)
    expect(await remote.execute('clock.setIndependentLayout', { layout: 'meio' })).toBe(false)
    expect(await remote.execute('clock.outra', {})).toBe(false)
    expect(await remote.execute('bible.setIndependentMode', { mode: 'share' })).toBe(false)
  })

  it('contagem regressiva assume a saída antes de projetar; recusa interrompe', async () => {
    const beforeProject = vi.fn(() => false)
    const { remote, deps } = setup({ beforeProject })
    expect(await remote.execute('countdown.setIndependentTarget', { targetId: 'monitor:2', enabled: true })).toBe(false)
    expect(beforeProject).toHaveBeenCalledWith('countdown')
    expect(deps.project).not.toHaveBeenCalled()
    expect(await remote.execute('countdown.setIndependentTarget', { targetId: 'obs:0', enabled: true })).toBe(false)
    expect(await remote.execute('countdown.setIndependentTarget', { targetId: 'tv:u1', enabled: true })).toBe(false)
  })

  it('encerrar tira o módulo de monitores, OBS e TVs', async () => {
    const { remote, deps } = setup()
    expect(await remote.execute('timer.stopIndependent', {})).toBe(true)
    expect(deps.clearObs).toHaveBeenCalledWith('timer')
    expect(deps.clearTvs).toHaveBeenCalledWith('timer', [expect.objectContaining({ uid: 'u1' })])
    expect(deps.stop).toHaveBeenCalledWith('timer')
  })

  it('acompanha a troca de monitores e para de ouvir ao encerrar', async () => {
    let push: ((d: Array<{ id: number; isPrimary: boolean; bounds: { width: number; height: number } }>) => void) | null = null
    const unsubscribe = vi.fn()
    const offTvs = vi.fn()
    let tvsChanged: (() => void) | null = null
    const { remote, deps } = setup({
      subscribeDisplays: (cb) => {
        push = cb
        return unsubscribe
      },
      onTvsChanged: (cb) => {
        tvsChanged = cb
        return offTvs
      },
    })
    await flush()
    push!([{ id: 9, isPrimary: false, bounds: { width: 800, height: 600 } }])
    expect(remote.snapshot('clock').monitors.map((m) => m.id)).toEqual(['monitor:9'])
    tvsChanged!()
    await flush()
    expect(deps.listTvs).toHaveBeenCalledTimes(2)
    remote.dispose()
    expect(unsubscribe).toHaveBeenCalled()
    expect(offTvs).toHaveBeenCalled()
  })

  it('falha ao ler destinos mantém a lista anterior', async () => {
    const { remote, deps } = setup()
    await flush()
    vi.mocked(deps.listDisplays).mockRejectedValueOnce(new Error('ipc'))
    vi.mocked(deps.listObsOutputs).mockRejectedValueOnce(new Error('ipc'))
    vi.mocked(deps.listTvs).mockRejectedValueOnce(new Error('ipc'))
    await remote.refresh()
    expect(remote.snapshot('clock').monitors).toHaveLength(2)
    expect(remote.snapshot('clock').remotes).toHaveLength(2)
  })

  it('ignora comando que chega enquanto outro está em andamento', async () => {
    let release: () => void = () => {}
    const { remote } = setup({ detectObs: () => new Promise<void>((resolve) => { release = resolve }) })
    const first = remote.execute('clock.setIndependentTarget', { targetId: 'monitor:2', enabled: true })
    await flush()
    expect(await remote.execute('clock.setIndependentMode', { mode: 'share' })).toBe(false)
    release()
    expect(await first).toBe(true)
  })
})

describe('anotações (liturgia e textos dos anúncios)', () => {
  function annotationSetup(claimed: { value: boolean }, prepare = vi.fn(() => true)) {
    const scope = vi.fn((module: string, msg: Record<string, unknown>) => {
      if (module !== 'annotation') return undefined
      if (msg.itemId !== 'liturgy:3') return null
      return { claimed: claimed.value, prepare: () => { claimed.value = true; return prepare() } }
    })
    return { ...setup({ scope, obsEnabled: (m) => m !== 'annotation' }), prepare, scope }
  }

  it('reconhece as ações e lista destinos sem OBS', async () => {
    const { remote } = annotationSetup({ value: false })
    await flush()
    expect(isTimerIndependentAction('annotation.setIndependentTarget')).toBe(true)
    expect(remote.snapshot('annotation').remotes.map((r) => r.id)).toEqual(['tv:u1'])
    expect(remote.snapshot('clock').remotes.map((r) => r.id)).toEqual(['obs:0', 'tv:u1'])
  })

  it('item inexistente é recusado; OBS é recusado', async () => {
    const { remote, deps } = annotationSetup({ value: false })
    await flush()
    expect(await remote.execute('annotation.setIndependentTarget', { itemId: 'liturgy:9', targetId: 'monitor:2', enabled: true })).toBe(false)
    expect(await remote.execute('annotation.setIndependentTarget', { itemId: 'liturgy:3', targetId: 'obs:0', enabled: true })).toBe(false)
    expect(deps.project).not.toHaveBeenCalled()
  })

  it('marcar monitor publica a anotação escolhida antes de projetar', async () => {
    const claimed = { value: false }
    const { remote, deps, prepare } = annotationSetup(claimed)
    await flush()
    expect(await remote.execute('annotation.setIndependentTarget', { itemId: 'liturgy:3', targetId: 'monitor:2', enabled: true })).toBe(true)
    expect(prepare).toHaveBeenCalledOnce()
    expect(deps.project).toHaveBeenCalledWith('annotation', 2, 'overlay', 'split')
  })

  it('outra anotação no ar: monitor ativo é reprojetado com o novo conteúdo; desmarcar e encerrar não mexem', async () => {
    const claimed = { value: false }
    const { remote, deps, monitors, modes, prepare } = annotationSetup(claimed)
    monitors.value = { annotation: [2] }
    modes.value = { annotation: 'overlay' }
    await flush()
    const msg = { itemId: 'liturgy:3' }
    expect(await remote.execute('annotation.setIndependentTarget', { ...msg, targetId: 'monitor:2', enabled: false })).toBe(true)
    expect(deps.unproject).not.toHaveBeenCalled()
    expect(await remote.execute('annotation.stopIndependent', msg)).toBe(true)
    expect(deps.stop).not.toHaveBeenCalled()
    expect(await remote.execute('annotation.setIndependentLayout', { ...msg, layout: 'footer' })).toBe(true)
    expect(await remote.execute('annotation.setIndependentTarget', { ...msg, targetId: 'monitor:2', enabled: true })).toBe(true)
    expect(prepare).toHaveBeenCalledOnce()
    expect(deps.project).toHaveBeenCalledOnce()
    expect(await remote.execute('annotation.stopIndependent', msg)).toBe(true)
    expect(deps.stop).toHaveBeenCalledWith('annotation')
  })
})

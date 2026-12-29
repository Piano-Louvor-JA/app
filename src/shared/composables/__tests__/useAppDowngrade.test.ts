// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { _resetAppDowngradeForTests, useAppDowngrade } from '../useAppDowngrade'

type Listener = (...args: unknown[]) => void

function installBridge(overrides: Record<string, unknown> = {}) {
  const listeners: Record<string, Listener> = {}
  const updater = {
    previous: vi.fn(async () => ({ version: '1.38.1' })),
    downgrade: vi.fn(async () => ({ success: true, version: '1.38.1' })),
    install: vi.fn(),
    onProgress: vi.fn((cb: Listener) => { listeners.progress = cb }),
    onDownloaded: vi.fn((cb: Listener) => { listeners.downloaded = cb }),
    ...overrides,
  }
  ;(window as unknown as { louvorja: unknown }).louvorja = { updater }
  return { updater, listeners }
}

describe('useAppDowngrade', () => {
  beforeEach(() => _resetAppDowngradeForTests())
  afterEach(() => {
    delete (window as unknown as { louvorja?: unknown }).louvorja
  })

  it('busca a versão anterior no main', async () => {
    installBridge()
    const { loadPreviousVersion, previousVersion } = useAppDowngrade()
    await expect(loadPreviousVersion()).resolves.toBe('1.38.1')
    expect(previousVersion.value).toBe('1.38.1')
  })

  it('sem bridge ou com erro não mostra versão anterior', async () => {
    const { loadPreviousVersion, previousVersion } = useAppDowngrade()
    await expect(loadPreviousVersion()).resolves.toBeNull()
    installBridge({ previous: vi.fn(async () => { throw new Error('x') }) })
    await expect(loadPreviousVersion()).resolves.toBeNull()
    expect(previousVersion.value).toBeNull()
  })

  it('baixa com progresso e instala só depois do download', async () => {
    let finish: (value: unknown) => void = () => {}
    const { updater, listeners } = installBridge({
      downgrade: vi.fn(() => new Promise((resolve) => { finish = resolve })),
    })
    const downgrade = useAppDowngrade()
    downgrade.installDowngrade()
    expect(updater.install).not.toHaveBeenCalled()

    const started = downgrade.startDowngrade()
    expect(downgrade.status.value).toBe('downloading')
    await expect(downgrade.startDowngrade()).resolves.toBe(false)
    listeners.progress?.(null, { progress: 42 })
    expect(downgrade.progress.value).toBe(42)
    listeners.downloaded?.()
    expect(downgrade.status.value).toBe('downloaded')
    finish({ success: true, version: '1.38.1' })
    await expect(started).resolves.toBe(true)
    expect(downgrade.status.value).toBe('downloaded')

    downgrade.installDowngrade()
    expect(updater.install).toHaveBeenCalledTimes(1)
  })

  it('macOS sem assinatura: instalação manual', async () => {
    installBridge({ downgrade: vi.fn(async () => ({ success: true, manual: true, version: '1.38.1' })) })
    const downgrade = useAppDowngrade()
    await expect(downgrade.startDowngrade()).resolves.toBe(true)
    expect(downgrade.status.value).toBe('manual')
  })

  it('falha do main vira erro com código', async () => {
    installBridge({ downgrade: vi.fn(async () => ({ success: false, error: 'dev' })) })
    const downgrade = useAppDowngrade()
    await expect(downgrade.startDowngrade()).resolves.toBe(false)
    expect(downgrade.status.value).toBe('error')
    expect(downgrade.errorCode.value).toBe('dev')

    installBridge({ downgrade: vi.fn(async () => { throw new Error('boom') }) })
    await expect(downgrade.startDowngrade()).resolves.toBe(false)
    expect(downgrade.errorCode.value).toBe('downgrade-failed')

    installBridge({ downgrade: vi.fn(async () => ({ success: false })) })
    await expect(downgrade.startDowngrade()).resolves.toBe(false)
    expect(downgrade.errorCode.value).toBe('downgrade-failed')
  })

  it('sem bridge não inicia', async () => {
    await expect(useAppDowngrade().startDowngrade()).resolves.toBe(false)
  })
})

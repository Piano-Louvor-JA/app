import { describe, it, expect, vi } from 'vitest'
import { createRendererRecovery } from '../renderer-recovery.mjs'

describe('renderer-recovery: did-fail-load nunca destrói silenciosamente', () => {
  it('falha real: recarrega até maxReloads e então pede modo seguro (sem destroy)', () => {
    const onReload = vi.fn()
    const onSafeMode = vi.fn()
    const rec = createRendererRecovery({ maxReloads: 2, onReload, onSafeMode })
    rec.onFailLoad({ errorCode: -102, errorDescription: 'ERR_CONNECTION_REFUSED' })
    rec.onFailLoad({ errorCode: -102, errorDescription: 'ERR_CONNECTION_REFUSED' })
    expect(onReload).toHaveBeenCalledTimes(2)
    expect(onSafeMode).not.toHaveBeenCalled()
    rec.onFailLoad({ errorCode: -102, errorDescription: 'ERR_CONNECTION_REFUSED' })
    expect(onSafeMode).toHaveBeenCalledTimes(1)
    expect(onSafeMode.mock.calls[0][0]).toMatchObject({ reason: 'did-fail-load', errorCode: -102 })
  })

  it('após modo seguro não dispara mais nada (sem loop)', () => {
    const onReload = vi.fn()
    const onSafeMode = vi.fn()
    const rec = createRendererRecovery({ maxReloads: 0, onReload, onSafeMode })
    rec.onFailLoad({ errorCode: -102 })
    rec.onFailLoad({ errorCode: -102 })
    expect(onReload).not.toHaveBeenCalled()
    expect(onSafeMode).toHaveBeenCalledTimes(1)
  })

  it('renderer-process-gone por GPU: modo seguro direto (sem recarga)', () => {
    const onReload = vi.fn()
    const onSafeMode = vi.fn()
    const rec = createRendererRecovery({ maxReloads: 2, onReload, onSafeMode })
    rec.onGpuGone({ reason: 'crashed' })
    expect(onSafeMode).toHaveBeenCalledTimes(1)
    expect(onSafeMode.mock.calls[0][0]).toMatchObject({ reason: 'gpu-process-gone' })
    expect(onReload).not.toHaveBeenCalled()
  })

  it('API não expõe destroy — a janela nunca é destruída por este módulo', () => {
    const rec = createRendererRecovery({ onReload: () => {}, onSafeMode: () => {} })
    expect(rec).not.toHaveProperty('destroy')
  })
})

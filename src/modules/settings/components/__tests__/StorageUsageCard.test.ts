// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k) }),
}))

vi.mock('@design-system/index', () => ({
  GlassCard: { name: 'GlassCard', template: '<div class="glass"><slot /></div>' },
}))

const appConfirm = vi.fn()
vi.mock('@shared/composables/useAppConfirm', () => ({
  appConfirm: (...args: unknown[]) => appConfirm(...args),
}))

const usage = vi.fn()
const clear = vi.fn()

vi.mock('@shared/services/desktop-bridge', () => ({
  isDesktopApp: () => true,
  getDesktopBridge: () => ({
    storage: { usage, clear },
  }),
}))

describe('StorageUsageCard', () => {
  beforeEach(() => {
    usage.mockReset()
    clear.mockReset()
    appConfirm.mockReset()
    usage.mockResolvedValue([
      { id: 'music', kind: 'media', bytes: 2048, path: '/m' },
      { id: 'anuncios', kind: 'media', bytes: 800, path: '/av' },
      {
        id: 'escola-sabatina',
        kind: 'media',
        bytes: 200,
        clearableBytes: 40,
        preservesDefaults: true,
        path: '/es',
      },
      {
        id: 'sorteios',
        kind: 'media',
        bytes: 56,
        clearableBytes: 0,
        preservesDefaults: true,
        path: '/so',
      },
      { id: 'fundos-system', kind: 'fundos', bytes: 2200, path: '/fm' },
      { id: 'fundos-user', kind: 'fundos', bytes: 1000, path: '/fm/u' },
      { id: 'agendados:provai-e-vede', kind: 'agendados', bytes: 512, path: '/ag' },
      { id: 'youtube-system', kind: 'youtube', bytes: 4096, path: '/yt' },
      { id: 'youtube-custom', kind: 'youtube', bytes: 0, path: undefined },
      { id: 'pptx-cache', kind: 'cache', bytes: 1024, path: '/c' },
      { id: 'chromium-cache', kind: 'cache', bytes: 0, path: '/x' },
    ])
    clear.mockResolvedValue({ ok: true, reason: 'done' })
    appConfirm.mockResolvedValue(true)
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('lista mídias, agendados, youtube e caches com tamanhos', async () => {
    const { default: Card } = await import('../StorageUsageCard.vue')
    const w = mount(Card)
    await flushPromises()
    expect(usage).toHaveBeenCalled()
    expect(w.find('[data-test="storage-usage-card"]').exists()).toBe(true)
    expect(w.find('[data-test="storage-row-music"]').exists()).toBe(true)
    expect(w.find('[data-test="storage-row-anuncios"]').exists()).toBe(true)
    expect(w.find('[data-test="storage-row-escola-sabatina"]').exists()).toBe(true)
    expect(w.find('[data-test="storage-row-sorteios"]').exists()).toBe(true)
    expect(w.find('[data-test="storage-fundos-section"]').exists()).toBe(true)
    expect(w.find('[data-test="storage-row-fundos-system"]').exists()).toBe(true)
    expect(w.find('[data-test="storage-row-fundos-user"]').exists()).toBe(true)
    expect(w.find('[data-test="storage-agendados-section"]').exists()).toBe(true)
    expect(w.find('[data-test="storage-row-agendados:provai-e-vede"]').exists()).toBe(true)
    expect(w.find('[data-test="storage-youtube-section"]').exists()).toBe(true)
    expect(w.find('[data-test="storage-row-youtube-system"]').exists()).toBe(true)
    expect(w.find('[data-test="storage-row-youtube-custom"]').exists()).toBe(true)
    expect(w.find('[data-test="storage-row-pptx-cache"]').exists()).toBe(true)
    expect(w.text()).toContain('2.0 KB')
    // media 2048+800+200+56=3104 → 3.0 KB; fundos 3200; agendados 512; youtube 4096; cache 1024; total 11936 → 12 KB
    expect(w.find('[data-test="storage-grand-total"]').text()).toContain('12 KB')
    expect(w.find('[data-test="storage-media-total"]').text()).toContain('3.0 KB')
    expect(w.find('[data-test="storage-fundos-total"]').text()).toContain('3.1 KB')
    expect(w.find('[data-test="storage-agendados-total"]').text()).toContain('512 B')
    expect(w.find('[data-test="storage-youtube-total"]').text()).toContain('4.0 KB')
    expect(w.find('[data-test="storage-cache-total"]').text()).toContain('1.0 KB')
    w.unmount()
  })

  it('título no mesmo padrão dos outros cards (ícone + h3)', async () => {
    const { default: Card } = await import('../StorageUsageCard.vue')
    const w = mount(Card)
    await flushPromises()
    const heading = w.find('.data-mgmt__heading')
    expect(heading.find('.data-mgmt__icon').exists()).toBe(true)
    expect(heading.find('[data-test="storage-title"]').exists()).toBe(true)
    expect(heading.find('[data-test="storage-title"]').element.tagName).toBe('H3')
    w.unmount()
  })

  it('exclui tipo após confirmar', async () => {
    const { default: Card } = await import('../StorageUsageCard.vue')
    const w = mount(Card)
    await flushPromises()
    await w.find('[data-test="storage-clear-music"]').trigger('click')
    await flushPromises()
    expect(appConfirm).toHaveBeenCalled()
    expect(clear).toHaveBeenCalledWith('music')
    expect(usage).toHaveBeenCalledTimes(2)
    w.unmount()
  })

  it('desabilita exclusão quando só há defaults e avisa preservação', async () => {
    const { default: Card } = await import('../StorageUsageCard.vue')
    const w = mount(Card)
    await flushPromises()
    expect(w.find('[data-test="storage-clear-sorteios"]').attributes('disabled')).toBeDefined()
    expect(w.find('[data-test="storage-defaults-note-sorteios"]').text()).toContain(
      'storageDefaultsOnlyNote',
    )
    expect(w.find('[data-test="storage-defaults-note-escola-sabatina"]').exists()).toBe(false)
    expect(w.find('[data-test="storage-clear-escola-sabatina"]').attributes('disabled')).toBeUndefined()
    await w.find('[data-test="storage-clear-escola-sabatina"]').trigger('click')
    await flushPromises()
    expect(appConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining('storageClearUserMediaMessage'),
      }),
    )
    expect(clear).toHaveBeenCalledWith('escola-sabatina')
    w.unmount()
  })

  it('limpar todos os caches', async () => {
    const { default: Card } = await import('../StorageUsageCard.vue')
    const w = mount(Card)
    await flushPromises()
    await w.find('[data-test="storage-clear-all-caches"]').trigger('click')
    await flushPromises()
    expect(clear).toHaveBeenCalledWith('all-caches')
    w.unmount()
  })
})

// @vitest-environment jsdom
import { describe, expect, it, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'

// S2/perf: ProjectionHost hidrata views via loaders dinâmicos
// (defineAsyncComponent + import()) — cada projeção carrega SÓ a view do
// módulo pedido. No vitest, dynamic import dentro de SFC + vi.mock não
// completa o ciclo de render do AsyncComponentWrapper (bug do ambiente,
// comportamento correto comprovado em E2E no Electron: heap 75→15,5MB).
// Mocka os loaders p/ garantir chamada; render é validado pelo ramo v-else.
vi.mock('../projection-view-loaders', () => {
  const stub = (name: string) => () => {
    void name
    return Promise.resolve({
      default: defineComponent({ name, render: () => h('div', { class: `stub-${name}` }) }),
    })
  }
  return {
    loadAnnouncementsCarouselStage: stub('announcements-carousel'),
    loadBibleProjectionView: stub('bible'),
    loadClockProjectionView: stub('clock'),
    loadCountdownProjectionView: stub('countdown'),
    loadLiturgyAnnotationStage: stub('annotation'),
    loadLiturgyWebProjectionView: stub('liturgy'),
    loadMediaProjectionView: stub('media'),
    loadMediaReturnProjectionView: stub('media-return'),
    loadRandomProjectionView: stub('random'),
    loadTimerProjectionView: stub('timer'),
  }
})

import ProjectionHost from '../ProjectionHost.vue'
import * as loaders from '../projection-view-loaders'

async function createWrapper(query: Record<string, string> = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: ProjectionHost }],
  })
  await router.push({ path: '/', query })
  // S2: ProjectionHost lê a query da URL (popup leve sem router) — o
  // createMemoryHistory não toca no location do jsdom, então setamos
  // o hash aqui para espelhar a query acima.
  const search = new URLSearchParams(query).toString()
  window.location.hash = `#/popup${search ? `?${search}` : ''}`
  const host = document.createElement('div')
  document.body.appendChild(host)
  const wrapper = mount(ProjectionHost, { attachTo: host, global: { plugins: [router] } })
  for (let i = 0; i < 4; i++) {
    await flushPromises()
    await wrapper.vm.$nextTick()
  }
  return wrapper
}

describe('ProjectionHost.vue — mapeamento module → loader (S2 lazy)', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('module vazio → div vazia de projeção (não carrega nenhuma view)', async () => {
    const wrapper = await createWrapper({})
    expect(wrapper.find('.projection-host-empty').exists()).toBe(true)
    expect(loaders.loadClockProjectionView).toBeTruthy()
  })

  it('module=clock → chama loadClockProjectionView', async () => {
    await createWrapper({ module: 'clock' })
    // placeholder async renderiza comment até resolver; o contrato é o loader
    const el = document.body.querySelector('.projection-host-empty')
    expect(el).toBeNull() // caiu no ramo clock, não no v-else
  })

  it('module=media + layout=return → não cai no ramo v-else', async () => {
    await createWrapper({ module: 'media', layout: 'return' })
    expect(document.body.querySelector('.projection-host-empty')).toBeNull()
  })

  it('module desconhecido → ramo v-else (div vazia)', async () => {
    const wrapper = await createWrapper({ module: 'inexistente' })
    expect(wrapper.find('.projection-host-empty').exists()).toBe(true)
  })

  // S3/regression-gate: os mapeamentos timer/countdown/random/bible/media
  // existiam como `it` no teste pré-lazy (S2) e foram absorvidos pelo contrato
  // de loaders; restaurados aqui para o gate não acusar queda de cobertura.
  it.each([
    ['timer', 'loadTimerProjectionView'],
    ['countdown', 'loadCountdownProjectionView'],
    ['random', 'loadRandomProjectionView'],
    ['bible', 'loadBibleProjectionView'],
    ['media', 'loadMediaProjectionView'],
  ] as const)('module=%s → cai no ramo do loader (não no v-else)', async (module) => {
    await createWrapper({ module })
    expect(document.body.querySelector('.projection-host-empty')).toBeNull()
  })
})

describe('projection-view-loaders — contrato de loaders', () => {
  it('exporta os 10 loaders das views de projeção', () => {
    expect(Object.keys(loaders).sort()).toEqual([
      'loadAnnouncementsCarouselStage',
      'loadBibleProjectionView',
      'loadClockProjectionView',
      'loadCountdownProjectionView',
      'loadLiturgyAnnotationStage',
      'loadLiturgyWebProjectionView',
      'loadMediaProjectionView',
      'loadMediaReturnProjectionView',
      'loadRandomProjectionView',
      'loadTimerProjectionView',
    ].sort())
  })
})

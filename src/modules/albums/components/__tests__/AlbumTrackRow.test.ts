// @vitest-environment jsdom
// Cobertura AlbumTrackRow: play button (stop propagation, guards), botão de
// playlist, overlay de download e teclado (gaps_map3).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (k: string) => k, locale: { value: 'pt-BR' } }),
}))

vi.mock('@shared/components/MusicTrackActions.vue', () => ({
  default: {
    name: 'MusicTrackActions',
    props: ['musicId', 'trackName', 'hasInstrumental', 'busy', 'rowHovered', 'variant'],
    emits: ['sung', 'instrumental', 'slides', 'lyric', 'download-progress'],
    template: `<div class="mta-stub">
      <button class="mta-sung" @click.stop="$emit('sung')" />
      <button class="mta-inst" @click.stop="$emit('instrumental')" />
      <button class="mta-slides" @click.stop="$emit('slides')" />
      <button class="mta-lyric" @click.stop="$emit('lyric')" />
      <button class="mta-progress" @click.stop="$emit('download-progress', 80)" />
    </div>`,
  },
}))

import AlbumTrackRow from '../AlbumTrackRow.vue'
import type { AlbumTrack } from '../../types/albums'

const track: AlbumTrack = {
  musicId: 7,
  name: 'Nova bênção',
  track: 3,
  durationLabel: '4:02',
  hasInstrumental: false,
}

const mountRow = (over: Record<string, unknown> = {}) =>
  mount(AlbumTrackRow, {
    props: { track, collectionName: 'Hinário', artworkUrl: null, ...over },
  })

describe('AlbumTrackRow', () => {
  beforeEach(() => vi.clearAllMocks())

  it('dentro de álbum desativado: linha marcada como desativada, mas o clique ainda toca', async () => {
    const w = mountRow({ albumDisabled: true })
    expect(w.classes()).toContain('album-track-row--album-disabled')
    expect(w.find('.album-track-row__disabled-badge').exists()).toBe(true)
    await w.trigger('click')
    expect(w.emitted('sung')).toHaveLength(1)
  })

  it('renderiza número, título, coletânea e duração; sem artwork mostra ícone', () => {
    const w = mountRow()
    expect(w.find('.album-track-row__number').text()).toBe('3')
    expect(w.find('.album-track-row__title').text()).toContain('Nova bênção')
    expect(w.find('.album-track-row__collection').text()).toContain('Hinário')
    expect(w.find('.album-track-row__duration').text()).toBe('4:02')
    expect(w.find('.album-track-row__artwork img').exists()).toBe(false)
    expect(w.find('.album-track-row__artwork .ti-music').exists()).toBe(true)
  })

  it('artwork presente renderiza img e some o ícone; track null mostra traço; sem collectionName omite', () => {
    const w = mountRow({ artworkUrl: '/covers/x.jpg', track: { ...track, track: null }, collectionName: undefined })
    expect(w.find('.album-track-row__artwork img').exists()).toBe(true)
    expect(w.find('.album-track-row__number').text()).toBe('—')
    expect(w.find('.album-track-row__collection').exists()).toBe(false)
  })

  it('botão play emite sung com stop propagation', async () => {
    const w = mountRow()
    await w.find('.album-track-row__play').trigger('click')
    expect(w.emitted('sung')).toHaveLength(1)
  })

  it('botão playlist emite playlist; desabilitado quando busy', async () => {
    const w = mountRow()
    await w.find('.album-track-row__playlist').trigger('click')
    expect(w.emitted('playlist')).toHaveLength(1)
    const busy = mountRow({ busy: true })
    expect(busy.find('.album-track-row__play').attributes('disabled')).toBeDefined()
    expect(busy.find('.album-track-row__playlist').attributes('disabled')).toBeDefined()
  })

  it('clique na linha (fora dos botões) emite sung; enter/espaço também', async () => {
    const w = mountRow()
    await w.find('.album-track-row').trigger('click')
    await w.find('.album-track-row').trigger('keydown.enter')
    await w.find('.album-track-row').trigger('keydown.space')
    expect(w.emitted('sung')).toHaveLength(3)
  })

  it('busy bloqueia clique da linha', async () => {
    const w = mountRow({ busy: true })
    await w.find('.album-track-row').trigger('click')
    expect(w.emitted('sung')).toBeUndefined()
  })

  it('download em progresso: overlay visível, linha marcada e sung bloqueado', async () => {
    const w = mountRow()
    await w.find('.mta-progress').trigger('click')
    expect(w.find('.album-track-row__download-overlay').exists()).toBe(true)
    expect(w.find('.album-track-row__download-percent').text()).toContain('80')
    expect(w.classes()).toContain('album-track-row--downloading')
    await w.find('.album-track-row').trigger('click')
    expect(w.emitted('sung')).toBeUndefined()
    // play button desabilitado durante download
    expect(w.find('.album-track-row__play').attributes('disabled')).toBeDefined()
  })

  it('ações do MusicTrackActions repassam eventos', async () => {
    const w = mountRow()
    await w.find('.mta-inst').trigger('click')
    await w.find('.mta-slides').trigger('click')
    await w.find('.mta-lyric').trigger('click')
    await w.find('.mta-sung').trigger('click')
    expect(w.emitted('instrumental')).toHaveLength(1)
    expect(w.emitted('slides')).toHaveLength(1)
    expect(w.emitted('lyric')).toHaveLength(1)
    expect(w.emitted('sung')).toHaveLength(1)
  })

  it('hover: mouseenter/mouseleave alternam ações', async () => {
    const w = await mountRow()
    const row = w.find('[role="button"]')
    await row.trigger('mouseenter')
    await w.vm.$nextTick()
    expect(w.find('.mta-sung').exists()).toBe(true)
    await row.trigger('mouseleave')
    await w.vm.$nextTick()
    w.unmount()
  })

  it('evento download-progress do MTA: overlay com width do progresso', async () => {
    const w = await mountRow()
    const mta = w.findComponent({ name: 'MusicTrackActions' })
    mta.vm.$emit('download-progress', 45)
    await w.vm.$nextTick()
    expect(w.find('.album-track-row__download-overlay').exists()).toBe(true)
    expect(w.find('.album-track-row__download-fill').attributes('style')).toContain('45%')
    // null reseta e esconde overlay
    mta.vm.$emit('download-progress', null)
    await w.vm.$nextTick()
    expect(w.find('.album-track-row__download-overlay').exists()).toBe(false)
    w.unmount()
  })
})

// SPEC-editor-catalogo: o ✏️ da faixa abre o MODO CORREÇÃO do Editor (?editOfficial=<id>) — contrato pinado.
describe('AlbumTrackRow — ✏️ abre o modo correção', () => {
  it('emite suggestEdit; o pai navega para /media/editor?editOfficial=<musicId>', async () => {
    const w = mountRow()
    await w.find('.album-track-row__suggest-edit').trigger('click')
    expect(w.emitted('suggestEdit')).toHaveLength(1)
  })

  it('o pai (AlbumCollectionView) liga suggest-edit à rota do modo correção', async () => {
    const { readFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    const src = readFileSync(resolve(__dirname, '../../views/AlbumCollectionView.vue'), 'utf8')
    expect(src).toMatch(/@suggest-edit="router\.push\(\{ path: '\/media\/editor', query: \{ editOfficial: String\(track\.musicId\) \} \}\)"/)
  })

  it('desabilitado enquanto a faixa está ocupada (não abre correção no meio de um play)', async () => {
    const w = mountRow({ busy: true })
    expect((w.find('.album-track-row__suggest-edit').element as HTMLButtonElement).disabled).toBe(true)
  })
})

// @vitest-environment node
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'
import { pickWarmWindows } from '../projection-warm-pool.mjs'

const makeWin = () => ({ isDestroyed: () => false, close: vi.fn() })

// Caso real de usuário: a música fechava e o fundo continuava projetado.
describe('janelas pré-aquecidas', () => {
  it('não troca a primeira janela por outra que carregou antes', () => {
    const first = { win: makeWin(), layout: 'audience' }
    const second = { win: makeWin(), layout: 'audience' }
    const ready = new Set([second.win])
    const pick = () => pickWarmWindows([first, second], [{ layout: 'audience' }], (win) => ready.has(win))
    expect(pick()).toBeNull()
    ready.add(first.win)
    expect(pick()).toEqual([first])
  })

  it('separa público e retorno', () => {
    const back = { win: makeWin(), layout: 'return' }
    const front = { win: makeWin(), layout: 'audience' }
    expect(pickWarmWindows([back, front], [{ layout: 'audience' }, { layout: 'return' }], () => true))
      .toEqual([front, back])
  })
})

it('recarregar a página principal fecha o conteúdo e preserva as camadas próprias', () => {
  const source = readFileSync(new URL('../main.mjs', import.meta.url), 'utf8')
  const start = source.indexOf('const closeContentPopups = ')
  const end = source.indexOf('// Confirm do operador fecha popups TAMBÉM', start)
  expect(start).toBeGreaterThan(-1)
  const media = makeWin(), wallpaper = makeWin(), independent = makeWin(), notices = makeWin(), warm = makeWin()
  const listeners = {}
  const context = {
    popupProvider: () => [media, wallpaper, independent, notices],
    independentPopups: { has: (win) => win === independent },
    underlayPopups: { has: (win) => win === notices },
    isBaseProjectionWindow: (win) => win === wallpaper,
    warmPool: [{ win: warm, layout: 'audience' }],
    parentWindow: { webContents: { on: (name, handler) => { listeners[name] = handler } } },
  }
  runInNewContext(source.slice(start, end), context)
  listeners['did-navigate']()
  expect(media.close).toHaveBeenCalledOnce()
  expect(warm.close).toHaveBeenCalledOnce()
  expect(context.warmPool).toHaveLength(0)
  for (const kept of [wallpaper, independent, notices]) expect(kept.close).not.toHaveBeenCalled()
})

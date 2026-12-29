// @vitest-environment node
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = readFileSync(join(root, 'ipc/web-projection.mjs'), 'utf8')

describe('web-projection clicker focus', () => {
  it('exporta foco do Player e hold para recursos por cima', () => {
    expect(source).toContain('export function focusWebProjectionSource')
    expect(source).toContain('export function setClickerFocusHold')
    expect(source).toContain('export function setClickerFocusDefer')
    expect(source).toContain('export function setModuleNavigateSink')
    expect(source).toContain('emitModuleNavigate')
    expect(source).toContain('attachControllerFocusGuard(win)')
  })

  it('com overlay ativo o passador encaminha ao módulo em vez do slide', () => {
    expect(source).toContain('if (isClickerFocusDeferred())')
    expect(source).toContain("emitModuleNavigate(direction === 'next' ? 'next' : 'previous')")
  })

  it('navegação do passador cobre pdf/pptx e imagens + PageDown/PageUp/Space', () => {
    expect(source).toContain('function isClickerControllerMode')
    expect(source).toContain('function clickerNavDirection')
    expect(source).toContain("key === 'PageDown'")
    expect(source).toContain("key === 'PageUp'")
    expect(source).toContain("key === ' '")
    expect(source).toContain("currentProjectionMode === 'image'")
    expect(source).toContain('remoteImageNext()')
    expect(source).toContain('remoteImagePrev()')
  })

  it('não reclama foco enquanto independente ou hold está ativo', () => {
    expect(source).toContain('isClickerFocusDeferred()')
    expect(source).toContain('isIndependentProjectionUrl(url)')
  })

  it('com Player minimizado registra atalhos globais do passador', () => {
    expect(source).toContain('registerMinimizedClickerShortcuts')
    expect(source).toContain('unregisterMinimizedClickerShortcuts')
    expect(source).toContain("win.on('minimize'")
    expect(source).toContain('if (win.isMinimized()) return')
    expect(source).toContain('PageDown')
    expect(source).toContain('globalShortcut.register')
  })

  it('espelhos do Player ficam acima do papel de parede e abaixo dos módulos', () => {
    expect(source).toContain('showAudienceAboveBase(win)')
    expect(source).toContain('registerAudienceRaiser(')
    expect(source).toContain('raiseModuleOverlaysSoon()')
    expect(source).toContain('export function setModuleOverlayRaiseHooks')
  })

  it('imagens/PPTX no Win/Linux usam fullscreen fake (não cobrem a Bíblia)', () => {
    expect(source).toContain("process.platform === 'win32' || process.platform === 'linux'")
    expect(source).toContain('Fake fullscreen no Win/Linux — PPTX/imagens')
  })

  it('oculta espelhos da apresentação enquanto overlay (Bíblia) está no ar e restaura ao fechar', () => {
    expect(source).toContain('export function demotePresentationAudienceLayers')
    expect(source).toContain('export function promotePresentationAudienceLayers')
    expect(source).toContain('audienceLayersSuppressed')
    expect(source).toContain('syncAudienceWindowVisibility')
    expect(source).toContain('win.hide()')
    expect(source).toContain('showAudienceAboveBase(win)')
    expect(source).toContain('audienceLayersSuppressed = false')
  })
})

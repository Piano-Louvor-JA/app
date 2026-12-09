/** Largura de design do palco (igual ao editor e à projeção). */
export const OVERLAY_DESIGN_WIDTH = 1920

/** Mídia no palco: fração da largura/altura do quadro 16:9. */
export const OVERLAY_MEDIA_MAX_WIDTH = 0.42
export const OVERLAY_MEDIA_MAX_HEIGHT = 0.55

/** Fonte em px no quadro, a partir do tamanho de design e da largura real do palco. */
export function overlayFontPx(fontSize: number, stageWidthPx: number): number {
  const design = Number.isFinite(fontSize) ? fontSize : 72
  const width = Number.isFinite(stageWidthPx) && stageWidthPx > 0 ? stageWidthPx : OVERLAY_DESIGN_WIDTH
  return Math.max(8, (design * width) / OVERLAY_DESIGN_WIDTH)
}

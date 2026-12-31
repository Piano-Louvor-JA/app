import type { MediaLyricSlide } from '../types/media'
import { stripHtmlBreaks } from './media-slides'

/** Letra em texto puro: uma estrofe por slide exibido, separadas por linha em branco. */
export function lyricsToPlainText(slides: MediaLyricSlide[]): string {
  return slides
    .filter((slide) => slide.showSlide)
    .map((slide) =>
      [slide.lyric, slide.auxLyric]
        .map((text) => stripHtmlBreaks(text ?? '').replace(/\r\n?/g, '\n'))
        .filter(Boolean)
        .join('\n'),
    )
    .filter(Boolean)
    .join('\n\n')
}

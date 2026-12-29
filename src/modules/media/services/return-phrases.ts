import type { MediaProjectionRuntime } from '../types/media'
import { stripHtmlBreaks } from './media-slides'

/** Regras de texto da tela de retorno (app e retorno de palco no navegador). */
/**
 * Só a capa mostra o nome da música. Slide vazio (sem letra) não vira capa:
 * o retorno fica sem texto atual e mostra apenas o "Próximo".
 */
export function isReturnCover(state: MediaProjectionRuntime): boolean {
  return state.isCover
}

export function returnPhrase(state: MediaProjectionRuntime): string {
  if (isReturnCover(state)) return state.title
  return stripHtmlBreaks(state.lyric)
}

export function returnNextPhrase(state: MediaProjectionRuntime): string {
  const lyric = stripHtmlBreaks(state.nextLyric)
  if (state.nextIsCover && !lyric) return state.title
  return lyric
}

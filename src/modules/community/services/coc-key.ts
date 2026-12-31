/**
 * Chave i18n de um item do Código de Conduta. vue-i18n usa "." como separador
 * de caminho, então `moderation.coc.1.1` vira coc → "1" → "1" (inexistente) e
 * a UI mostra a CHAVE CRUA. Troca "." por "_" (achado da prova no Electron).
 */
export const cocKey = (item: string): string => item.replaceAll('.', '_')

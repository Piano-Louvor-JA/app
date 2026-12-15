// Mapeia o locale do app para o locale do EULA.
// Separado de resolveAppLocale (que é contrato compartilhado com notificações).
// Locale sem EULA próprio cai em en, nunca em pt-BR.

export const EULA_SUPPORTED = [
  'ar', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'ko', 'nl', 'pl',
  'pt-BR', 'ru', 'tr', 'uk', 'zh',
]

export function eulaLocale(sysLocale) {
  if (!sysLocale) return 'en'
  if (EULA_SUPPORTED.includes(sysLocale)) return sysLocale
  const lang = sysLocale.split('-')[0].toLowerCase()
  if (lang === 'pt') return 'pt-BR'
  const byPrefix = EULA_SUPPORTED.find((s) => s.split('-')[0].toLowerCase() === lang)
  return byPrefix ?? 'en'
}

import { createI18n } from 'vue-i18n'

import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'
import { getUserPreference } from '@shared/services/user-preferences'

export const SUPPORTED_LOCALES = ["pt-BR","en","es","ru","uk","fr","ja","ko","zh","tr","ar","hi","it","nl","pl"] as const
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number]

export const DEFAULT_LOCALE: SupportedLocale = 'pt-BR'

/**
 * S2/perf: mensagens carregadas SOB DEMANDA por idioma (import.meta.glob).
 * Antes: 15 idiomas x 19 modulos (2,8MB de texto) importados estaticamente
 * em TODA janela (main + popups de projecao) — peso morto no heap.
 * Agora: cada idioma e um chunk proprio; so o idioma ativo e baixado.
 * Troca de idioma faz window.location.reload() (GeneralView), entao o
 * idioma ativo no boot e sempre o definitivo da sessao.
 */
const CORE_LOCALES = import.meta.glob('@locales/*', { import: 'default' })
const MODULE_LOCALES = import.meta.glob('@modules/*/locales/*', { import: 'default' })

async function loadLocaleMessages(locale: SupportedLocale): Promise<Record<string, unknown>> {
  const coreKey = Object.keys(CORE_LOCALES).find(
    (k) => k.endsWith(`/${locale}.ts`) || k.endsWith(`/${locale}`),
  )
  const core = coreKey ? await CORE_LOCALES[coreKey]() : {}
  const messages: Record<string, unknown> = { ...(core as object) }
  for (const [path, loader] of Object.entries(MODULE_LOCALES)) {
    if (path.endsWith(`/${locale}.ts`) || path.endsWith(`/${locale}`)) {
      const mod = (await loader()) as object
      Object.assign(messages, mod)
    }
  }
  return messages
}

/**
 * Retorna o idioma armazenado nas preferencias do usuario,
 * ou `DEFAULT_LOCALE` se nao houver preferencia valida.
 */
export function detectInitialLocale(): SupportedLocale {
  const saved = getUserPreference<string>(USER_PREFERENCE_KEYS.language, null)
  if (saved && SUPPORTED_LOCALES.includes(saved as SupportedLocale)) {
    return saved as SupportedLocale
  }
  return DEFAULT_LOCALE
}

/**
 * Converte um locale BCP-47 (ex: `pt-BR`, `en-US`, `es-ES`) para o
 * prefixo usado pela API do Louvor JA (`pt`, `en`, `es`).
 */
export { localeToApiPrefix } from '@modules/sync/services/api-prefix'

const initialLocale = detectInitialLocale()

const i18n = createI18n({
  legacy: false,
  locale: initialLocale,
  fallbackLocale: DEFAULT_LOCALE,
  messages: {},
})

function setMessages(locale: string, msgs: Record<string, unknown>): void {
  // testes mockam @plugins/i18n parcialmente (global sem setLocaleMessage)
  if (typeof i18n.global.setLocaleMessage === 'function') {
    i18n.global.setLocaleMessage(locale, msgs)
  }
}

// Preenche o idioma ativo no boot (e o fallback se diferente) sem bloquear
// o mount: o idioma definitivo e conhecido aqui, chunks ~190KB cada.
export const i18nReady: Promise<void> = loadLocaleMessages(initialLocale).then(
  (msgs) => {
    setMessages(initialLocale, msgs)
  },
)
if (initialLocale !== DEFAULT_LOCALE) {
  void loadLocaleMessages(DEFAULT_LOCALE).then((msgs) => {
    setMessages(DEFAULT_LOCALE, msgs)
  })
}

export async function setLocaleAsync(locale: SupportedLocale): Promise<void> {
  if (!i18n.global.availableLocales.includes(locale)) {
    setMessages(locale, await loadLocaleMessages(locale))
  }
  i18n.global.locale.value = locale
}

export default i18n

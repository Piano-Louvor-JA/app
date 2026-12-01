import { createI18n } from 'vue-i18n'

import ptBR from '@locales/pt-BR'
import AuthPtBR from '@modules/auth/locales/pt-BR'
import AlbumsPtBR from '@modules/albums/locales/pt-BR'
import CommunityPtBR from '@modules/community/locales/pt-BR'
import BiblePtBR from '@modules/bible/locales/pt-BR'
import ClockPtBR from '@modules/clock/locales/pt-BR'
import CountdownPtBR from '@modules/countdown/locales/pt-BR'
import SabbathSchoolPtBR from '@modules/sabbath-school/locales/pt-BR'
import AnnouncementsPtBR from '@modules/announcements/locales/pt-BR'
import HomePtBR from '@modules/home/locales/pt-BR'
import OnboardingPtBR from '@modules/onboarding/locales/pt-BR'
import LiturgyPtBR from '@modules/liturgy/locales/pt-BR'
import MediaPtBR from '@modules/media/locales/pt-BR'
import RandomPtBR from '@modules/random/locales/pt-BR'
import YoutubePtBR from '@modules/youtube/locales/pt-BR'
import SettingsPtBR from '@modules/settings/locales/pt-BR'
import StartingPtBR from '@modules/starting/locales/pt-BR'
import SyncPtBR from '@modules/sync/locales/pt-BR'
import TimerPtBR from '@modules/timer/locales/pt-BR'

import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'
import { getUserPreference } from '@shared/services/user-preferences'

export const SUPPORTED_LOCALES = ["pt-BR","en","es","ru","uk","fr","ja","ko","zh","tr","ar","hi","it","nl","pl"] as const
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number]

export const DEFAULT_LOCALE: SupportedLocale = 'pt-BR'

/**
 * S4 (code splitting): o bundle antigo carregava as 15 locales × 19 módulos
 * eager (~1,8MB de mensagens parseadas no boot). Agora só pt-BR (default +
 * fallback) é eager; os demais locales viram chunks separados via glob lazy
 * e são mesclados sob demanda por loadLocale() — chamada no switch de idioma
 * (Settings › Geral, SPEC-locale-hot-reload) e no boot quando a preferência
 * salva não é pt-BR.
 */
const LAZY_LOCALE_MODULES = import.meta.glob<{ default: Record<string, unknown> }>(
  '/src/locales/*.ts',
)
const LAZY_AUTH_LOCALES = import.meta.glob<{ default: Record<string, unknown> }>(
  '/src/modules/auth/locales/*.ts',
)
const LAZY_ALBUMS_LOCALES = import.meta.glob<{ default: Record<string, unknown> }>(
  '/src/modules/albums/locales/*.ts',
)
const LAZY_COMMUNITY_LOCALES = import.meta.glob<{ default: Record<string, unknown> }>(
  '/src/modules/community/locales/*.ts',
)
const LAZY_BIBLE_LOCALES = import.meta.glob<{ default: Record<string, unknown> }>(
  '/src/modules/bible/locales/*.ts',
)
const LAZY_CLOCK_LOCALES = import.meta.glob<{ default: Record<string, unknown> }>(
  '/src/modules/clock/locales/*.ts',
)
const LAZY_COUNTDOWN_LOCALES = import.meta.glob<{ default: Record<string, unknown> }>(
  '/src/modules/countdown/locales/*.ts',
)
const LAZY_SABBATH_SCHOOL_LOCALES = import.meta.glob<{ default: Record<string, unknown> }>(
  '/src/modules/sabbath-school/locales/*.ts',
)
const LAZY_ANNOUNCEMENTS_LOCALES = import.meta.glob<{ default: Record<string, unknown> }>(
  '/src/modules/announcements/locales/*.ts',
)
const LAZY_HOME_LOCALES = import.meta.glob<{ default: Record<string, unknown> }>(
  '/src/modules/home/locales/*.ts',
)
const LAZY_ONBOARDING_LOCALES = import.meta.glob<{ default: Record<string, unknown> }>(
  '/src/modules/onboarding/locales/*.ts',
)
const LAZY_LITURGY_LOCALES = import.meta.glob<{ default: Record<string, unknown> }>(
  '/src/modules/liturgy/locales/*.ts',
)
const LAZY_MEDIA_LOCALES = import.meta.glob<{ default: Record<string, unknown> }>(
  '/src/modules/media/locales/*.ts',
)
const LAZY_RANDOM_LOCALES = import.meta.glob<{ default: Record<string, unknown> }>(
  '/src/modules/random/locales/*.ts',
)
const LAZY_YOUTUBE_LOCALES = import.meta.glob<{ default: Record<string, unknown> }>(
  '/src/modules/youtube/locales/*.ts',
)
const LAZY_SETTINGS_LOCALES = import.meta.glob<{ default: Record<string, unknown> }>(
  '/src/modules/settings/locales/*.ts',
)
const LAZY_STARTING_LOCALES = import.meta.glob<{ default: Record<string, unknown> }>(
  '/src/modules/starting/locales/*.ts',
)
const LAZY_SYNC_LOCALES = import.meta.glob<{ default: Record<string, unknown> }>(
  '/src/modules/sync/locales/*.ts',
)
const LAZY_TIMER_LOCALES = import.meta.glob<{ default: Record<string, unknown> }>(
  '/src/modules/timer/locales/*.ts',
)

const LAZY_LOCALE_GLOBS: Array<Record<string, () => Promise<{ default: Record<string, unknown> }>>> = [
  LAZY_LOCALE_MODULES,
  LAZY_AUTH_LOCALES,
  LAZY_ALBUMS_LOCALES,
  LAZY_COMMUNITY_LOCALES,
  LAZY_BIBLE_LOCALES,
  LAZY_CLOCK_LOCALES,
  LAZY_COUNTDOWN_LOCALES,
  LAZY_SABBATH_SCHOOL_LOCALES,
  LAZY_ANNOUNCEMENTS_LOCALES,
  LAZY_HOME_LOCALES,
  LAZY_ONBOARDING_LOCALES,
  LAZY_LITURGY_LOCALES,
  LAZY_MEDIA_LOCALES,
  LAZY_RANDOM_LOCALES,
  LAZY_YOUTUBE_LOCALES,
  LAZY_SETTINGS_LOCALES,
  LAZY_STARTING_LOCALES,
  LAZY_SYNC_LOCALES,
  LAZY_TIMER_LOCALES,
]

const loadedLocales = new Set<SupportedLocale>([DEFAULT_LOCALE])
const localeLoadPromises = new Map<SupportedLocale, Promise<void>>()

function localeFileName(locale: string): string {
  return locale === 'pt-BR' ? 'pt-BR.ts' : `${locale}.ts`
}

/**
 * Carrega (uma única vez) as mensagens de um locale não-default e as mescla
 * no i18n. Rejeita locale não suportado. Idempotente: segunda chamada para o
 * mesmo locale é um no-op imediato.
 */
export async function loadLocale(locale: string): Promise<void> {
  if (!SUPPORTED_LOCALES.includes(locale as SupportedLocale)) {
    throw new Error(`locale não suportado: ${locale}`)
  }
  if (loadedLocales.has(locale as SupportedLocale)) return
  const pending = localeLoadPromises.get(locale as SupportedLocale)
  if (pending) return pending

  const fileName = localeFileName(locale)
  const promise = (async () => {
    const messages: Record<string, unknown> = {}
    // Carrega em paralelo, mas aplica Object.assign na ordem de
    // LAZY_LOCALE_GLOBS. src/locales tem um `settings` parcial (appearance/
    // general/stage) que não pode vencer a corrida contra
    // modules/settings/locales (tabs.* e o restante do módulo).
    const parts = await Promise.all(
      LAZY_LOCALE_GLOBS.flatMap((glob) =>
        Object.entries(glob)
          .filter(([path]) => path.endsWith(fileName))
          .map(async ([, load]) => (await load()).default),
      ),
    )
    for (const part of parts) {
      Object.assign(messages, part)
    }
    i18n.global.mergeLocaleMessage(locale, messages)
    loadedLocales.add(locale as SupportedLocale)
  })()
  localeLoadPromises.set(locale as SupportedLocale, promise)
  try {
    await promise
  } finally {
    localeLoadPromises.delete(locale as SupportedLocale)
  }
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

const ptBRMessages = {
  ...ptBR,
  ...AuthPtBR,
  ...AlbumsPtBR,
  ...CommunityPtBR,
  ...BiblePtBR,
  ...ClockPtBR,
  ...CountdownPtBR,
  ...SabbathSchoolPtBR,
  ...AnnouncementsPtBR,
  ...HomePtBR,
  ...OnboardingPtBR,
  ...LiturgyPtBR,
  ...MediaPtBR,
  ...RandomPtBR,
  ...YoutubePtBR,
  ...SettingsPtBR,
  ...StartingPtBR,
  ...SyncPtBR,
  ...TimerPtBR,
}

const i18n = createI18n({
  legacy: false,
  locale: initialLocale,
  fallbackLocale: DEFAULT_LOCALE,
  messages: {
    'pt-BR': ptBRMessages,
  },
})

// Boot com preferência salva != pt-BR: carrega o idioma do usuário antes da
// hidratação (o splash cobre a espera; mergeLocaleMessage atualiza reativo).
if (initialLocale !== DEFAULT_LOCALE) {
  void loadLocale(initialLocale)
}

export default i18n

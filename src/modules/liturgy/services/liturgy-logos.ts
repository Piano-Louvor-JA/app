import { resolveMediaUrl } from '@shared/services/workspace-api'

/**
 * Logos dos departamentos da igreja para marcar uma categoria da liturgia.
 * Local e VPS: Media/modulos/liturgia/logos/logo-<id>.png. No desktop o protocolo
 * local:// baixa da API na primeira exibição e guarda no disco (offline depois).
 */
export const LITURGY_LOGO_DIR = 'modulos/liturgia/logos'

export type LiturgyLogo = {
  id: string
  title: string
  fileName: string
}

function entry(id: string, title: string): LiturgyLogo {
  return { id, title, fileName: `logo-${id}.png` }
}

export const LITURGY_LOGOS: LiturgyLogo[] = [
  entry("igreja-adventista", 'Igreja Adventista'),
  entry("igreja-adventista-simbolo", 'Igreja Adventista (símbolo)'),
  entry("adra", 'ADRA'),
  entry("afam", 'AFAM'),
  entry("amigos-da-esperanca", 'Amigos da Esperança'),
  entry("associacao-ministerial", 'Associação Ministerial'),
  entry("aventureiros", 'Aventureiros'),
  entry("classe-biblica", 'Classe Bíblica'),
  entry("comunicacao", 'Comunicação'),
  entry("desbravadores", 'Desbravadores'),
  entry("duplas-missionarias", 'Duplas Missionárias'),
  entry("educacao-adventista", 'Educação Adventista'),
  entry("escola-de-culinaria", 'Escola de Culinária Vegetariana'),
  entry("escola-missionaria", 'Escola Missionária'),
  entry("escola-sabatina", 'Escola Sabatina'),
  entry("espirito-de-profecia", 'Espírito de Profecia'),
  entry("evangelismo", 'Evangelismo'),
  entry("fiel-a-toda-prova", 'Fiel a Toda Prova'),
  entry("geracao-esperanca", 'Geração Esperança'),
  entry("i-will-go", 'I Will Go'),
  entry("liberdade-religiosa", 'Liberdade Religiosa'),
  entry("mana", 'Projeto Maná'),
  entry("ministerio-da-crianca", 'Ministério da Criança (Diga ao mundo)'),
  entry("ministerio-da-familia", 'Ministério da Família'),
  entry("ministerio-da-mulher", 'Ministério da Mulher'),
  entry("ministerio-da-musica", 'Ministério da Música'),
  entry("ministerio-da-saude", 'Ministério da Saúde'),
  entry("ministerio-de-publicacoes", 'Ministério de Publicações'),
  entry("ministerio-do-adolescente", 'Ministério do Adolescente'),
  entry("ministerio-jovem", 'Ministério Jovem (JA)'),
  entry("ministerio-pessoal", 'Ministério Pessoal'),
  entry("ministerio-dos-surdos", 'Ministério dos Surdos'),
  entry("missao-calebe", 'Missão Calebe'),
  entry("missao-global", 'Missão Global'),
  entry("mordomia-crista", 'Mordomia Cristã'),
  entry("novo-tempo", 'Novo Tempo'),
  entry("pequenos-grupos", 'Pequenos Grupos'),
]

const LOGO_ID = /^[a-z0-9-]{1,64}$/
/** Logo do usuário: Media/modulos/liturgia/logos/usuario/<arquivo> (só local). */
const USER_PREFIX = 'usuario/'
const USER_FILE = /^[A-Za-z0-9_-]{1,100}\.(png|jpg|webp|gif)$/

/**
 * Id de logo válido; '' quando não for. Sistema: "escola-sabatina" (aceita
 * ids futuros). Usuário: "usuario/<arquivo>".
 */
export function normalizeLiturgyLogoId(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  if (raw.startsWith(USER_PREFIX)) return USER_FILE.test(raw.slice(USER_PREFIX.length)) ? raw : ''
  return LOGO_ID.test(raw) ? raw : ''
}

export function isUserLiturgyLogo(id: string | null | undefined): boolean {
  return Boolean(id && id.startsWith(USER_PREFIX) && normalizeLiturgyLogoId(id))
}

export function userLiturgyLogoId(fileName: string): string {
  return normalizeLiturgyLogoId(`${USER_PREFIX}${fileName}`)
}

export function findLiturgyLogo(id: string | null | undefined): LiturgyLogo | null {
  if (!id) return null
  if (isUserLiturgyLogo(id)) {
    const fileName = id.slice(USER_PREFIX.length)
    return { id, title: fileName.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '), fileName }
  }
  return LITURGY_LOGOS.find((logo) => logo.id === id) ?? null
}

/** URL de exibição do logo (local:// no desktop; API no navegador). */
export function liturgyLogoUrl(id: string | null | undefined): string | null {
  const valid = normalizeLiturgyLogoId(id)
  if (!valid) return null
  if (valid.startsWith(USER_PREFIX)) return resolveMediaUrl(`${LITURGY_LOGO_DIR}/${valid}`)
  return resolveMediaUrl(`${LITURGY_LOGO_DIR}/logo-${valid}.png`)
}

function fold(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/** Busca por nome (sem acento; todos os termos precisam aparecer). */
export function searchLiturgyLogos(query: string): LiturgyLogo[] {
  const terms = fold(query).split(/\s+/).filter(Boolean)
  if (terms.length === 0) return LITURGY_LOGOS
  return LITURGY_LOGOS.filter((logo) => {
    const haystack = fold(`${logo.title} ${logo.id}`)
    return terms.every((term) => haystack.includes(term))
  })
}

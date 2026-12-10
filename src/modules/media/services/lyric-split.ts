/**
 * Divide uma letra colada em frases/estrofes.
 *
 * Regra (formato "correto" = como o usuário cola num campo de texto):
 *  - linha em branco separa ESTROFE
 *  - cada linha não-vazia é uma FRASE (1 frase = 1 slide)
 *  - linhas vazias no começo/fim são ignoradas; espaços nas pontas são cortados
 *  - marcadores comuns de seção ([Verso], (Refrão), 1., 2º, Coro:) viram rótulo
 *    da estrofe, não viram frase
 *
 * Retorna as estrofes com suas frases; `flattenLyricStanzas` entrega a lista
 * de frases na ordem, que é o que vira slides.
 */

export interface LyricPhrase {
  /** Texto da frase (já trim). */
  text: string
  /** Índice da estrofe (0-based). */
  stanzaIndex: number
}

export interface LyricStanza {
  /** Rótulo opcional (ex.: "Refrão") quando a letra usa marcador de seção. */
  label: string | null
  phrases: string[]
}

const SECTION_RE = /^\s*(?:\[(.+)\]|\((.+)\)|\{(.+)\})\s*$/

const VOICE_RE = /^(homens|mulheres|todos|coro)\s*:\s*/i

export interface VoicePrefix {
  /** Marcador de voz com dois-pontos (ex.: "Homens:"), ou null. */
  voice: string | null
  /** Texto da linha sem o prefixo (trim). */
  text: string
}

/**
 * Separa marcador de voz opcional no começo da linha
 * (Homens:/Mulheres:/Todos:/Coro:, case-insensitive).
 */
export function splitVoicePrefix(line: string): VoicePrefix {
  const match = VOICE_RE.exec(line)
  if (!match) return { voice: null, text: line.trim() }
  return { voice: match[0].replace(/\s*:\s*$/, ':'), text: line.slice(match[0].length).trim() }
}

export function splitLyricText(raw: string): LyricStanza[] {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n')
  const stanzas: LyricStanza[] = []
  let current: LyricStanza | null = null

  const open = (label: string | null = null): LyricStanza => {
    current = { label, phrases: [] }
    stanzas.push(current)
    return current
  }

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) {
      // linha em branco fecha a estrofe atual
      current = null
      continue
    }
    const section = SECTION_RE.exec(trimmed)
    if (section) {
      // marcador de seção abre estrofe nova com rótulo
      open(section[1] ?? section[2] ?? section[3] ?? null)
      continue
    }
    if (!current) current = open()
    current.phrases.push(trimmed)
  }
  return stanzas.filter((s) => s.phrases.length > 0 || s.label)
}

export function flattenLyricStanzas(stanzas: LyricStanza[]): LyricPhrase[] {
  const out: LyricPhrase[] = []
  stanzas.forEach((s, stanzaIndex) => {
    s.phrases.forEach((text) => out.push({ text, stanzaIndex }))
  })
  return out
}

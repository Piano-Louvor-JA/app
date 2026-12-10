// SPEC-vozes-editor-preview-wysiwyg-v1.0.0 (RF-1.5 / CA-11): os 15 locales do
// módulo media têm o MESMO conjunto de chaves — chaves media.editor.voice* não
// podem faltar em nenhum idioma (guarda permanente contra leak de chave crua).
import { describe, expect, it } from 'vitest'
import ptBR from '../pt-BR'
import ar from '../ar'
import en from '../en'
import es from '../es'
import fr from '../fr'
import hi from '../hi'
import itLocale from '../it'
import ja from '../ja'
import ko from '../ko'
import nl from '../nl'
import pl from '../pl'
import ru from '../ru'
import tr from '../tr'
import uk from '../uk'
import zh from '../zh'

type Dict = Record<string, unknown>

const locales: Record<string, Dict> = {
  'pt-BR': ptBR as Dict,
  ar: ar as Dict,
  en: en as Dict,
  es: es as Dict,
  fr: fr as Dict,
  hi: hi as Dict,
  it: itLocale as Dict,
  ja: ja as Dict,
  ko: ko as Dict,
  nl: nl as Dict,
  pl: pl as Dict,
  ru: ru as Dict,
  tr: tr as Dict,
  uk: uk as Dict,
  zh: zh as Dict,
}

function collectKeys(obj: Dict, prefix = ''): string[] {
  const keys: string[] = []
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      keys.push(...collectKeys(value as Dict, path))
    } else {
      keys.push(path)
    }
  }
  return keys.sort()
}

const baseKeys = collectKeys(locales['pt-BR']!)

describe('SPEC vozes CA-11 — paridade de chaves nos 15 locales do módulo media', () => {
  it('15 locales carregam exatamente as mesmas chaves do pt-BR', () => {
    for (const [name, dict] of Object.entries(locales)) {
      const missing = baseKeys.filter((k) => !collectKeys(dict).includes(k))
      const extra = collectKeys(dict).filter((k) => !baseKeys.includes(k))
      expect(
        { locale: name, missing, extra },
        `locale ${name} divergente`,
      ).toEqual({ locale: name, missing: [], extra: [] })
    }
  })

  it('chaves media.editor.voice* existem em todos os locales', () => {
    for (const [name, dict] of Object.entries(locales)) {
      const media = dict as { media?: { editor?: Dict } }
      const editor = media.media?.editor
      expect(editor, `${name}: bloco media.editor ausente`).toBeDefined()
      for (const key of ['voiceLabel', 'voicePlaceholder', 'voiceHint']) {
        expect(
          (editor as Dict)[key],
          `${name}: media.editor.${key} ausente`,
        ).toBeTruthy()
      }
    }
  })
})

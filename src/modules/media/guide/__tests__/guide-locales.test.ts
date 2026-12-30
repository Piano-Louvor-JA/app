// SPEC v1.1.0 D14: media.editor.guide.{close,toc,error} existem e não-vazias nos 15 locales (sem chave crua).
import { describe, expect, it } from 'vitest'

import ar from '../../locales/ar'
import en from '../../locales/en'
import es from '../../locales/es'
import fr from '../../locales/fr'
import hi from '../../locales/hi'
import itLocale from '../../locales/it'
import ja from '../../locales/ja'
import ko from '../../locales/ko'
import nl from '../../locales/nl'
import pl from '../../locales/pl'
import ptBR from '../../locales/pt-BR'
import ru from '../../locales/ru'
import tr from '../../locales/tr'
import uk from '../../locales/uk'
import zh from '../../locales/zh'
import { hasGuide } from '../guideContent'

type Dict = Record<string, unknown>
const locales: Record<string, Dict> = {
  'pt-BR': ptBR as Dict, ar: ar as Dict, en: en as Dict, es: es as Dict, fr: fr as Dict, hi: hi as Dict,
  it: itLocale as Dict, ja: ja as Dict, ko: ko as Dict, nl: nl as Dict, pl: pl as Dict, ru: ru as Dict,
  tr: tr as Dict, uk: uk as Dict, zh: zh as Dict,
}
const get = (d: Dict, path: string): unknown =>
  path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Dict)[k] : undefined), d)

describe('media.editor.guide.* nos 15 locales', () => {
  for (const [name, dict] of Object.entries(locales)) {
    it(`${name}: chaves de UI do modal + guia embutido existe (RF-24)`, () => {
      const root = (get(dict, 'media') ? dict : { media: dict }) as Dict
      for (const k of ['close', 'toc', 'error']) {
        const v = get(root, `media.editor.guide.${k}`)
        expect(typeof v === 'string' && v.trim().length > 0, `${name}: media.editor.guide.${k}`).toBe(true)
      }
      expect(hasGuide(name), `${name}: sem guia embutido`).toBe(true)
    })
  }
})

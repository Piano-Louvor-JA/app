// Guarda contra leak de chave crua (ex.: "media.editor.layout.slides" na tela):
// todo layout de EDITOR_LAYOUT_IDS precisa de nome E descrição em TODOS os 15 locales.
import { describe, expect, it } from 'vitest'
import { EDITOR_LAYOUT_IDS } from '../../stores/useEditorLayoutStore'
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
  'pt-BR': ptBR as Dict, ar: ar as Dict, en: en as Dict, es: es as Dict, fr: fr as Dict,
  hi: hi as Dict, it: itLocale as Dict, ja: ja as Dict, ko: ko as Dict, nl: nl as Dict,
  pl: pl as Dict, ru: ru as Dict, tr: tr as Dict, uk: uk as Dict, zh: zh as Dict,
}

const get = (d: Dict, path: string): unknown =>
  path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Dict)[k] : undefined), d)

describe('media.editor.layout.<id> e <id>Desc existem em todos os locales', () => {
  for (const [name, dict] of Object.entries(locales)) {
    it(`${name}: nome e descrição de ${EDITOR_LAYOUT_IDS.join(', ')}`, () => {
      const root = (get(dict, 'media') ? dict : { media: dict }) as Dict
      for (const id of EDITOR_LAYOUT_IDS) {
        for (const key of [id, `${id}Desc`]) {
          const v = get(root, `media.editor.layout.${key}`) ?? get(dict, `editor.layout.${key}`)
          expect(typeof v === 'string' && v.length > 0, `${name}: media.editor.layout.${key}`).toBe(true)
        }
      }
    })
  }
})

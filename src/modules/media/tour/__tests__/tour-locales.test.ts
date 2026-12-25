// RF-10: media.editor.tour.* existe e não-vazio nos 15 locales (guarda contra chave crua).
import { describe, expect, it } from 'vitest'

import { EDITOR_TOUR_STEPS } from '../useEditorTour'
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

type Dict = Record<string, unknown>
const locales: Record<string, Dict> = {
  'pt-BR': ptBR as Dict, ar: ar as Dict, en: en as Dict, es: es as Dict, fr: fr as Dict, hi: hi as Dict,
  it: itLocale as Dict, ja: ja as Dict, ko: ko as Dict, nl: nl as Dict, pl: pl as Dict, ru: ru as Dict,
  tr: tr as Dict, uk: uk as Dict, zh: zh as Dict,
}
const get = (d: Dict, path: string): unknown =>
  path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Dict)[k] : undefined), d)

const FLAT = ['demoTime', 'demoBg', 'help', 'helpTitle', 'menuTour', 'menuGuide', 'menuShortcuts', 'counter', 'next', 'back', 'skip', 'finish', 'close', 'nothing', 'emptyDone']

describe('media.editor.tour.* nos 15 locales', () => {
  for (const [name, dict] of Object.entries(locales)) {
    it(`${name}: chaves planas + título/texto de cada passo`, () => {
      const root = (get(dict, 'media') ? dict : { media: dict }) as Dict
      const keys = [
        ...FLAT.map((k) => `media.editor.tour.${k}`),
        ...EDITOR_TOUR_STEPS.flatMap((s) => [`media.editor.tour.steps.${s.id}.title`, `media.editor.tour.steps.${s.id}.text`]),
      ]
      for (const k of keys) {
        const v = get(root, k)
        expect(typeof v === 'string' && v.length > 0, `${name}: ${k}`).toBe(true)
      }
      // placeholders do contador preservados
      const counter = get(root, 'media.editor.tour.counter') as string
      expect(counter).toContain('{n}')
      expect(counter).toContain('{total}')
    })
  }
})

// Passo `layout`: os 3 layouts com os RÓTULOS do próprio app (media.editor.layout.*), em cada idioma;
// K (minimizar player) e o player flutuante só existem no Piano.
describe('passo layout descreve Piano, Clássico e Slides com os rótulos do app (15 idiomas)', () => {
  for (const [name, dict] of Object.entries(locales)) {
    it(`${name}: texto cita os 3 rótulos reais e a tecla K só junto do Piano`, () => {
      const root = (get(dict, 'media') ? dict : { media: dict }) as Dict
      const text = get(root, 'media.editor.tour.steps.layout.text') as string
      for (const id of ['piano', 'classic', 'slides']) {
        const label = get(root, `media.editor.layout.${id}`) as string
        expect(typeof label === 'string' && label.length > 0, `${name}: rótulo ${id}`).toBe(true)
        expect(text, `${name}: cita ${label}`).toContain(label)
      }
      expect(text).toContain('K')
      // K aparece uma única vez e depois do rótulo do Piano e antes do Clássico (escopo = Piano)
      const piano = get(root, 'media.editor.layout.piano') as string
      const classic = get(root, 'media.editor.layout.classic') as string
      expect(text.indexOf('K')).toBeGreaterThan(text.indexOf(piano))
      expect(text.indexOf('K')).toBeLessThan(text.indexOf(classic, text.indexOf(piano) + piano.length))
    })
  }
})

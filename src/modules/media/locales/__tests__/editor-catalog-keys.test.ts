// RF-12: toda chave `media.editor.catalog.*` usada pelas telas novas existe nos 15 locales
// (sem chave crua na tela) e nenhum locale deixa string vazia. Modelo: editor-layout-keys.test.ts.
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
  'pt-BR': ptBR as Dict, ar: ar as Dict, en: en as Dict, es: es as Dict, fr: fr as Dict,
  hi: hi as Dict, it: itLocale as Dict, ja: ja as Dict, ko: ko as Dict, nl: nl as Dict,
  pl: pl as Dict, ru: ru as Dict, tr: tr as Dict, uk: uk as Dict, zh: zh as Dict,
}
const get = (d: Dict, path: string): unknown =>
  path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Dict)[k] : undefined), d)

function leaves(o: unknown, prefix = ''): string[] {
  if (typeof o === 'string') return [prefix]
  if (!o || typeof o !== 'object') return []
  return Object.entries(o as Dict).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k))
}

const catalogOf = (d: Dict): Dict => get(d, 'media.editor.catalog') as Dict

describe('media.editor.catalog.* — paridade nos 15 locales (RF-12)', () => {
  const base = leaves(catalogOf(ptBR as Dict)).sort()

  it('pt-BR define as chaves das telas novas', () => {
    for (const k of [
      'title', 'searchPlaceholder', 'noIndex', 'state.draft', 'state.published', 'banner.draft',
      'saveDraft', 'submit', 'goodFaithNotice', 'diff.title', 'mine.title', 'tab.title', 'gm.title',
      'gm.reasonMin', 'check.time-order',
    ]) expect(get(catalogOf(ptBR as Dict), k), k).toBeTypeOf('string')
  })

  for (const [name, dict] of Object.entries(locales)) {
    it(`${name}: mesmo conjunto de chaves e nenhuma string vazia`, () => {
      const cat = catalogOf(dict)
      expect(cat, `${name}: media.editor.catalog ausente`).toBeTypeOf('object')
      expect(leaves(cat).sort()).toEqual(base)
      for (const k of base) {
        const v = get(cat, k)
        expect(typeof v === 'string' && v.trim().length > 0, `${name}: ${k}`).toBe(true)
        // chave crua vazaria como o próprio caminho
        expect(v, `${name}: ${k} é chave crua`).not.toBe(`media.editor.catalog.${k}`)
      }
    })

    it(`${name}: placeholders {n}/{name}/{reason}/{stanzas}/{timing}/{id} preservados`, () => {
      const cat = catalogOf(dict)
      const ref = catalogOf(ptBR as Dict)
      for (const k of base) {
        const want = ((get(ref, k) as string).match(/\{\w+\}/g) ?? []).sort()
        const got = ((get(cat, k) as string).match(/\{\w+\}/g) ?? []).sort()
        expect(got, `${name}: ${k}`).toEqual(want)
      }
    })
  }
})

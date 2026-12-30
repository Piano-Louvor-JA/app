// @vitest-environment node
/**
 * Achado da prova no Electron real (AC-13): `t('moderation.coc.1.1')` aparecia
 * como CHAVE CRUA — vue-i18n separa a chave por "." e `coc["1.1"]` é inalcançável.
 * O teste de paridade (que achata o dicionário) NÃO via isso. Aqui resolvemos
 * cada chave usada pelas telas com um createI18n REAL nos 15 idiomas.
 */
import { describe, expect, it } from 'vitest'
import { createI18n } from 'vue-i18n'

import { COC_ITEMS } from '../../services/moderation-api'
import { cocKey } from '../../services/coc-key'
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

const all = { 'pt-BR': ptBR, ar, en, es, fr, hi, it: itLocale, ja, ko, nl, pl, ru, tr, uk, zh } as Record<string, Record<string, unknown>>

function realT(locale: string) {
  const i18n = createI18n({ legacy: false, locale, fallbackLocale: false, messages: { [locale]: all[locale] as never }, missingWarn: false, fallbackWarn: false })
  return i18n.global.t as (k: string, p?: Record<string, unknown>) => string
}

describe('itens do Código de Conduta resolvem com vue-i18n REAL (sem chave crua)', () => {
  it('cocKey nunca contém "." (vue-i18n usa "." como separador)', () => {
    for (const item of COC_ITEMS) expect(cocKey(item), item).not.toContain('.')
  })
  it('cocKey é injetiva (dois itens nunca colidem)', () => {
    expect(new Set(COC_ITEMS.map(cocKey)).size).toBe(COC_ITEMS.length)
  })
  for (const loc of Object.keys(all)) {
    it(`${loc}: todos os 11 itens têm texto, e nenhum devolve a própria chave`, () => {
      const t = realT(loc)
      for (const item of COC_ITEMS) {
        const k = `moderation.coc.${cocKey(item)}`
        const v = t(k)
        expect(v, `${loc}:${k}`).not.toBe(k)
        expect(v.trim().length, `${loc}:${k}`).toBeGreaterThan(0)
      }
    })
  }
  it('categorias, alvos, status e erros também resolvem (amostra pt-BR com i18n real)', () => {
    const t = realT('pt-BR')
    for (const k of ['category.spam', 'category.doutrina', 'target.collection', 'gm.status.aguardando_segundo_parecer', 'gm.priority.grave', 'error.conflict-of-interest', 'error.account-too-new', 'governance.actions.grant', 'strike.suspendedUntil'])
      expect(t(`moderation.${k}`), k).not.toBe(`moderation.${k}`)
  })
})

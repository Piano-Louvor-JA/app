// @vitest-environment node
/**
 * F5 AC-13 — i18n das telas novas: 15 locales com as MESMAS chaves
 * `moderation.*`, e nenhuma chave usada pelas telas novas pode faltar em
 * NENHUM idioma (chave crua = bug de UX). Extrai as chaves do código-fonte.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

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

function flat(obj: Dict, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(obj)) {
    const p = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object') Object.assign(out, flat(v as Dict, p))
    else out[p] = String(v)
  }
  return out
}
const modKeys = (d: Dict) =>
  Object.keys(flat((d.moderation as Dict | undefined) ?? {})).sort()

const base = modKeys(locales['pt-BR']!)

// Fontes das telas novas
const SRC = [
  'views/GmPanelView.vue',
  'views/GovernanceView.vue',
  'components/ContentReportDialog.vue',
  'components/StrikeBanner.vue',
  'components/CommunityRoleEntries.vue',
  'services/community-role-guard.ts',
  'services/moderation-api.ts',
].map((f) => readFileSync(resolve(__dirname, '../../', f), 'utf8'))

/** Chaves `moderation.*` literais e as expandidas por listas fechadas. */
function usedKeys(): Set<string> {
  const used = new Set<string>()
  const code = SRC.join('\n')
  for (const m of code.matchAll(/['"`](moderation\.[A-Za-z0-9_.-]+)['"`]/g)) used.add(m[1]!)
  // chaves dinâmicas: t(`moderation.X.${v}`) — expande pelo domínio fechado
  const dyn: Record<string, string[]> = {
    'moderation.target.': ['collection', 'music', 'edit'],
    'moderation.category.': ['spam', 'outro', 'doutrina', 'improprio', 'copyright'],
    'moderation.gm.priority.': ['grave', 'tres', 'leve'],
    'moderation.gm.status.': ['open', 'aguardando_segundo_parecer', 'escalado_admin', 'mantido', 'removido'],
    'moderation.gm.result.': ['open', 'aguardando_segundo_parecer', 'escalado_admin', 'mantido', 'removido'],
    'moderation.gm.decision.': ['mantido', 'removido'],
    'moderation.governance.status.': ['active', 'paused'],
    'moderation.governance.actions.': ['grant', 'pause', 'revoke', 'renew'],
    'moderation.governance.alert.': ['board_below_minimum', 'queue_overdue', 'gm_inactive'],
    // "." é separador no vue-i18n: a chave do item usa "_" (cocKey) — ver moderation-i18n-real.test.ts
    'moderation.coc.': ['1_1', '1_2', '1_3', '1_4', '1_5', '1_6', '2_doutrina', '2_improprio', '2_copyright', '2_spam', '2_conduta'],
    'moderation.error.': ['conflict-of-interest', 'already-opined', 'already-decided', 'note-too-short', 'invalid-coc-item', 'invalid-decision', 'forbidden', 'network', 'seat-limit', 'user-not-found', 'role-not-found', 'reason-too-short', 'role-not-allowed', 'account-too-new', 'own-content', 'rate-limit', 'not-found', 'appeal-rate-limit', 'text-too-short', 'generic', 'session-required'],
  }
  for (const [prefix, vals] of Object.entries(dyn)) {
    if (code.includes(prefix) || prefix === 'moderation.error.') for (const v of vals) used.add(prefix + v)
  }
  // remove "prefixos" soltos capturados (ex.: 'moderation.error.' sem valor)
  return new Set([...used].filter((k) => !k.endsWith('.')))
}

describe('F5 i18n — 15 locales (AC-13)', () => {
  it('pt-BR tem o bloco moderation', () => {
    expect(base.length).toBeGreaterThan(80)
  })
  it('os 15 locales têm exatamente as mesmas chaves moderation.* do pt-BR', () => {
    for (const [name, dict] of Object.entries(locales)) {
      const keys = modKeys(dict)
      expect(base.filter((k) => !keys.includes(k)), `${name} sem`).toEqual([])
      expect(keys.filter((k) => !base.includes(k)), `${name} a mais`).toEqual([])
    }
  })
  it('nenhuma chave moderation.* usada pelas telas novas falta no pt-BR (sem chave crua)', () => {
    const flatPt = flat(locales['pt-BR']!)
    const missing = [...usedKeys()].filter((k) => !(k in flatPt))
    expect(missing).toEqual([])
  })
  it('nenhum valor vazio e nenhum idioma devolve a própria chave como texto', () => {
    for (const [name, dict] of Object.entries(locales)) {
      const f = flat((dict.moderation as Dict) ?? {}, 'moderation')
      for (const [k, v] of Object.entries(f)) {
        expect(v.trim().length, `${name}:${k}`).toBeGreaterThan(0)
        expect(v, `${name}:${k}`).not.toBe(k)
      }
    }
  })
  it('placeholders {x} dos idiomas batem com os do pt-BR (interpolação não quebra)', () => {
    const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',')
    const fp = flat(locales['pt-BR']!.moderation as Dict, 'moderation')
    for (const [name, dict] of Object.entries(locales)) {
      const f = flat((dict.moderation as Dict) ?? {}, 'moderation')
      for (const k of Object.keys(fp)) expect(ph(f[k] ?? ''), `${name}:${k}`).toBe(ph(fp[k]!))
    }
  })
  it('textos de usuário/BD-5: copy provisória marcada no pt-BR (TODO BD-5)', () => {
    const src = readFileSync(resolve(__dirname, '../pt-BR.ts'), 'utf8')
    expect(src).toContain('BD-5')
  })
})

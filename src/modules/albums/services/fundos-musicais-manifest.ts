export type FundoMusicalDefault = {
  id: string
  title: string
  fileName: string
  remotePath: string
}

/** Path remoto na VPS (`{MEDIA_DIR}/modulos/fundos-musicais/*.mp3`). Sem subpasta sistemas. */
const BASE = 'modulos/fundos-musicais'

export const FUNDOS_MUSICAIS_DEFAULTS: FundoMusicalDefault[] = [
  { id: 'eu-me-rendo', title: 'Eu Me Rendo', fileName: '01-eu-me-rendo.mp3', remotePath: `${BASE}/01-eu-me-rendo.mp3` },
  { id: 'apelo-2', title: 'Apelo 2', fileName: '02-apelo-2.mp3', remotePath: `${BASE}/02-apelo-2.mp3` },
  { id: 'apelo', title: 'Apelo', fileName: '03-apelo.mp3', remotePath: `${BASE}/03-apelo.mp3` },
  { id: 'apelo-oracao', title: 'Apelo Oração', fileName: '04-apelo-oracao.mp3', remotePath: `${BASE}/04-apelo-oracao.mp3` },
  { id: 'colocando-insignias', title: 'Colocando Insígnias', fileName: '05-colocando-insignias.mp3', remotePath: `${BASE}/05-colocando-insignias.mp3` },
  { id: 'comecando-aqui', title: 'Começando Aqui', fileName: '06-comecando-aqui.mp3', remotePath: `${BASE}/06-comecando-aqui.mp3` },
  { id: 'condecoracao-honra-bravura', title: 'Condecoração Honra Bravura', fileName: '07-condecoracao-honra-bravura.mp3', remotePath: `${BASE}/07-condecoracao-honra-bravura.mp3` },
  { id: 'ele-e-arrais', title: 'Ele É Arrais', fileName: '08-ele-e-arrais.mp3', remotePath: `${BASE}/08-ele-e-arrais.mp3` },
  { id: 'emocao-leve', title: 'Emoção Leve', fileName: '09-emocao-leve.mp3', remotePath: `${BASE}/09-emocao-leve.mp3` },
  { id: 'emocionante-crescente', title: 'Emocionante Crescente', fileName: '10-emocionante-crescente.mp3', remotePath: `${BASE}/10-emocionante-crescente.mp3` },
  { id: 'fogo-do-conselho', title: 'Fogo do Conselho', fileName: '11-fogo-do-conselho.mp3', remotePath: `${BASE}/11-fogo-do-conselho.mp3` },
  { id: 'instrumental', title: 'Instrumental', fileName: '12-instrumental.mp3', remotePath: `${BASE}/12-instrumental.mp3` },
  { id: 'oceans', title: 'Oceans', fileName: '13-oceans.mp3', remotePath: `${BASE}/13-oceans.mp3` },
  { id: 'sons-do-ceu', title: 'Sons do Céu', fileName: '14-sons-do-ceu.mp3', remotePath: `${BASE}/14-sons-do-ceu.mp3` },
  { id: 'tudo-e-no-seu-tempo', title: 'Tudo É no Seu Tempo', fileName: '15-tudo-e-no-seu-tempo.mp3', remotePath: `${BASE}/15-tudo-e-no-seu-tempo.mp3` },
]

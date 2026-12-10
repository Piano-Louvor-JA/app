import { describe, expect, it } from 'vitest'
import { flattenLyricStanzas, splitLyricText, splitVoicePrefix } from '../lyric-split'

const SAMPLE = `Pra celebrar Jesus que veio ao mundo.
Pra se fazer a luz do amor brilhar.
Basta levar a paz de Deus aos homens.
Lembrá-los de louvar.
Ter fé no Deus que faz o sol nascer.
É tudo que preciso pra cantar.

Para poder viver com alegria.
Para se ter motivos pra cantar.
Basta aprender a ser como criança.
E em Cristo confiar.
Deixando Deus nascer no coração.
É tudo que preciso pra cantar.

Hoje é um dia especial.
É dia de louvor.
É tempo de amor.
Pois já nasceu o Salvador.

Pra celebrar Jesus que veio ao mundo.
Pra se fazer a luz do amor brilhar.
Basta lembrar que o Filho de Maria.
Nasceu para reinar.
Cantemos sempre que Jesus é Deus.
É como posso honrar ao nosso Rei.
Pra ser feliz! Pra se poder cantar.
Pra ser feliz! Pra se viver o amor.
Pra ser feliz! Pra se poder cantar.
Pra ser feliz! Pra se viver o amor.

Adorai-O com o coração.
Cantando ao Rei.
Cantando a Deus.
É como posso honrar ao grande Rei!`

describe('splitLyricText', () => {
  it('música do Rafael: 5 estrofes, 30 frases no total', () => {
    const stanzas = splitLyricText(SAMPLE)
    expect(stanzas).toHaveLength(5)
    expect(stanzas.map((s) => s.phrases.length)).toEqual([6, 6, 4, 10, 4])
    const flat = flattenLyricStanzas(stanzas)
    expect(flat).toHaveLength(30)
    expect(flat[0]?.text).toBe('Pra celebrar Jesus que veio ao mundo.')
    expect(flat[0]?.stanzaIndex).toBe(0)
    expect(flat[6]?.stanzaIndex).toBe(1) // "Para poder viver com alegria."
    expect(flat[29]?.text).toBe('É como posso honrar ao grande Rei!')
    expect(flat[29]?.stanzaIndex).toBe(4)
  })

  it('linha em branco extra no começo/fim e entre estrofes não criam estrofes vazias', () => {
    const stanzas = splitLyricText('\n\n  A.  \n\n\n B.\n\n')
    expect(stanzas).toHaveLength(2)
    expect(stanzas[0]?.phrases).toEqual(['A.'])
    expect(stanzas[1]?.phrases).toEqual(['B.'])
  })

  it('marcador de seção vira rótulo da estrofe, não frase', () => {
    const stanzas = splitLyricText('[Verso 1]\nLinha um.\nLinha dois.\n\n(Refrão)\nRefrão linha.')
    expect(stanzas).toHaveLength(2)
    expect(stanzas[0]?.label).toBe('Verso 1')
    expect(stanzas[0]?.phrases).toEqual(['Linha um.', 'Linha dois.'])
    expect(stanzas[1]?.label).toBe('Refrão')
    expect(stanzas[1]?.phrases).toEqual(['Refrão linha.'])
  })

  it('\\r\\n (Windows) e espaços nas pontas são normalizados', () => {
    const stanzas = splitLyricText('  A.  \r\n  B.  ')
    expect(stanzas).toHaveLength(1)
    expect(stanzas[0]?.phrases).toEqual(['A.', 'B.'])
  })

  it('texto vazio ou só espaços → []', () => {
    expect(splitLyricText('')).toEqual([])
    expect(splitLyricText('   \n\n  ')).toEqual([])
  })
})

describe('splitVoicePrefix', () => {
  it('extrai marcador de voz no começo da linha', () => {
    expect(splitVoicePrefix('Homens: Se a vida apresenta')).toEqual({
      voice: 'Homens:',
      text: 'Se a vida apresenta',
    })
  })

  it('é case-insensitive', () => {
    expect(splitVoicePrefix('mulheres: texto')).toEqual({
      voice: 'mulheres:',
      text: 'texto',
    })
    expect(splitVoicePrefix('CORO: texto')).toEqual({
      voice: 'CORO:',
      text: 'texto',
    })
  })

  it('aceita todos e recorta espaços extras', () => {
    expect(splitVoicePrefix('Todos:   x')).toEqual({ voice: 'Todos:', text: 'x' })
  })

  it('linha sem marcador → voice null', () => {
    expect(splitVoicePrefix('texto comum')).toEqual({ voice: null, text: 'texto comum' })
  })

  it('sem dois-pontos não casa', () => {
    expect(splitVoicePrefix('Homens cantam')).toEqual({ voice: null, text: 'Homens cantam' })
  })

  it('linha vazia → voice null e text vazio', () => {
    expect(splitVoicePrefix('')).toEqual({ voice: null, text: '' })
  })
})

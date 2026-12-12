# Analise de Risco — Direitos Autorais Musicais

**LouvorJA Piano** — Projecao de Hinos em Cultos Religiosos

Versao: 2.0 | Data: 12 de dezembro de 2026

> **Correcao relevante (v2.0)**: a versao anterior (v1.0, 07/08/2026) citava um "inciso XI do art. 46" da Lei 9.610/98 que **NAO EXISTE** no texto vigente, com uma citacao textual fabricada de "excecao religiosa", e concluiu "risco BAIXO" para projecao/playback em culto com fundamento inexistente. Esta versao remove integralmente aquele fundamento e reclassifica os cenarios com base no texto legal vigente e na jurisprudencia real do STJ. Fontes verificadas em 11-12/12/2026 (ver §8).

---

## 1. Cenario

O app LouvorJA Piano realiza as seguintes atividades com obras musicais:

1. **Projeção de letras** de hinos (obra literaria/musical composta).
2. **Execucao de playback/audio** de hinos (fonograma — gravacao).
3. **YouTube embeds** para projecao de videos com hinos.
4. **Distribuicao de conteudo** (downloads offline de audio, cache/mirror de catalogo via API) — nao apenas "execucao no culto".

Publico-alvo: Igrejas Adventistas do Setimo Dia em todo Brasil, em cultos gratuitos, sem fins lucrativos e sem cobranca de ingressos.

## 2. Lei 9.610/98 — framework

- **Obra musical (composicao/melodia)**: Art. 7, VI.
- **Obra literaria (letra)**: Art. 7, I.
- **Fonograma (gravacao/som fixado)**: Art. 5, XX, com direito conexo do produtor e do artista interprete (Art. 93-94).
- **Reproducao**: Art. 28.
- **Comunicacao ao publico / execucao publica**: Art. 29 e Art. 5, II/V.
- **Distribuicao**: Art. 5, IV e Art. 29, VI.
- **Execucao publica em local de frequencia coletiva exige previa e expressa autorizacao**: Art. 68 (base legal da arrecadacao do ECAD; incisos 2-3).

Fonte: Planalto, texto compilado vigente da Lei 9.610/98 (verificado 11/12/2026).

Sem licenca, **ou excecao/limitacao expressa na lei**, qualquer destes usos requer autorizacao previa e expressa do titular.

## 3. "Excecao religiosa" — o que realmente existe

**NAO EXISTE excecao religiosa no texto vigente da Lei 9.610/98.** Busca no texto integral (Planalto, verificado 11/12/2026) por "religios/igreja/culto/solenidade": zero ocorrencias no art. 46. Propostas legislativas de inclui-la (PLs 2005-2006, audiencias da Camara) nunca foram aprovadas. O real **Art. 46, VI** trata apenas de representacao teatral e execucao musical "no recesso familiar ou, para fins exclusivamente didaticos, nos estabelecimentos de ensino" — e, portanto, NAO ampara uso em culto publico.

O suporte real do uso religioso e **jurisprudencia casuistica do STJ**:

| Cenario | Fundamento | Resultado |
|---|---|---|
| Evento religioso GRATUITO, sem finalidade de lucro, finalidade exclusivamente religiosa | STJ, REsp 964.404/ES (3a Turma, 2011) | Cobranca ECAD **INDEVIDA** |
| Festa religiosa (quermesse) com proveito economico, ainda que revertido a igreja | STJ, REsp 1.371.835/SP (2016) | Cobranca ECAD **DEVIDA** |

Fontes: ConJur (base STJ) e noticia oficial do STJ (verificadas 11/12/2026; ver §8). A jurisprudencia NAO e uniforme — tratar como risco casuistico, nunca como isencao garantida.

**O que a linha jurisprudencial NAO cobre** (nestes casos, exige licenca):

1. Culto transmitido para fora do recinto (internet, radio, TV) — execucao publica (Art. 68, 2).
2. Cobranca de ingresso ou contribuicao obrigatoria.
3. Musica em produto comercial (CD, DVD, app pago) vendido pela igreja.
4. Evento com proveito economico (REsp 1.371.835/SP).
5. **Distribuicao de conteudo** (downloads offline, mirror, catalogo redistribuido pela API) — reproducao/distribuicao (Arts. 28-29), sem qualquer excecao.

## 4. Riscos por cenario (reclassificados)

### 4a. Projeção de Letras em Culto Interno Gratuito

**Risco: MODERADO (condicional)**

- Sem base estatutaria. Fundamento possivel: linha STJ REsp 964.404/ES (evento religioso gratuito, sem finalidade de lucro, finalidade exclusivamente religiosa).
- E casuistica: documentar as condicoes do caso concreto. Nao invocar o suposto inciso XI do art. 46 (inexistente).
- Risco sobe se houver transmissao externa ou cobranca.

### 4b. Execucao de Playback/Audio em Culto Interno Gratuito

**Risco: MODERADO (condicional)**

- Mesma analise do 4a, mas com um layer adicional: playback e FONOGRAMA (Art. 96: protecao de 70 anos contados da fixacao — independe da morte do compositor). Titulares proprios: produtor fonografico e artista interprete.
- Streaming a partir de plataforma licenciada (Spotify/YouTube Music): a plataforma ja paga; a igreja nao paga ECAD adicional.

### 4c. Culto Transmitido (YouTube, Facebook Live, radio/TV)

**Risco: ALTO**

- Execucao publica (Art. 68, 2) — cobranca devida; exige licenca (ECAD/CPB ou titulares).
- Plataformas aplicam Content ID e podem monetizar/bloquear conteudo.

### 4d. Evento com Proveito Economico

**Risco: ALTO**

- STJ REsp 1.371.835/SP: cobranca devida mesmo com reversao as atividades da igreja.

### 4e. YouTube Embeds

**Risco: MODERADO**

- YouTube opera sob suas proprias licencas com os titulares; a responsabilidade primaria pela gestao de direitos e da plataforma.
- **Marco Civil da Internet, art. 19 — redacao APOS STF Temas 987/533 (j. 26/06/2025; EDs 17/06/2026; modulacao 05/08/2025)**: a remocao de conteudo por violacao de direitos autorais NAO exige mais ordem judicial especifica — reclamação de titular com elementos identificados, apos contraditorio, basta (tema 987); o antigo "safe harbor" generico pre-STF NAO deve ser invocado como protecao ampla. Fontes: STF, noticias oficiais do julgamento (ver §8).
- Risco pratico: video incorporado removido por infracao apos integracao no app → erro de reproducao (experiencia negativa, nao infracao pelo app).
- **Recomendacao**: priorizar videos oficiais ou com licenca explicita.

### 4f. Distribuicao de Conteudo (downloads offline, mirror, catalogo na API)

**Risco: ALTO — ponto mais sensivel**

A jurisprudencia que favorece eventos religiosos gratuitos (REsp 964.404/ES) protege **uso pontual no culto**, NAO a distribuicao. Distribuir letras/audios = reproducao/distribuicao (Arts. 28-29), **sem qualquer excecao religiosa**.

| Fonte | Conteudo | Risco |
|---|---|---|
| API LouvorJA (propria) | Hinos da colecao LouvorJA | Cadeia upstream UNVERIFIED — sem acordo documentado com titulares (CPB/DSA); risco ALTO ate verificacao |
| sda-hymnal (NPM) | Hinario Adventista (letras) | UNVERIFIED — verificar por obra/edicao: traducoes e arranjos tem titulares proprios (Art. 14) |
| SacCentral (bjaarmy.com) | 483 MP3 coral (ingles) | Moderado — sem licenca explicita de redistribuicao |
| MIDI frazras | 695 MIDI (GPL) | GPL permite redistribuicao do arquivo; o MIDI e derivacao da obra (verificar a composicao subjacente) |

Acoes obrigatorias:

1. Verificar, por obra e **por camada** (composicao / traducao / arranjo / fonograma), o estado de dominio publico e titulares.
2. Obter licenca do titular (ou via administradora: UBC, Abramus, CPB) quando nao for dominio publico.
3. Ou limitar o catalogo a obras em dominio publico verificado ou com licenca aberta (CC, GPL).

## 5. ECAD

- ECAD arrecada direitos de execucao publica (Art. 68) de estabelecimentos comerciais, radiodifusao e eventos.
- **Igrejas**: SEM isencao estatutaria. A cobranca (ou nao) em contexto religioso e casuistica:
  - Culto interno gratuito, sem fins lucrativos, finalidade exclusivamente religiosa: cobranca INDEVIDA (STJ, REsp 964.404/ES, 2011).
  - Evento com proveito economico: DEVIDA (STJ, REsp 1.371.835/SP, 2016).
  - Culto transmitido (radio, TV, internet): execucao publica — cobranca devida.
  - Streaming de plataforma licenciada: plataforma ja paga.

## 6. Dominio Publico (verificacao por camada — NAO usar "ano corrente - 70" sem contagem correta)

Fonte: Planalto, verificado 11/12/2026.

- **Composicao (letra+melodia)**: 70 anos do falecimento do autor, contados de 1/1 do ano subsequente (Art. 41); coautoria: do ULTIMO coautor sobrevivente (Art. 42) — hinarios com letrista e melodista exigem verificar ambos.
- **Obra anonima/pseudonima**: 70 anos da publicacao (Art. 43).
- **Fonograma e direitos conexos**: 70 anos da FIXACAO, contados de 1/1 do ano subsequente (Art. 96) — independe do falecimento do compositor.
- **Traducao/arranjo/adaptacao**: titulares proprios (Art. 14) — a letra TRADUZIDA pode estar protegida mesmo com a original em dominio publico.
- **Territorios**: o prazo varia por pais (Convencao de Berna, Art. 7-8: minimo vida+50 e regra do prazo mais curto); o prazo brasileiro NAO se transporta automaticamente a outros territorios. Fonte: wipo.int (verificado 11/12/2026).

## 7. Recomendacoes Praticas

1. **Documentar fontes**: registro de origem, licenca e data de obtencao por item do catalogo.
2. **Atribuicao**: creditos de autor/compositor e fonte do audio na interface ("Sobre"/"Creditos").
3. **Preferir dominio publico verificado por camada e CC** para o catalogo distribuido.
4. **Evitar redistribuicao nao autorizada**: SacCentral exige permissao por escrita ou substituicao.
5. **Aviso no app/EULA**: o uso em culto interno gratuito apoia-se na jurisprudencia do STJ (REsp 964.404/ES); transmissao, cobranca de ingressos ou exploracao economica exigem licenca propria. NUNCA citar "Art. 46, II/XI".
6. **Transmissoes online**: prever ECAD + licenca; considerar desabilitar audio da transmissao em musicas protegidas ou usar dominio publico/CC.

## 8. Fontes (todas verificadas em 11-12/12/2026)

- Lei 9.610/98 (texto compilado vigente): https://www.planalto.gov.br/ccivil_03/leis/l9610.htm — arts. 5, 7, 14, 28-29, 41-43, 46, 68, 93-94, 96.
- STJ, REsp 964.404/ES (3a T., 2011) — via ConJur: https://conjur.com.br/2011-abr-01/eventos-religiosos-musica-nao-rende-direitos-autorais-ecad
- STJ, REsp 1.371.835/SP (2016) — via STJ (noticia oficial): https://www.stj.jus.br/sites/portalp/Paginas/Comunicacao/Noticias-antigas/2016/2016-03-14_14-44_Ecad-pode-cobrar-direito-autoral-de-festa-religiosa.aspx
- STF, Temas 987 e 533 (Marco Civil art. 19; j. 26/06/2025; EDs 17/06/2026; modulacao 05/08/2025) — noticias oficiais do STF (stf.jus.br).
- Convencao de Berna (Art. 7): https://www.wipo.int/treaties/en/ip/berne/
- ECAD: https://www.ecad.org.br

## 9. Conclusao e Nivel de Risco

| Atividade | Risco | Justificativa |
|---|---|---|
| Projeção de letras em culto interno gratuito | **MODERADO (condicional)** | Sem base estatutaria; linha STJ REsp 964.404/ES, casuistica |
| Execucao de playback em culto interno gratuito | **MODERADO (condicional)** | Idem + camada fonograma (produtor/interprete, Art. 96) |
| Culto transmitido | **ALTO** | Execucao publica (Art. 68, 2) |
| Evento com proveito economico | **ALTO** | REsp 1.371.835/SP — cobranca devida |
| YouTube embed | **MODERADO** | Responsabilidade primaria do YouTube; Marco Civil art. 19 POS-STF 987/533 |
| Distribuicao de conteudo (catalogo/downloads) | **ALTO** | Arts. 28-29 SEM excecao; cadeia upstream UNVERIFIED |
| ECAD (culto interno gratuito) | **BAIXO** | REsp 964.404/ES — cobranca indevida nas condicoes do caso |

### Risco Global: **ALTO-MODERADO**

A retirada do fundamento inexistente (inciso XI do art. 46, inexistente) reclassifica para cima os cenarios de uso em culto (agora dependentes de jurisprudencia casuistica) e eleva a distribuicao a risco ALTO ate que a cadeia upstream (acordos CPB/DSA/titulares) seja documentada.

---

**Aviso Legal**: Esta analise e first-pass AI baseada na legislacao brasileira vigente e em jurisprudencia publicada, com fontes verificadas em 11-12/12/2026. Para validacao definitiva sobre direitos autorais musicais e ECAD, consulte um advogado especialista em direito autoral inscrito na OAB.

---
status: frozen
version: 2.1.0
date: 2026-12-13
emitted: 2026-12-12
card: t_92ffeefb
pg: PG-054
milestone: M2
approver: Rafael (via card t_c487c097)
amendment: "1 - condicoes do freeze M2 (2026-12-13, secao 15)"
---

# SPEC — Sync v2: Estado do Operador, Réplica de Mídia, Diff Incremental (PG-054 · W01 · M2)

> **Status: FROZEN v2.1.0 — freeze humano consolidado M2 aplicado com ajustes (ADJUST AND FREEZE)** | 2026-12-13 | Emitida pelo perfil `architect` (Kanban t_92ffeefb) e congelada pelo gate t_c487c097 com a **Emenda 1 (§15 — 11 critérios explícitos C-01..C-11 + quota configurável + proibição de apagamento silencioso; D8 ajustada)**. **Builders despachados pelo gate (D9: 1 PR por peça).**
> **Emendas:** bump de versão + commit/push próprio (regra do programa — SPEC é contrato versionado). Requisito que invalide RF existente = SPEC nova com override, não edição silenciosa.
> **Fonte canônica deste documento:** este arquivo no vault. Esta SPEC **consolida e supera** as definições parciais de sync v2 espalhadas pelas issues do cluster (app#336 · apk#103 · web#183) e convive com a SPEC irmã `01-Public/01-Projects/piano-sync-v2-post-login-pull/SPEC.md` (v1.0.0, frozen 2026-11-09), que permanece válida para o escopo pull-pós-login que já implementou.

---

## 1. Contexto e problema

O PG-054 (M2/W01, P1, dep. PG-014 entregue) — "Sync v2: estado do operador, réplica de mídia, diff incremental" — foi aprovado pelo Rafael em 11/12/2026 nas decisões do PG-010 e registrado no 05-BACKLOG.csv (54 PGs) e no Project V2 #10 "PIANO Global Excellence" (aplicação M1 §7, 12/12). Agrega o cluster de **11 issues replicadas em 3 frentes**: app#356/#349/#336/#326 · apk#110/#107/#103 · web#191/#188/#187/#183 — mapeadas como PG-054p na reconciliação (M1-PROJECTS-RECONCILIATION §2.1 l.54/62/71). O gate do backlog para liberar os builders é duplo: **SPEC v2 congelada + contratos por namespace + paridade tri-frente offline**.

O problema tem três faces (audit completo no §2):

1. **O estado do operador já funciona, mas sem contrato congelado.** A engine — outbox local persistente → batch `POST /v1/custom/sync` → LWW server-side → pull no login/boot/foco — está **deployada nas 4 camadas** (API, app, web, apk) e cobre liturgia, agendados e preferências. Mas: (a) a SPEC citada como "fonte da verdade" pelas issues (`00-Projects/PIANO/SYNC-V2-SPEC.md`, referida em app#336/apk#103/web#183) **não existe no vault ativo** — buscas por nome de arquivo e por conteúdo em `~/Personal-Vault-backup/` retornaram 0 resultados (12/12); o conhecimento virou código sem contrato auditável; (b) as frentes **divergem entre si** — liturgia por idioma no app vs. key legada `week` no web, whitelists de prefs diferentes por frente; (c) dois namespaces reservados na API (`stage`, `timer`) nunca ganharam consumidor nem contrato. O gate do backlog existe exatamente porque sem contrato congelado cada frente "replica" à sua maneira — e a divergência **já aconteceu**.

2. **A mídia do estado não é replicada.** O `value_json` da liturgia viaja com `filePath`/`filePaths` **absolutos da máquina de origem** (raiz relatada em app#356/apk#110/web#191). Em outro dispositivo o arquivo não existe — o app exibe aviso de arquivo faltante (app#355, mitigação de sintoma, não de causa). A conta sabe **qual** mídia o operador usa, mas não consegue **entregar** a mídia. A infraestrutura para resolver isso já existe isolada: upload de mídia custom com dedupe por hash (migração .slja fase 3, no app), parser .slja com áudio+imagens embutidos nas 3 frentes, fila de download persistida no apk.

3. **Diff incremental inexistente.** A API não tem **nenhum** endpoint de mudanças (busca `diff|updated_since|last_sync|/changes` em `piano-api/src`: 0 ocorrências, 12/12). Pull devolve o estado **integral** toda hora; catálogo oficial (bíblias/hinário) é re-baixado por inteiro — app#326 relata downloads de bíblia de ~15 min que um endpoint de diff eliminaria; a issue menciona ter visto um endpoint de mudanças no swagger — não está implementado.

Requisito permanente do produto, citado **verbatim** (Rafael): **"downloads e progresso jamais podem se perder com reload, segundo plano ou atualização do app"**. Toda a SPEC abaixo deriva dele: o sync v2 é, antes de tudo, um sistema de **não-perda**.

## 2. Baseline audit (12/12/2026) — o que já existe

**Método:** leitura **read-only** dos clones locais em `/media/rafaelejosi/Dados/repos/`: `piano-app` (Electron; checkout @ `fix/community-floating-player`; remote duplo app-origin + web-origin; branches relevantes `feat/sync-scheduled-prefs`, `staging`, `main`), `pianolouvorja/web` (PWA; checkout @ `feat/lang-selector-header`; módulo sync presente no working tree, mtime 12/12), `pianolouvorja-flutter` (apk; checkout @ `feat/i18n-selector-transliteration`; auditado por `lib/` — **nunca** pelo `src/` interno, stale), `piano-api` (main GitHub = `7a8d5a2f` = **v1.22.1**, 11/12, per [[M0-BASELINE]] §1.2). Versões de referência (M0 §1.2, 11/12): app **v2.0.0** (4f2cebb), web **v1.30.0** (fbd9c9f), api **v1.22.1** (7a8d5a2f), apk **v1.3.0** (832828243). As 11 issues do cluster foram lidas via web_extract (12/12; conteúdo de web#191/web#187 veio parcialmente comprimido no fetch — classificação dessas 2 apoiada nos espelhos apk#110/web#183 e no grep de código). Working trees podem estar à frente do último commit. Nenhum teste foi executado; nada além de leitura.

### 2.1 API (repo api — Hono + Zod + SQLite, MIT)

| # | Item existente | Estado | Evidência (fonte, data) |
|---|---|---|---|
| B1 | `POST /v1/custom/sync` aceita `operator_state: z.array(OperatorStateSchema).max(500).optional()` ao lado de `collections` (P3) | **VERIFIED** | `src/v1/custom/sync.service.ts` l.87–90 (lido 12/12) |
| B2 | `OPERATOR_NAMESPACES = [liturgy, scheduled, stage, timer, prefs]` — enum **fechado**; comentário de contrato: "payload é JSON opaco pro servidor (o servidor só aplica LWW, nunca interpreta)" | **VERIFIED** | l.67–76 |
| B3 | `OperatorStateSchema`: `client_uuid` 8–64, `key` 1–200, `value_json` ≤ 1.000.000 chars, `updated_at` int ms, `deleted_at` tombstone opcional | **VERIFIED** | l.78–85 |
| B4 | LWW server-side: `applyOperatorState` faz INSERT/UPDATE por `client_uuid` + `updated_at`; `loadServerOperatorState` devolve **todo** o estado do usuário na mesma resposta (pull acoplado ao push); nota de contrato: registros legados recebem uuid no primeiro push do cliente que os editar — servidor NÃO backfila | **VERIFIED** | l.142–144, 468–509 (grep + leitura 12/12) |
| B5 | Auth Bearer `custom_sessions` (token_hash) — sem token ⇒ 401 "Não autenticado" | **VERIFIED** | `requireSyncAuth` l.121–137 |
| B6 | Deleção de conta apaga `operator_state` (LGPD, api#71) | **VERIFIED** | `account-deletion.service.ts:104` |
| B7 | Namespaces `stage`/`timer`: **reservadas** no enum, **sem consumidor** em nenhuma frente e sem contrato documentado | **VERIFIED** (ausência) | enum l.70–76; nenhum enqueue `stage`/`timer` nos 3 clientes (busca 12/12) |
| B8 | Endpoint de diff/mudanças: **inexistente** | **VERIFIED** (ausência) | busca `diff\|updated_since\|last_sync\|/changes` em `src/`: 0 matches (12/12) |
| B9 | Testes de integração: LWW, isolamento por usuário, resposta legada sem `operator_state`, payload "Hino 101" | **VERIFIED** | `test/integration/sync-operator-state.test.ts` (suite app#336) |
| B10 | Migration `027_operator_state.sql` (estado por id_user) | **VERIFIED** | grep 12/12; SPEC docs-multitenant l.155 |

### 2.2 app (repo app — Electron, v2.0.0)

| # | Item existente | Estado | Evidência (fonte, data) |
|---|---|---|---|
| B11 | Outbox completo: `OUTBOX_KEY 'pianolouvorja:sync:outbox'` (localStorage); `OutboxEntry {client_uuid, namespace, key, value_json, updated_at, deleted_at}`; coalescing por `namespace::key`; `enqueueOperatorState` **nunca toca rede** e reusa client_uuid; `scheduleOutboxFlush(2_000)` debounce; flush POST `/sync` com Bearer da sessão real; remove **só** o que foi enviado; falha devolve tudo à fila | **VERIFIED** | `src/modules/sync/services/sync-outbox-service.ts` (288 l., lida completa 12/12) |
| B12 | `watchAuthSession()`: polling com `WATCH_POLL_MS`/`WATCH_MIN_INTERVAL_MS`; troca de uid ⇒ pull; renovação de token na **mesma** conta não dispara; devolve disposer | **VERIFIED** | idem |
| B13 | Pull/apply LWW: servidor mais novo ⇒ aplica via `setUserPreference`; mais velho ⇒ local vence; sem meta local (dispositivo novo) ⇒ aplica direto; namespace inválida ⇒ ignora; **pull aplicado nunca grava de volta no outbox** (anti-loop) | **VERIFIED** | `operator-state-apply.ts` (210 l., lida 12/12) |
| B14 | Whitelist `SYNCABLE_PREF_KEYS` (16): theme, blur, accent, accentCustom, interaction, autoBrightness, bibleSelectedVersion, projectionSettings, homeLocation, uiZoom, clockConfig, timerConfig, countdownConfig, sabbathSchoolConfig, randomConfig, language — "FORA desta lista NUNCA viaja"; `DEVICE_PROJECTION_KEYS` (8: targetDisplayIds, declinedDisplayIds, monitorArrangement, openReturnScreen, returnDisplayId, openFullscreenOnPrimary, disablePrimaryWhenExtended, autoMinimizePlayer) nunca viajam; `projectionSettings` aplicado com merge preservando campos de device | **VERIFIED** | `operator-state-apply.ts` (12/12) |
| B15 | Liturgia **por idioma**: `enqueueOperatorState('liturgy', getCurrentApiPrefix(), …)` — key ∈ 15 prefixos (pt, en, es, fr, ru, uk, it, nl, pl, tr, ja, ko, zh, ar, hi); dayNotes junto | **VERIFIED** | `useLiturgyStore.ts:572`; `api-prefix.ts` (lido 12/12) |
| B16 | Agendados: `'scheduled'::'items'` com relógio meta local (`useScheduledStore.ts:185`); prefs: `'prefs'::'values'` via hook de preferências (`sync-outbox-service.ts:213`) | **VERIFIED** | busca + leitura 12/12 |
| B17 | **Migração .slja fase 3** (app#336): local → conta pós-login; regra de produto (Rafael) em comentário: "local pode ter N cópias; pro banco sobe UM arquivo (client_uuid determinístico do hash → dedupe na API) e SÓ após aprovação do usuário"; gate de upload via `confirmUpload` | **VERIFIED** | `local-slja-migration.ts` l.15–60 (lido 12/12) |
| B18 | Mídia de catálogo: `resolveRemoteFileUrl` (URLs absolutas API/R2) + cache `local://media/…` no Electron; backup local do catálogo custom com detecção de quota (falha explícita, não silenciosa) | **VERIFIED** | `media-paths.ts`, `media-custom-backup.ts` (12/12) |
| B19 | Mídia de liturgia: `filePath` (absoluto local) + `filePaths[]` com flag `isRelativePath` viajam no `value_json` — **não portátil** entre máquinas (raiz de app#356) | **VERIFIED** (gap) | `types/liturgy.ts` l.150+ (12/12) |
| B20 | Testes de sync: 6 arquivos (sync-outbox, watch-auth-session, operator-state-apply, prefs-apply, scheduled-apply, liturgy-outbox-locale) | **VERIFIED** | `src/modules/sync/services/__tests__/` + `liturgy/__tests__/` (listagem 12/12) |

### 2.3 web (repo web — PWA Vue, v1.30.0)

| # | Item existente | Estado | Evidência (fonte, data) |
|---|---|---|---|
| B21 | Módulo sync **réplica do app** (header: "sync v2 (web#188): outbox do estado do operador — réplica do app (PR app#350 / app#336 + app#349)"): mesmo `OUTBOX_KEY`, mesmas 4 regras offline-first em comentário de contrato, sha256Hex/sha256ToUuid | **VERIFIED** (branch de trabalho; issue aberta) | `web/src/modules/sync/services/sync-outbox-service.ts` l.1–80 (lido 12/12) |
| B22 | `useScheduledStore.ts:87` → `'scheduled','items'` ✓; `useLiturgyStore.ts:353` → `'liturgy', 'week'` — **key legada divergente do app** (idioma) | **VERIFIED** (divergência) | busca 12/12 |
| B23 | Web **sem** `local-slja-migration` (gap web#187); import .slja cria música custom sem dedupe por hash | **VERIFIED** (gap) | listagem do módulo sync web (12/12) |
| B24 | Web é online-first para catálogo (service worker cacheia assets estáticos; catálogo em sessionStorage) — storage de mídia offline é decisão aberta | **VERIFIED** | skill `louvorja-multi-device-architecture` v1.1.0 |

### 2.4 apk (repo apk — Flutter, v1.3.0)

| # | Item existente | Estado | Evidência (fonte, data) |
|---|---|---|---|
| B25 | `operator_state_client.dart` (514 l., apk#107 — "Réplica Flutter do app#350"): outbox em SharedPreferences (`louvorja.sync.outbox.v1`); `CustomFetch` injetável; token via `CustomSessionStore`/FlutterSecureStorage (cliente nunca persiste token); `enqueueLiturgy(state, locale)` → `'liturgy'` + `languageOf(locale)`; `enqueueScheduled`; `enqueuePrefs` com **merge acumulado** do lote `prefs::values`; whitelist `SyncablePrefKeys` {themeMode, accent, interaction, glassIntensity, homeLocation} com adaptação wire↔local; flush envia **mesmo com fila vazia** (pull de dispositivo novo); remove só a revisão enviada (coalescing durante o voo) | **VERIFIED** | `lib/core/services/sync/operator_state_client.dart` l.1–514 (lida completa 12/12) |
| B26 | Pull LWW: aceita `liturgy::pt\|en\|es\|week` (bridge `week`→`pt`), `scheduled::items`, `prefs::values`; whitelist aplicada **também no pull** ("fora nunca viaja — nem do servidor mais novo"); `_metaOf` inclui pendências do outbox no relógio LWW (edição feita durante o voo não é sobrescrita por resposta antiga); namespace desconhecida ⇒ ignorada sem quebrar (forward-compatible); tombstone ⇒ pulado | **VERIFIED** | l.351–514 (12/12) |
| B27 | Offline-first real: SQLite + `download_queue` persistida + `bible_download_service` + `offline_*`; parser `.slja` completo (ZIP: `slides.lja` INI Latin-1 + `audio/` + `imagens/` com dedup — port do `slja.ts` web) | **VERIFIED** | `lib/core/services/` (listagem 12/12); `slja.dart` l.1–50 |

### 2.5 Classificação das 11 issues do cluster

| Issue(s) | Tema | Classificação (12/12) | Fundamento |
|---|---|---|---|
| [app#336](https://github.com/Piano-Louvor-JA/app/issues/336) · [apk#103](https://github.com/Piano-Louvor-JA/apk/issues/103) · [web#183](https://github.com/Piano-Louvor-JA/web/issues/183) | SPEC: estado do operador na conta (liturgia, agendados, palco, presets, prefs) | **PARCIAL** — engine completa nas 4 camadas (B1–B27); SPEC original citada como fonte da verdade não localizada no vault ativo; contratos divergem entre frentes (B22); `stage`/`timer` sem contrato (B7). **Esta SPEC assume o papel de fonte consolidada.** | §2.1–2.4 |
| [app#349](https://github.com/Piano-Louvor-JA/app/issues/349) · [apk#107](https://github.com/Piano-Louvor-JA/apk/issues/107) · [web#188](https://github.com/Piano-Louvor-JA/web/issues/188) | Portar agendados + prefs (namespaces scheduled/prefs) | **COBERTA EM CÓDIGO** nas 3 frentes — issues abertas = fecho de paridade/release pendente | B16, B21–B22, B25 |
| [app#356](https://github.com/Piano-Louvor-JA/app/issues/356) · [apk#110](https://github.com/Piano-Louvor-JA/apk/issues/110) · [web#191](https://github.com/Piano-Louvor-JA/web/issues/191) | Portabilidade/réplica de mídia | **GAP** — filePaths absolutos viajam no estado; mídia não é entregue à outra frente; app#355 mitiga sintoma | B19 |
| [app#326](https://github.com/Piano-Louvor-JA/app/issues/326) | Diff incremental (endpoint de mudanças) | **GAP** — sem endpoint na API; pull integral; re-download de catálogo | B8 |
| [web#187](https://github.com/Piano-Louvor-JA/web/issues/187) | Dedup .slja + gate de upload + migração pós-login | **GAP no web** — app já tem (fase 3, B17); web sem equivalente | B17, B23 |

**Síntese do baseline:** 2 dos 4 temas do PG-054 **já existem em código** (estado do operador core + agendados/prefs); 2 são **gap** (réplica de mídia, diff incremental); 1 **gap de paridade** (dedup .slja no web) + 1 **gap de contrato** (divergência de key/whitelist entre frentes). A SPEC v2 = **consolidar contratos + fechar gaps + travar paridade** — não reescrever a engine (ela está boa e é testada).

## 3. Fontes e autoridade

| Fonte | O que fundamenta | Data |
|---|---|---|
| As 11 issues do cluster (URLs no §2.5) | Requisitos originais por frente; regras citadas verbatim (login unificado, POST /sync, engine P3 intocada, namespaces operator_* nunca em custom_collections, 1 PR por peça) | lidas 12/12 (web_extract) |
| [[M1-PROJECTS-RECONCILIATION]] §2.1/§5/§7 | Mapeamento do cluster → PG-054p; aprovação; registro no Project #10 e 05-BACKLOG.csv | 11–12/12/2026 |
| [[M0-BASELINE]] §1.2 | Versões/tags/repos de referência (app v2.0.0, web v1.30.0, api v1.22.1, apk v1.3.0); contagem de issues | 11/12/2026 |
| [[MOC]] §"M2 — Plano de decomposição" | PG-054 na fila do architect atrás das 4 SPECs prioritárias (entregues 12/12); gate de freeze t_c487c097 | 12/12/2026 |
| `01-Public/01-Projects/piano-sync-v2-post-login-pull/SPEC.md` v1.0.0 (FROZEN) | SPEC irmã: RF-01..RF-05 pull pós-login; decisão de reutilizar `flushOutbox()` como push+pull; STG-only | 09/11/2026 |
| `01-Public/01-Projects/piano-community-edits/` SPEC+PLAN | PR #574 (edits via namespace custom do sync v2) como gatilho do pull pós-login | 11/2026 |
| Código dos 4 repos (clones locais) | Todo o §2 (B1–B27) | lido 12/12/2026 |
| `AGENTS.md` do repo api | Zod = contrato; breaking change cross-repo; OpenAPI regenerado; migrations idempotentes | lido (programa M1) |
| Skill `louvorja-multi-device-architecture` v1.1.0 | Papel de cada frente (SOURCE/CONTROLE/SINK); WS/palco congelados; web online-first | 12/12/2026 |

**Regra de precedência:** contrato/lei > esta SPEC > implementação. Issues GitHub são "o rastro na frente" — a fonte da verdade é o vault. O backlog é proposta, não autorização (Master Directive).

## 4. Princípios invioláveis

1. **OFFLINE-FIRST REAL — requisito permanente do Rafael, citado verbatim:** **"downloads e progresso jamais podem se perder com reload, segundo plano ou atualização do app"**. Nenhuma RF pode violar; testes de não-regressão de persistência são gate obrigatório do builder (§8.1). Migração do estado atual = sem perda (RF-014).
2. **Enqueue NUNCA toca rede** — toda mutação de estado sincronizável grava primeiro no outbox persistente; rede é problema exclusivo do flush.
3. **Coalescing por `namespace::key`** — última escrita vence na fila; a fila nunca cresce sem limite por key.
4. **Flush sem sessão real NÃO envia — fica na fila.**
5. **Falha de rede devolve os itens à fila — nada se perde**; envio bem-sucedido remove só o que o servidor confirmou.
6. **Pull aplicado NUNCA grava de volta no outbox** (anti-loop — regra já implementada nas 3 frentes, congelada aqui).
7. **Namespaces `operator_*` são entidades próprias — NUNCA dentro de `custom_collections`** (apk#103/web#183, verbatim: "Namespaces novos operator_* na API — NUNCA dentro de custom_collections").
8. **Engine P3 intocada** — coletâneas/músicas custom já sincronizam pelo mesmo endpoint (apk#103: "coletâneas/músicas custom JÁ sincronizam (P3) — não tocar"); nenhum RFC aqui muda o contrato `collections`.
9. **Protocolos WS congelados preservados** (Master Directive): palco/receiver/relay (WebSocket, mDNS, DLNA, Cast) não mudam por causa do sync v2. Sync é HTTP batch; push em tempo real é lane própria (PG-032, M4/W01).
10. **Ambiente de validação:** desenvolvimento, testes, E2E, builds manuais e homologação usam **exclusivamente** `https://api-stg.pianolouvorja.com.br`; dados de produção são **proibidos** em todos os cenários de validação; fixtures usam contas/dados sintéticos exclusivos de STG; produção só é elegível no workflow oficial de release/tag — fora desta tarefa.
11. **Contratos aditivos e versionados** — mudança de forma de payload existente = bump de versão de envelope + emenda de SPEC, nunca edição silenciosa (regra do programa).
12. **Evidence first** — toda afirmação do builder cita fonte+data; "verde" só com gate rodado.

## 5. Modelo — contratos por namespace (a peça central do gate)

### 5.1 Estado do operador (conceito)

- **Estado do operador** = o que o operador logado vê e usa **em qualquer dispositivo**: liturgia da semana (por idioma), agendados, preferências (whitelist), e a partir do v2: presets de palco e timers de conta.
- É **por conta (id_user)**, não por dispositivo. Keys de dispositivo (`DEVICE_PROJECTION_KEYS` — arranjo de monitores, displays recusados, etc.) **nunca viajam** (lição já codificada no app, B14; generalizada para as 3 frentes).
- **Multi-device simultâneo:** sem locks; conflito resolvido por LWW por `(namespace, key)` — o mesmo parâmetro do coalescing local. **Handoff** entre dispositivos = pull nos gatilhos login/boot/foco (padrão `watchAuthSession`, B12, congelado como contrato em RF-006). Troca de conta no mesmo dispositivo = pull imediato + estado da conta anterior permanece intocado no servidor.
- Payload continua **opaco para o servidor** (B2) — o contrato vive nesta SPEC e nos clientes; a API valida só o envelope (enum de namespace, limites, timestamps). O servidor nunca interpreta `value_json`.

### 5.2 Registry de namespaces (contrato v2 — o "contratos por namespace" do gate)

| Namespace | key | `value_json` (wire) | Situação v2 |
|---|---|---|---|
| `liturgy` | **código de idioma** — o mesmo set de 15 do `api-prefix` (pt, en, es, fr, ru, uk, it, nl, pl, tr, ja, ko, zh, ar, hi) | `{"v":1,"data":{"weekdays":{seg..dom:[item]},"dayNotes":{…}}}` — shape atual (B15), com items referenciando mídia por `media_refs[]` (RF-007) em vez de path absoluto | **UNIFICAR**: app já usa idioma; **web migra de `'week'`** (D1); `'week'` vira alias legado só-leitura |
| `scheduled` | `items` | `{"v":1,"data":{"categories":[…],"items":[…]}}` — datas ISO `yyyy-MM-dd` **sem fuso** (contrato atual tri-frente, B25) | Congelar shape atual |
| `prefs` | `values` | `{"v":1,"data":{<wire_key>:<valor>}}` — só whitelist canônica §5.3 | Unificar whitelist + adaptadores por frente (D5) |
| `stage` | `presets` | `{"v":1,"data":{"presets":[{id,name,settings…}],"activePreset":id\|null}}` — **só nível conta**; keys de display/dispositivo permanecem locais (RF-005) | **NOVO contrato** (reservado desde B2, sem consumidor) — implementação em card próprio |
| `timer` | `state` | `{"v":1,"data":{"timers":[…]}}` (timers/cronômetros de conta) | **NOVO contrato** (reservado) — consumidor futuro; se o freeze preferir, fica reservado sem consumidor em v2 (D3) |

Limites do envelope (já vigentes na API, B3): `client_uuid` 8–64; `key` 1–200; `value_json` ≤ 1.000.000 chars; lote ≤ 500 itens por request.

### 5.3 Whitelist canônica de prefs (wire keys)

**16 wire keys do app** (B14): `theme, blur, accent, accentCustom, interaction, autoBrightness, bibleSelectedVersion, projectionSettings, homeLocation, uiZoom, clockConfig, timerConfig, countdownConfig, sabbathSchoolConfig, randomConfig, language`.

**Adaptadores por frente** (tradução local↔wire, padrão já provado no apk, B25):

| Frente | Chave local | Wire key | Observação |
|---|---|---|---|
| apk | `themeMode` | `theme` | tema "seguir o sistema" é específico do APK — não viaja |
| apk | `glassIntensity` (int 0–100) | `blur` | coerção de tipo documentada |
| apk | `interaction` `dynamic_`↔`dynamic` | `interaction` | sufixo local |
| apk | `HomeLocationPreferences.storageKey` | `homeLocation` | JSON equivalente |
| app | (identidade) | — | fonte da whitelist |
| web | (identidade) | — | herda do app (B21) |

Regra: **fora da whitelist nunca viaja — em push E em pull** (generaliza a regra do apk B26: "nem do servidor mais novo"). Chaves de dispositivo e chaves não-listadas de qualquer frente ficam locais para sempre.

### 5.4 Mídia: referência content-addressed (`media_ref`)

- Qualquer mídia embutida em estado sincronizável viaja como **referência**, nunca como path de máquina:
  `media_ref = {kind: "video"|"audio"|"image", sha256: "^[a-f0-9]{64}$", name: string 1..200, mime?: string, bytes?: int}`.
- **Blobs NUNCA entram em `value_json`** (limite 1 MB, R1) — o blob vive no storage de mídia da conta pelo pipeline de upload **já existente e verificado** (`uploadCustomFile`; dedupe server-side por hash — o mesmo mecanismo da migração .slja fase 3, B17: "client_uuid determinístico do hash → dedupe na API"). Mídia é blob anexo à conta; o estado aponta por hash. **Não** é namespace `operator_*` e **não** entra em `custom_collections` como estado (§4.7). (D4 confirma no freeze.)
- **Resolução no dispositivo:** `media_ref` sem arquivo local → fila de download **persistida** → download → **verificação sha256 obrigatória** → cache content-addressed (`media/<sha256>`) → bind ao item. Falha de download **não corrompe o item**: a mídia fica "pendente" e o item permanece utilizável (letra/texto); re-tentativa sem perda (RF-008). Item sem mídia baixada ≠ item perdido.
- **Portabilidade manual:** `.slja` permanece o formato de intercâmbio (áudio+imagens embutidos, dedup por hash — B27); o web ganha a migração pós-login com dedupe e gate de aprovação — paridade do B17 (web#187, RF-013).
- **Escrita legada com `filePath` absoluto** (estado existente): leitura tolerante — mídia marcada pendente, item preservado (RF-007). Nunca descartar item por causa de mídia.

### 5.5 Diff incremental (cursor)

- **`POST /v1/custom/sync` ganha parâmetro opcional `since`** (cursor opaco devolvido pela resposta anterior). Presente ⇒ a resposta `operator_state` traz **só os itens alterados após o cursor** + `cursor` novo para a próxima chamada. Ausente ⇒ comportamento atual (estado integral) — **cliente legado byte-compatível**.
- **Cursor é server-side:** coluna `seq` **aditiva** monotônica por usuário gravada no apply (B4) — **nunca** relógio de cliente (skew entre dispositivos quebraria o diff; D6). LWW continua mandando: sobreposição de janela é inofensiva porque a aplicação é idempotente.
- **Catálogo oficial** (bíblias/hinário por idioma — a dor real do app#326): manifest de mudanças por idioma/recurso (`updated_at` + hash por recurso) que permite ao cliente baixar **só o delta** — "nunca full-refetch quando diff basta". Detalhe de shape sai no card builder a partir da RF-011; qualquer superfície de API além desta = SPEC própria (§11.3).
- Diff é **otimização de rede**, nunca fonte de verdade: perda de cursor ⇒ full pull (comportamento atual) e o sistema continua correto.

## 6. Requisitos funcionais (RF-001..RF-016)

> Formato WHEN/SHALL no espírito do AGENTS.md; cada RF nasce com teste citado (§8). Builder implementa TDD RED→GREEN.

- **RF-001 (registry congelado)** — WHEN esta SPEC congelar THE SYSTEM SHALL tratar §5.2 como contrato canônico dos namespaces `operator_*`; namespace nova ou mudança de shape = emenda de SPEC com bump de versão, nunca edição silenciosa do enum/shape.
- **RF-002 (liturgia unificada por idioma)** — WHEN qualquer frente escrever liturgia THE SYSTEM SHALL usar key = código de idioma (set `api-prefix`); `'week'` é alias legado aceito **só no pull** (mapeado ao idioma default da frente — bridge já provada no apk, B26) e **nunca mais escrito**. O web migra suas escritas (D1).
- **RF-003 (envelope versionado)** — WHEN um cliente v2 escrever `value_json` THE SYSTEM SHALL usar envelope `{"v": <int ≥1>, "data": <objeto>}`; leitura tolera payload **bare** (v1 legado, sem envelope) — não há migração de dados: o rollover é natural por LWW. Namespaces novas (`stage`/`timer`) nascem envelopeadas.
- **RF-004 (whitelist canônica)** — WHEN sincronizar prefs THE SYSTEM SHALL trafegar **só** wire keys da whitelist §5.3, traduzidas pelos adaptadores de cada frente; chave fora da lista nunca viaja — **em push e em pull**.
- **RF-005 (stage/timer — presets de conta)** — WHEN implementar presets de palco/timers de conta THE SYSTEM SHALL usar os contratos §5.2 (`stage::presets`, `timer::state`), **excluindo toda key de dispositivo** (DEVICE_PROJECTION_KEYS permanecem locais para sempre). Implementação é card builder próprio; o contrato é desta SPEC.
- **RF-006 (handoff multi-device)** — WHEN a sessão mudar (login, troca de conta, boot, foco de janela) THE SYSTEM SHALL disparar pull (padrão watchAuthSession B12: troca de uid ⇒ pull; renovação na mesma conta ⇒ não); pull aplicado **nunca** re-enfileira (§4.6).
- **RF-007 (mídia por referência)** — WHEN um item sincronizável referenciar mídia THE SYSTEM SHALL serializar `media_ref` (§5.4); path absoluto de máquina **nunca mais entra** em `value_json` (escrita v2); leitura de estado legado com path absoluto ⇒ mídia pendente, item preservado.
- **RF-008 (downloads verificáveis)** — WHEN baixar mídia THE SYSTEM SHALL verificar sha256 antes de considerar o download concluído; falha/integridade ⇒ re-download; **nenhum estado "meio-baixado" visível**; fila de download persistida sobrevive a reload/kill/atualização (requisito verbatim §4.1).
- **RF-009 (dedupe de mídia)** — WHEN subir mídia THE SYSTEM SHALL deduplicar por sha256 (um blob por hash por conta — padrão já provado na migração .slja fase 3, B17); N uploads idênticos = 1 blob; gate de aprovação do usuário antes de subir (regra de produto do Rafael, B17).
- **RF-010 (diff do estado do operador)** — WHEN um cliente enviar `since` THE SYSTEM SHALL responder só os itens com `seq` > cursor + o cursor novo; sem `since` ⇒ resposta integral (mesma rota, cliente legado intacto). Cursor é server-side (D6).
- **RF-011 (diff do catálogo oficial)** — WHEN o catálogo oficial mudar THE SYSTEM SHALL expor manifest de mudanças por idioma/recurso que permita ao cliente baixar apenas o delta; cliente nunca re-baixa integral quando diff basta (app#326).
- **RF-012 (paridade tri-frente offline)** — WHEN os 3 clientes consumirem os mesmos fixtures de contrato (§8.3) THE SYSTEM SHALL produzir bytes de wire idênticos (mesmas namespaces/keys/envelope/whitelist/mídia refs) — paridade é **gate de CI**, não meta.
- **RF-013 (migração .slja no web)** — WHEN um usuário logar no web com imports .slja locais THE SYSTEM SHALL oferecer migração pós-login com dedupe por hash e gate de aprovação — paridade do B17 (web#187).
- **RF-014 (migração sem perda)** — WHEN um cliente atualizar para v2 THE SYSTEM SHALL preservar integralmente: fila do outbox pendente (reenviada como v2, **sem re-stamp de relógio** — ordem LWW preservada), relógios meta LWW locais, estado local; **zero itens perdidos** — teste de não-regressão obrigatório (O7).
- **RF-015 (tombstones)** — WHEN estado for apagado THE SYSTEM SHALL propagar `deleted_at` (tombstone) a todas as frentes; tombstone nunca "revive" item local mais velho (LWW); aplicação de tombstone não re-enfileira (§4.6).
- **RF-016 (compatibilidade retroativa)** — WHEN a v2 entrar THE SYSTEM SHALL manter: `POST /v1/custom/sync` respondendo clientes v1 (sem `since`, payload bare — legado), engine `collections` P3 intocada, protocolos WS palco/receiver/relay congelados (nenhum byte de protocolo muda).

## 7. Contratos wire — detalhes por namespace

| Contrato | Campo/Regra | Valor |
|---|---|---|
| Envelope (v2) | `value_json` | `{"v": int≥1, "data": object}` — escrita v2; leitura tolera bare (v1) |
| Item de lote | `client_uuid` | 8–64 chars; **estável** por `(namespace,key)` por dispositivo (coalescing reusa); uuid determinístico de sha256 para mídia dedupada |
| Item de lote | limites | `key` 1–200; `value_json` ≤ 1.000.000 chars; lote ≤ 500 itens (B3/B1) |
| `liturgy` | `data` | `{weekdays: {seg..dom: [item]}, dayNotes}` — item com `media_refs[]` (RF-007); `weekdays` deve ser objeto (validador de forma atual do apply, B13) |
| `scheduled` | `data` | `{categories: [categoria], items: [item]}` — ambos arrays (validador atual, B25); datas `yyyy-MM-dd` sem fuso |
| `prefs` | `data` | map wire_key→valor; whitelist §5.3; tipos por chave documentados no adapter |
| `stage` | `data` | `{presets: [{id, name, settings}], activePreset: id\|null}` — sem keys de dispositivo |
| `timer` | `data` | `{timers: [timer]}` |
| `media_ref` | shape | `{kind, sha256, name, mime?, bytes?}` — §5.4; blob fora do value_json |
| Diff | `since` | string opaca (cursor); resposta inclui `cursor` novo; sem `since` = resposta integral |
| Erros canônicos | — | 401 "Não autenticado" (B5); 400 validação Zod genérica; envelope de erro `{"error": …}` padrão do repo |

## 8. Bateria de testes (obrigatória no builder — sem bateria verde, PR não passa no review)

### 8.1 Offline-first não-regressão (o gate do requisito verbatim do Rafael)

| # | Cenário | Esperado |
|---|---|---|
| O1 | `enqueueOperatorState` com rede offline (fetch mockado falhando) | item na fila; **zero** chamada de rede no enqueue |
| O2 | flush com falha de rede no meio | itens voltam **integralmente** à fila (contagem antes == depois; ordem preservada) |
| O3 | reload/kill durante flush | fila persistida exatamente igual ao pré-reload (releitura do storage) |
| O4 | pull aplicado | outbox **não** ganha item novo (anti-loop — byte-check da fila) |
| O5 | 100 mutações na mesma key | **1** item na fila, com o valor final (coalescing) |
| O6 | flush sem sessão real | **nada** sai (nenhuma tentativa de rede; fila intacta) |
| O7 | atualização de versão do cliente (storage legado + binário novo) | fila e estado preservados, reenvio como v2 sem re-stamp (RF-014) |
| O8 | download de mídia interrompido no meio | re-download do zero com verificação sha256; item utilizável durante todo o processo |

### 8.2 LWW / adversarial (API — padrão suite app#336, B9)

| # | Probe | Esperado |
|---|---|---|
| A1 | item A (updated_at 100) chega depois de B (200) | B permanece (LWW) |
| A2 | mesmo updated_at | desempate determinístico documentado (ordem lexicográfica de client_uuid — padronizar em contrato) |
| A3 | tombstone novo vs valor velho | tombstone vence; item some nas frentes |
| A4 | value_json > 1MB / lote > 500 / namespace fora do enum | 400 (validação Zod) |
| A5 | isolamento por usuário | usuário B nunca vê estado de A (já testado — manter) |
| A6 | `since` antigo (cursor repetido) | resposta inclui itens repetidos — aplicação **idempotente**; `since` futuro ⇒ resposta vazia + cursor |
| A7 | cliente v1 (sem envelope, sem `since`) | resposta legada byte-compatível (nenhum campo novo obrigatório) |
| A8 | `stage`/`timer` com key de dispositivo no payload | contrato **rejeita no cliente** (validador de whitelist de namespace — não é problema do servidor, payload é opaco) |

### 8.3 Paridade tri-frente (golden files)

- Fixtures JSON versionadas (D10) cobrindo: liturgia pt (com `media_refs`) + scheduled + prefs + tombstone + envelope v1 bare + envelope v2.
- Cada frente roda os fixtures pelo seu pipeline (enqueue→serialize; response→apply) e o wire resultante é comparado contra golden file. **Divergência = falha de CI** nas 3 frentes (gate RF-012) — é o antídoto ao bug `'week'`×idioma (B22) e à divergência de whitelist.

## 9. Migração do estado atual sem perda (RF-014 em detalhe)

- **Servidor: zero re-write.** `operator_state` existente continua válido (bare v1); clientes v2 escrevem envelopeados; LWW faz o rollover naturalmente. Nenhuma migration de dados — só a coluna aditiva `seq` (D6) com backfill preguiçoso (seq atribuído no próximo apply; diff com `since` ausente = full pull para quem não tem cursor).
- **`'week'` legado (web):** leitura mapeada ao idioma default da frente (bridge apk já provada, B26 — formalizar); nenhuma deleção server-side; escrita v2 nunca usa `'week'`.
- **Outbox pendente no update do cliente:** reenviado como v2 preservando `client_uuid` e `updated_at` **sem re-stamp** (ordem LWW preservada — senão o dispositivo atualizado "venceria" conflitos que perdeu).
- **Relógios meta locais preservados** — sem re-pull em massa pós-update.
- **Rollback:** cliente v2 pode voltar a v1 (leitura tolerante ao envelope: v1 lê `data` se presente? **NÃO** — v1 legado lê payload bare; rollback = dados v2 com envelope são ignorados pelo v1 sem corromper nada; perda de sync nova até re-upgrade, sem perda de dado local). Documentado como trade-off aceito (D2).

## 10. Matriz de impacto

| Consumidor | Impacto no M2 | Detalhe |
|---|---|---|
| **api** | **ADITIVO** | `since` opcional + coluna `seq` + manifest de catálogo; enum de namespaces intocado (`stage`/`timer` já lá); `collections` P3 intocada; OpenAPI regenerado; migrations idempotentes (padrão repo) |
| **app (Electron)** | **MÉDIO** | liturgy por idioma já ok; envelope v2; `media_ref` + downloads verificáveis; consumo do `since`; fixtures de paridade |
| **web (PWA)** | **MÉDIO-ALTO** | migração key `'week'`→idioma; envelope; `media_ref` (storage offline = decisão D7); migração .slja (web#187); `since` |
| **apk (Flutter)** | **MÉDIO** | envelope; `media_ref` + download queue (infra persistida já existe, B27); bridge `week` já ok; `since` |
| **palco-receiver / WS** | **NENHUM** | protocolos congelados (§4.9) |
| **custom_collections (P3)** | **NENHUM** | engine intocada (§4.8) |
| **OpenAPI `/doc`** | regenerado | docs só fora de production (SEC-5, padrão M1) |
| **CI das 3 frentes** | novos testes | §8 completo; §8.1 é gate inegociável |

## 11. Fora de escopo (explícito)

1. **Implementação** — todo código/PR/deploy/staging fica para o builder pós-freeze (Gauntlet: SPEC → FREEZE humano → TDD). Fatiamento **1 PR por peça** (regra do cluster).
2. **Novos microsserviços** — nenhum (Master Directive: sem ADR).
3. **Mudança de API além do contrato desta SPEC** (`since`/`seq`/manifest/mídia-por-referência) — exige SPEC própria.
4. **Engine `collections` P3** (coletâneas/músicas custom) — intocada.
5. **WS palco/relay/receiver** — congelados.
6. **Produção** — STG exclusivo em toda validação; produção só no workflow oficial de release/tag.
7. **Real-time push por WebSocket para sync** — lane PG-032 (M4/W01).
8. **Compartilhamento de estado entre contas / colaboração** — lane comunidade-louvorja.
9. **Multi-conta simultânea no mesmo dispositivo** — fora (handoff por troca de conta já coberto, RF-006).
10. **Migração de dados server-side** — não existe (§9: rollover natural por LWW).

## 12. Riscos

| ID | Risco | Mitigação |
|---|---|---|
| R1 | `value_json` ≤ 1MB × alguém embute blob de mídia em base64 no estado | RF-007 proíbe blob em value_json (só `media_ref`); teste A4 + contract test de forma |
| R2 | Divergência de contrato volta a acontecer (o bug `'week'`×idioma, B22) | §8.3 golden files tri-frente como **gate de CI** em toda PR que toca sync |
| R3 | Clock skew entre dispositivos quebra LWW/diff | LWW é client-clock (documentado, desempate A2); diff usa `seq` **server-side** (D6); teste A6 |
| R4 | localStorage quota no web (fila grande + mídia) | padrão atual (quota ⇒ estado em memória da sessão, B21) documentado; web mídia offline = D7 |
| R5 | Migração de envelope perde fila/estado no update | RF-014 + teste O7 (update simulado) — gate |
| R6 | Colisão de hotspot (`sync.service.ts`, `useLiturgyStore`, `useScheduledStore`) com outros builders M2 paralelos | 1 PR por peça; worktree próprio por card; coordenação via kanban; hotspot flag no card builder |
| R7 | Storage de mídia por conta (quota/custo) — uploads sem limite | D4/D8: dedupe por hash + limite por conta proposto (500 MB); número exato = decisão freeze |
| R8 | Enum fechado de namespaces vira gargalo de evolução | RF-001: emenda de SPEC com bump — processo definido, nunca silêncio |
| R9 | Resposta parcial (diff) confunde cliente legado | `since` é opcional; resposta muda **só** quando `since` presente (A7); legado nunca envia `since` |
| R10 | Pull integral já existente é resposta grande (500 itens × 1MB) | diff (RF-010) reduz; paginação por namespace fica como extensão futura se medição apontar necessidade (evidence first) |

## 13. Decisões pedidas ao freeze (card t_c487c097)

| ID | Decisão | Proposta do architect (recomendada) |
|---|---|---|
| D1 | **Key de liturgia**: idioma (padrão app) vs `'week'` legado | **Idioma**, com `'week'` como alias legado **só-leitura** (bridge já provada no apk, B26); web migra suas escritas. Alternativa (manter `'week'`) rejeitada: quebra o multi-idioma já suportado (15 prefixos, B15) |
| D2 | **Envelope de versão** | `{"v","data"}` nas escritas novas; leitura tolerante a bare v1; **sem migração de dados** (rollover LWW); trade-off de rollback documentado (§9) |
| D3 | **`stage`/`timer` em v2** | Contrato **definido agora** (§5.2), implementação adiada a card próprio. Alternativa: só `stage`; `timer` fica reservado sem contrato |
| D4 | **Storage de mídia** | **Reusar o pipeline de upload custom existente + dedupe por hash; sem endpoint novo de blobs** (menos superfície de ataque e de manutenção); blobs anexos à conta, fora de custom_collections e fora de operator_* |
| D5 | **Whitelist canônica de prefs** | 16 wire keys do app (B14) + adaptadores apk/web documentados (§5.3); fora da lista nunca viaja em push nem pull |
| D6 | **Cursor de diff** | `seq` server-side monotônico por usuário (coluna aditiva); **nunca** relógio de cliente |
| D7 | **Mídia offline no web** | Cache API/IndexedDB com limite + fallback online (web é online-first, B24); mídia offline no web é **opcional**, gated por quota |
| D8 | **Quota de mídia por conta** | Proposta: 500 MB padrão (dedupe aplicado antes do limite); número final = decisão humana |
| D9 | **Ordem de fatiamento dos builders** | (1) contratos + fixtures tri-frente; (2) diff na API; (3) `media_ref` no app; (4) web: key + slja-migration; (5) apk: mídia. 1 PR por peça |
| D10 | **Onde vivem os fixtures compartilhados** | Repo docs (privado, source of truth) + cópia golden versionada nos 3 repos por PR (CI compara) |

## 14. Critérios de aceite do builder (resumo — corpo completo vem do card builder pós-freeze)

- [ ] Bateria §8.1 (offline-first O1–O8) **8/8 verde, sem exceções puladas** — é o requisito verbatim do Rafael.
- [ ] Bateria §8.2 (LWW/adversarial A1–A8) verde; A7 byte-compatível com cliente v1.
- [ ] §8.3 golden files tri-frente verde no CI das 3 frentes (gate RF-012).
- [ ] RF-014: teste de update sem perda (O7) verde; fila reenviada sem re-stamp.
- [ ] `collections` P3 e WS palco/receiver/relay: **zero diff** nos PRs (verificado no review).
- [ ] Validação exclusivamente em `https://api-stg.pianolouvorja.com.br` com fixtures sintéticos; produção intocada.
- [ ] TDD RED→GREEN; commits -S conventional; PR → staging; merge = humano (Ezequias); SPEC copiada para `.planning/` com sha256 == deste arquivo no vault; **1 PR por peça**; worktree próprio; AGENTS.md do repo é lei.

---

*Emitida em 12/12/2026 pelo perfil `architect` (t_92ffeefb). Nenhum código foi escrito, nenhum deploy feito, nenhum arquivo de repo tocado — leitura read-only + este documento no vault. Próximo passo: push do vault (card mpan-dev) → gate de freeze consolidado t_c487c097 → pedido humano único.*

---

## 15. EMENDA 1 — Condições do Freeze M2 (2026-12-13)

> Incorporada por determinação do **Rafael** na resposta ao pedido humano único do gate `t_c487c097` (13/12/2026 ~14:20; documento-fonte integral: `~/.hermes/composer-pastes/pasted_content_2026-12-13_14-20-34-007_808896.txt`). Veredito: **ADJUST AND FREEZE** — ajustes aplicados ANTES do congelamento. Emenda versionada (v2.0.0 → v2.1.0); itens têm força de requisito. Decisões **D1–D10 (§13) APPROVADAS** conforme propostas (key de liturgia por idioma com alias `'week'` só-leitura; envelope tolerante sem migração de dados; `stage`/`timer` contrato-agora-implementação-depois; mídia via pipeline `.slja` existente; whitelist canônica 16; cursor `seq` server-side; mídia web opcional; fatiamento 1 PR por peça; fixtures docs+golden), **exceto D8, ajustada pela EM-12 abaixo**.

### 15.1 Critérios explícitos adicionados (cada um com teste nomeado e citado na PR do builder)

| ID | Critério (determinação do Rafael) | Cobertura/efeito vinculante |
|---|---|---|
| **C-01** | Conflitos entre dispositivos | LWW por `(namespace,key)` §5.1 + A1/A2; cenário dedicado: 2 dispositivos editando a MESMA key quase simultaneamente com resolução determinística e item final estável |
| **C-02** | Idempotência | A6 (janela sobreposta idempotente) + reenvio do mesmo lote ⇒ mesmo estado final — teste dedicado |
| **C-03** | Tombstones e exclusões sincronizadas | RF-015 + A3: exclusão propaga a todas as frentes; tombstone nunca "revive" item mais velho |
| **C-04** | Recuperação após cursor inválido ou expirado | `since` inválido/expirado ⇒ erro canônico OU fallback full pull (diff é otimização, nunca fonte de verdade — §5.5); o comportamento escolhido é documentado no contrato wire e testado |
| **C-05** | Ressincronização completa | Full pull sob demanda (sem `since`) devolve estado integral; cliente converge sem perda — teste |
| **C-06** | Atomicidade de alterações | Lote aplicado por item com falha ISOLADA (item que falha não corrompe os demais; nenhum estado parcial visível) — teste |
| **C-07** | Uploads interrompidos | Upload de mídia interrompido ⇒ retry sem duplicar blob (dedupe por hash) e sem item perdido — teste (par de O8) |
| **C-08** | Deduplicação de mídia | RF-009 + B17 (uuid determinístico do hash): N uploads idênticos = 1 blob por conta — teste |
| **C-09** | Compatibilidade entre versões | RF-016 + A7 (cliente v1 byte-compatível) + RF-014 (update v2 sem re-stamp) — verdes |
| **C-10** | Integridade de downloads e progresso | RF-008 + O8: sha256 obrigatório; nenhum estado "meio-baixado" visível; fila persistida sobrevive reload/kill/atualização (requisito verbatim §4.1) |
| **C-11** | Isolamento entre contas | A5 + B6 (deleção de conta LGPD): usuário B jamais vê estado de A — manter verde |

### 15.2 Condições de política

| ID | Condição | Efeito vinculante |
|---|---|---|
| **EM-12** | Quota inicial de 500 MB **configurável** (política), condicionada à avaliação de capacidade e custos | **Ajusta D8:** 500 MB vira DEFAULT de configuração (setting/env por conta), não constante de código; mudar a política = configuração, não deploy de código; avaliação de capacidade/custos documentada antes de qualquer enforcement rígido |
| **EM-13** | **Nunca apagar silenciosamente dados locais** para satisfazer quotas ou resolver conflitos | Falha EXPLÍCITA + decisão do usuário (padrão já provado do `media-custom-backup.ts` B18: quota detectada com falha explícita, não silenciosa); quota/conflito jamais descartam dados locais sem aviso e consentimento — teste negativo dedicado |
| **EM-14** | **Offline-first é inegociável** | Reforça §4.1 (verbatim) + bateria O1–O8 como gate inegociável (§14) |
| **EM-15** | Preservar **contratos congelados do Palco** e a **paridade multiplataforma** | Reforça §4.9 (WS palco/receiver/relay congelados — zero diff de protocolo nas PRs), RF-012 (paridade tri-frente = gate de CI) e RF-016 |

*Aplicada e verificada pelo gate (perfil architect) em 13/12/2026 — frontmatter bumpado para `frozen` v2.1.0 APÓS esta emenda (regra ADJUST AND FREEZE). Push do vault via card mpan-dev (commit -S escopado).*

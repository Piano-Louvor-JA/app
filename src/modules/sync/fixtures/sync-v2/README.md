# Fixtures de contrato — Sync v2 (PG-054 · SPEC-PG054-SYNC-V2 v2.1.0)

Fonte canônica dos fixtures de paridade tri-frente (SPEC §8.3, decisão D10 do freeze M2).
Este repo (docs, privado) é a **source of truth**; cada repo cliente mantém uma **cópia golden idêntica**
(`api` → `test/fixtures/sync-v2/`; app/web/apk nas suas lanes) e o CI compara byte-a-byte.
Divergência = falha de CI (gate RF-012).

SPEC de referência: `Personal-Vault-backup/01-Public/01-Projects/PIANO-Global-Excellence/SPEC-PG054-SYNC-V2.md`
(FROZEN v2.1.0, sha256 `e1d6661ea34a3d52451809548d625888384799798f35ca5cc220fe1d154d9b5c`).

## Arquivos

| Arquivo | Cobre | Observações |
|---|---|---|
| `liturgy-pt.json` | namespace `liturgy`, key `pt` (idioma — D1/RF-002), envelope v2, `media_refs[]` (§5.4/RF-007) | mídia por referência content-addressed, blob NUNCA no `value_json` |
| `scheduled.json` | namespace `scheduled`, key `items`, envelope v2 | datas ISO `yyyy-MM-dd` sem fuso (§5.2) |
| `prefs.json` | namespace `prefs`, key `values`, envelope v2 | só wire keys da whitelist canônica §5.3 (16 do app) |
| `tombstone.json` | exclusão propagada (RF-015/A3/C-03) | `deleted_at` setado; tombstone nunca revive item mais velho |
| `envelope-v1-bare.json` | payload legado **sem** envelope (RF-003) + key legada `'week'` (alias só-leitura, D1) | leitura tolerante; escrita v2 NUNCA usa `'week'` |
| `envelope-v2.json` | namespace `stage`, key `presets` (§5.2/RF-005) | só nível conta — keys de dispositivo nunca viajam |

## Formato

Cada arquivo é **um item de lote do wire** (`OperatorStateSchema` da API): `client_uuid`,
`namespace`, `key`, `value_json` (string JSON — o servidor nunca interpreta), `updated_at`
(ms epoch), `deleted_at` opcional. Limites do envelope: `client_uuid` 8–64; `key` 1–200;
`value_json` ≤ 1.000.000 chars; lote ≤ 500 itens.

- Escrita v2: `value_json` = `{"v": <int≥1>, "data": {…}}` (RF-003).
- `media_ref` = `{kind: "video"|"audio"|"image", sha256: "^[a-f0-9]{64}$", name: 1..200, mime?, bytes?}` (§5.4).

## Uso nas frentes (§8.3)

1. **enqueue→serialize**: a frente carrega o fixture, passa pelo seu pipeline de outbox
   (enqueue → serialize) e o wire resultante deve ser **byte-idêntico** ao golden.
2. **response→apply**: a frente aplica o fixture como resposta de pull e o estado local
   resultante deve seguir os contratos §5 (key, whitelist, envelope, media_refs).

Qualquer mudança aqui = emenda de SPEC com bump de versão (RF-001), nunca edição silenciosa.

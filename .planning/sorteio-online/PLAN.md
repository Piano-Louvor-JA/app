# PLAN: Sorteio online

Branches `feat/sorteio-online` em `api` e `app`, a partir da `staging`.

## 1. API

- Migration idempotente: `raffle_sessions` e `raffle_entries`, com índices únicos
  de sessão + celular (titular), sessão + aparelho (titular) e titular + nome
  normalizado (pessoas incluídas). O limite por celular é conferido na mesma
  transação que grava.
- Código irreversível do celular: HMAC com chave derivada de um segredo que já é
  obrigatório em produção (sem variável nova no deploy) e o id da sessão.

| Rota | Quem usa | Ação |
|---|---|---|
| `POST /v1/raffles` | app | cria a sessão; devolve código, chave, link e validade |
| `GET /v1/raffles/:code` | formulário | título e estado, sem dados pessoais |
| `POST /v1/raffles/:code/entries` | formulário | inscreve |
| `POST /v1/raffles/:code/companions` | formulário (chave do titular) | inclui outra pessoa |
| `GET /v1/raffles/:code/entries?after=` | app (chave) | novos inscritos e removidos |
| `PATCH /v1/raffles/:code` | app (chave) | fecha, reabre, limites por aparelho e por celular |
| `DELETE /v1/raffles/:code/entries/:id` | app (chave) | remove e bloqueia |
| `DELETE /v1/raffles/:code` | app (chave) | encerra e apaga tudo |

- Página `/sorteio/:code` com CSP própria.
- Limpeza das vencidas ao criar sessão e periodicamente.
- Testes essenciais: duplicidade e limite de pessoas (inclusive simultâneos), normalização do celular,
  acesso sem chave, fechar/reabrir e apagamento.

## 2. App

- `random-online-client.ts`: chamadas, sempre na mesma base que criou a sessão.
- `useRandomOnlineStore.ts`: sessão salva, consulta periódica e junção na lista.
- Painel "Cadastro online" na coluna Disponíveis: abrir, QR, código, contador,
  fechar/reabrir e encerrar (com `AppConfirm`).
- Projeção do QR no palco do sorteio, com título e total de inscritos.
- Textos nos 15 idiomas.
- Testes essenciais: junção sem duplicar, retomada e remoção.

## 3. Validação

- API local + app dev; teste em tela pelo usuário com um celular real.
- PRs para `staging`: API primeiro. O deploy da API de staging é manual; conferir
  as rotas e a migration antes de testar o app contra ela.
- Produção: a API precisa estar publicada antes da release do app.

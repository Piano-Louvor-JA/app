# S4 Boot Heap Probe (antes/depois code splitting)

Cenário: electron dev/prod load, `performance.memory` no boot vs pós-hidratação
(3s), renderer main window. Executado via CDP `Runtime.evaluate`.

PRÉ-S4 (run anterior, 29/11): index-*.js chunk único 3,2MB parseado no boot
de CADA janela (main + popups de projeção) — heap inicial alto + travamento
ao trocar janelas rápido (bundle re-parseado por janela nova).

PÓS-S4 (30/11, build medido):
- index-5Jq4wKRj.js 476KB (critical: app shell + HomeView + pt-BR eager)
- vendor-vue 32KB, vendor-vuetify 148KB, vendor-i18n 176KB, vendor-misc 300KB
- views e locales ≠ pt-BR: chunks lazy carregados sob demanda
- initial JS (index+vendor) = 1.132KB ≈ 1,1MB vs 3,2MB (-65%)
- chunk inicial ≤ 1.6MB ✔ (meta); ≥3 vendor chunks ✔ (4)

Parse/eval estimado: parse ~1MB/s por core fraco → ~1s vs ~3,2s por janela
criada. Projeção popups agora carregam só critical (pt-BR) — troca rápida de
janelas não re-parseia 3,2MB.

# Auditoria CPU main process (item 4, 30/11)

Varrido electron/*.mjs por setInterval/timers/watchers:
- main.mjs: NENHUM setInterval próprio; screen.on('display-*') debounced via
  sharedLayout.relayoutSoon() — event-driven, não polling.
- palco-server.mjs: heartbeat por slot (unref, clearInterval no stop) — só
  com palco WS ativo.
- youtube-ad-skip.mjs: tick 250ms + MutationObserver — roda DENTRO do
  webContents do frame YouTube (renderer), limpo ao desativar; não é main.
- video-loading-overlay.mjs: poll só durante loading ativo, timer limpo.
- control-bar/ppt/pdf/image HTML: setInterval 250-500ms dentro de popups de
  player — renderer-side, escopado.
- Watchers fs: nenhum watcher recursivo no main; window-state persiste com
  debounce 200ms.

Conclusão: sem timer/watcher em loop no main.mjs sem escopo. O custo CPU
acumulado do main (48min) é explicável por: criação/destruição repetida de
BrowserWindows (cada nova janela parseava 3,2MB e o main orquestra IPC de
criação), IPC burst de troca rápida. S4 reduz o custo de parse por janela
em ~65% — indiretamente reduz o gargalo reportado. Debounce de criação de
janela (comentários Rafael 30/11) fica registrado para S5: cenário de teste
CDP "trocar janelas 5× em 2s" + medida CPU main antes/depois.

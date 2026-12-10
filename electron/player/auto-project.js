/**
 * Projeção automática ao abrir o player (preferência "Projetar automaticamente").
 *
 * O main passa `?autoProject=1` só quando o operador ligou a opção. Aqui a barra
 * "clica" no próprio botão Projetar, para seguir exatamente o caminho manual
 * (monitores marcados, TVs do palco e conexões remotas).
 *
 * Espera os monitores/TVs carregarem: o botão começa desabilitado até haver
 * destino; sem destino nenhum ele continua desabilitado e nada é projetado.
 */
;(function () {
  if (new URLSearchParams(window.location.search).get('autoProject') !== '1') return

  var MIN_WAIT_MS = 900
  var MAX_WAIT_MS = 8000
  var STEP_MS = 150
  var started = Date.now()

  var timer = setInterval(function () {
    var elapsed = Date.now() - started
    if (elapsed > MAX_WAIT_MS) {
      clearInterval(timer)
      return
    }
    if (elapsed < MIN_WAIT_MS) return
    // Sites usam `projectScreens`; vídeo, imagem, PDF e PPT usam `project`.
    var button = document.getElementById('project') || document.getElementById('projectScreens')
    if (!button || button.disabled) return
    clearInterval(timer)
    // Já projetando (ex.: reabertura): não alterna para "retirar projeção".
    if (button.getAttribute('aria-pressed') === 'true') return
    button.click()
  }, STEP_MS)
})()

/**
 * Entrada LEVE da janela popup de projeção (#/popup?module=...).
 *
 * Antes (S1, evidência 29/11): a popup carregava a app inteira — Vuetify,
 * router, App.vue (bootstrap/update/titlebar) → heap 75MB e CPU idle
 * duplicados. Aqui montamos só o runtime de projeção: Vue + pinia + i18n
 * + ProjectionHost, com query params lidos direto da URL (sem router).
 *
 * Paridade visual LITERAL: mesmos componentes de projeção, mesmo CSS global.
 */
import { createApp } from 'vue'
import { createPinia } from 'pinia'

import ProjectionHost from '@shared/components/ProjectionHost.vue'
import '@styles/tailwind.css'
import i18n from '@plugins/i18n'
import { initUiZoom } from '@shared/composables/useUiZoom'
import { useThemeManager } from '@design-system/composables'

function readPopupParams(): URLSearchParams {
  if (typeof window === 'undefined') return new URLSearchParams()
  const fromHash = window.location.hash.includes('?')
    ? window.location.hash.slice(window.location.hash.indexOf('?') + 1)
    : ''
  const fromSearch = window.location.search.startsWith('?')
    ? window.location.search.slice(1)
    : window.location.search
  return new URLSearchParams(fromHash || fromSearch)
}

const popupParams = readPopupParams()
const shareLayoutParam = popupParams.get('shareLayout')
const shareOverlayClearBg =
  popupParams.get('share') === '1' &&
  shareLayoutParam != null &&
  shareLayoutParam !== '' &&
  shareLayoutParam !== 'split'
const transparentPopup =
  popupParams.get('transparent') === '1' ||
  popupParams.get('module') === 'announcements-overlay' ||
  shareOverlayClearBg

document.documentElement.classList.add('is-popup')
if (transparentPopup) {
  document.documentElement.classList.add('is-popup-transparent')
  // Antes do tema/CSS da app: evita flash preto e fundo opaco.
  document.documentElement.style.background = 'transparent'
  document.documentElement.style.backgroundColor = 'transparent'
  if (document.body) {
    document.body.style.background = 'transparent'
    document.body.style.backgroundColor = 'transparent'
  }
}

useThemeManager()
initUiZoom()

if (transparentPopup && document.body) {
  document.body.style.background = 'transparent'
  document.body.style.backgroundColor = 'transparent'
}

const app = createApp(ProjectionHost)

app.use(createPinia())
app.use(i18n)

app.mount('#app')

if (transparentPopup) {
  const root = document.getElementById('app')
  if (root) {
    root.style.background = 'transparent'
    root.style.backgroundColor = 'transparent'
  }
}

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

document.documentElement.classList.add('is-popup')
useThemeManager()
initUiZoom()

const app = createApp(ProjectionHost)

app.use(createPinia())
app.use(i18n)

app.mount('#app')

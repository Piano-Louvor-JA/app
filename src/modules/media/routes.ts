import type { RouteRecordRaw } from 'vue-router'


export const mediaRoutes: RouteRecordRaw[] = [
  {
    path: 'media',
    name: 'media',
    component: () => import('./views/MediaView.vue'),
    meta: {
      navKey: 'albums',
    },
  },
  // Rota do editor sempre registrada (a preferência de visibilidade é da
  // UI de catálogo; o editor acessível por URL interna do módulo mídia).
  {
    path: 'media/editor',
    name: 'media-editor',
    component: () => import('./views/MediaEditorView.vue'),
    meta: {
      navKey: 'albums',
    },
  },
]

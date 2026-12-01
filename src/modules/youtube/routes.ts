import type { RouteRecordRaw } from 'vue-router'


export const youtubeRoutes: RouteRecordRaw[] = [
  {
    path: 'albums/youtube',
    name: 'albums-youtube',
    component: () => import('./views/YoutubeView.vue'),
    meta: {
      navKey: 'albums',
    },
  },
]

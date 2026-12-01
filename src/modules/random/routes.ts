import type { RouteRecordRaw } from 'vue-router'


export const randomRoutes: RouteRecordRaw[] = [
  {
    path: 'utilities/random',
    name: 'utilities-random',
    component: () => import('./views/RandomView.vue'),
    meta: {
      navKey: 'utilities',
    },
  },
]

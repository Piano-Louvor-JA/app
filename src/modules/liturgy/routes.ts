import type { RouteRecordRaw } from 'vue-router'


export const liturgyRoutes: RouteRecordRaw[] = [
  {
    path: 'liturgy',
    name: 'liturgy',
    component: () => import('./views/LiturgyView.vue'),
    meta: {
      navKey: 'liturgy',
    },
  },
]

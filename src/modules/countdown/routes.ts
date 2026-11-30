import type { RouteRecordRaw } from 'vue-router'


export const countdownRoutes: RouteRecordRaw[] = [
  {
    path: 'utilities/countdown',
    name: 'utilities-countdown',
    component: () => import('./views/CountdownView.vue'),
    meta: {
      navKey: 'utilities',
    },
  },
]

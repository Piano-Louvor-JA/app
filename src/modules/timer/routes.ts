import type { RouteRecordRaw } from 'vue-router'


export const timerRoutes: RouteRecordRaw[] = [
  {
    path: 'utilities/timer',
    name: 'utilities-timer',
    component: () => import('./views/TimerView.vue'),
    meta: {
      navKey: 'utilities',
    },
  },
]

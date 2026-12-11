import type { RouteRecordRaw } from 'vue-router'


export const utilitiesRoutes: RouteRecordRaw[] = [
  {
    path: 'utilities',
    name: 'utilities',
    component: () => import('./views/UtilitiesView.vue'),
    meta: {
      navKey: 'utilities',
    },
  },
  {
    path: 'utilities/temporizador',
    name: 'utilities-temporizador',
    component: () => import('./views/TemporizadorView.vue'),
    meta: {
      navKey: 'utilities',
    },
  },
  {
    path: 'utilities/clock',
    name: 'utilities-clock',
    component: () => import('./views/ClockView.vue'),
    meta: {
      navKey: 'utilities',
    },
  },
  {
    path: 'utilities/obs',
    name: 'utilities-obs',
    redirect: { name: 'settings-transmission' },
    meta: { navKey: 'settings' },
  },
]

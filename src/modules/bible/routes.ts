import type { RouteRecordRaw } from 'vue-router'


export const bibleRoutes: RouteRecordRaw[] = [
  {
    path: 'bible',
    name: 'bible',
    component: () => import('./views/BibleView.vue'),
    meta: {
      navKey: 'bible',
    },
  },
]

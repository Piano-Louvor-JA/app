import type { RouteRecordRaw } from 'vue-router'


export const sabbathSchoolRoutes: RouteRecordRaw[] = [
  {
    path: 'utilities/sabbath-school',
    name: 'utilities-sabbath-school',
    component: () => import('./views/SabbathSchoolView.vue'),
    meta: {
      navKey: 'utilities',
    },
  },
]

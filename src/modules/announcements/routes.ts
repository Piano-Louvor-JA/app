import type { RouteRecordRaw } from 'vue-router'


export const announcementsRoutes: RouteRecordRaw[] = [
  {
    path: 'utilities/announcements',
    name: 'utilities-announcements',
    component: () => import('./views/AnnouncementsView.vue'),
    meta: {
      navKey: 'utilities',
    },
  },
]

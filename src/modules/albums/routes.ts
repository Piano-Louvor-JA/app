import type { RouteRecordRaw } from 'vue-router'


export const albumsRoutes: RouteRecordRaw[] = [
  {
    path: 'albums',
    name: 'albums',
    component: () => import('./views/AlbumsView.vue'),
    meta: {
      navKey: 'albums',
    },
  },
  {
    path: 'albums/fundos-musicais',
    name: 'albums-fundos-musicais',
    component: () => import('./views/FundosMusicaisView.vue'),
    meta: {
      navKey: 'albums',
    },
  },
  {
    path: 'albums/:collectionId',
    name: 'albums-collection',
    component: () => import('./views/AlbumCollectionView.vue'),
    meta: {
      navKey: 'albums',
    },
  },
]

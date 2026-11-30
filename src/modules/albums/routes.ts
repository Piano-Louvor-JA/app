import type { RouteRecordRaw } from 'vue-router'

// S2/perf: loader único — reusado por community (mesma view, mesmo chunk).
export const loadAlbumCollectionView = () =>
  import('./views/AlbumCollectionView.vue')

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
    path: 'albums/:collectionId',
    name: 'albums-collection',
    component: loadAlbumCollectionView,
    meta: {
      navKey: 'albums',
    },
  },
]

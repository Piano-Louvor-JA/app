import type { RouteRecordRaw } from 'vue-router'

import { isElectronShell } from '@shared/services/desktop-bridge'

export const settingsRoutes: RouteRecordRaw[] = [
  {
    path: 'settings',
    component: () => import('./views/SettingsView.vue'),
    meta: {
      navKey: 'settings',
    },
    redirect: { name: 'settings-appearance' },
    children: [
      {
        path: 'appearance',
        name: 'settings-appearance',
        component: () => import('./views/AppearanceView.vue'),
        meta: {
          navKey: 'settings',
        },
      },
      // Geral
      {
        path: 'general',
        name: 'settings-general',
        component: () => import('./views/GeneralView.vue'),
        meta: {
          navKey: 'settings',
        },
      },
      // Mídia — reativada: player externo (app#177), engine PPTX (app#176)
      // e conta YouTube precisam de um lugar visível pro usuário.
      {
        path: 'media',
        name: 'settings-media',
        component: () => import('./views/MediaView.vue'),
        meta: {
          navKey: 'settings',
        },
      },
      {
        path: 'media-data',
        name: 'settings-media-data',
        component: () => import('./views/DataManagementView.vue'),
        meta: {
          navKey: 'settings',
        },
      },
      {
        path: 'projection',
        name: 'settings-projection',
        component: () => import('./views/ProjectionView.vue'),
        meta: {
          navKey: 'settings',
        },
      },
      {
        path: 'transmission',
        name: 'settings-transmission',
        component: () => import('./views/TransmissionView.vue'),
        meta: { navKey: 'settings' },
      },
      // Conexões remotas: agregador de Transmissão, Controle Remoto e Palco.
      {
        path: 'connections',
        name: 'settings-connections',
        component: () => import('./views/ConnectionsView.vue'),
        meta: { navKey: 'settings' },
      },
      // Palco: TVs com o app Palco conectadas às transmissões (paridade
      // Ferramentas › Palco do apk).
      {
        path: 'palco',
        name: 'settings-palco',
        component: () => import('./views/PalcoView.vue'),
        meta: { navKey: 'settings' },
      },
      // Controle remoto — desktop: WS :48080 (RemotePairingView);
      // web: P2P WebRTC 2-QR (P2pPairingView), sem servidor.
      {
        path: 'remote',
        name: 'settings-remote',
        component: isElectronShell()
          ? () => import('@modules/remote/views/RemotePairingView.vue')
          : () => import('@modules/remote/views/WsPairingView.vue'),
        meta: {
          navKey: 'settings',
        },
      },
    ],
  },
]

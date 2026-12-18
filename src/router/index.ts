import {
  createRouter,
  createWebHashHistory,
  createWebHistory,
} from 'vue-router'

import { bibleRoutes } from '@modules/bible/routes'
import { utilitiesRoutes } from '@modules/clock/routes'
import { countdownRoutes } from '@modules/countdown/routes'
import { sabbathSchoolRoutes } from '@modules/sabbath-school/routes'
import { announcementsRoutes } from '@modules/announcements/routes'
import { albumsRoutes } from '@modules/albums/routes'
import { communityRoutes } from '@modules/community/routes'
import { communityRoleGuard } from '@modules/community/services/community-role-guard'
import { diagnosticsRoutes } from '@modules/diagnostics/routes'
import { homeRoutes } from '@modules/home/routes'
import { liturgyRoutes } from '@modules/liturgy/routes'
import { mediaRoutes } from '@modules/media/routes'
import { settingsRoutes } from '@modules/settings/routes'
import { randomRoutes } from '@modules/random/routes'
import { youtubeRoutes } from '@modules/youtube/routes'
import { timerRoutes } from '@modules/timer/routes'
import ProjectionHost from '@shared/components/ProjectionHost.vue'
import { isElectronShell } from '@shared/services/desktop-bridge'

/** Em Electron (file:// ou shell) history mode quebra; hash funciona em dev e prod. */
const isFileProtocol =
  typeof window !== 'undefined' && window.location.protocol === 'file:'
const useHashRouter = isFileProtocol || isElectronShell()

const router = createRouter({
  history: useHashRouter
    ? createWebHashHistory(import.meta.env.BASE_URL)
    : createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/popup',
      name: 'projection-popup',
      component: ProjectionHost,
      meta: {
        projection: true,
      },
    },
    {
      path: '/',
      // S2/perf: shell lazy — não entra no bundle inicial (popups de projeção).
      component: () => import('@layouts/AppShell.vue'),
      children: [
        ...homeRoutes,
        ...youtubeRoutes,
        ...albumsRoutes,
        ...communityRoutes,
        ...diagnosticsRoutes,
        ...liturgyRoutes,
        ...mediaRoutes,
        ...bibleRoutes,
        ...utilitiesRoutes,
        ...timerRoutes,
        ...countdownRoutes,
        ...sabbathSchoolRoutes,
        ...announcementsRoutes,
        ...randomRoutes,
        ...settingsRoutes,
      ],
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
})

// F5 RF-0.5: rota com `requiresCommunityRole` nega sem papel ativo (revalida o papel).
router.beforeEach(communityRoleGuard)

export default router

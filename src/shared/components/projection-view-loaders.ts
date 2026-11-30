/**
 * S2/perf: loaders das views de projeção, isolados para teste.
 * Cada loader é um chunk próprio (defineAsyncComponent no ProjectionHost).
 */
export const loadAnnouncementsCarouselStage = () =>
  import('@modules/announcements/components/AnnouncementsCarouselStage.vue')
export const loadBibleProjectionView = () => import('@modules/bible/views/BibleProjectionView.vue')
export const loadClockProjectionView = () => import('@modules/clock/views/ClockProjectionView.vue')
export const loadCountdownProjectionView = () =>
  import('@modules/countdown/views/CountdownProjectionView.vue')
export const loadLiturgyAnnotationStage = () =>
  import('@modules/liturgy/components/LiturgyAnnotationStage.vue')
export const loadLiturgyWebProjectionView = () =>
  import('@modules/liturgy/views/LiturgyWebProjectionView.vue')
export const loadMediaProjectionView = () => import('@modules/media/views/MediaProjectionView.vue')
export const loadMediaReturnProjectionView = () =>
  import('@modules/media/views/MediaReturnProjectionView.vue')
export const loadRandomProjectionView = () => import('@modules/random/views/RandomProjectionView.vue')
export const loadTimerProjectionView = () => import('@modules/timer/views/TimerProjectionView.vue')
// debug

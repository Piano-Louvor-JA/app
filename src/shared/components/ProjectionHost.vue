<script setup lang="ts">
import AnnouncementsCarouselStage from "@modules/announcements/components/AnnouncementsCarouselStage.vue";
import AnnouncementsOverlayStage from "@modules/announcements/components/AnnouncementsOverlayStage.vue";
import BibleProjectionView from "@modules/bible/views/BibleProjectionView.vue";
import ClockProjectionView from "@modules/clock/views/ClockProjectionView.vue";
import CountdownProjectionView from "@modules/countdown/views/CountdownProjectionView.vue";
import LiturgyAnnotationStage from "@modules/liturgy/components/LiturgyAnnotationStage.vue";
import LiturgyWebProjectionView from "@modules/liturgy/views/LiturgyWebProjectionView.vue";
import MediaProjectionView from "@modules/media/views/MediaProjectionView.vue";
import MediaReturnProjectionView from "@modules/media/views/MediaReturnProjectionView.vue";
import RandomProjectionView from "@modules/random/views/RandomProjectionView.vue";
import WallpaperProjectionView from "@modules/settings/views/WallpaperProjectionView.vue";
import TimerProjectionView from "@modules/timer/views/TimerProjectionView.vue";
import { computed } from "vue";

/**
 * Query params (module/layout) lidos direto da URL — mesma fonte do router
 * (a rota `#/popup?module=...` espelha o location), então funciona com
 * router (popup legada dentro da app) e sem router (popup.html leve).
 * Electron file://: hash `popup.html#/popup?...` ou query `popup.html?...`.
 */
function readQueryParam(key: string): string {
	if (typeof window === "undefined") return ""
	const search = new URLSearchParams(
		window.location.hash.includes("?")
			? window.location.hash.slice(window.location.hash.indexOf("?"))
			: window.location.search,
	)
	const value = search.get(key)
	return typeof value === "string" ? value : ""
}

const moduleId = computed(() => readQueryParam("module"));

const layout = computed(() => readQueryParam("layout"));
</script>

<template>
  <ClockProjectionView v-if="moduleId === 'clock'" />
  <TimerProjectionView v-else-if="moduleId === 'timer'" />
  <CountdownProjectionView v-else-if="moduleId === 'countdown'" />
  <RandomProjectionView v-else-if="moduleId === 'random'" />
  <BibleProjectionView v-else-if="moduleId === 'bible'" />
  <MediaReturnProjectionView v-else-if="moduleId === 'media' && layout === 'return'" />
  <MediaProjectionView v-else-if="moduleId === 'media'" />
  <LiturgyWebProjectionView v-else-if="moduleId === 'liturgy-web'" />
  <LiturgyAnnotationStage v-else-if="moduleId === 'annotation'" />
  <AnnouncementsCarouselStage v-else-if="moduleId === 'announcements-carousel'" />
  <AnnouncementsOverlayStage v-else-if="moduleId === 'announcements-overlay'" />
  <WallpaperProjectionView v-else-if="moduleId === 'wallpaper'" />
  <div
    v-else
    class="projection-host-empty"
  />
</template>

<style scoped lang="scss">
.projection-host-empty {
  width: 100vw;
  height: 100vh;
  background: #000;
}
</style>

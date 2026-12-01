<script setup lang="ts">
import { defineAsyncComponent, computed } from "vue";
import {
  loadAnnouncementsCarouselStage,
  loadBibleProjectionView,
  loadClockProjectionView,
  loadCountdownProjectionView,
  loadLiturgyAnnotationStage,
  loadLiturgyWebProjectionView,
  loadMediaProjectionView,
  loadMediaReturnProjectionView,
  loadRandomProjectionView,
  loadTimerProjectionView,
} from "./projection-view-loaders";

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

// S2/perf: projeção carrega SÓ a view do módulo pedido — popup leve
// (antes: 10 views estáticas importadas em toda janela de projeção).
const AnnouncementsCarouselStage = defineAsyncComponent(loadAnnouncementsCarouselStage);
const BibleProjectionView = defineAsyncComponent(loadBibleProjectionView);
const ClockProjectionView = defineAsyncComponent(loadClockProjectionView);
const CountdownProjectionView = defineAsyncComponent(loadCountdownProjectionView);
const LiturgyAnnotationStage = defineAsyncComponent(loadLiturgyAnnotationStage);
const LiturgyWebProjectionView = defineAsyncComponent(loadLiturgyWebProjectionView);
const MediaProjectionView = defineAsyncComponent(loadMediaProjectionView);
const MediaReturnProjectionView = defineAsyncComponent(loadMediaReturnProjectionView);
const RandomProjectionView = defineAsyncComponent(loadRandomProjectionView);
const TimerProjectionView = defineAsyncComponent(loadTimerProjectionView);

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

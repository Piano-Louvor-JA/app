<script setup lang="ts">
import { defineAsyncComponent, computed } from "vue";
import { useRoute } from "vue-router";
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

const route = useRoute();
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

const moduleId = computed(() => {
	const value = route.query.module;
	return typeof value === "string" ? value : "";
});

const layout = computed(() => {
	const value = route.query.layout;
	return typeof value === "string" ? value : "";
});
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

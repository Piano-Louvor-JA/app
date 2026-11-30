<script setup lang="ts">
import { defineAsyncComponent, computed } from "vue";
import { useRoute } from "vue-router";

const route = useRoute();
// S2/perf: projeção carrega SÓ a view do módulo pedido — popup leve
// (antes: 10 views estáticas importadas em toda janela de projeção).
const AnnouncementsCarouselStage = defineAsyncComponent(
	() => import("@modules/announcements/components/AnnouncementsCarouselStage.vue"),
);
const BibleProjectionView = defineAsyncComponent(
	() => import("@modules/bible/views/BibleProjectionView.vue"),
);
const ClockProjectionView = defineAsyncComponent(
	() => import("@modules/clock/views/ClockProjectionView.vue"),
);
const CountdownProjectionView = defineAsyncComponent(
	() => import("@modules/countdown/views/CountdownProjectionView.vue"),
);
const LiturgyAnnotationStage = defineAsyncComponent(
	() => import("@modules/liturgy/components/LiturgyAnnotationStage.vue"),
);
const LiturgyWebProjectionView = defineAsyncComponent(
	() => import("@modules/liturgy/views/LiturgyWebProjectionView.vue"),
);
const MediaProjectionView = defineAsyncComponent(
	() => import("@modules/media/views/MediaProjectionView.vue"),
);
const MediaReturnProjectionView = defineAsyncComponent(
	() => import("@modules/media/views/MediaReturnProjectionView.vue"),
);
const RandomProjectionView = defineAsyncComponent(
	() => import("@modules/random/views/RandomProjectionView.vue"),
);
const TimerProjectionView = defineAsyncComponent(
	() => import("@modules/timer/views/TimerProjectionView.vue"),
);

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

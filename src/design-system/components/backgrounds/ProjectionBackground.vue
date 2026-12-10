<script setup lang="ts">
/**
 * Fundo otimizado para projeção (sem glow intenso).
 * Com `clear` (faixa/canto de compartilhar), o palco fica transparente.
 */
withDefaults(
  defineProps<{
    clear?: boolean
  }>(),
  { clear: false },
)
</script>

<template>
  <div
    class="ds-projection-bg"
    :class="{ 'ds-projection-bg--clear': clear }"
  >
    <slot />
  </div>
</template>

<style scoped lang="scss">
.ds-projection-bg {
  min-height: 100%;
  width: 100%;
  background-color: #000000;
  color: #ffffff;

  &--clear {
    background-color: transparent !important;
    background-image: none !important;
  }
}
</style>

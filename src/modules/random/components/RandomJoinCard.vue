<script setup lang="ts">
/** QR Code do cadastro online, no lugar do sorteio, na projeção. */
import QRCode from 'qrcode'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import type { RandomDisplayConfig, RandomJoinInfo } from '../types/random'

const props = defineProps<{
  join: RandomJoinInfo
  config: RandomDisplayConfig
  /** Imagem do Palco no fundo: não cobrir com a cor. */
  hasImage?: boolean
}>()

const { t } = useI18n()
const image = ref('')
const address = computed(() => props.join.url.replace(/^https?:\/\//, ''))

watch(() => props.join.url, async (url) => {
  image.value = ''
  try {
    const data = await QRCode.toDataURL(url, { margin: 2, width: 900 })
    if (url === props.join.url) image.value = data
  } catch {
    /* o endereço por extenso continua visível */
  }
}, { immediate: true })
</script>

<template>
  <div
    class="random-join"
    :style="{ color: config.textColor, backgroundColor: hasImage ? undefined : config.bgColor }"
  >
    <p class="random-join__title">
      {{ join.title || t('random.title') }}
    </p>
    <img
      v-if="image"
      class="random-join__qr"
      :src="image"
      :alt="t('random.onlineScan')"
    >
    <p class="random-join__scan">
      {{ t('random.onlineScan') }}
    </p>
    <p class="random-join__address">
      {{ address }}
    </p>
    <p class="random-join__count">
      {{ t('random.onlineCount', { count: join.count }) }}
    </p>
  </div>
</template>

<style scoped lang="scss">
.random-join {
  container-type: size;
  display: flex;
  width: 100%;
  height: 100%;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;

  p {
    max-width: 90cqw;
    margin: 0;
    line-height: 1.25;
    overflow-wrap: anywhere;
  }

  &__title { font-size: min(7cqh, 5cqw); font-weight: 700; }

  &__qr {
    width: min(56cqh, 70cqw);
    height: min(56cqh, 70cqw);
    margin: 3cqh 0;
    border-radius: 1.5cqh;
    background: #fff;
  }

  &__scan { font-size: min(4.4cqh, 4cqw); font-weight: 600; }
  &__address { font-size: min(3.2cqh, 3cqw); }
  &__count { margin-top: 1.5cqh !important; font-size: min(4cqh, 4cqw); font-variant-numeric: tabular-nums; }
}
</style>

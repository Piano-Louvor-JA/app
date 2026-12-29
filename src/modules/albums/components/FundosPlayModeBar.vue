<script setup lang="ts">
import type { FundoPlayMode, FundoPlayOrder } from '../services/fundos-play-mode'

/**
 * Reprodução contínua de um painel de Fundos: chave liga/desliga e ordem
 * Sequencial/Aleatório (sempre uma ativa, mesmo com a chave desligada).
 */
const props = defineProps<{
  mode: FundoPlayMode
  disabled?: boolean
  testid: string
}>()

const emit = defineEmits<{
  'update:mode': [mode: FundoPlayMode]
}>()

function setContinuous(continuous: boolean) {
  emit('update:mode', { ...props.mode, continuous })
}

function setAutoVideo(autoVideo: boolean) {
  emit('update:mode', { ...props.mode, autoVideo })
}

function setOrder(order: FundoPlayOrder) {
  if (order === props.mode.order) return
  emit('update:mode', { ...props.mode, order })
}
</script>

<template>
  <div class="fundos-play-mode" :data-testid="testid">
    <label class="fundos-play-mode__switch" :class="{ 'is-on': mode.continuous }">
      <input
        type="checkbox"
        role="switch"
        :checked="mode.continuous"
        :disabled="disabled"
        :aria-checked="mode.continuous"
        :data-testid="`${testid}-continuous`"
        @change="setContinuous(($event.target as HTMLInputElement).checked)"
      >
      <span class="fundos-play-mode__track" aria-hidden="true"><span class="fundos-play-mode__thumb" /></span>
      <span>Reprodução contínua</span>
    </label>
    <div
      class="fundos-play-mode__order"
      :class="{ 'is-off': !mode.continuous }"
      role="radiogroup"
      aria-label="Ordem da reprodução contínua"
    >
      <button
        type="button"
        role="radio"
        class="fundos-play-mode__option"
        :class="{ 'is-active': mode.order === 'sequential' }"
        :aria-checked="mode.order === 'sequential'"
        :disabled="disabled"
        :data-testid="`${testid}-sequential`"
        title="Toca na ordem da lista"
        @click="setOrder('sequential')"
      >
        <i class="ti ti-arrow-narrow-right" aria-hidden="true" />
        Sequencial
      </button>
      <button
        type="button"
        role="radio"
        class="fundos-play-mode__option"
        :class="{ 'is-active': mode.order === 'shuffle' }"
        :aria-checked="mode.order === 'shuffle'"
        :disabled="disabled"
        :data-testid="`${testid}-shuffle`"
        title="Toca em ordem aleatória"
        @click="setOrder('shuffle')"
      >
        <i class="ti ti-arrows-shuffle" aria-hidden="true" />
        Aleatório
      </button>
    </div>
    <label
      class="fundos-play-mode__switch"
      :class="{ 'is-on': mode.autoVideo }"
      title="Ao tocar um fundo, projeta um vídeo de fundo sozinho. Desligado: escolha o vídeo no topo."
    >
      <input
        type="checkbox"
        role="switch"
        :checked="mode.autoVideo"
        :disabled="disabled"
        :aria-checked="mode.autoVideo"
        :data-testid="`${testid}-auto-video`"
        @change="setAutoVideo(($event.target as HTMLInputElement).checked)"
      >
      <span class="fundos-play-mode__track" aria-hidden="true"><span class="fundos-play-mode__thumb" /></span>
      <span>Vídeo automático</span>
    </label>
  </div>
</template>

<style scoped lang="scss">
.fundos-play-mode {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 0.7rem;
  font-size: 0.86rem;
}

.fundos-play-mode__switch {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  cursor: pointer;
  color: var(--ds-color-on-surface-variant);
  white-space: nowrap;
  user-select: none;

  input {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
  }

  input:focus-visible + .fundos-play-mode__track {
    outline: 2px solid var(--ds-color-primary);
    outline-offset: 2px;
  }

  input:disabled ~ * {
    opacity: 0.5;
    cursor: not-allowed;
  }

  &.is-on {
    color: var(--ds-color-on-surface);
  }
}

.fundos-play-mode__track {
  position: relative;
  width: 2.25rem;
  height: 1.25rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ds-color-on-surface) 18%, transparent);
  transition: background 160ms ease;

  .is-on & {
    background: var(--ds-color-primary);
  }
}

.fundos-play-mode__thumb {
  position: absolute;
  top: 0.125rem;
  left: 0.125rem;
  width: 1rem;
  height: 1rem;
  border-radius: 50%;
  background: #fff;
  transition: transform 160ms ease;

  .is-on & {
    transform: translateX(1rem);
  }
}

.fundos-play-mode__order {
  display: inline-flex;
  padding: 0.15rem;
  border-radius: 0.7rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 12%, transparent);
  background: color-mix(in srgb, var(--ds-color-on-surface) 4%, transparent);
  transition: opacity 160ms ease;

  /* Desligado: a ordem continua escolhida, só fica apagada. */
  &.is-off {
    opacity: 0.55;
  }
}

.fundos-play-mode__option {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.28rem 0.6rem;
  white-space: nowrap;
  border: 0;
  border-radius: 0.55rem;
  background: transparent;
  color: var(--ds-color-on-surface-variant);
  font: inherit;
  cursor: pointer;

  &:hover:not(:disabled) {
    color: var(--ds-color-on-surface);
  }

  &.is-active {
    background: color-mix(in srgb, var(--ds-color-primary) 34%, #2a211c);
    color: var(--ds-color-primary);
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
}
</style>

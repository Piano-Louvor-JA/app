import { computed, onMounted, onUnmounted, ref, toValue, type MaybeRefOrGetter } from 'vue'

import {
  readEffectiveStageSettings,
  subscribeStageSettings,
} from '../../settings/services/stage-settings-runtime'
import type { StageSettings } from '../../settings/types/stage-settings'
import { DEFAULT_COUNTDOWN_DISPLAY_CONFIG, type CountdownDisplayConfig } from '../types/countdown'

export type CountdownStageScope = 'countdown' | 'sabbathSchool'

/** Palco do escopo (reativo) + config efetiva (características vindas do Palco). */
export function useCountdownStage(
  config: MaybeRefOrGetter<CountdownDisplayConfig>,
  scope: CountdownStageScope = 'countdown',
) {
  const stage = ref<StageSettings>(readEffectiveStageSettings(scope))
  let unsubStage: (() => void) | null = null

  onMounted(() => {
    unsubStage = subscribeStageSettings(() => {
      stage.value = readEffectiveStageSettings(scope)
    })
  })
  onUnmounted(() => unsubStage?.())

  const effectiveConfig = computed(() => {
    // Nested `countdown` no StageSettings vale só para o Timer; Escola Sabatina
    // usa a aparência do próprio módulo (não herda formato/cores do Timer).
    const mod = scope === 'countdown' ? stage.value.countdown : undefined
    const merged = mod ? { ...toValue(config), ...mod } : { ...toValue(config) }
    return {
      ...DEFAULT_COUNTDOWN_DISPLAY_CONFIG,
      ...merged,
      allowNegative: merged.allowNegative ?? false,
    }
  })

  return { stage, effectiveConfig }
}

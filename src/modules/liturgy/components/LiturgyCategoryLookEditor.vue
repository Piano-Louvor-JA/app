<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import {
  defaultCategoryAppearance,
  LITURGY_TITLE_SIZES,
  type LiturgyCategoryAppearance,
} from '../services/liturgy-appearance'
import { appConfirm } from '@shared/composables/useAppConfirm'
import { getDesktopBridge } from '@shared/services/desktop-bridge'
import {
  findLiturgyLogo,
  liturgyLogoUrl,
  LITURGY_LOGOS,
  searchLiturgyLogos,
  userLiturgyLogoId,
  type LiturgyLogo,
} from '../services/liturgy-logos'

/**
 * Aparência da linha de UMA categoria (fundo, título, horário, subtítulo) e
 * se os itens dela herdam o fundo e a cor do título. Com variant "item",
 * só as cores (fundo e cor do título/textos) de um item.
 */
const props = defineProps<{
  look: LiturgyCategoryAppearance
  inherit?: boolean
  variant?: 'category' | 'item'
  /** Só categoria: id do logo do departamento ('' = sem logo). */
  logo?: string
}>()
const isItem = computed(() => props.variant === 'item')

const emit = defineEmits<{
  'update:look': [look: LiturgyCategoryAppearance]
  'update:inherit': [inherit: boolean]
  'update:logo': [logo: string]
}>()

const logoPickerOpen = ref(false)
const logoQuery = ref('')
const logoResults = computed(() => searchLiturgyLogos(logoQuery.value))
const currentLogo = computed(() => findLiturgyLogo(props.logo))
const currentLogoUrl = computed(() => liturgyLogoUrl(props.logo))

function pickLogo(id: string) {
  emit('update:logo', id)
  logoPickerOpen.value = false
  logoQuery.value = ''
}

/** Logos do próprio usuário (só no desktop: ficam no Media local). */
const userLogos = ref<LiturgyLogo[]>([])
const uploading = ref(false)
const uploadError = ref(false)
const canUpload = computed(() => Boolean(getDesktopBridge()?.liturgiaLogos))
const userLogoResults = computed(() => {
  const query = logoQuery.value.trim().toLowerCase()
  return query ? userLogos.value.filter((logo) => logo.title.toLowerCase().includes(query)) : userLogos.value
})

async function loadUserLogos() {
  const api = getDesktopBridge()?.liturgiaLogos
  if (!api) return
  const result = await api.list()
  userLogos.value = (result.files ?? [])
    .map((file) => findLiturgyLogo(userLiturgyLogoId(file.fileName)))
    .filter((logo): logo is LiturgyLogo => Boolean(logo))
}

async function uploadLogo() {
  const api = getDesktopBridge()?.liturgiaLogos
  if (!api || uploading.value) return
  uploading.value = true
  uploadError.value = false
  try {
    const result = await api.importUser()
    if (result.ok) {
      await loadUserLogos()
      const id = userLiturgyLogoId(result.fileName)
      if (id) pickLogo(id)
    } else if (result.reason !== 'cancelled') {
      uploadError.value = true
    }
  } finally {
    uploading.value = false
  }
}

async function deleteUserLogo(logo: LiturgyLogo) {
  const api = getDesktopBridge()?.liturgiaLogos
  if (!api) return
  const confirmed = await appConfirm({
    title: t('liturgy.appearance.logoDeleteTitle', { name: logo.title }),
    message: t('liturgy.appearance.logoDeleteMessage'),
    confirmLabel: t('liturgy.appearance.logoDelete'),
    cancelLabel: t('liturgy.appearance.logoCancel'),
    danger: true,
  })
  if (!confirmed) return
  await api.deleteUser(logo.fileName)
  if (props.logo === logo.id) emit('update:logo', '')
  await loadUserLogos()
}

onMounted(() => {
  if (!isItem.value) void loadUserLogos()
})

const { t } = useI18n()

/** Fundos prontos para a linha (tons escuros que leem bem no tema). */
const BACKGROUND_PRESETS = ['#3a2a1e', '#1e3a5f', '#1f3d2b', '#3a2350', '#4a1f24'] as const
/** Fundo escolhido no seletor (não é o padrão nem um dos prontos). */
const isCustomBackground = computed(() =>
  Boolean(props.look.background) && !(BACKGROUND_PRESETS as readonly string[]).includes(props.look.background),
)

type CategoryToggle = 'bold' | 'uppercase' | 'showTime' | 'showSubtitle'
const toggles: { key: CategoryToggle; testId: string; label: string }[] = [
  { key: 'bold', testId: 'appearance-bold', label: 'liturgy.appearance.bold' },
  { key: 'uppercase', testId: 'appearance-uppercase', label: 'liturgy.appearance.uppercase' },
  { key: 'showTime', testId: 'appearance-show-time', label: 'liturgy.appearance.showTime' },
  { key: 'showSubtitle', testId: 'appearance-show-subtitle', label: 'liturgy.appearance.showSubtitle' },
]

function update(patch: Partial<LiturgyCategoryAppearance>) {
  emit('update:look', { ...props.look, ...patch })
}

function inputValue(event: Event): string {
  return (event.target as HTMLInputElement).value
}
</script>

<template>
  <div class="liturgy-appearance">
    <section class="liturgy-appearance__section">
      <h3 class="liturgy-appearance__title">
        <i
          class="ti"
          :class="isItem ? 'ti-palette' : 'ti-category'"
          aria-hidden="true"
        />
        {{ t(isItem ? 'liturgy.appearance.itemSection' : 'liturgy.appearance.categorySection') }}
      </h3>

      <div class="liturgy-appearance__row">
        <span class="liturgy-appearance__label">{{ t('liturgy.appearance.background') }}</span>
        <div class="liturgy-appearance__color">
          <div
            class="liturgy-appearance__presets"
            role="group"
            :aria-label="t('liturgy.appearance.background')"
          >
            <span class="liturgy-appearance__swatch-cell">
              <button
                type="button"
                class="liturgy-appearance__preset liturgy-appearance__preset--default"
                :class="{ 'is-active': !props.look.background }"
                :title="t('liturgy.appearance.default')"
                :aria-label="t('liturgy.appearance.default')"
                :aria-pressed="!props.look.background"
                data-testid="appearance-background-reset"
                @click="update({ background: '' })"
              />
              <span class="liturgy-appearance__caption">{{ t('liturgy.appearance.default') }}</span>
            </span>
            <button
              v-for="preset in BACKGROUND_PRESETS"
              :key="preset"
              type="button"
              class="liturgy-appearance__preset"
              :class="{ 'is-active': props.look.background === preset }"
              :style="{ background: preset }"
              :aria-label="`${t('liturgy.appearance.background')} ${preset}`"
              :aria-pressed="props.look.background === preset"
              :data-testid="`appearance-background-preset-${preset.slice(1)}`"
              @click="update({ background: preset })"
            />
            <span class="liturgy-appearance__swatch-cell">
              <input
                type="color"
                class="liturgy-appearance__custom"
                :class="{ 'is-active': isCustomBackground }"
                data-testid="appearance-background"
                :value="props.look.background || '#3a2a1e'"
                :title="t('liturgy.appearance.custom')"
                :aria-label="`${t('liturgy.appearance.background')}: ${t('liturgy.appearance.custom')}`"
                @input="update({ background: inputValue($event) })"
              >
              <span class="liturgy-appearance__caption">{{ t('liturgy.appearance.custom') }}</span>
            </span>
          </div>
        </div>
      </div>

      <div class="liturgy-appearance__row">
        <span class="liturgy-appearance__label">{{ t('liturgy.appearance.titleColor') }}</span>
        <div class="liturgy-appearance__color">
          <div
            class="liturgy-appearance__presets"
            role="group"
            :aria-label="t('liturgy.appearance.titleColor')"
          >
            <span class="liturgy-appearance__swatch-cell">
              <button
                type="button"
                class="liturgy-appearance__preset liturgy-appearance__preset--default"
                :class="{ 'is-active': !props.look.titleColor }"
                :title="t('liturgy.appearance.default')"
                :aria-label="`${t('liturgy.appearance.titleColor')}: ${t('liturgy.appearance.default')}`"
                :aria-pressed="!props.look.titleColor"
                data-testid="appearance-title-color-reset"
                @click="update({ titleColor: '' })"
              />
              <span class="liturgy-appearance__caption">{{ t('liturgy.appearance.default') }}</span>
            </span>
            <span class="liturgy-appearance__swatch-cell">
              <input
                type="color"
                class="liturgy-appearance__custom"
                :class="{ 'is-active': Boolean(props.look.titleColor) }"
                data-testid="appearance-title-color"
                :value="props.look.titleColor || '#ffffff'"
                :title="t('liturgy.appearance.custom')"
                :aria-label="`${t('liturgy.appearance.titleColor')}: ${t('liturgy.appearance.custom')}`"
                @input="update({ titleColor: inputValue($event) })"
              >
              <span class="liturgy-appearance__caption">{{ t('liturgy.appearance.custom') }}</span>
            </span>
          </div>
        </div>
      </div>

      <!-- Só categoria: formato do título e herança pelos itens. -->
      <template v-if="!isItem">
      <div class="liturgy-appearance__row">
        <span class="liturgy-appearance__label">{{ t('liturgy.appearance.align') }}</span>
        <div
          class="liturgy-appearance__segmented"
          role="group"
          :aria-label="t('liturgy.appearance.align')"
        >
          <button
            v-for="align in (['left', 'center'] as const)"
            :key="align"
            type="button"
            :data-testid="`appearance-align-${align}`"
            :aria-pressed="props.look.titleAlign === align"
            :class="{ 'is-active': props.look.titleAlign === align }"
            @click="update({ titleAlign: align })"
          >
            <i
              class="ti"
              :class="align === 'left' ? 'ti-align-left' : 'ti-align-center'"
              aria-hidden="true"
            />
            {{ t(`liturgy.appearance.align_${align}`) }}
          </button>
        </div>
      </div>

      <div class="liturgy-appearance__row">
        <span class="liturgy-appearance__label">{{ t('liturgy.appearance.size') }}</span>
        <div
          class="liturgy-appearance__segmented"
          role="group"
          :aria-label="t('liturgy.appearance.size')"
        >
          <button
            v-for="size in LITURGY_TITLE_SIZES"
            :key="size"
            type="button"
            :data-testid="`appearance-size-${size}`"
            :aria-pressed="props.look.titleSize === size"
            :class="{ 'is-active': props.look.titleSize === size }"
            @click="update({ titleSize: size })"
          >
            {{ t(`liturgy.appearance.size_${size}`) }}
          </button>
        </div>
      </div>

      <div class="liturgy-appearance__toggles">
        <label
          v-for="toggle in toggles"
          :key="toggle.key"
          class="liturgy-appearance__toggle"
        >
          <input
            type="checkbox"
            :data-testid="toggle.testId"
            :checked="props.look[toggle.key]"
            @change="update({ [toggle.key]: ($event.target as HTMLInputElement).checked })"
          >
          {{ t(toggle.label) }}
        </label>
      </div>
      <label class="liturgy-appearance__toggle liturgy-appearance__inherit">
        <input
          type="checkbox"
          data-testid="appearance-inherit"
          :checked="props.inherit"
          @change="emit('update:inherit', ($event.target as HTMLInputElement).checked)"
        >
        {{ t('liturgy.appearance.inherit') }}
      </label>
      <p class="liturgy-appearance__hint">
        {{ t('liturgy.appearance.inheritHint') }}
      </p>
      </template>
      <footer class="liturgy-appearance__footer">
        <span />
        <button
          type="button"
          class="liturgy-appearance__action liturgy-appearance__action--ghost"
          data-testid="appearance-category-reset"
          @click="emit('update:look', defaultCategoryAppearance())"
        >
          <i
            class="ti ti-restore"
            aria-hidden="true"
          />
          {{ t('liturgy.appearance.reset') }}
        </button>
      </footer>
    </section>

    <!-- Só categoria: logo do departamento ou um logo próprio do usuário. -->
    <section
      v-if="!isItem"
      class="liturgy-appearance__section"
      data-testid="appearance-logo-section"
    >
      <h3 class="liturgy-appearance__title">
        <i
          class="ti ti-photo"
          aria-hidden="true"
        />
        {{ t('liturgy.appearance.logo') }}
      </h3>
      <div class="liturgy-appearance__logo-current">
        <span
          class="liturgy-appearance__logo-chip liturgy-appearance__logo-chip--large"
          :class="{ 'is-empty': !currentLogoUrl }"
          :title="currentLogo?.title ?? ''"
        >
          <img
            v-if="currentLogoUrl"
            :src="currentLogoUrl"
            :alt="currentLogo?.title ?? props.logo"
            data-testid="appearance-logo-current"
          >
          <i
            v-else
            class="ti ti-photo-off"
            aria-hidden="true"
          />
        </span>
        <div class="liturgy-appearance__logo-info">
          <span class="liturgy-appearance__logo-title">
            {{ currentLogo?.title ?? t('liturgy.appearance.logoNone') }}
          </span>
          <div class="liturgy-appearance__logo-actions">
            <button
              type="button"
              class="liturgy-appearance__action liturgy-appearance__action--ghost"
              data-testid="appearance-logo-choose"
              :aria-expanded="logoPickerOpen"
              @click="logoPickerOpen = !logoPickerOpen"
            >
              <i
                class="ti ti-layout-grid"
                aria-hidden="true"
              />
              {{ t(props.logo ? 'liturgy.appearance.logoChange' : 'liturgy.appearance.logoChoose') }}
            </button>
            <button
              v-if="canUpload"
              type="button"
              class="liturgy-appearance__action liturgy-appearance__action--ghost"
              data-testid="appearance-logo-upload"
              :disabled="uploading"
              @click="uploadLogo"
            >
              <i
                class="ti ti-upload"
                aria-hidden="true"
              />
              {{ t('liturgy.appearance.logoUpload') }}
            </button>
            <button
              v-if="props.logo"
              type="button"
              class="liturgy-appearance__link"
              data-testid="appearance-logo-remove"
              @click="pickLogo('')"
            >
              {{ t('liturgy.appearance.logoRemove') }}
            </button>
          </div>
        </div>
      </div>
      <p
        v-if="uploadError"
        class="liturgy-appearance__hint liturgy-appearance__hint--error"
        role="alert"
      >
        {{ t('liturgy.appearance.logoUploadError') }}
      </p>
      <div
        v-if="logoPickerOpen"
        class="liturgy-appearance__logo-picker"
        data-testid="appearance-logo-picker"
      >
        <input
          v-model="logoQuery"
          type="search"
          class="liturgy-appearance__logo-search"
          data-testid="appearance-logo-search"
          :placeholder="t('liturgy.appearance.logoSearch')"
          :aria-label="t('liturgy.appearance.logoSearch')"
        >
        <template v-if="userLogoResults.length > 0">
          <span class="liturgy-appearance__logo-group">{{ t('liturgy.appearance.logoMine') }}</span>
          <div
            class="liturgy-appearance__logo-grid"
            role="listbox"
            :aria-label="t('liturgy.appearance.logoMine')"
          >
            <div
              v-for="logo in userLogoResults"
              :key="logo.id"
              class="liturgy-appearance__logo-cell"
            >
              <button
                type="button"
                role="option"
                class="liturgy-appearance__logo-option"
                :class="{ 'is-active': props.logo === logo.id }"
                :aria-selected="props.logo === logo.id"
                :title="logo.title"
                :data-testid="`appearance-logo-${logo.id}`"
                @click="pickLogo(logo.id)"
              >
                <span class="liturgy-appearance__logo-chip">
                  <img
                    :src="liturgyLogoUrl(logo.id) ?? ''"
                    :alt="logo.title"
                    loading="lazy"
                  >
                </span>
                <span class="liturgy-appearance__logo-name">{{ logo.title }}</span>
              </button>
              <button
                type="button"
                class="liturgy-appearance__logo-delete"
                :title="t('liturgy.appearance.logoDelete')"
                :aria-label="`${t('liturgy.appearance.logoDelete')}: ${logo.title}`"
                :data-testid="`appearance-logo-delete-${logo.fileName}`"
                @click="deleteUserLogo(logo)"
              >
                <i
                  class="ti ti-trash"
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>
        </template>
        <span class="liturgy-appearance__logo-group">{{ t('liturgy.appearance.logoDepartments') }}</span>
        <div
          class="liturgy-appearance__logo-grid"
          role="listbox"
          :aria-label="t('liturgy.appearance.logoDepartments')"
        >
          <button
            v-for="logo in logoResults"
            :key="logo.id"
            type="button"
            role="option"
            class="liturgy-appearance__logo-option"
            :class="{ 'is-active': props.logo === logo.id }"
            :aria-selected="props.logo === logo.id"
            :title="logo.title"
            :data-testid="`appearance-logo-${logo.id}`"
            @click="pickLogo(logo.id)"
          >
            <span class="liturgy-appearance__logo-chip">
              <img
                :src="liturgyLogoUrl(logo.id) ?? ''"
                :alt="logo.title"
                loading="lazy"
              >
            </span>
            <span class="liturgy-appearance__logo-name">{{ logo.title }}</span>
          </button>
          <p
            v-if="logoResults.length === 0"
            class="liturgy-appearance__hint"
          >
            {{ t('liturgy.appearance.logoEmpty', { total: LITURGY_LOGOS.length }) }}
          </p>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped lang="scss">
.liturgy-appearance {
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
  min-width: min(34rem, 80vw);
  color: var(--ds-color-on-surface);
}

.liturgy-appearance__section {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  padding: 0.9rem 1rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 10%, transparent);
  border-radius: 0.75rem;
  background: color-mix(in srgb, var(--ds-color-on-surface) 3%, transparent);
}

.liturgy-appearance__title {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0;
  font-size: 0.95rem;
  color: var(--ds-color-primary);

  .ti {
    font-size: 1.1rem;
  }
}

.liturgy-appearance__hint {
  margin: 0;
  font-size: 0.8rem;
  opacity: 0.7;
}

.liturgy-appearance__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.liturgy-appearance__label {
  font-size: 0.88rem;
}

.liturgy-appearance__logo-current {
  display: flex;
  align-items: center;
  gap: 1rem;
}

.liturgy-appearance__logo-info {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  min-width: 0;
}

.liturgy-appearance__logo-title {
  font-size: 0.9rem;
  font-weight: 600;
}

.liturgy-appearance__logo-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.liturgy-appearance__logo-group {
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  opacity: 0.7;
}

.liturgy-appearance__logo-cell {
  position: relative;
}

.liturgy-appearance__logo-cell .liturgy-appearance__logo-option {
  width: 100%;
}

.liturgy-appearance__logo-delete {
  position: absolute;
  top: 0.15rem;
  right: 0.15rem;
  display: grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: color-mix(in srgb, var(--ds-color-surface, #1e1e1e) 85%, transparent);
  color: var(--ds-color-error, #ef5350);
  cursor: pointer;
  font-size: 0.85rem;
}

.liturgy-appearance__hint--error {
  color: var(--ds-color-error, #ef5350);
  opacity: 1;
}

/* Logos oficiais são feitos para fundo claro: ficam sobre um cartão branco. */
.liturgy-appearance__logo-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 4.5rem;
  height: 2.6rem;
  padding: 0.2rem 0.35rem;
  border-radius: 0.45rem;
  background: #fff;
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--ds-color-on-surface) 12%, transparent);

  img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
  }

  &--large {
    width: 7rem;
    height: 4rem;
    padding: 0.35rem 0.5rem;
  }

  &.is-empty {
    background: color-mix(in srgb, var(--ds-color-on-surface) 6%, transparent);
    color: color-mix(in srgb, var(--ds-color-on-surface) 45%, transparent);
    font-size: 1.4rem;
  }
}

.liturgy-appearance__logo-picker {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.7rem;
  border-radius: 0.6rem;
  background: color-mix(in srgb, var(--ds-color-on-surface) 4%, transparent);
}

.liturgy-appearance__logo-search {
  width: 100%;
  padding: 0.4rem 0.6rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 20%, transparent);
  border-radius: 0.45rem;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.85rem;
}

.liturgy-appearance__logo-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr));
  gap: 0.5rem;
  max-height: 16rem;
  overflow-y: auto;
  padding: 0.15rem;
}

.liturgy-appearance__logo-option {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.3rem;
  padding: 0.4rem 0.3rem;
  border: 1px solid transparent;
  border-radius: 0.5rem;
  background: transparent;
  color: inherit;
  cursor: pointer;

  .liturgy-appearance__logo-chip {
    width: 100%;
    height: 3.4rem;
  }

  &:hover {
    background: color-mix(in srgb, var(--ds-color-on-surface) 6%, transparent);
  }

  &.is-active {
    border-color: var(--ds-color-primary);
    background: color-mix(in srgb, var(--ds-color-primary) 12%, transparent);
  }
}

.liturgy-appearance__logo-name {
  font-size: 0.7rem;
  line-height: 1.15;
  text-align: center;
  opacity: 0.85;
}

.liturgy-appearance__presets {
  display: inline-flex;
  align-items: flex-start;
  gap: 0.4rem;
}

/* Bolinha/seletor com a legenda embaixo, no fluxo (não encavala). */
.liturgy-appearance__swatch-cell {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 0.4rem;
  min-width: 2.2rem;
}

.liturgy-appearance__caption {
  font-size: 0.62rem;
  line-height: 1;
  white-space: nowrap;
  opacity: 0.65;
  pointer-events: none;
}

.liturgy-appearance__preset--default {
  background:
    linear-gradient(135deg, transparent 45%, color-mix(in srgb, var(--ds-color-on-surface) 45%, transparent) 46% 54%, transparent 55%),
    var(--ds-color-surface-card, #242424);
}

input[type='color'].liturgy-appearance__custom.is-active {
  outline: 2px solid var(--ds-color-primary);
  outline-offset: 2px;
}

.liturgy-appearance__preset {
  width: 1.5rem;
  height: 1.5rem;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 28%, transparent);
  border-radius: 50%;
  cursor: pointer;
  transition: transform 120ms ease;

  &:hover {
    transform: scale(1.12);
  }

  &.is-active {
    outline: 2px solid var(--ds-color-primary);
    outline-offset: 2px;
  }
}

.liturgy-appearance__color {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
}

input[type='color'] {
  width: 2.2rem;
  height: 1.7rem;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 20%, transparent);
  border-radius: 0.4rem;
  background: transparent;
  cursor: pointer;
}

.liturgy-appearance__segmented {
  display: inline-flex;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 16%, transparent);
  border-radius: 999px;

  button {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.35rem 0.8rem;
    border: 0;
    background: transparent;
    color: inherit;
    font-size: 0.82rem;
    cursor: pointer;

    &:hover {
      background: color-mix(in srgb, var(--ds-color-on-surface) 8%, transparent);
    }

    &.is-active {
      background: color-mix(in srgb, var(--ds-color-primary) 26%, transparent);
      color: var(--ds-color-primary);
      font-weight: 700;
    }
  }
}

.liturgy-appearance__toggles {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.45rem 1rem;
}

.liturgy-appearance__inherit {
  padding-top: 0.65rem;
  border-top: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 10%, transparent);
  font-weight: 600;
}

.liturgy-appearance__toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.86rem;
  cursor: pointer;

  input {
    accent-color: var(--ds-color-primary);
    width: 1rem;
    height: 1rem;
  }
}

.liturgy-appearance__types {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.45rem 1rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.liturgy-appearance__type {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.liturgy-appearance__type-name {
  flex: 1;
  font-size: 0.86rem;
}

.liturgy-appearance__link {
  border: 0;
  background: transparent;
  color: var(--ds-color-primary);
  font-size: 0.78rem;
  cursor: pointer;

  &:disabled {
    opacity: 0.35;
    cursor: default;
  }
}

.liturgy-appearance__footer {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
}

.liturgy-appearance__action {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.5rem 0.95rem;
  border: 1px solid color-mix(in srgb, var(--ds-color-primary) 45%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--ds-color-primary) 14%, transparent);
  color: var(--ds-color-primary);
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    background: color-mix(in srgb, var(--ds-color-primary) 24%, transparent);
  }

  &--ghost {
    border-color: color-mix(in srgb, var(--ds-color-on-surface) 18%, transparent);
    background: transparent;
    color: inherit;
  }
}
</style>


<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { loadLocale } from "@plugins/i18n";

import { GlassCard } from "@design-system/index";
import { getDesktopBridge, isDesktopApp } from "@shared/services/desktop-bridge";
import { USER_PREFERENCE_KEYS } from "@shared/constants/storage-keys";
import { useUpdateChecker } from "@shared/composables/useUpdateChecker";
import { useAppDowngrade } from "@shared/composables/useAppDowngrade";
import { appConfirm } from "@shared/composables/useAppConfirm";
import {
  getUserPreference,
  setUserPreference,
} from "@shared/services/user-preferences";
import DiagnosticsCard from "../components/DiagnosticsCard.vue";
import ReportProblemCard from "../components/ReportProblemCard.vue";
import { ensureCatalogForLocale } from "@modules/starting/services/catalog-locale-service";
import LibrasAppearanceDialog from "@modules/libras/components/LibrasAppearanceDialog.vue";
import {
  isLibrasEnabled,
  isLibrasAvailable,
  setLibrasEnabled,
  getLibrasAvatar,
  setLibrasAvatar,
  type LibrasAvatar,
  getLibrasRegionalism,
  setLibrasRegionalism,
  type LibrasRegionalism,
  isLibrasSubtitleEnabled,
  setLibrasSubtitleEnabled,
  getLibrasSpeed,
  setLibrasSpeed,
  getLibrasAppearance,
  setLibrasAppearance,
  type LibrasAppearance,
} from "@modules/libras/services/libras-preferences";

const librasAvailable = isLibrasAvailable();
const librasOn = ref(isLibrasEnabled());
const librasAvatar = ref<LibrasAvatar>(getLibrasAvatar());
const librasSubtitle = ref(isLibrasSubtitleEnabled());
const librasRegionalism = ref<LibrasRegionalism>(getLibrasRegionalism());
const librasSpeed = ref(getLibrasSpeed());
const librasAppearanceOpen = ref(false);
const librasAppearance = ref<LibrasAppearance>(getLibrasAppearance());

function onLibrasAppearanceUpdate(next: LibrasAppearance) {
  librasAppearance.value = setLibrasAppearance(next);
}

const { t, locale } = useI18n();
const catalogSyncState = ref<"idle" | "syncing" | "done" | "error">("idle");
/** 0–100 do download do catálogo do idioma (0 = nada concluído ainda). */
const catalogSyncProgress = ref(0);

const {
  checkForUpdates,
  isChecking,
  hasUpdate,
  newVersion,
  error: updateError,
  hasChecked,
} = useUpdateChecker();

const SUPPORTED_LOCALES = [
  { value: "pt-BR", labelKey: "settings.general.languagePortuguese" },
  { value: "en", labelKey: "settings.general.languageEnglish" },
  { value: "es", labelKey: "settings.general.languageSpanish" },
  { value: "ru", labelKey: "settings.general.languageRussian" },
  { value: "uk", labelKey: "settings.general.languageUkrainian" },
  { value: "fr", labelKey: "settings.general.languageFrench" },
  { value: "ja", labelKey: "settings.general.languageJapanese" },
  { value: "ko", labelKey: "settings.general.languageKorean" },
  { value: "zh", labelKey: "settings.general.languageChinese" },
  { value: "tr", labelKey: "settings.general.languageTurkish" },
  { value: "ar", labelKey: "settings.general.languageArabic" },
  { value: "hi", labelKey: "settings.general.languageHindi" },
  { value: "it", labelKey: "settings.general.languageItalian" },
  { value: "nl", labelKey: "settings.general.languageDutch" },
  { value: "pl", labelKey: "settings.general.languagePolish" },
] as const;

const currentLanguage = ref(
  getUserPreference<string>(USER_PREFERENCE_KEYS.language, "pt-BR") ?? "pt-BR",
);

/** Seletor nativo de idioma. */
function selectLanguage(lang: string) {
  void changeLanguage(lang);
}

/** Ordem D2 da SPEC-locale-hot-reload: download do catálogo do idioma alvo
 * PRIMEIRO, persistir o idioma DEPOIS, reload do renderer por último. O guard
 * de ensureCatalogForLocale compara com getCurrentApiPrefix(), que lê a
 * preferência persistida — persistir antes = early-return = download nunca
 * roda (causa do "tem que fechar e abrir denovo", app#locale-hot-reload).
 * Falha de rede = rollback real: nada persistido, UI fica no idioma antigo. */
let languageSwitchBusy = false;
async function changeLanguage(lang: string) {
  if (languageSwitchBusy) return;
  languageSwitchBusy = true;
  try {
    // D4: no-op re-clicar o idioma ativo (nada a baixar nem recarregar).
    if (lang === currentLanguage.value) return;
    catalogSyncState.value = "syncing";
    catalogSyncProgress.value = 0;
    await ensureCatalogForLocale(lang, (progress) => {
      catalogSyncProgress.value = progress;
    });
    setUserPreference(USER_PREFERENCE_KEYS.language, lang);
    currentLanguage.value = lang;
    // S4: locales != pt-BR são chunks lazy — merge ANTES do reload para que
    // o próximo boot já renderize no idioma alvo (sem piscar em fallback).
    await loadLocale(lang);
    locale.value = lang;
    // D1: reload controlado do renderer (precedente runFirstBoot) — zera as
    // consts de módulo (ex.: BOOKS_FILE da bíblia) e recarrega os stores com
    // os índices do novo idioma. Não chega aqui se o download falhou.
    window.location.reload();
  } catch {
    catalogSyncState.value = "error";
    // rollback: locale/currentLanguage ficam no idioma antigo (D2).
  } finally {
    languageSwitchBusy = false;
  }
}

async function handleCheckUpdate() {
  await checkForUpdates();
}

const {
  previousVersion,
  status: downgradeStatus,
  progress: downgradeProgress,
  errorCode: downgradeError,
  loadPreviousVersion,
  startDowngrade,
  installDowngrade,
} = useAppDowngrade();

const downgradeBusy = computed(() => downgradeStatus.value === "downloading");

onMounted(() => {
  if (isDesktopApp()) void loadPreviousVersion();
});

async function handleDowngrade() {
  const version = previousVersion.value;
  if (!version || downgradeBusy.value) return;
  const confirmed = await appConfirm({
    title: t("settings.general.downgradeConfirmTitle", { version }),
    message: t("settings.general.downgradeConfirmMessage", { version }),
    confirmLabel: t("settings.general.downgradeConfirmAction"),
    cancelLabel: t("settings.general.downgradeCancel"),
  });
  if (!confirmed) return;
  await startDowngrade();
}

async function handleInstallDowngrade() {
  const confirmed = await appConfirm({
    title: t("settings.general.downgradeInstallTitle", { version: previousVersion.value }),
    message: t("settings.general.downgradeInstallMessage"),
    confirmLabel: t("settings.general.downgradeInstall"),
    cancelLabel: t("settings.general.downgradeCancel"),
  });
  if (confirmed) installDowngrade();
}

/** Consulta pós-aceite do EULA (CDC/LGPD): dialog read-only versionado no main. */
function openEula() {
  getDesktopBridge()?.eula?.open(locale.value);
}
</script>

<template>
  <div class="general-settings">
    <!-- Atualizações -->
    <GlassCard class="general-settings__card" elevated>
      <div class="general-settings__accent" aria-hidden="true" />

      <div class="general-settings__header">
        <div class="general-settings__heading">
          <i
            class="ti ti-refresh-dot general-settings__icon"
            aria-hidden="true"
          />
          <h3 class="general-settings__title">
            {{ t("settings.general.updateTitle") }}
          </h3>
        </div>
      </div>

      <p class="general-settings__hint">
        {{ t("settings.general.updateHint") }}
      </p>

      <button
        type="button"
        class="general-settings__btn general-settings__btn--primary"
        :disabled="!isDesktopApp() || isChecking"
        @click="handleCheckUpdate"
      >
        <i class="ti ti-cloud-download" aria-hidden="true" />
        {{
          isChecking
            ? t("settings.general.checking")
            : t("settings.general.checkUpdate")
        }}
      </button>

      <p
        v-if="hasUpdate"
        class="general-settings__status general-settings__status--success"
      >
        <i class="ti ti-circle-check" aria-hidden="true" />
        {{ t("settings.general.updateAvailable", { version: newVersion }) }}
      </p>
      <p
        v-else-if="updateError"
        class="general-settings__status general-settings__status--error"
      >
        <i class="ti ti-alert-circle" aria-hidden="true" />
        {{ t("settings.general.updateError") }}
      </p>
      <p
        v-else-if="hasChecked && !isChecking"
        class="general-settings__status general-settings__status--info"
      >
        <i class="ti ti-check" aria-hidden="true" />
        {{ t("settings.general.updateNotAvailable") }}
      </p>

      <p v-if="!isDesktopApp()" class="general-settings__desktop-only">
        {{ t("settings.general.updateDesktopOnly") }}
      </p>

      <!-- Usar versão anterior (downgrade) -->
      <div
        v-if="isDesktopApp() && previousVersion"
        class="general-settings__downgrade"
        data-testid="downgrade-section"
      >
        <p class="general-settings__downgrade-title">
          <i class="ti ti-history" aria-hidden="true" />
          {{ t("settings.general.downgradeTitle") }}
        </p>
        <p class="general-settings__hint">
          {{ t("settings.general.downgradeHint", { version: previousVersion }) }}
        </p>
        <button
          v-if="downgradeStatus === 'downloaded'"
          type="button"
          class="general-settings__btn general-settings__btn--primary"
          data-testid="downgrade-install-btn"
          @click="handleInstallDowngrade"
        >
          <i class="ti ti-refresh" aria-hidden="true" />
          {{ t("settings.general.downgradeInstall") }}
        </button>
        <button
          v-else
          type="button"
          class="general-settings__btn general-settings__btn--danger"
          data-testid="downgrade-btn"
          :disabled="downgradeBusy"
          @click="handleDowngrade"
        >
          <i class="ti ti-arrow-back-up" aria-hidden="true" />
          {{
            downgradeBusy
              ? t("settings.general.downgradeDownloading", { progress: downgradeProgress })
              : t("settings.general.downgradeAction", { version: previousVersion })
          }}
        </button>
        <p
          v-if="downgradeStatus === 'manual'"
          class="general-settings__status general-settings__status--info"
        >
          <i class="ti ti-info-circle" aria-hidden="true" />
          {{ t("settings.general.downgradeManual") }}
        </p>
        <p
          v-else-if="downgradeStatus === 'error'"
          class="general-settings__status general-settings__status--error"
          data-testid="downgrade-error"
        >
          <i class="ti ti-alert-circle" aria-hidden="true" />
          {{
            downgradeError === "dev"
              ? t("settings.general.downgradeDevOnly")
              : t("settings.general.downgradeError")
          }}
        </p>
      </div>
    </GlassCard>

    <!-- Idioma -->
    <GlassCard class="general-settings__card" elevated>
      <div class="general-settings__accent" aria-hidden="true" />

      <div class="general-settings__header">
        <div class="general-settings__heading">
          <i class="ti ti-world general-settings__icon" aria-hidden="true" />
          <h3 class="general-settings__title">
            {{ t("settings.general.languageTitle") }}
          </h3>
        </div>
      </div>

      <p class="general-settings__hint">
        {{ t("settings.general.languageHint") }}
      </p>

      <!-- Seletor nativo: sem overlay/clip, acessível por padrão. -->
      <select
        class="general-settings__lang-select-native"
        :value="currentLanguage"
        :disabled="catalogSyncState === 'syncing'"
        :aria-label="t('settings.general.languageHint')"
        @change="selectLanguage(($event.target as HTMLSelectElement).value)"
      >
        <option
          v-for="lang in SUPPORTED_LOCALES"
          :key="lang.value"
          :value="lang.value"
        >
          {{ t(lang.labelKey) }}
        </option>
      </select>

      <!-- D3 SPEC-locale-hot-reload: feedback do download do catálogo -->
      <div
        v-if="catalogSyncState === 'syncing'"
        class="general-settings__lang-sync-box"
      >
        <p
          class="general-settings__hint general-settings__lang-sync"
          data-testid="language-sync-downloading"
          role="status"
        >
          {{ t("settings.general.languageSyncDownloading") }}
        </p>
        <div class="general-settings__lang-progress-row">
          <div
            class="general-settings__lang-progress"
            :class="{
              'general-settings__lang-progress--indeterminate':
                catalogSyncProgress <= 0,
            }"
            data-testid="language-sync-progress"
            role="progressbar"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="
              catalogSyncProgress > 0 ? catalogSyncProgress : undefined
            "
            :aria-label="t('settings.general.languageSyncDownloading')"
          >
            <div
              class="general-settings__lang-progress-fill"
              :style="
                catalogSyncProgress > 0
                  ? { width: `${catalogSyncProgress}%` }
                  : undefined
              "
            />
          </div>
          <span
            v-if="catalogSyncProgress > 0"
            class="general-settings__lang-progress-label"
            data-testid="language-sync-percent"
            >{{ catalogSyncProgress }}%</span
          >
        </div>
      </div>
      <div
        v-else-if="catalogSyncState === 'error'"
        class="general-settings__lang-sync-error"
        data-testid="language-sync-error"
        role="alert"
      >
        <span>{{ t("settings.general.languageSyncErrorTitle") }}</span>
        <button
          type="button"
          class="general-settings__lang-sync-retry"
          @click="changeLanguage(currentLanguage === 'es' ? 'pt-BR' : 'es')"
        >
          {{ t("settings.general.languageSyncRetry") }}
        </button>
      </div>
    </GlassCard>

    <!-- Termos de Uso (EULA) — consulta pós-aceite (CDC/LGPD) -->
    <GlassCard v-if="isDesktopApp()" class="general-settings__card" elevated>
      <div class="general-settings__accent" aria-hidden="true" />

      <div class="general-settings__header">
        <div class="general-settings__heading">
          <i
            class="ti ti-file-text general-settings__icon"
            aria-hidden="true"
          />
          <h3 class="general-settings__title">
            {{ t("settings.general.eulaTitle") }}
          </h3>
        </div>
      </div>

      <p class="general-settings__hint">
        {{ t("settings.general.eulaHint") }}
      </p>

      <button
        type="button"
        class="general-settings__btn general-settings__btn--primary"
        data-testid="eula-open-btn"
        :title="t('settings.general.eulaHint')"
        @click="openEula"
      >
        <i class="ti ti-file-text" aria-hidden="true" />
        {{ t("settings.general.eulaTitle") }}
      </button>
    </GlassCard>

    <!-- Libras — só com interface em pt-BR (línguas de sinais de outros países são diferentes) -->
    <GlassCard v-if="librasAvailable" class="general-settings__card" elevated>
      <div class="general-settings__accent" aria-hidden="true" />

      <div class="general-settings__header">
        <div class="general-settings__heading">
          <i
            class="ti ti-sign-language general-settings__icon"
            aria-hidden="true"
          />
          <h3 class="general-settings__title">
            {{ t("settings.general.librasTitle") }}
          </h3>
        </div>
      </div>

      <p class="general-settings__hint">
        {{ t("settings.general.librasHint") }}
      </p>

      <label
        class="general-settings__libras-row"
        data-testid="libras-toggle-row"
      >
        <input
          v-model="librasOn"
          type="checkbox"
          data-testid="libras-toggle"
          @change="setLibrasEnabled(librasOn)"
        />
        <span>{{ t("settings.general.librasToggleLabel") }}</span>
      </label>

      <label
        v-if="librasOn"
        class="general-settings__libras-row"
        data-testid="libras-subtitle-row"
      >
        <input
          v-model="librasSubtitle"
          type="checkbox"
          data-testid="libras-subtitle-toggle"
          @change="setLibrasSubtitleEnabled(librasSubtitle)"
        />
        <span>Legendas do intérprete</span>
      </label>

      <label
        v-if="librasOn"
        class="general-settings__libras-row"
        data-testid="libras-avatar-row"
      >
        <span>{{ t("settings.general.librasAvatarLabel") }}</span>
        <select
          v-model="librasAvatar"
          data-testid="libras-avatar-select"
          @change="setLibrasAvatar(librasAvatar)"
        >
          <option value="icaro">
            {{ t("settings.general.librasAvatarIcaro") }}
          </option>
          <option value="hozana">
            {{ t("settings.general.librasAvatarHozana") }}
          </option>
          <option value="guga">
            {{ t("settings.general.librasAvatarGuga") }}
          </option>
        </select>
      </label>

      <label
        v-if="librasOn"
        class="general-settings__libras-row"
        data-testid="libras-regionalism-row"
      >
        <span>Regionalismo Libras</span>
        <select
          v-model="librasRegionalism"
          data-testid="libras-regionalism-select"
          @change="setLibrasRegionalism(librasRegionalism)"
        >
          <option value="default">Padrão BR</option>
          <option value="nordeste">Nordeste</option>
          <option value="sul">Sul</option>
          <option value="sudeste">Sudeste</option>
          <option value="norte">Norte</option>
          <option value="centro-oeste">Centro-Oeste</option>
        </select>
      </label>

      <label
        v-if="librasOn"
        class="general-settings__libras-row"
        data-testid="libras-speed-row"
      >
        <span>Velocidade do intérprete</span>
        <select
          v-model="librasSpeed"
          data-testid="libras-speed-select"
          @change="setLibrasSpeed(Number(librasSpeed))"
        >
          <option :value="0.5">Lenta (0.5×)</option>
          <option :value="0.75">0.75×</option>
          <option :value="1">Normal (1×)</option>
          <option :value="1.25">1.25×</option>
          <option :value="1.5">Rápida (1.5×)</option>
          <option :value="2">Muito rápida (2×)</option>
          <option :value="2.5">2.5×</option>
          <option :value="3">Máxima (3×)</option>
        </select>
      </label>

      <div
        v-if="librasOn"
        class="general-settings__libras-row general-settings__libras-row--action"
      >
        <button
          type="button"
          class="general-settings__btn"
          data-testid="libras-customize-btn"
          @click="librasAppearanceOpen = true"
        >
          <i
            class="ti ti-adjustments-horizontal"
            aria-hidden="true"
          />
          {{ t("settings.general.librasCustomizeButton") }}
        </button>
      </div>

      <LibrasAppearanceDialog
        :open="librasAppearanceOpen"
        :appearance="librasAppearance"
        @close="librasAppearanceOpen = false"
        @update:appearance="onLibrasAppearanceUpdate"
      />
    </GlassCard>

    <DiagnosticsCard />
    <ReportProblemCard />
  </div>
</template>

<style scoped lang="scss">
.general-settings {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  width: 100%;
  max-width: 64rem;
  margin: 0 auto;
  padding-bottom: 1.5rem;
}

.general-settings__card {
  position: relative;
  /* NÃO clipar: dropdown de idioma (menu absolute) vaza o card. O accent
     de 4px é absoluto dentro dos limites — não vaza sem o hidden. */
  overflow: visible;
}

/* Card do idioma acima dos vizinhos — o popup do <select> nativo no
   Electron pinta no layer da página e o card seguinte (Libras) o cobria.
   z-index permanente no card do idioma (barato e estável). */
.general-settings__card:has(.general-settings__lang-select-native) {
  z-index: 50;
}

.general-settings__accent {
  position: absolute;
  top: 0;
  left: 0;
  width: 4px;
  height: 100%;
  background: var(--ds-color-primary);
  opacity: 0.8;
}

.general-settings__accent--danger {
  background: rgb(var(--v-theme-error));
}

.general-settings__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.75rem;
}

.general-settings__heading {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.general-settings__icon {
  font-size: 28px;
  line-height: 1;
  color: var(--ds-color-primary);
}

.general-settings__accent--danger
  ~ .general-settings__header
  .general-settings__icon {
  color: rgb(var(--v-theme-error));
}

.general-settings__title {
  margin: 0;
  color: var(--ds-color-on-surface);
  font-size: 1.25rem;
  font-weight: 700;
}

.general-settings__hint {
  margin: 0 0 1rem;
  color: var(--ds-color-on-surface-variant);
  font-size: 0.875rem;
  line-height: 1.5;
  opacity: 0.85;
}

/* Botões */
.general-settings__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.625rem 1.5rem;
  border: none;
  border-radius: var(--ds-radius-full);
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
  cursor: pointer;
  transition:
    background-color 200ms ease,
    transform 150ms ease,
    opacity 150ms ease;

  .ti {
    font-size: 20px;
    line-height: 1;
  }

  &:active:not(:disabled) {
    transform: scale(0.96);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.general-settings__btn--primary {
  border: 1px solid color-mix(in srgb, var(--ds-color-primary) 28%, transparent);
  background: color-mix(in srgb, var(--ds-color-primary) 12%, transparent);
  color: var(--ds-color-primary);

  &:hover:not(:disabled) {
    background: color-mix(in srgb, var(--ds-color-primary) 22%, transparent);
  }
}

.general-settings__btn--danger {
  border: 1px solid
    color-mix(in srgb, rgb(var(--v-theme-error)) 28%, transparent);
  background: color-mix(in srgb, rgb(var(--v-theme-error)) 12%, transparent);
  color: rgb(var(--v-theme-error));

  &:hover:not(:disabled) {
    background: color-mix(in srgb, rgb(var(--v-theme-error)) 22%, transparent);
  }
}

/* Diagnóstico (card próprio — reusa classes general-settings) */
.general-settings__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.625rem;
  margin-top: 0.75rem;
}

.general-settings__path {
  display: block;
  margin-top: 0.5rem;
  overflow-wrap: anywhere;
  font-size: 0.75rem;
  color: var(--ds-color-on-surface-variant);
}

/* Idioma — seletor */
.general-settings__libras-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  font-size: 0.9375rem;
  color: var(--ds-color-on-surface);
  cursor: pointer;
}

.general-settings__libras-row--action {
  margin-top: 0.35rem;
  cursor: default;
}

.general-settings__libras-row--action .general-settings__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
}

.general-settings__libras-row input {
  width: 1.125rem;
  height: 1.125rem;
  accent-color: var(--ds-color-primary);
  cursor: pointer;
}

/* Select de avatar: herda fundo escuro do tema (default UA = branco/letra branca) */
.general-settings__libras-row select {
  padding: 0.375rem 0.75rem;
  color: var(--ds-color-on-surface);
  background-color: var(
    --ds-color-surface-container,
    rgba(255, 255, 255, 0.08)
  );
  border: 1px solid var(--ds-color-outline, rgba(255, 255, 255, 0.25));
  border-radius: 8px;
  cursor: pointer;
}

.general-settings__libras-row select option {
  color: #1a1a1a;
  background-color: #ffffff;
}

.general-settings__lang-options {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.general-settings__sync-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.general-settings__lang-btn {
  padding: 0.5rem 1.25rem;
  border: 1px solid
    color-mix(in srgb, var(--ds-color-on-surface) 12%, transparent);
  border-radius: var(--ds-radius-full);
  background: transparent;
  color: var(--ds-color-on-surface-variant);
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 200ms ease,
    border-color 200ms ease,
    color 200ms ease;

  &:hover {
    background: color-mix(in srgb, var(--ds-color-on-surface) 6%, transparent);
  }
}

.general-settings__lang-btn--active {
  border-color: var(--ds-color-primary);
  background: color-mix(in srgb, var(--ds-color-primary) 12%, transparent);
  color: var(--ds-color-primary);
}

/* Seletor premium de idioma (dropdown custom glass). */
/* Seletor nativo de idioma — sem overlay, sem clipping. */
.general-settings__lang-select-native {
  width: min(320px, 100%);
  padding: 0.75rem 1rem;
  border: 1px solid
    color-mix(in srgb, var(--ds-color-on-surface) 12%, transparent);
  border-radius: var(--ds-radius-md, 0.75rem);
  background: color-mix(in srgb, var(--ds-color-on-surface) 4%, transparent);
  color: var(--ds-color-on-surface);
  font-size: 0.9375rem;
  font-weight: 500;
  cursor: pointer;
  appearance: none;
  background-image:
    linear-gradient(
      45deg,
      transparent 50%,
      var(--ds-color-on-surface-variant) 50%
    ),
    linear-gradient(
      135deg,
      var(--ds-color-on-surface-variant) 50%,
      transparent 50%
    );
  background-position:
    calc(100% - 18px) calc(50% + 2px),
    calc(100% - 13px) calc(50% + 2px);
  background-size:
    5px 5px,
    5px 5px;
  background-repeat: no-repeat;

  &:hover,
  &:focus-visible {
    border-color: color-mix(in srgb, var(--ds-color-primary) 55%, transparent);
    box-shadow: 0 0 0 3px
      color-mix(in srgb, var(--ds-color-primary) 14%, transparent);
    outline: none;
  }

  &:disabled {
    opacity: 0.6;
    cursor: wait;
  }

  option {
    background: var(--ds-color-card, var(--ds-color-surface, #17171c));
    color: var(--ds-color-on-surface);
  }
}

/* Status */
.general-settings__status {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0.75rem 0 0;
  font-size: 0.875rem;
  font-weight: 500;

  .ti {
    font-size: 18px;
    line-height: 1;
  }
}

.general-settings__status--success {
  color: #4caf50;
}

.general-settings__status--error {
  color: rgb(var(--v-theme-error));
}

.general-settings__status--info {
  color: var(--ds-color-on-surface-variant);
  opacity: 0.8;
}

.general-settings__downgrade {
  margin-top: 1.25rem;
  padding-top: 1rem;
  border-top: 1px solid color-mix(in srgb, var(--ds-color-on-surface) 10%, transparent);
}

.general-settings__downgrade-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0 0 0.25rem;
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--ds-color-on-surface);

  .ti {
    font-size: 18px;
    color: var(--ds-color-primary);
  }
}

.general-settings__desktop-only {
  margin: 0.5rem 0 0;
  color: var(--ds-color-on-surface-variant);
  font-size: 0.75rem;
  opacity: 0.6;
}

.clear-confirm {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.5rem;
}

.clear-confirm__backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  background: rgb(0 0 0 / 45%);
}

.clear-confirm__panel {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 26rem;
  padding: 1.5rem;
  border-radius: var(--ds-radius-lg, 0.75rem 0 0.75rem 0);
  border: 1px solid var(--ds-color-outline-strong, rgb(255 255 255 / 8%));
  background: var(--ds-color-surface-elevated, #1e1e1e);
  box-shadow: 0 24px 48px rgb(0 0 0 / 40%);
}

.clear-confirm__title {
  margin: 0 0 0.75rem;
  color: var(--ds-color-on-surface);
  font-size: 18px;
  font-weight: 600;
  line-height: 28px;
}

.clear-confirm__text {
  margin: 0;
  color: var(--ds-color-on-surface-variant);
  font-size: 14px;
  line-height: 20px;
}

.clear-confirm__check {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  margin-top: 1.25rem;
  color: var(--ds-color-on-surface);
  font-size: 14px;
  line-height: 20px;
  cursor: pointer;
}

.clear-confirm__checkbox {
  flex-shrink: 0;
  width: 1.125rem;
  height: 1.125rem;
  margin-top: 0.125rem;
  accent-color: rgb(var(--v-theme-error));
  cursor: pointer;
}

.clear-confirm__actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-top: 1.5rem;
}

.clear-confirm__btn {
  height: 2.25rem;
  padding: 0 1rem;
  border: 0;
  border-radius: var(--ds-radius-md, 0.5rem 0 0.5rem 0);
  background: color-mix(in srgb, var(--ds-color-on-surface) 6%, transparent);
  color: var(--ds-color-on-surface);
  cursor: pointer;
  font-size: 14px;
  font-weight: 500;
  transition:
    background-color 200ms ease,
    opacity 150ms ease;

  &:hover:not(:disabled) {
    background: color-mix(in srgb, var(--ds-color-on-surface) 12%, transparent);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  &--danger {
    background: color-mix(
      in srgb,
      var(--ds-color-error, #ffb4ab) 18%,
      transparent
    );
    color: var(--ds-color-error, #ffb4ab);

    &:hover:not(:disabled) {
      background: color-mix(
        in srgb,
        var(--ds-color-error, #ffb4ab) 28%,
        transparent
      );
    }
  }
}
/* Loading da troca de idioma: barra animada até o 1º arquivo, depois % real. */
.general-settings__lang-sync-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 12px;
}

.general-settings__lang-sync-box .general-settings__lang-sync {
  margin: 0;
}

.general-settings__lang-progress-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.general-settings__lang-progress {
  position: relative;
  flex: 1;
  height: 6px;
  overflow: hidden;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ds-color-primary) 16%, transparent);
}

.general-settings__lang-progress-fill {
  height: 100%;
  width: 0;
  border-radius: inherit;
  background: var(--ds-color-primary);
  transition: width 0.3s ease;
}

.general-settings__lang-progress--indeterminate
  .general-settings__lang-progress-fill {
  position: absolute;
  inset: 0 auto 0 0;
  width: 35%;
  animation: general-settings-lang-progress 1.2s ease-in-out infinite;
}

.general-settings__lang-progress-label {
  min-width: 3ch;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--ds-color-on-surface-variant);
}

@keyframes general-settings-lang-progress {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(300%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .general-settings__lang-progress--indeterminate
    .general-settings__lang-progress-fill {
    animation: none;
    width: 100%;
    opacity: 0.5;
  }
}
</style>

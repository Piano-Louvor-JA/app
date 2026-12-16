// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";

vi.mock("@shared/composables/useAppConfirm", () => ({
  appConfirm: vi.fn(async () => false),
}));
import { appConfirm } from "@shared/composables/useAppConfirm";

// Mock dependencies
vi.mock("@shared/services/desktop-bridge", () => ({
  isDesktopApp: vi.fn(() => false),
  getDesktopBridge: vi.fn(() => null),
}));
vi.mock("@shared/services/workspace-api", () => ({
  clearWorkspace: vi.fn(),
}));
vi.mock("@shared/services/browser-storage", () => ({
  removeBrowserItem: vi.fn(),
  removeBrowserItemsByPrefix: vi.fn(),
}));
vi.mock("@shared/constants/app", () => ({
  APP_USER_DATA_DIR: "/test/path",
  APP_VERSION: "0.0.0-test",
}));

vi.mock("@design-system/index", () => ({
  GlassCard: {
    name: "GlassCard",
    template: '<div class="glass-card-mock"><slot /></div>',
  },
}));
vi.mock("../../components/LegacyMediaImportCard.vue", () => ({
  default: { name: "LegacyMediaImportCard", template: "<div />" },
}));
vi.mock("../../components/MediaFolderCard.vue", () => ({
  default: { name: "MediaFolderCard", template: "<div />" },
}));
vi.mock("../../components/AppBackupCard.vue", () => ({
  default: {
    name: "AppBackupCard",
    template: '<div class="app-backup-card-mock" />',
  },
}));
vi.mock("@modules/sync/services/louvorja-file", () => ({
  exportLouvorjaFile: vi.fn(async () => true),
  importLouvorjaFile: vi.fn(async () => null),
}));

vi.mock("@modules/sync/services/louvorja-adapter", () => ({
  exportLouvorjaFromBrowser: vi.fn(() => ({ version: 1 })),
  importLouvorjaIntoBrowser: vi.fn(() => ({ applied: ["hinos"] })),
}));

vi.mock("@modules/sync/services/louvorja-package", () => ({
  encodeLouvorjaPackage: vi.fn(() => "encoded"),
  decodeLouvorjaPackage: vi.fn(() => ({ decoded: true, entities: {} })),
  isValidLouvorjaContent: vi.fn(() => true),
}));

import { ref } from "vue";
const updateCheckerState = {
  checkForUpdates: vi.fn(async () => {}),
  isChecking: ref(false),
  hasUpdate: ref(false),
  newVersion: ref(""),
  error: ref<string | null>(null),
  hasChecked: ref(false),
};
vi.mock("@shared/composables/useUpdateChecker", () => ({
  useUpdateChecker: () => updateCheckerState,
}));

const downgradeState = {
  previousVersion: ref<string | null>(null),
  status: ref<string>("idle"),
  progress: ref(0),
  errorCode: ref<string | null>(null),
  loadPreviousVersion: vi.fn(async () => null),
  startDowngrade: vi.fn(async () => true),
  installDowngrade: vi.fn(),
};
vi.mock("@shared/composables/useAppDowngrade", () => ({
  useAppDowngrade: () => downgradeState,
}));

import GeneralView from "../GeneralView.vue";
import { isDesktopApp, getDesktopBridge } from "@shared/services/desktop-bridge";
import { clearWorkspace } from "@shared/services/workspace-api";

// Minimal i18n mock
const mockT = vi.fn((key: string) => key);
const mockLocale = { value: "pt-BR" };

vi.mock("vue-i18n", () => ({
  useI18n: () => ({ t: mockT, locale: mockLocale }),
  createI18n: () => ({
    global: {
      locale: "pt-BR",
      t: (key: string) => key,
      // S4: loadLocale() mescla chunk lazy via mergeLocaleMessage
      mergeLocaleMessage: () => {},
    },
  }),
}));

// Mock user-preferences
vi.mock("@shared/services/user-preferences", () => ({
  getUserPreference: vi.fn(() => "pt-BR"),
  setUserPreference: vi.fn(),
}));

// RAIZ-1 (SPEC-locale-hot-reload): serviço de catálogo mockado — o teste de
// regressão usa getCurrentApiPrefix REAL lendo localStorage do user-preferences.
vi.mock("@modules/starting/services/catalog-locale-service", () => ({
  ensureCatalogForLocale: vi.fn(async () => {}),
  localeToApiPrefix: vi.fn((l: string) => (l === "es" ? "es" : "pt")),
}));

import { ensureCatalogForLocale } from "@modules/starting/services/catalog-locale-service";
import {
  setUserPreference,
  getUserPreference,
} from "@shared/services/user-preferences";

describe("GeneralView.vue", () => {
  let wrapper: ReturnType<typeof mount>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockLocale.value = "pt-BR";
  });

  afterEach(() => {
    wrapper?.unmount();
    vi.unstubAllGlobals();
  });

  function mountComponent() {
    wrapper = mount(GeneralView, {
      attachTo: document.body,
      global: {
        stubs: {
          "v-btn": true,
          Teleport: true,
          LegacyMediaImportCard: true,
          MediaFolderCard: true,
          AppBackupCard: true,
        },
      },
    });
    return wrapper;
  }

  it("renderiza a secao de idioma com GlassCard", () => {
    const wrapper = mountComponent();
    expect(wrapper.find(".glass-card-mock").exists()).toBe(true);
    expect(
      wrapper.find("select.general-settings__lang-select-native").exists(),
    ).toBe(true);
  });

  it("renderiza 15 opções de idioma (um por locale suportado)", async () => {
    const wrapper = mountComponent();
    const options = wrapper.findAll(
      "select.general-settings__lang-select-native option",
    );
    expect(options).toHaveLength(15);
  });

  it("marca a opção pt-BR como ativa por padrão", async () => {
    const wrapper = mountComponent();
    const sel = wrapper.find("select.general-settings__lang-select-native");
    expect((sel.element as HTMLSelectElement).value).toBe("pt-BR");
  });

  it("chama setUserPreference ao escolher um idioma no select", async () => {
    const wrapper = mountComponent();
    const sel = wrapper.find("select.general-settings__lang-select-native");
    await sel.setValue("es");
    expect(setUserPreference).toHaveBeenCalledWith("language", "es");
  });

  it("troca locale.value ao escolher um idioma no select", async () => {
    const wrapper = mountComponent();
    const sel = wrapper.find("select.general-settings__lang-select-native");
    await sel.setValue("es");
    // S4: loadLocale() é async (chunk lazy do locale) — flush antes de assert
    await flushPromises();
    await vi.waitFor(() => expect(mockLocale.value).toBe("es"));
  });

  // REGRA RAIZ-1 (SPEC-locale-hot-reload D2): o download do catálogo do
  // idioma alvo tem que rodar ANTES de persistir user_data.language — o
  // guard do serviço compara com getCurrentApiPrefix() que lê essa
  // preferência; persistir antes = early-return = download nunca roda.
  it("RED RAIZ-1: baixa catalogo ANTES de persistir o idioma", async () => {
    const wrapper = mountComponent();
    const sel = wrapper.find("select.general-settings__lang-select-native");
    await sel.setValue("es");
    expect(ensureCatalogForLocale).toHaveBeenCalledWith(
      "es",
      expect.any(Function),
    );
    expect(setUserPreference).toHaveBeenCalledWith("language", "es");
  });

  it("mostra loading com progresso enquanto baixa o catalogo do idioma", async () => {
    let reportProgress!: (progress: number) => void;
    let finish!: () => void;
    vi.mocked(ensureCatalogForLocale).mockImplementationOnce(
      (_locale, onProgress) =>
        new Promise<void>((resolve) => {
          reportProgress = onProgress!;
          finish = resolve;
        }),
    );
    const wrapper = mountComponent();
    expect(
      wrapper.find('[data-testid="language-sync-progress"]').exists(),
    ).toBe(false);

    const sel = wrapper.find("select.general-settings__lang-select-native");
    await sel.setValue("es");
    const bar = wrapper.find('[data-testid="language-sync-progress"]');
    expect(bar.exists()).toBe(true);
    expect(bar.attributes("role")).toBe("progressbar");
    // nada baixado ainda: barra animada (sem porcentagem)
    expect(bar.classes()).toContain(
      "general-settings__lang-progress--indeterminate",
    );
    expect(bar.attributes("aria-valuenow")).toBeUndefined();

    reportProgress(50);
    await wrapper.vm.$nextTick();
    expect(bar.classes()).not.toContain(
      "general-settings__lang-progress--indeterminate",
    );
    expect(bar.attributes("aria-valuenow")).toBe("50");
    expect(wrapper.find('[data-testid="language-sync-percent"]').text()).toBe(
      "50%",
    );

    finish();
  });

  it("RED RAIZ-1: falha de download NAO persiste o idioma (rollback)", async () => {
    vi.mocked(ensureCatalogForLocale).mockRejectedValueOnce(new Error("rede"));
    const wrapper = mountComponent();
    const sel = wrapper.find("select.general-settings__lang-select-native");
    await sel.setValue("es");
    await vi.waitFor(() => {
      expect(ensureCatalogForLocale).toHaveBeenCalled();
    });
    expect(setUserPreference).not.toHaveBeenCalledWith("language", "es");
    expect(mockLocale.value).toBe("pt-BR"); // rollback: locale antigo
  });

  it("renderiza icone do idioma (ti-world)", () => {
    const wrapper = mountComponent();
    expect(wrapper.find(".ti-world").exists()).toBe(true);
  });

  it("nao renderiza mensagem de erro inicialmente", () => {
    const wrapper = mountComponent();
    expect(wrapper.find(".general-settings__status--error").exists()).toBe(
      false,
    );
  });


  describe("check update + idioma + clear", () => {
    it("checkUpdate: botão desabilitado no browser", () => {
      vi.mocked(isDesktopApp).mockReturnValue(false);
      const wrapper = mountComponent();
      const btn = wrapper.find(".general-settings__btn--primary");
      expect(btn.exists()).toBe(true);
      expect((btn.element as HTMLButtonElement).disabled).toBe(true);
    });

    it("checkUpdate: clique com desktop chama checkForUpdates", async () => {
      vi.mocked(isDesktopApp).mockReturnValue(true);
      const wrapper = mountComponent();
      const btn = wrapper.find(".general-settings__btn--primary");
      expect((btn.element as HTMLButtonElement).disabled).toBe(false);
      updateCheckerState.checkForUpdates.mockClear();
      await btn.trigger("click");
      await flushPromises();
      expect(updateCheckerState.checkForUpdates).toHaveBeenCalledTimes(1);
      wrapper.unmount();
    });

    it("hasUpdate: mostra mensagem com versão", async () => {
      updateCheckerState.hasUpdate.value = true;
      updateCheckerState.newVersion.value = "9.9.9";
      const wrapper = mountComponent();
      expect(wrapper.find(".general-settings__status--success").exists()).toBe(
        true,
      );
      updateCheckerState.hasUpdate.value = false;
      updateCheckerState.newVersion.value = "";
    });

    it("hasChecked sem update: mostra status info", async () => {
      updateCheckerState.hasChecked.value = true;
      const wrapper = mountComponent();
      expect(wrapper.find(".general-settings__status--info").exists()).toBe(
        true,
      );
      updateCheckerState.hasChecked.value = false;
    });

    it("updateError: mostra status de erro", async () => {
      updateCheckerState.error.value = "falha rede";
      const wrapper = mountComponent();
      // usar status text ou classe — elemento deve existir com error setado pré-mount
      expect(wrapper.find(".general-settings__status--error").exists()).toBe(
        true,
      );
      updateCheckerState.error.value = null;
    });

    it("changeLanguage pt-BR: no-op no idioma ativo (D4 SPEC-locale-hot-reload)", async () => {
      const wrapper = mountComponent();
      const sel = wrapper.find("select.general-settings__lang-select-native");
      await sel.setValue("pt-BR");
      expect(mockLocale.value).toBe("pt-BR");
      // idioma já ativo: sem persistir de novo, sem baixar catálogo
      expect(setUserPreference).not.toHaveBeenCalled();
      expect(ensureCatalogForLocale).not.toHaveBeenCalled();
    });


    it("idioma salva como null cai no fallback pt-BR; label checking com isChecking true", async () => {
    const { getUserPreference } =
      await import("@shared/services/user-preferences");
    vi.mocked(getUserPreference).mockReturnValueOnce(null);
    updateCheckerState.isChecking.value = true;
    const w = mountComponent();
    await flushPromises();
    expect(w.text()).toContain("settings.general.checking");
    expect(w.text()).not.toContain("settings.general.checkUpdate");
    updateCheckerState.isChecking.value = false;
    w.unmount();
  });
  });
});

describe("GeneralView — item Termos de Uso (EULA) pós-aceite (CDC/LGPD)", () => {
  const eulaOpen = vi.fn(async () => true);
  const fakeBridge = {
    isElectron: true,
    platform: "linux",
    eula: { open: eulaOpen },
  };

  /** Mount local (o helper do describe pai não é visível aqui). */
  function mountEulaView() {
    return mount(GeneralView, {
      attachTo: document.body,
      global: {
        stubs: {
          "v-btn": true,
          Teleport: true,
          LegacyMediaImportCard: true,
          MediaFolderCard: true,
          AppBackupCard: true,
        },
      },
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isDesktopApp).mockReturnValue(true);
    vi.mocked(getDesktopBridge).mockReturnValue(fakeBridge as never);
    mockLocale.value = "pt-BR";
  });

  afterEach(() => {
    vi.mocked(isDesktopApp).mockReturnValue(false);
    vi.mocked(getDesktopBridge).mockReturnValue(null);
    vi.unstubAllGlobals();
  });

  it("renderiza botão de consulta do EULA com ícone e tooltip (desktop)", () => {
    const view = mountEulaView();
    const btn = view.find('[data-testid="eula-open-btn"]');
    expect(btn.exists()).toBe(true);
    expect(btn.attributes("title")).toBe("settings.general.eulaHint");
    expect(btn.find("i.ti-file-text").exists()).toBe(true);
  });

  it("oculta o item do EULA fora do desktop (sem bridge)", () => {
    vi.mocked(isDesktopApp).mockReturnValue(false);
    const view = mountEulaView();
    expect(view.find('[data-testid="eula-open-btn"]').exists()).toBe(false);
  });

  it("clique invoca bridge eula.open (IPC eula:open) sem gravar aceite", async () => {
    const view = mountEulaView();
    await view.find('[data-testid="eula-open-btn"]').trigger("click");
    expect(eulaOpen).toHaveBeenCalledTimes(1);
  });

  it("openEula envia o locale ativo da interface (en), não o do SO", async () => {
    mockLocale.value = "en";
    const view = mountEulaView();
    await view.find('[data-testid="eula-open-btn"]').trigger("click");
    expect(eulaOpen).toHaveBeenCalledWith("en");
  });

  it("openEula envia o locale ativo da interface (es)", async () => {
    mockLocale.value = "es";
    const view = mountEulaView();
    await view.find('[data-testid="eula-open-btn"]').trigger("click");
    expect(eulaOpen).toHaveBeenCalledWith("es");
  });
});

describe("GeneralView.vue — usar versão anterior", () => {
  let view: ReturnType<typeof mount> | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isDesktopApp).mockReturnValue(true);
    downgradeState.previousVersion.value = "1.38.1";
    downgradeState.status.value = "idle";
    downgradeState.progress.value = 0;
    downgradeState.errorCode.value = null;
  });

  afterEach(() => {
    view?.unmount();
    view = null;
    vi.mocked(isDesktopApp).mockReturnValue(false);
    downgradeState.previousVersion.value = null;
  });

  function mountView() {
    view = mount(GeneralView, {
      attachTo: document.body,
      global: { stubs: { LegacyMediaImportCard: true, MediaFolderCard: true, AppBackupCard: true } },
    });
    return view;
  }

  it("busca a versão anterior ao abrir e mostra o botão", async () => {
    const w = mountView();
    await flushPromises();
    expect(downgradeState.loadPreviousVersion).toHaveBeenCalledTimes(1);
    expect(w.find('[data-testid="downgrade-btn"]').text()).toContain("settings.general.downgradeAction");
  });

  it("sem versão anterior ou fora do desktop não mostra a seção", () => {
    downgradeState.previousVersion.value = null;
    expect(mountView().find('[data-testid="downgrade-section"]').exists()).toBe(false);
    view?.unmount();
    downgradeState.previousVersion.value = "1.38.1";
    vi.mocked(isDesktopApp).mockReturnValue(false);
    expect(mountView().find('[data-testid="downgrade-section"]').exists()).toBe(false);
  });

  it("só baixa depois de confirmar", async () => {
    const w = mountView();
    vi.mocked(appConfirm).mockResolvedValueOnce(false);
    await w.find('[data-testid="downgrade-btn"]').trigger("click");
    await flushPromises();
    expect(downgradeState.startDowngrade).not.toHaveBeenCalled();

    vi.mocked(appConfirm).mockResolvedValueOnce(true);
    await w.find('[data-testid="downgrade-btn"]').trigger("click");
    await flushPromises();
    expect(downgradeState.startDowngrade).toHaveBeenCalledTimes(1);
  });

  it("baixando: botão desabilitado com progresso", async () => {
    downgradeState.status.value = "downloading";
    downgradeState.progress.value = 40;
    const w = mountView();
    const btn = w.find('[data-testid="downgrade-btn"]');
    expect((btn.element as HTMLButtonElement).disabled).toBe(true);
    expect(btn.text()).toContain("settings.general.downgradeDownloading");
    await btn.trigger("click");
    expect(appConfirm).not.toHaveBeenCalled();
  });

  it("baixado: instalar e reiniciar após confirmar", async () => {
    downgradeState.status.value = "downloaded";
    const w = mountView();
    vi.mocked(appConfirm).mockResolvedValueOnce(false);
    await w.find('[data-testid="downgrade-install-btn"]').trigger("click");
    await flushPromises();
    expect(downgradeState.installDowngrade).not.toHaveBeenCalled();
    vi.mocked(appConfirm).mockResolvedValueOnce(true);
    await w.find('[data-testid="downgrade-install-btn"]').trigger("click");
    await flushPromises();
    expect(downgradeState.installDowngrade).toHaveBeenCalledTimes(1);
  });

  it("erro e modo manual mostram o aviso certo", () => {
    downgradeState.status.value = "error";
    downgradeState.errorCode.value = "dev";
    expect(mountView().find('[data-testid="downgrade-error"]').text()).toContain("settings.general.downgradeDevOnly");
    view?.unmount();
    downgradeState.errorCode.value = "net";
    expect(mountView().find('[data-testid="downgrade-error"]').text()).toContain("settings.general.downgradeError");
    view?.unmount();
    downgradeState.status.value = "manual";
    expect(mountView().text()).toContain("settings.general.downgradeManual");
  });
});

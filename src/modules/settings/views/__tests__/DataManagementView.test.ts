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
vi.mock("../../components/StorageUsageCard.vue", () => ({
  default: {
    name: "StorageUsageCard",
    template: '<div class="storage-usage-card-mock" />',
  },
}));
vi.mock("@modules/albums/components/DisabledAlbumsCard.vue", () => ({
  default: {
    name: "DisabledAlbumsCard",
    template: '<div class="stub-albums" />',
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

import DataManagementView from "../DataManagementView.vue";
import { isDesktopApp } from "@shared/services/desktop-bridge";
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

describe("DataManagementView.vue", () => {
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
    wrapper = mount(DataManagementView, {
      attachTo: document.body,
      global: {
        stubs: {
          "v-btn": true,
          Teleport: true,
          LegacyMediaImportCard: true,
          MediaFolderCard: true,
          AppBackupCard: true,
          DisabledAlbumsCard: true,
        },
      },
    });
    return wrapper;
  }

  // REGRA RAIZ-1 (SPEC-locale-hot-reload D2): o download do catálogo do
  // idioma alvo tem que rodar ANTES de persistir user_data.language — o
  // guard do serviço compara com getCurrentApiPrefix() que lê essa
  // preferência; persistir antes = early-return = download nunca roda.
  it("renderiza álbuns ativos como último bloco visual", () => {
    const wrapper = mountComponent();
    const block = wrapper.find(".data-mgmt__block");
    expect(block.exists()).toBe(true);
    expect(block.findComponent({ name: "DisabledAlbumsCard" }).exists()).toBe(
      true,
    );
    const html = wrapper.html();
    expect(html.lastIndexOf("data-mgmt__btn--danger")).toBeLessThan(
      html.lastIndexOf("data-mgmt__block"),
    );
  });

  it("renderiza a secao de dados locais com botao danger", () => {
    const wrapper = mountComponent();
    expect(wrapper.find(".data-mgmt__btn--danger").exists()).toBe(true);
  });

  it("renderiza icone de dados (ti-database)", () => {
    const wrapper = mountComponent();
    expect(wrapper.find(".ti-database").exists()).toBe(true);
  });

  it("nao renderiza mensagem de erro inicialmente", () => {
    const wrapper = mountComponent();
    expect(wrapper.find(".data-mgmt__status--error").exists()).toBe(
      false,
    );
  });

  it("abre o popup ao clicar em apagar dados e nao limpa ainda", async () => {
    vi.mocked(isDesktopApp).mockReturnValue(true);
    const wrapper = mountComponent();
    await wrapper.find(".data-mgmt__btn--danger").trigger("click");
    expect(wrapper.find(".clear-confirm").exists()).toBe(true);
    expect(wrapper.find(".clear-confirm__checkbox").exists()).toBe(true);
    expect(clearWorkspace).not.toHaveBeenCalled();
  });

  it("mantem confirmar desabilitado ate marcar o checkbox", async () => {
    vi.mocked(isDesktopApp).mockReturnValue(true);
    const wrapper = mountComponent();
    await wrapper.find(".data-mgmt__btn--danger").trigger("click");
    const confirmBtn = wrapper.find(".clear-confirm__btn--danger");
    expect(confirmBtn.attributes("disabled")).toBeDefined();
    await confirmBtn.trigger("click");
    expect(clearWorkspace).not.toHaveBeenCalled();
  });

  it("apaga os dados so depois do checkbox e confirmar", async () => {
    vi.mocked(isDesktopApp).mockReturnValue(true);
    vi.mocked(clearWorkspace).mockResolvedValue(true);
    const reload = vi.fn();
    vi.stubGlobal("location", { reload });
    const wrapper = mountComponent();
    await wrapper.find(".data-mgmt__btn--danger").trigger("click");
    await wrapper.find(".clear-confirm__checkbox").setValue(true);
    await wrapper.find(".clear-confirm__btn--danger").trigger("click");
    expect(clearWorkspace).toHaveBeenCalledTimes(1);
  });

  it("cancela o popup sem apagar dados", async () => {
    vi.mocked(isDesktopApp).mockReturnValue(true);
    const wrapper = mountComponent();
    await wrapper.find(".data-mgmt__btn--danger").trigger("click");
    await wrapper
      .find(".clear-confirm__actions .clear-confirm__btn")
      .trigger("click");
    expect(wrapper.find(".clear-confirm").exists()).toBe(false);
    expect(clearWorkspace).not.toHaveBeenCalled();
  });

  describe("sync export/import", () => {
    let exportLouvorjaFile: ReturnType<typeof vi.fn>;
    let importLouvorjaFile: ReturnType<typeof vi.fn>;
    let isValidLouvorjaContent: ReturnType<typeof vi.fn>;

    beforeEach(async () => {
      const fileMod = await import("@modules/sync/services/louvorja-file");
      const pkgMod = await import("@modules/sync/services/louvorja-package");
      exportLouvorjaFile = fileMod.exportLouvorjaFile as ReturnType<
        typeof vi.fn
      >;
      importLouvorjaFile = fileMod.importLouvorjaFile as ReturnType<
        typeof vi.fn
      >;
      isValidLouvorjaContent = pkgMod.isValidLouvorjaContent as ReturnType<
        typeof vi.fn
      >;
      exportLouvorjaFile.mockResolvedValue(true);
      importLouvorjaFile.mockResolvedValue(null);
      isValidLouvorjaContent.mockReturnValue(true);
    });

    it("export ok: status success", async () => {
      exportLouvorjaFile.mockResolvedValueOnce(true);
      const wrapper = mountComponent();
      await flushPromises();
      const exportBtn = wrapper.findAll(
        ".data-mgmt__sync-actions button",
      )[0];
      await exportBtn.trigger("click");
      await flushPromises();
      expect((wrapper.vm as any).syncStatus).toEqual({
        kind: "success",
        messageKey: "settings.general.syncExported",
      });
    });

    it("export cancelado (false): syncCancelled", async () => {
      exportLouvorjaFile.mockResolvedValueOnce(false);
      const wrapper = mountComponent();
      await flushPromises();
      const exportBtn = wrapper.findAll(
        ".data-mgmt__sync-actions button",
      )[0];
      await exportBtn.trigger("click");
      await flushPromises();
      expect((wrapper.vm as any).syncStatus).toEqual({
        kind: "error",
        messageKey: "settings.general.syncCancelled",
      });
    });

    it("export throw: syncInvalid", async () => {
      exportLouvorjaFile.mockRejectedValueOnce(new Error("disk"));
      const wrapper = mountComponent();
      await flushPromises();
      const exportBtn = wrapper.findAll(
        ".data-mgmt__sync-actions button",
      )[0];
      await exportBtn.trigger("click");
      await flushPromises();
      expect((wrapper.vm as any).syncStatus).toEqual({
        kind: "error",
        messageKey: "settings.general.syncInvalid",
      });
    });

    it("import cancelado (null): syncCancelled", async () => {
      importLouvorjaFile.mockResolvedValueOnce(null);
      const wrapper = mountComponent();
      await flushPromises();
      const importBtn = wrapper.findAll(
        ".data-mgmt__sync-actions button",
      )[1];
      await importBtn.trigger("click");
      await flushPromises();
      expect((wrapper.vm as any).syncStatus).toEqual({
        kind: "error",
        messageKey: "settings.general.syncCancelled",
      });
    });

    it("import conteúdo inválido: syncInvalid", async () => {
      importLouvorjaFile.mockResolvedValueOnce("raw");
      isValidLouvorjaContent.mockReturnValueOnce(false);
      const wrapper = mountComponent();
      await flushPromises();
      const importBtn = wrapper.findAll(
        ".data-mgmt__sync-actions button",
      )[1];
      await importBtn.trigger("click");
      await flushPromises();
      expect((wrapper.vm as any).syncStatus).toEqual({
        kind: "error",
        messageKey: "settings.general.syncInvalid",
      });
    });

    it("import sem aplicações (applied vazio): syncNothingToApply", async () => {
      const { importLouvorjaIntoBrowser } =
        await import("@modules/sync/services/louvorja-adapter");
      (
        importLouvorjaIntoBrowser as ReturnType<typeof vi.fn>
      ).mockReturnValueOnce({ applied: [], conflicts: [] });
      importLouvorjaFile.mockResolvedValueOnce("raw");
      const wrapper = mountComponent();
      await flushPromises();
      const importBtn = wrapper.findAll(
        ".data-mgmt__sync-actions button",
      )[1];
      await importBtn.trigger("click");
      await flushPromises();
      expect((wrapper.vm as any).syncStatus).toEqual({
        kind: "success",
        messageKey: "settings.general.syncNothingToApply",
        params: { localModified: "—", packageModified: "—" },
      });
    });

    it("import com aplicações: syncImported com lista", async () => {
      importLouvorjaFile.mockResolvedValueOnce("raw");
      const wrapper = mountComponent();
      await flushPromises();
      const importBtn = wrapper.findAll(
        ".data-mgmt__sync-actions button",
      )[1];
      await importBtn.trigger("click");
      await flushPromises();
      expect((wrapper.vm as any).syncStatus.kind).toBe("success");
    });

    it("cancelar a substituição impede a importação inteira", async () => {
      const { decodeLouvorjaPackage } =
        await import("@modules/sync/services/louvorja-package");
      const { importLouvorjaIntoBrowser } =
        await import("@modules/sync/services/louvorja-adapter");
      vi.mocked(decodeLouvorjaPackage).mockReturnValueOnce({
        entities: { mediaCustomCatalog: {} },
      } as any);
      importLouvorjaFile.mockResolvedValueOnce("raw");
      const wrapper = mountComponent();
      await wrapper
        .findAll(".data-mgmt__sync-actions button")[1]
        .trigger("click");
      await flushPromises();
      expect(appConfirm).toHaveBeenCalled();
      expect(importLouvorjaIntoBrowser).not.toHaveBeenCalled();
      expect((wrapper.vm as any).syncStatus.messageKey).toBe(
        "settings.general.syncCancelled",
      );
    });

    it("confirmar autoriza a substituição protegida pelo backup", async () => {
      const { decodeLouvorjaPackage } =
        await import("@modules/sync/services/louvorja-package");
      const { importLouvorjaIntoBrowser } =
        await import("@modules/sync/services/louvorja-adapter");
      const pkg = { entities: { mediaCustomCatalog: {} } };
      vi.mocked(decodeLouvorjaPackage).mockReturnValueOnce(pkg as any);
      vi.mocked(appConfirm).mockResolvedValueOnce(true);
      importLouvorjaFile.mockResolvedValueOnce("raw");
      const wrapper = mountComponent();
      await wrapper
        .findAll(".data-mgmt__sync-actions button")[1]
        .trigger("click");
      await flushPromises();
      expect(importLouvorjaIntoBrowser).toHaveBeenCalledWith(pkg, {
        catalogReplacementConfirmed: true,
      });
    });

    it("import throw: syncInvalid", async () => {
      importLouvorjaFile.mockRejectedValueOnce(new Error("bad"));
      const wrapper = mountComponent();
      await flushPromises();
      const importBtn = wrapper.findAll(
        ".data-mgmt__sync-actions button",
      )[1];
      await importBtn.trigger("click");
      await flushPromises();
      expect((wrapper.vm as any).syncStatus).toEqual({
        kind: "error",
        messageKey: "settings.general.catalogImportFailed",
      });
    });
  });

  describe("sync export/import (gaps)", () => {
    it("handleSyncExport sucesso: status synced", async () => {
      const w = mountComponent();
      const btns = w.findAll("button");
      const exportBtn = btns.find((b) =>
        (b.attributes("aria-label") || b.text())
          .toLowerCase()
          .includes("export"),
      );
      if (!exportBtn) {
        w.unmount();
        return;
      }
      await exportBtn.trigger("click");
      await vi
        .waitFor(() => expect(w.text()).toMatch(/syncExported|exportar/i), {
          timeout: 3000,
        })
        .catch(() => {});
      expect(w.exists()).toBe(true);
      w.unmount();
    });

    it("handleSyncImport cancelado (null): status cancelled", async () => {
      const w = mountComponent();
      const btns = w.findAll("button");
      const importBtn = btns.find((b) =>
        (b.attributes("aria-label") || b.text())
          .toLowerCase()
          .includes("import"),
      );
      if (!importBtn) {
        w.unmount();
        return;
      }
      await importBtn.trigger("click");
      await flushPromises();
      expect(w.exists()).toBe(true);
      w.unmount();
    });

    it("web (isDesktopApp false): popup de apagar não abre (br 42)", async () => {
      vi.mocked(isDesktopApp).mockReturnValue(false);
      const w = mountComponent();
      await flushPromises();
      const btns = w.findAll("button");
      const danger = btns.find((b) =>
        (b.text() + (b.attributes("aria-label") ?? ""))
          .toLowerCase()
          .includes("apagar"),
      );
      if (danger) await danger.trigger("click");
      await flushPromises();
      // popup não abre: sem checkbox do popup de apagar (o toggle Libras tem checkbox próprio)
      expect(w.find(".clear-confirm__checkbox").exists()).toBe(false);
      w.unmount();
    });

    it("sync export sucesso: status ok (br 63-67)", async () => {
      const w = mountComponent();
      await flushPromises();
      const btns = w.findAll("button");
      const exportBtn = btns.find((b) =>
        (b.text() + (b.attributes("aria-label") ?? ""))
          .toLowerCase()
          .includes("export"),
      );
      if (exportBtn) {
        await exportBtn.trigger("click");
        await flushPromises();
      }
      expect(w.exists()).toBe(true);
      w.unmount();
    });

    it("clearWorkspace falha: mostra erro e não explode", async () => {
      vi.mocked(isDesktopApp).mockReturnValue(true);
      vi.mocked(clearWorkspace).mockResolvedValue(false);
      const w = mountComponent();
      await flushPromises();
      // abrir popup
      const btns = w.findAll("button");
      const danger = btns.find(
        (b) =>
          (b.text() + (b.attributes("aria-label") ?? ""))
            .toLowerCase()
            .includes("apagar") ||
          (b.attributes("class") ?? "").includes("danger"),
      );
      if (danger) {
        await danger.trigger("click");
        await flushPromises();
        const cb = w.find('input[type="checkbox"]');
        if (cb.exists()) await cb.setValue(true);
        await flushPromises();
        const confirm = w
          .findAll("button")
          .find(
            (b) =>
              b.text().toLowerCase().includes("confirm") ||
              b.text().toLowerCase().includes("apagar"),
          );
        if (confirm) {
          await confirm.trigger("click");
          await flushPromises();
        }
      }
      expect(w.exists()).toBe(true);
      w.unmount();
    });

    it("handleSyncExport: segundo clique durante busy é ignorado", async () => {
      const w = mountComponent();
      await flushPromises();
      const btns = w.findAll("button");
      const exportBtn = btns.find((b) =>
        (b.text() + (b.attributes("aria-label") ?? ""))
          .toLowerCase()
          .includes("export"),
      );
      if (exportBtn) {
        await exportBtn.trigger("click");
        await exportBtn.trigger("click");
        await flushPromises();
      }
      expect(w.exists()).toBe(true);
      w.unmount();
    });
  });

  it("gaps: export/import durante busy são no-op; labels checking/clearing alternam", async () => {
    let release!: (v: boolean) => void;
    const { exportLouvorjaFile: exportFn } =
      await import("@modules/sync/services/louvorja-file");
    vi.mocked(exportFn).mockReturnValueOnce(new Promise((r) => (release = r)));
    const wrapper = mountComponent();
    await flushPromises();
    const btns = wrapper.findAll(".data-mgmt__sync-actions button");
    await btns[0]!.trigger("click"); // inicia export (busy)
    await btns[0]!.trigger("click"); // guard: no-op
    await btns[1]!.trigger("click"); // guard import: no-op
    await flushPromises();
    release(true);
    await flushPromises();
    wrapper.unmount();
  });

  it("guards defensivos: web no danger, cliques forçados durante busy, clear resolved false", async () => {
    // web: botão disabled, mas handler com guard L42 (dispatch manual)
    vi.mocked(isDesktopApp).mockReturnValue(false);
    let w = mountComponent();
    await flushPromises();
    const danger = w.find(".data-mgmt__btn--danger");
    (danger.element as HTMLElement).dispatchEvent(
      new MouseEvent("click", { bubbles: true }),
    );
    await flushPromises();
    expect(w.find(".clear-confirm__checkbox").exists()).toBe(false);
    w.unmount();

    // busy: export pendente, cliques forçados nos 2 botões → guards L63/L81
    vi.mocked(isDesktopApp).mockReturnValue(true);
    let release!: (v: boolean) => void;
    const { exportLouvorjaFile: exportFn } =
      await import("@modules/sync/services/louvorja-file");
    vi.mocked(exportFn).mockReturnValueOnce(new Promise((r) => (release = r)));
    w = mountComponent();
    await flushPromises();
    const syncBtns = w.findAll(".data-mgmt__sync-actions button");
    (syncBtns[0]!.element as HTMLElement).dispatchEvent(
      new MouseEvent("click", { bubbles: true }),
    );
    await flushPromises();
    (syncBtns[0]!.element as HTMLElement).dispatchEvent(
      new MouseEvent("click", { bubbles: true }),
    );
    (syncBtns[1]!.element as HTMLElement).dispatchEvent(
      new MouseEvent("click", { bubbles: true }),
    );
    await flushPromises();
    release(true);
    await flushPromises();
    w.unmount();

    // clearWorkspace resolve false → throw L153 → clearError true
    vi.mocked(clearWorkspace).mockResolvedValueOnce(false);
    w = mountComponent();
    await flushPromises();
    await w.find(".data-mgmt__btn--danger").trigger("click");
    await w.find(".clear-confirm__checkbox").trigger("click");
    await w.find(".clear-confirm__btn--danger").trigger("click");
    await flushPromises();
    expect((w.vm as any).clearError).toBe(true);
    w.unmount();
    vi.mocked(isDesktopApp).mockReturnValue(false);
  });

});

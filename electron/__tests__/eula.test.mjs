// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mock workspace.mjs — isEulaAccepted depende de readWorkspaceRecord
vi.mock("../workspace.mjs", () => ({
  readWorkspaceRecord: vi.fn(),
  writeWorkspaceRecord: vi.fn(),
}));

// Mock electron — dialog e app
vi.mock("electron", () => ({
  app: {
    getAppPath: vi.fn(() => {
      throw new Error("test");
    }),
  },
  dialog: {
    showMessageBoxSync: vi.fn(),
  },
  BrowserWindow: vi.fn(function BrowserWindowMock() {
    return {
    id: 1,
    isDestroyed: vi.fn(() => false),
    destroy: vi.fn(),
    close: vi.fn(),
    show: vi.fn(),
    focus: vi.fn(),
    once: vi.fn(),
    on: vi.fn(),
    loadURL: vi.fn(() => Promise.resolve()),
    loadFile: vi.fn(() => Promise.resolve()),
    webContents: {
      on: vi.fn(),
      send: vi.fn(),
      setWindowOpenHandler: vi.fn(),
    },
    };
  }),
  ipcMain: {
    once: vi.fn(),
    removeListener: vi.fn(),
    handle: vi.fn(),
  },
  screen: {
    getPrimaryDisplay: vi.fn(() => ({
      workAreaSize: { width: 1920, height: 1080 },
    })),
  },
}));

import { BrowserWindow, dialog } from "electron";
// Importar após o mock
import {
  __setEulaPlatformForTests,
  __setEulaPresenterForTests,
  __setChangeSummaryPresenterForTests,
  acceptEula,
  checkEulaAcceptance,
  getCurrentEulaVersion,
  getEulaText,
  isEulaAccepted,
  openEulaReadOnly,
  presentEulaAcceptanceWindow,
  registerEulaIpc,
  __resetEulaIpcForTests,
  showEulaDialog,
} from "../eula.mjs";
import { ipcMain } from "electron";
import { readWorkspaceRecord, writeWorkspaceRecord } from "../workspace.mjs";

describe("isEulaAccepted", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("retorna true quando record existe com accepted: true e versao atual", () => {
    readWorkspaceRecord.mockReturnValue({
      accepted: true,
      version: 2.1,
      date: "2026-08-07",
    });
    expect(isEulaAccepted()).toBe(true);
  });

  it("retorna false quando record aceitou v2.0 e versao vigente e v2.1 (re-aceite)", () => {
    readWorkspaceRecord.mockReturnValue({
      accepted: true,
      version: 2,
      date: "2026-09-12",
    });
    expect(isEulaAccepted()).toBe(false);
  });

  it("retorna false quando record e null (primeira execucao)", () => {
    readWorkspaceRecord.mockReturnValue(null);
    expect(isEulaAccepted()).toBe(false);
  });

  it("retorna false quando accepted e false", () => {
    readWorkspaceRecord.mockReturnValue({ accepted: false, version: 1 });
    expect(isEulaAccepted()).toBe(false);
  });

  it("retorna false quando versao do record e anterior", () => {
    readWorkspaceRecord.mockReturnValue({ accepted: true, version: 0 });
    expect(isEulaAccepted()).toBe(false);
  });
});

describe("acceptEula", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("grava record com accepted true e versao atual", () => {
    writeWorkspaceRecord.mockReturnValue(true);
    expect(acceptEula()).toBe(true);
    expect(writeWorkspaceRecord).toHaveBeenCalledWith(
      "eula",
      expect.objectContaining({
        accepted: true,
        version: 2.1,
      }),
    );
  });
});

describe("NSIS multilingual EULA configuration", () => {
  it("uses explicit LCIDs supported by the electron-builder NSIS language set", async () => {
    const { readFile } = await import("node:fs/promises");
    const { fileURLToPath } = await import("node:url");
    const nsisPath = fileURLToPath(new URL("../../build/nsis-eula.nsh", import.meta.url));
    const script = await readFile(nsisPath, "utf8");

    expect(script).toContain("LicenseLangString LicenseFile ${LANG_PORTUGUESE_BR}");
    expect(script).toContain("!define LANG_ENGLISH_US 1033");
    expect(script).toContain("!define LANG_SPANISH_ES 3082");
    expect(script).toContain("LicenseLangString LicenseFile ${LANG_ENGLISH_US}");
    expect(script).toContain("LicenseLangString LicenseFile ${LANG_SPANISH_ES}");
    expect(script).not.toMatch(/LicenseLangString LicenseFile \$\{LANG_(ENGLISH|SPANISH)\}/);
    expect(script).toContain('!define INSTALL_FOLDER_NAME "Louvor JA PIANO"');
    expect(script).toContain('!define DATA_FOLDER_NAME "LouvorJA-PIANO"');
    expect(script).toContain("customInit");
    expect(script).toContain("killAppIfRunning");
    expect(script).toContain("customHeader");
    expect(script).toContain('!addincludedir "${BUILD_RESOURCES_DIR}"');
    expect(script).toContain('taskkill /F /IM "${APP_EXECUTABLE_FILENAME}" /T');
    // Check não deve exibir o diálogo — só taskkill.
    expect(script).not.toMatch(
      /!macro customCheckAppRunning[\s\S]*\$\(appCannotBeClosed\)/,
    );
    expect(script).toContain("customInstall");
    expect(script).toContain("preInit");
    // Instalação simplificada: sem página de pasta custom (fica em Configurações).
    expect(script).not.toContain("customPageAfterChangeDir");
    expect(script).not.toContain("MediaPage");
    expect(script).not.toContain("MEDIA_OPT_CUSTOM");
    expect(script).not.toContain("nsDialogs.nsh");
    // NSIS: \\${...} evita C:\ProgramDataLouvorJA-PIANO (barra engolida)
    expect(script).toMatch(/\$0\\\\\$\{DATA_FOLDER_NAME\}/);
    expect(script).toMatch(/Media\\\\covers/);
  });

  it("overrides extractAppPackage to extract 7z in-place without CopyFiles dialog", async () => {
    const { readFile } = await import("node:fs/promises");
    const { fileURLToPath } = await import("node:url");
    const extractPath = fileURLToPath(
      new URL("../../build/extractAppPackage.nsh", import.meta.url),
    );
    const script = await readFile(extractPath, "utf8");
    expect(script).toContain("!macro extractUsing7za");
    expect(script).toContain('taskkill /F /IM "${APP_EXECUTABLE_FILENAME}" /T');
    expect(script).toContain("Nsis7z::Extract");
    expect(script).not.toMatch(/MessageBox.*appCannotBeClosed/)
    expect(script).not.toMatch(/CopyFiles/)
  });

  it("patch NSIS remove o label OneMoreAttempt (makensis warning 6012 vira erro)", async () => {
    const { readFile } = await import("node:fs/promises");
    const { fileURLToPath } = await import("node:url");
    const patchPath = fileURLToPath(
      new URL("../../build/patch-nsis-templates.mjs", import.meta.url),
    );
    const script = await readFile(patchPath, "utf8");
    expect(script).toMatch(/replace\(\/\^\\s\*OneMoreAttempt:/);
    expect(script).not.toMatch(/IDRETRY OneMoreAttempt/);
  });

  const UNINSTALL_LOOP_ORIGINAL = `  UninstallLoop:
    IntOp $R5 $R5 + 1

    \${if} $R5 > 5
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY OneMoreAttempt
      Return
    \${endIf}

    OneMoreAttempt:
      ExecWait '"$uninstallerFileNameTemp" /S /KEEP_APP_DATA $0 _?=$installationDir' $R0
      ifErrors TryInPlace CheckResult
`;

  const UNINSTALL_LOOP_PATCH_ANTIGO = `  UninstallLoop:
    IntOp $R5 $R5 + 1

    \${if} $R5 > 20
      DetailPrint "Desinstalação anterior não concluiu — seguindo com a instalação."
      Return
    \${endIf}
    nsExec::Exec \`taskkill /F /IM "\${APP_EXECUTABLE_FILENAME}" /T\`
    Pop $0
    Sleep 400
    ExecWait '"$uninstallerFileNameTemp" /S /KEEP_APP_DATA $0 _?=$installationDir' $R0
    ifErrors TryInPlace CheckResult
`;

  /** Entre o taskkill e o ExecWait nada pode gravar em $0 (argumentos do desinstalador). */
  const argsSurviveTaskkill = (source) => {
    const block = source.slice(
      source.indexOf("nsExec::Exec `taskkill"),
      source.indexOf("ExecWait '\"$uninstallerFileNameTemp\""),
    );
    return block.length > 0 && !/Pop \$0\b/.test(block) && /Pop \$R0\b/.test(block);
  };

  it.each([
    ["template original do electron-builder", UNINSTALL_LOOP_ORIGINAL],
    ["template já com o patch antigo (Pop $0)", UNINSTALL_LOOP_PATCH_ANTIGO],
  ])("patch NSIS preserva --keep-shortcuts/--updated do desinstalador antigo: %s", async (_label, template) => {
    const { patchInstallUtilSource } = await import("../../build/patch-nsis-templates.mjs");
    const patched = patchInstallUtilSource(template);

    expect(argsSurviveTaskkill(patched)).toBe(true);
    expect(patched).toContain(
      "ExecWait '\"$uninstallerFileNameTemp\" /S /KEEP_APP_DATA $0 _?=$installationDir' $R0",
    );
    expect(patched).toContain('taskkill /F /IM "${APP_EXECUTABLE_FILENAME}" /T');
    expect(patched).toContain("$R5 > 20");
    expect(patched).not.toContain("OneMoreAttempt:");
    expect(patchInstallUtilSource(patched)).toBe(patched);
  });

  it("atalhos recriados no customInstall levam o AppUserModelID do app", async () => {
    const { readFile } = await import("node:fs/promises");
    const { fileURLToPath } = await import("node:url");
    const script = await readFile(
      fileURLToPath(new URL("../../build/nsis-eula.nsh", import.meta.url)),
      "utf8",
    );
    const install = script.slice(script.indexOf("!macro customInstall"));
    const links = [...install.matchAll(/CreateShortCut "([^"]+\.lnk)"/g)].map((m) => m[1]);

    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(install).toContain(`WinShell::SetLnkAUMI "${link}" "\${APP_ID}"`);
    }
  });
});

describe("getEulaText", () => {
  it("le arquivo pt-BR.txt e retorna conteudo como string", () => {
    const text = getEulaText("pt-BR");
    expect(typeof text).toBe("string");
    expect(text.length).toBeGreaterThan(0);
  });

  it("le arquivo ru.txt e uk.txt (traducoes completas, textos distintos)", () => {
    const ru = getEulaText("ru");
    const uk = getEulaText("uk");
    const pt = getEulaText("pt-BR");
    expect(ru).toContain("EULA — Лицензионное соглашение");
    expect(uk).toContain("EULA — Ліцензійна угода");
    expect(ru).not.toEqual(pt);
    expect(uk).not.toEqual(pt);
    expect(ru).not.toEqual(uk);
  });

  it("fallback: locale sem traducao cai para en antes de pt-BR", () => {
    const xx = getEulaText("xx-YY");
    const en = getEulaText("en");
    expect(xx).toBe(en);
  });

  it("le arquivo en.txt e retorna conteudo como string", () => {
    const text = getEulaText("en");
    expect(typeof text).toBe("string");
    expect(text.length).toBeGreaterThan(0);
  });

  it("le arquivo es.txt e retorna conteudo como string", () => {
    const text = getEulaText("es");
    expect(typeof text).toBe("string");
    expect(text.length).toBeGreaterThan(0);
  });
});

describe("presentEulaAcceptanceWindow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    __setEulaPlatformForTests(null);
    __setEulaPresenterForTests(null);
  });

  it.each(["win32", "linux"])("mantém o presenter existente em %s", async (platform) => {
    __setEulaPlatformForTests(platform);
    __setEulaPresenterForTests(async () => 0);

    expect(await presentEulaAcceptanceWindow("pt-BR")).toBe(0);
    expect(BrowserWindow).not.toHaveBeenCalled();
  });

  it("abre a janela segura e rolável exclusivamente no macOS", async () => {
    __setEulaPlatformForTests("darwin");
    const decision = presentEulaAcceptanceWindow("pt-BR");

    expect(BrowserWindow).toHaveBeenCalledWith(
      expect.objectContaining({
        resizable: true,
        webPreferences: expect.objectContaining({
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
        }),
      }),
    );
    const window = BrowserWindow.mock.results[0].value;
    expect(window.loadURL).toHaveBeenCalledWith(expect.stringContaining("data:text/html"));
    expect(window.webContents.setWindowOpenHandler).toHaveBeenCalledWith(expect.any(Function));

    const closeHandler = window.on.mock.calls.find(([event]) => event === "close")[1];
    closeHandler({ preventDefault: vi.fn() });
    await expect(decision).resolves.toBe(1);
  });
});

describe("showEulaDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    __setEulaPlatformForTests(null);
    __setEulaPresenterForTests(null);
  });

  it('retorna true e chama acceptEula quando usuario clica "Aceitar" (response=0)', async () => {
    writeWorkspaceRecord.mockReturnValue(true);
    __setEulaPresenterForTests(async () => 0);

    const result = await showEulaDialog("pt-BR");
    expect(writeWorkspaceRecord).toHaveBeenCalled();
    expect(result).toBe(true);
  });

  it("retorna false quando usuario recusa EULA (response=1) — sem confirmacao dupla", async () => {
    __setEulaPresenterForTests(async () => 1);

    const result = await showEulaDialog("pt-BR");
    expect(writeWorkspaceRecord).not.toHaveBeenCalled();
    expect(result).toBe(false);
  });

  it("usa o presenter da plataforma (sem dialog de confirmacao extra)", async () => {
    __setEulaPresenterForTests(async (locale) => {
      expect(locale).toBe("pt-BR");
      return 0;
    });
    writeWorkspaceRecord.mockReturnValue(true);

    await expect(showEulaDialog("pt-BR")).resolves.toBe(true);
    expect(dialog.showMessageBoxSync).not.toHaveBeenCalled();
  });

  it("propaga locale en para o presenter ao recusar", async () => {
    __setEulaPresenterForTests(async (locale) => {
      expect(locale).toBe("en");
      return 1;
    });

    await expect(showEulaDialog("en")).resolves.toBe(false);
    expect(writeWorkspaceRecord).not.toHaveBeenCalled();
    expect(dialog.showMessageBoxSync).not.toHaveBeenCalled();
  });
});

describe("checkEulaAcceptance", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    __setEulaPlatformForTests(null);
    __setEulaPresenterForTests(null);
  });

  it("retorna true sem mostrar dialog quando EULA ja foi aceito na versao atual", async () => {
    readWorkspaceRecord.mockReturnValue({ accepted: true, version: 2.1 });
    writeWorkspaceRecord.mockReturnValue(true);

    const result = await checkEulaAcceptance("pt-BR");
    expect(dialog.showMessageBoxSync).not.toHaveBeenCalled();
    expect(result).toBe(true);
  });

  it("mostra dialog quando versao do record e anterior", async () => {
    readWorkspaceRecord.mockReturnValue({ accepted: true, version: 0 });
    writeWorkspaceRecord.mockReturnValue(true);
    __setEulaPresenterForTests(async () => 0);

    const result = await checkEulaAcceptance("pt-BR");
    expect(writeWorkspaceRecord).toHaveBeenCalled();
    expect(result).toBe(true);
  });

  it("mostra dialog e retorna true quando usuario aceita (primeira execucao)", async () => {
    readWorkspaceRecord.mockReturnValue(null);
    writeWorkspaceRecord.mockReturnValue(true);
    __setEulaPresenterForTests(async () => 0);

    const result = await checkEulaAcceptance("pt-BR");
    expect(writeWorkspaceRecord).toHaveBeenCalled();
    expect(result).toBe(true);
  });

  it("mostra dialog e retorna false quando usuario recusa", async () => {
    readWorkspaceRecord.mockReturnValue(null);
    __setEulaPresenterForTests(async () => 1);

    const result = await checkEulaAcceptance("pt-BR");
    expect(writeWorkspaceRecord).not.toHaveBeenCalled();
    expect(result).toBe(false);
  });
});

describe("getEulaChangeSummary / re-aceite v2", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("getEulaChangeSummary retorna seções novas quando versão aceita < atual", async () => {
    const { getEulaChangeSummary } = await import("../eula.mjs");
    const summary = getEulaChangeSummary(1);
    expect(summary).toContain("Login opcional");
    expect(summary).toContain("v2.0");
    expect(summary).toContain("v2.1");
    expect(summary).toContain("REsp 964.404/ES");
  });

  it("getEulaChangeSummary(2) inclui apenas a v2.1 (comparação major.minor)", async () => {
    const { getEulaChangeSummary } = await import("../eula.mjs");
    const summary = getEulaChangeSummary(2);
    expect(summary).toContain("v2.1");
    expect(summary).toContain("REsp 964.404/ES");
    expect(summary).not.toContain("Login opcional");
  });

  it("getEulaChangeSummary(2.1) retorna null: nada mais novo que o aceito", async () => {
    const { getEulaChangeSummary } = await import("../eula.mjs");
    expect(getEulaChangeSummary(2.1)).toBeNull();
  });

  it("getEulaChangeSummary retorna null quando não há versão aceita", async () => {
    const { getEulaChangeSummary } = await import("../eula.mjs");
    expect(getEulaChangeSummary(0)).toBeNull();
    expect(getEulaChangeSummary(null)).toBeNull();
  });

  it("re-aceite (v2.0 aceita): resumo com v2.1 aceito → grava v2.1 sem texto integral", async () => {
    readWorkspaceRecord.mockReturnValue({ accepted: true, version: 2 });
    writeWorkspaceRecord.mockReturnValue(true);
    let shownSummary = null;
    __setChangeSummaryPresenterForTests(async (_locale, summary) => {
      shownSummary = summary;
      return true;
    });

    const result = await checkEulaAcceptance("pt-BR");
    expect(result).toBe(true);
    expect(shownSummary).toContain("v2.1");
    expect(shownSummary).toContain("REsp 964.404/ES");
    expect(writeWorkspaceRecord).toHaveBeenCalledWith(
      "eula",
      expect.objectContaining({ accepted: true, version: 2.1 }),
    );
  });

  it("re-aceite (v1 aceita): resumo aceito → grava v2 sem mostrar texto integral", async () => {
    readWorkspaceRecord.mockReturnValue({ accepted: true, version: 1 });
    writeWorkspaceRecord.mockReturnValue(true);
    __setChangeSummaryPresenterForTests(async () => true);

    const result = await checkEulaAcceptance("pt-BR");
    expect(result).toBe(true);
    expect(writeWorkspaceRecord).toHaveBeenCalled();
  });

  it("re-aceite (v1 aceita): resumo recusado → false sem gravar", async () => {
    writeWorkspaceRecord.mockClear();
    readWorkspaceRecord.mockReturnValue({ accepted: true, version: 1 });
    __setChangeSummaryPresenterForTests(async () => false);

    const result = await checkEulaAcceptance("pt-BR");
    expect(result).toBe(false);
    expect(writeWorkspaceRecord).not.toHaveBeenCalled();
  });
});

describe("EULA consulta read-only (CDC/LGPD pós-aceite)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    __setEulaPlatformForTests(null);
    __setEulaPresenterForTests(null);
  });

  it("getCurrentEulaVersion expõe a versão vigente (título do read-only)", () => {
    expect(getCurrentEulaVersion()).toBe(2.1);
  });

  it("openEulaReadOnly abre a janela com payload readOnly + versão atual (win/linux)", async () => {
    __setEulaPlatformForTests("linux");
    const opened = openEulaReadOnly("pt-BR");

    expect(BrowserWindow).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Termos de Uso — v2.1" }),
    );
    const window = BrowserWindow.mock.results[0].value;

    // did-finish-load dispara o eula:init — payload read-only
    const onLoad = window.webContents.on.mock.calls.find(
      ([event]) => event === "did-finish-load",
    )[1];
    onLoad();
    expect(window.webContents.send).toHaveBeenCalledWith(
      "eula:init",
      expect.objectContaining({
        readOnly: true,
        version: getCurrentEulaVersion(),
        text: expect.any(String),
        labels: expect.objectContaining({ close: "Fechar" }),
      }),
    );

    // Fechar a janela resolve sem gravar aceite
    const onClosed = window.on.mock.calls.find(([event]) => event === "closed")[1];
    onClosed();
    await expect(opened).resolves.toBe(true);
    expect(writeWorkspaceRecord).not.toHaveBeenCalled();
  });

  it("openEulaReadOnly NUNCA grava/re-dispara aceite (isEulaAccepted intocado)", async () => {
    __setEulaPlatformForTests("linux");
    const opened = openEulaReadOnly("en");
    const window = BrowserWindow.mock.results[0].value;

    const onLoad = window.webContents.on.mock.calls.find(
      ([event]) => event === "did-finish-load",
    )[1];
    onLoad();
    const onClosed = window.on.mock.calls.find(([event]) => event === "closed")[1];
    onClosed();

    await opened;
    expect(writeWorkspaceRecord).not.toHaveBeenCalled();
    expect(readWorkspaceRecord).not.toHaveBeenCalled();
  });

  it("openEulaReadOnly no macOS: data-URL com v2.1 e sem botões aceitar/recusar", async () => {
    __setEulaPlatformForTests("darwin");
    const opened = openEulaReadOnly("pt-BR");

    expect(BrowserWindow).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Termos de Uso — v2.1" }),
    );
    const window = BrowserWindow.mock.results[0].value;
    const html = window.loadURL.mock.calls[0][0];
    expect(html).toContain("v2.1");
    expect(html).toContain("Fechar");
    expect(html).not.toContain("louvorja-eula://accept");
    expect(html).not.toContain("louvorja-eula://decline");

    const onClosed = window.on.mock.calls.find(([event]) => event === "closed")[1];
    onClosed();
    await expect(opened).resolves.toBe(true);
    expect(writeWorkspaceRecord).not.toHaveBeenCalled();
  });

  it("registerEulaIpc registra o IPC eula:open e o handler abre o read-only", async () => {
    registerEulaIpc(() => "pt-BR");

    expect(ipcMain.handle).toHaveBeenCalledWith(
      "eula:open",
      expect.any(Function),
    );
    const handler = ipcMain.handle.mock.calls[0][1];
    const result = handler();
    expect(BrowserWindow).toHaveBeenCalled();
    const window = BrowserWindow.mock.results[0].value;
    const onClosed = window.on.mock.calls.find(([event]) => event === "closed")[1];
    onClosed();
    await expect(result).resolves.toBe(true);
    expect(writeWorkspaceRecord).not.toHaveBeenCalled();
  });

  it("eula:open honra o locale enviado pelo renderer (en) mesmo com SO pt-BR", async () => {
    __resetEulaIpcForTests();
    registerEulaIpc(() => "pt-BR");

    const handler = ipcMain.handle.mock.calls[0][1];
    const result = handler(undefined, "en");
    const window = BrowserWindow.mock.results[0].value;
    expect(BrowserWindow.mock.calls[0][0]).toEqual(expect.objectContaining({ title: `Terms of Use — v${getCurrentEulaVersion()}` }));
    const onClosed = window.on.mock.calls.find(([event]) => event === "closed")[1];
    onClosed();
    await expect(result).resolves.toBe(true);
  });

  it("eula:open honra o locale enviado pelo renderer (es) com SO en", async () => {
    __resetEulaIpcForTests();
    registerEulaIpc(() => "en");

    const handler = ipcMain.handle.mock.calls[0][1];
    const result = handler(undefined, "es");
    const window = BrowserWindow.mock.results[0].value;
    expect(BrowserWindow.mock.calls[0][0]).toEqual(expect.objectContaining({ title: `Términos de uso — v${getCurrentEulaVersion()}` }));
    const onClosed = window.on.mock.calls.find(([event]) => event === "closed")[1];
    onClosed();
    await expect(result).resolves.toBe(true);
  });

  it("eula:open com locale sem EULA próprio cai em en, nunca pt-BR", async () => {
    __resetEulaIpcForTests();
    registerEulaIpc(() => "pt-BR");

    const handler = ipcMain.handle.mock.calls[0][1];
    const result = handler(undefined, "xx");
    const window = BrowserWindow.mock.results[0].value;
    expect(BrowserWindow.mock.calls[0][0]).toEqual(expect.objectContaining({ title: `Terms of Use — v${getCurrentEulaVersion()}` }));
    const onClosed = window.on.mock.calls.find(([event]) => event === "closed")[1];
    onClosed();
    await expect(result).resolves.toBe(true);
  });

  it("eula:open sem locale do renderer cai no fallback do main (getLocale)", async () => {
    __resetEulaIpcForTests();
    registerEulaIpc(() => "pt-BR");

    const handler = ipcMain.handle.mock.calls[0][1];
    const result = handler(undefined, undefined);
    const window = BrowserWindow.mock.results[0].value;
    expect(BrowserWindow.mock.calls[0][0]).toEqual(expect.objectContaining({ title: `Termos de Uso — v${getCurrentEulaVersion()}` }));
    const onClosed = window.on.mock.calls.find(([event]) => event === "closed")[1];
    onClosed();
    await expect(result).resolves.toBe(true);
  });

  it("eula-dialog.html suporta modo read-only (botão único Fechar, sem aceitar/recusar)", async () => {
    const { readFile } = await import("node:fs/promises");
    const { fileURLToPath } = await import("node:url");
    const html = await readFile(
      fileURLToPath(new URL("../eula-dialog.html", import.meta.url)),
      "utf-8",
    );
    expect(html).toContain('id="close"');
    expect(html).toContain("readOnly");
    // read-only nunca envia decisão de aceite pelo canal IPC
    expect(html).toMatch(/readOnly[\s\S]*?window\.close\(\)/);
  });
});

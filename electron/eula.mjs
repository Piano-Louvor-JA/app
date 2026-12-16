import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, dialog, ipcMain, screen } from "electron";
import { readWorkspaceRecord, writeWorkspaceRecord } from "./workspace.mjs";
import { eulaLocale } from "./eula-locale.mjs";

// Versão vigente do EULA (major.minor). Comparação semântica: registros
// antigos gravavam apenas o major (2 = v2.0); 2.1 > 2 dispara re-aceite.
const CURRENT_EULA_VERSION = 2.1;

/**
 * Converte uma versão (número 2 / 2.1 ou string "2.1") em partes major.minor.
 * @param {number | string | null | undefined} version
 * @returns {{ major: number, minor: number } | null} null se inválida
 */
function parseEulaVersion(version) {
	if (version === null || version === undefined) return null;
	const m = String(version).match(/^(\d+)(?:\.(\d+))?$/);
	if (!m) return null;
	return { major: Number(m[1]), minor: Number(m[2] ?? 0) };
}

/**
 * @param {{ major: number, minor: number }} a
 * @param {{ major: number, minor: number }} b
 * @returns {boolean} true se a < b
 */
function isVersionLess(a, b) {
	if (a.major !== b.major) return a.major < b.major;
	return a.minor < b.minor;
}
const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {null | ((locale: string) => Promise<0 | 1>)} */
let eulaPresenterOverride = null;
/** @type {null | NodeJS.Platform} */
let platformOverrideForTests = null;

function getPlatform() {
	return platformOverrideForTests ?? process.platform;
}

export function __setEulaPlatformForTests(platform) {
	platformOverrideForTests = platform;
}

/**
 * Hook de testes para substituir a janela visual do EULA.
 * Em produção permanece null.
 *
 * @param {null | ((locale: string) => Promise<0 | 1>)} fn
 */
export function __setEulaPresenterForTests(fn) {
	eulaPresenterOverride = fn;
}

/** @type {null | ((locale: string) => Promise<boolean>)} */
let changeSummaryPresenterOverride = null;

/**
 * Hook de testes para substituir a janela de resumo do re-aceite.
 * @param {null | ((locale: string, summary: string) => Promise<boolean>)} fn
 */
export function __setChangeSummaryPresenterForTests(fn) {
	changeSummaryPresenterOverride = fn;
}

/**
 * Verifica se o EULA foi aceito pelo usuário.
 * Lê o record 'eula' do workspace (arquivo .bin criptografado).
 * Checa nao so flag accepted mas tambem a versao — se a versao
 * do record for menor que CURRENT_EULA_VERSION, forca re-aceite.
 *
 * @returns {boolean} true se aceito na versao atual, false caso contrario.
 */
export function isEulaAccepted() {
	const record = readWorkspaceRecord("eula");
	if (!record) return false;
	if (record.accepted !== true) return false;
	const recordVersion = parseEulaVersion(record.version);
	const currentVersion = parseEulaVersion(CURRENT_EULA_VERSION);
	if (!recordVersion || !currentVersion) return false;
	if (isVersionLess(recordVersion, currentVersion)) return false;
	return true;
}

/**
 * Persiste a aceitação do EULA no workspace.
 * Grava record com flag accepted: true, versão e data.
 *
 * @returns {boolean} true se gravado com sucesso.
 */
export function acceptEula() {
	return writeWorkspaceRecord("eula", {
		accepted: true,
		version: CURRENT_EULA_VERSION,
		date: new Date().toISOString(),
	});
}

/**
 * Retorna o caminho base onde os arquivos EULA estão localizados.
 * Em dev: relativo ao cwd do projeto (docs/LEGAL/eula).
 * Em prod: relativo a app.getAppPath() (resources dentro do package).
 *
 * @returns {string} Caminho absoluto para o diretório eula.
 */
function getEulaDir() {
	try {
		return path.join(app.getAppPath(), "electron", "legal", "eula");
	} catch {
		return path.resolve(process.cwd(), "electron", "legal", "eula");
	}
}

/**
 * Lê o texto do EULA para um locale específico.
 *
 * @param {string} locale - Locale do EULA ('pt-BR', 'en', 'es').
 * @returns {string} Conteúdo do EULA como texto plano.
 */
export function getEulaText(locale) {
	const candidates = [
		path.join(getEulaDir(), `${locale}.txt`),
		path.join(getEulaDir(), "en.txt"),
		path.join(getEulaDir(), "pt-BR.txt"),
	];

	let lastError = null;
	for (const filePath of candidates) {
		try {
			return readFileSync(filePath, "utf-8").replace(/^\uFEFF/, "");
		} catch (error) {
			lastError = error;
		}
	}

	const detail =
		lastError instanceof Error ? lastError.message : String(lastError ?? "arquivo ausente");
	throw new Error(
		`Não foi possível carregar o EULA (${locale}). Verifique se docs/LEGAL/eula está no pacote. ${detail}`,
	);
}

const CHANGE_SUMMARY_TEXT = {
	"pt-BR": { heading: "Nossos termos foram atualizados", subheading: "Veja o que mudou:" },
	en: { heading: "Our terms have been updated", subheading: "Here is what changed:" },
	es: { heading: "Nuestros términos fueron actualizados", subheading: "Esto es lo que cambió:" },
	ru: { heading: "Наши условия были обновлены", subheading: "Вот что изменилось:" },
	uk: { heading: "Наші умови було оновлено", subheading: "Ось що змінилося:" },
	fr: { heading: "Nos conditions ont été mises à jour", subheading: "Voici ce qui a changé :" },
	it: { heading: "I nostri termini sono stati aggiornati", subheading: "Ecco cosa è cambiato:" },
	nl: { heading: "Onze voorwaarden zijn bijgewerkt", subheading: "Dit is wat er is veranderd:" },
	pl: { heading: "Nasze warunki zostały zaktualizowane", subheading: "Oto, co się zmieniło:" },
	tr: { heading: "Şartlarımız güncellendi", subheading: "Değişenler:" },
	ar: { heading: "تم تحديث شروطنا", subheading: "إليك ما تغيّر:" },
	hi: { heading: "हमारी शर्तें अपडेट की गई हैं", subheading: "क्या बदला है:" },
	ja: { heading: "利用規約が更新されました", subheading: "変更点:" },
	ko: { heading: "이용 약관이 업데이트되었습니다", subheading: "변경 사항:" },
	zh: { heading: "我们的条款已更新", subheading: "变更内容如下：" },
};

function getEulaDialogLabels(locale) {
	const labels = {
		"pt-BR": { title: "EULA — LouvorJA", subtitle: "EULA — End User License Agreement", accept: "Aceitar", decline: "Recusar" },
		en: { title: "EULA — LouvorJA", subtitle: "End User License Agreement", accept: "Accept", decline: "Decline" },
		es: { title: "EULA — LouvorJA", subtitle: "Acuerdo de licencia de usuario final", accept: "Aceptar", decline: "Rechazar" },
		ru: { title: "EULA — LouvorJA", subtitle: "Лицензионное соглашение с конечным пользователем", accept: "Принять", decline: "Отклонить" },
		uk: { title: "EULA — LouvorJA", subtitle: "Ліцензійна угода з кінцевим користувачем", accept: "Прийняти", decline: "Відхилити" },
		fr: { title: "EULA — LouvorJA", subtitle: "Contrat de licence utilisateur final", accept: "Accepter", decline: "Refuser" },
		it: { title: "EULA — LouvorJA", subtitle: "Contratto di licenza per l'utente finale", accept: "Accetta", decline: "Rifiuta" },
		nl: { title: "EULA — LouvorJA", subtitle: "Licentieovereenkomst voor eindgebruikers", accept: "Accepteren", decline: "Weigeren" },
		pl: { title: "EULA — LouvorJA", subtitle: "Umowa licencyjna użytkownika końcowego", accept: "Akceptuj", decline: "Odrzuć" },
		tr: { title: "EULA — LouvorJA", subtitle: "Son Kullanıcı Lisans Sözleşmesi", accept: "Kabul et", decline: "Reddet" },
		ar: { title: "EULA — LouvorJA", subtitle: "اتفاقية ترخيص المستخدم النهائي", accept: "قبول", decline: "رفض" },
		hi: { title: "EULA — LouvorJA", subtitle: "अंतिम उपयोगकर्ता लाइसेंस समझौता", accept: "स्वीकार करें", decline: "अस्वीकार करें" },
		ja: { title: "EULA — LouvorJA", subtitle: "エンドユーザー使用許諾契約書", accept: "同意する", decline: "拒否" },
		ko: { title: "EULA — LouvorJA", subtitle: "최종 사용자 라이선스 계약", accept: "동의", decline: "거부" },
		zh: { title: "EULA — LouvorJA", subtitle: "最终用户许可协议", accept: "接受", decline: "拒绝" },
	};
	return labels[locale] || labels.en;
}

/**
 * Rótulos do modo read-only (consulta pós-aceite — CDC contrato de adesão +
 * LGPD transparência). Título carrega a versão vigente.
 * @param {string} locale
 * @returns {{ title: string, close: string }}
 */
function getEulaReadOnlyLabels(locale) {
	const version = `v${CURRENT_EULA_VERSION}`;
	const labels = {
		"pt-BR": {
			title: `Termos de Uso — ${version}`,
			close: "Fechar",
		},
		en: {
			title: `Terms of Use — ${version}`,
			close: "Close",
		},
		es: {
			title: `Términos de uso — ${version}`,
			close: "Cerrar",
		},
		ru: { title: `Условия использования — ${version}`, close: "Закрыть" },
		uk: { title: `Умови використання — ${version}`, close: "Закрити" },
		fr: { title: `Conditions d'utilisation — ${version}`, close: "Fermer" },
		it: { title: `Termini di utilizzo — ${version}`, close: "Chiudi" },
		nl: { title: `Gebruiksvoorwaarden — ${version}`, close: "Sluiten" },
		pl: { title: `Warunki użytkowania — ${version}`, close: "Zamknij" },
		tr: { title: `Kullanım Şartları — ${version}`, close: "Kapat" },
		ar: { title: `شروط الاستخدام — ${version}`, close: "إغلاق" },
		hi: { title: `उपयोग की शर्तें — ${version}`, close: "बंद करें" },
		ja: { title: `利用規約 — ${version}`, close: "閉じる" },
		ko: { title: `이용 약관 — ${version}`, close: "닫기" },
		zh: { title: `使用条款 — ${version}`, close: "关闭" },
	};
	return labels[locale] || labels.en;
}

/**
 * Versão vigente do EULA (usada no título do modo read-only e em testes).
 * @returns {number}
 */
export function getCurrentEulaVersion() {
	return CURRENT_EULA_VERSION;
}

function escapeHtml(value) {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

function presentMacosEulaAcceptanceWindow(locale) {
	const eulaText = getEulaText(locale);
	const labels = getEulaDialogLabels(locale);

	return new Promise((resolve) => {
		const workArea = screen.getPrimaryDisplay().workAreaSize;
		const win = new BrowserWindow({
			width: Math.min(760, Math.max(420, workArea.width - 32)),
			height: Math.min(680, Math.max(360, workArea.height - 32)),
			minWidth: 400,
			minHeight: 320,
			center: true,
			show: false,
			resizable: true,
			maximizable: true,
			fullscreenable: false,
			autoHideMenuBar: true,
			backgroundColor: "#12121c",
			title: labels.title,
			webPreferences: {
				nodeIntegration: false,
				contextIsolation: true,
				sandbox: true,
				webSecurity: true,
				allowRunningInsecureContent: false,
				webviewTag: false,
				devTools: false,
			},
		});
		let settled = false;
		const finish = (choice) => {
			if (settled) return;
			settled = true;
			resolve(choice);
			if (!win.isDestroyed()) win.destroy();
		};
		win.webContents.on("will-navigate", (event, targetUrl) => {
			event.preventDefault();
			try {
				const target = new URL(targetUrl);
				if (target.protocol !== "louvorja-eula:") return;
				if (target.hostname === "accept") finish(0);
				if (target.hostname === "decline") finish(1);
			} catch {
				// Bloqueia qualquer navegação fora das ações locais.
			}
		});
		win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
		win.webContents.on("will-attach-webview", (event) => event.preventDefault());
		win.on("close", (event) => {
			if (!settled) {
				event.preventDefault();
				finish(1);
			}
		});
		win.on("closed", () => finish(1));
		win.once("ready-to-show", () => {
			win.show();
			win.focus();
		});
		const html = `<!doctype html><html lang="${escapeHtml(locale)}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-src 'none'"><style>html,body{height:100%;margin:0}body{display:flex;flex-direction:column;color:#f5f5f7;background:#12121c;font:14px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}header{padding:24px 28px 14px;border-bottom:1px solid #343440}h1{margin:0 0 6px;color:#ffd200;font-size:22px}main{flex:1;min-height:0;overflow:auto;padding:22px 28px}pre{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.55 inherit}footer{display:flex;justify-content:flex-end;gap:10px;padding:16px 28px;border-top:1px solid #343440;background:#181822}a{padding:9px 18px;border-radius:7px;color:#f5f5f7;text-decoration:none;background:#3a3a46}.primary{color:#111;background:#ffd200;font-weight:600}</style></head><body><header><h1>${escapeHtml(labels.title)}</h1><p>${escapeHtml(labels.subtitle)}</p></header><main><pre>${escapeHtml(eulaText)}</pre></main><footer><a href="louvorja-eula://decline">${escapeHtml(labels.decline)}</a><a class="primary" href="louvorja-eula://accept">${escapeHtml(labels.accept)}</a></footer></body></html>`;
		void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).catch(() => finish(1));
	});
}

/**
 * Abre janela rolável com o texto do EULA e botões fixos.
 * @param {string} locale
 * @returns {Promise<0 | 1>} 0 = Aceitar, 1 = Recusar
 */
export function presentEulaAcceptanceWindow(locale) {
	if (eulaPresenterOverride) {
		return eulaPresenterOverride(locale);
	}

	if (getPlatform() === "darwin") {
		return presentMacosEulaAcceptanceWindow(locale);
	}

	const eulaText = getEulaText(locale);
	const labels = getEulaDialogLabels(locale);

	return new Promise((resolve) => {
		const workArea = screen.getPrimaryDisplay().workAreaSize;
		const width = Math.min(720, Math.max(420, Math.floor(workArea.width * 0.85)));
		const height = Math.min(560, Math.max(360, Math.floor(workArea.height * 0.8)));

		const win = new BrowserWindow({
			width,
			height,
			minWidth: 400,
			minHeight: 320,
			center: true,
			show: false,
			resizable: true,
			maximizable: true,
			alwaysOnTop: true,
			autoHideMenuBar: true,
			backgroundColor: "#12121c",
			title: labels.title,
			webPreferences: {
				nodeIntegration: true,
				contextIsolation: false,
				sandbox: false,
			},
		});

		const channel = `eula:decision:${win.id}`;
		let settled = false;

		const finish = (choice) => {
			if (settled) return;
			settled = true;
			ipcMain.removeListener(channel, onDecision);
			if (!win.isDestroyed()) {
				win.close();
			}
			resolve(choice);
		};

		const onDecision = (_event, accepted) => {
			finish(accepted ? 0 : 1);
		};

		ipcMain.once(channel, onDecision);

		win.on("closed", () => {
			// Fechar a janela (X) equivale a recusar — fluxo de confirmação segue.
			finish(1);
		});

		win.webContents.on("did-finish-load", () => {
			win.webContents.send("eula:init", {
				text: eulaText,
				labels,
				channel,
			});
			if (!win.isDestroyed()) {
				win.show();
				win.focus();
			}
		});

		void win.loadFile(path.join(__dirname, "eula-dialog.html"));
	});
}

/**
 * Exibe o dialog modal do EULA para o usuário.
 * Botão 0 = "Aceitar", Botão 1 = "Recusar".
 *
 * @param {string} locale - Locale do EULA ('pt-BR', 'en', 'es').
 * @returns {Promise<boolean>} true se aceitou, false se recusou.
 */
export async function showEulaDialog(locale) {
	const choice = await presentEulaAcceptanceWindow(locale);

	if (choice === 0) {
		acceptEula();
		return true;
	}

	return false;
}

/**
 * Janela HTML segura (macOS) em modo consulta read-only: texto integral do
 * EULA com título versionado e botão único "Fechar". Sem aceitar/recusar —
 * nunca grava nem re-dispara aceite.
 * @param {string} locale
 * @returns {Promise<boolean>} true quando fechada
 */
function presentMacosEulaReadOnlyWindow(locale) {
	const eulaText = getEulaText(locale);
	const labels = getEulaReadOnlyLabels(locale);

	return new Promise((resolve) => {
		const workArea = screen.getPrimaryDisplay().workAreaSize;
		const win = new BrowserWindow({
			width: Math.min(760, Math.max(420, workArea.width - 32)),
			height: Math.min(680, Math.max(360, workArea.height - 32)),
			minWidth: 400,
			minHeight: 320,
			center: true,
			show: false,
			resizable: true,
			maximizable: true,
			fullscreenable: false,
			autoHideMenuBar: true,
			backgroundColor: "#12121c",
			title: labels.title,
			webPreferences: {
				nodeIntegration: false,
				contextIsolation: true,
				sandbox: true,
				webSecurity: true,
				allowRunningInsecureContent: false,
				webviewTag: false,
				devTools: false,
			},
		});
		let settled = false;
		const finish = () => {
			if (settled) return;
			settled = true;
			resolve(true);
			if (!win.isDestroyed()) win.destroy();
		};
		win.webContents.on("will-navigate", (event, targetUrl) => {
			event.preventDefault();
			try {
				const target = new URL(targetUrl);
				if (target.protocol !== "louvorja-eula:") return;
				if (target.hostname === "close") finish();
			} catch {
				// Bloqueia qualquer navegação fora das ações locais.
			}
		});
		win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
		win.webContents.on("will-attach-webview", (event) => event.preventDefault());
		win.on("closed", () => finish());
		win.once("ready-to-show", () => {
			win.show();
			win.focus();
		});
		const html = `<!doctype html><html lang="${escapeHtml(locale)}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-src 'none'"><style>html,body{height:100%;margin:0}body{display:flex;flex-direction:column;color:#f5f5f7;background:#12121c;font:14px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}header{padding:24px 28px 14px;border-bottom:1px solid #343440}h1{margin:0 0 6px;color:#ffd200;font-size:22px}main{flex:1;min-height:0;overflow:auto;padding:22px 28px}pre{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.55 inherit}footer{display:flex;justify-content:flex-end;gap:10px;padding:16px 28px;border-top:1px solid #343440;background:#181822}a{padding:9px 18px;border-radius:7px;color:#f5f5f7;text-decoration:none;background:#3a3a46}.primary{color:#111;background:#ffd200;font-weight:600}</style></head><body><header><h1>${escapeHtml(labels.title)}</h1><p>${escapeHtml(labels.title)}</p></header><main><pre>${escapeHtml(eulaText)}</pre></main><footer><a class="primary" href="louvorja-eula://close">${escapeHtml(labels.close)}</a></footer></body></html>`;
		void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).catch(() => finish());
	});
}

/**
 * Abre o EULA em modo consulta read-only (Configurações › Geral).
 * Mesma janela/CSS do fluxo de aceite, mas SEM botões aceitar/recusar:
 * título com a versão atual e botão único "Fechar". JAMAIS grava aceite.
 * @param {string} locale
 * @returns {Promise<boolean>} true quando o usuário fecha a janela
 */
export async function openEulaReadOnly(locale) {
	if (getPlatform() === "darwin") {
		return presentMacosEulaReadOnlyWindow(locale);
	}

	const eulaText = getEulaText(locale);
	const labels = getEulaReadOnlyLabels(locale);

	return new Promise((resolve) => {
		const workArea = screen.getPrimaryDisplay().workAreaSize;
		const width = Math.min(720, Math.max(420, Math.floor(workArea.width * 0.85)));
		const height = Math.min(560, Math.max(360, Math.floor(workArea.height * 0.8)));

		const win = new BrowserWindow({
			width,
			height,
			minWidth: 400,
			minHeight: 320,
			center: true,
			show: false,
			resizable: true,
			maximizable: true,
			autoHideMenuBar: true,
			backgroundColor: "#12121c",
			title: labels.title,
			webPreferences: {
				nodeIntegration: true,
				contextIsolation: false,
				sandbox: false,
			},
		});

		win.on("closed", () => {
			resolve(true);
		});

		win.webContents.on("did-finish-load", () => {
			win.webContents.send("eula:init", {
				text: eulaText,
				labels,
				channel: null,
				readOnly: true,
				version: CURRENT_EULA_VERSION,
			});
			if (!win.isDestroyed()) {
				win.show();
				win.focus();
			}
		});

		void win.loadFile(path.join(__dirname, "eula-dialog.html"));
	});
}

/** IPC registrado uma única vez por processo (guard contra re-registro no HMR/dev). */
let eulaIpcRegistered = false;

/**
 * Registra o IPC `eula:open` no main: abre o dialog read-only do EULA.
 * Renderer invoca via preload (louvorja.eula.open(locale)).
 * O locale da interface tem prioridade (validado contra EULA_SUPPORTED via
 * eulaLocale — locale sem EULA próprio cai em en, nunca pt-BR); sem locale
 * do renderer, cai no fallback getLocale() (eulaLocale(app.getLocale())).
 * @param {() => string} getLocale - resolve o locale do SO (resolveAppLocale não é alterado)
 */
export function registerEulaIpc(getLocale) {
	if (eulaIpcRegistered) return;
	eulaIpcRegistered = true;
	ipcMain.handle("eula:open", async (_event, requestedLocale) => {
		const locale =
			typeof requestedLocale === "string" && requestedLocale.trim()
				? eulaLocale(requestedLocale)
				: getLocale();
		await openEulaReadOnly(locale);
		return true;
	});
}

/** Hook de testes: permite re-registrar o IPC eula:open entre testes. */
export function __resetEulaIpcForTests() {
	eulaIpcRegistered = false;
}

/**
 * Retorna o resumo "o que mudou" desde a versão aceita pelo usuário.
 * Usado no re-aceite: em vez de reapresentar o texto inteiro sem contexto,
 * o usuário vê primeiro um resumo das mudanças (LGPD: novo aceite informado).
 * @param {number} acceptedVersion - versão que o usuário aceitou (0 se nenhuma)
 * @returns {string | null} texto do resumo, ou null se não houver/erro
 */
export function getEulaChangeSummary(acceptedVersion) {
	const accepted = parseEulaVersion(acceptedVersion);
	if (!accepted || (accepted.major === 0 && accepted.minor === 0)) return null;
	try {
		const changelogPath = path.join(getEulaDir(), "CHANGELOG.md");
		const raw = readFileSync(changelogPath, "utf-8");
		// extrai as seções de versão > acceptedVersion (comparação major.minor)
		const sections = raw.split(/^## /m).slice(1);
		const newer = sections.filter((s) => {
			const m = s.match(/v(\d+)\.(\d+)/);
			if (!m) return false;
			const section = { major: Number(m[1]), minor: Number(m[2]) };
			return isVersionLess(accepted, section);
		});
		if (newer.length === 0) return null;
		return newer
			.map((s) => s.trim())
			.join("\n\n---\n\n");
	} catch {
		return null;
	}
}

/**
 * Janela HTML com o resumo "o que mudou" (re-aceite v2+).
 * Modal nativo (showMessageBoxSync) não renderiza markdown — o resumo
 * é markdown do CHANGELOG.md e merece leitura decente (LGPD: aceite informado).
 * @param {string} locale
 * @param {string} summaryMarkdown
 * @returns {Promise<boolean>} true = aceitou, false = recusou/fechou
 */
function presentChangeSummaryWindow(locale, summaryMarkdown) {
	return new Promise((resolve) => {
		const labels = getEulaDialogLabels(locale);
		const heading = CHANGE_SUMMARY_TEXT[locale]?.heading ?? CHANGE_SUMMARY_TEXT.en.heading;
		const subheading = CHANGE_SUMMARY_TEXT[locale]?.subheading ?? CHANGE_SUMMARY_TEXT.en.subheading;

		const win = new BrowserWindow({
			width: 620,
			height: 620,
			center: true,
			show: false,
			resizable: true,
			autoHideMenuBar: true,
			alwaysOnTop: true,
			backgroundColor: "#12121c",
			title: labels.title,
			webPreferences: {
				nodeIntegration: false,
				contextIsolation: true,
				sandbox: true,
			},
		});

		let settled = false;
		const finish = (accepted) => {
			if (settled) return;
			settled = true;
			if (!win.isDestroyed()) win.destroy();
			resolve(accepted);
		};
		win.on("closed", () => finish(false));
		win.webContents.on("will-navigate", (event, targetUrl) => {
			event.preventDefault();
			try {
				const target = new URL(targetUrl);
				if (target.protocol !== "louvorja-eula:") return;
				if (target.hostname === "accept") finish(true);
				if (target.hostname === "decline") finish(false);
			} catch {
				/* ignora URLs externas */
			}
		});

		const body = markdownToHtml(summaryMarkdown);
		const html = `<!doctype html><html lang="${escapeHtml(locale)}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-src 'none'"><style>html,body{height:100%;margin:0}body{display:flex;flex-direction:column;color:#f5f5f7;background:#12121c;font:14px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}header{padding:22px 26px 12px;border-bottom:1px solid #343440}h1{margin:0 0 4px;color:#ffd200;font-size:20px}main{flex:1;min-height:0;overflow:auto;padding:18px 26px}h2{font-size:16px;color:#ffd200;margin:14px 0 8px}ul{margin:6px 0;padding-left:20px}li{margin:4px 0;line-height:1.5}hr{border:0;border-top:1px solid #343440;margin:14px 0}footer{display:flex;justify-content:flex-end;gap:10px;padding:14px 26px;border-top:1px solid #343440;background:#181822}a{padding:9px 18px;border-radius:7px;color:#f5f5f7;text-decoration:none;background:#3a3a46}.primary{color:#111;background:#ffd200;font-weight:600}</style></head><body><header><h1>${escapeHtml(heading)}</h1><p>${escapeHtml(subheading)}</p></header><main>${body}</main><footer><a href="louvorja-eula://decline">${escapeHtml(labels.decline)}</a><a class="primary" href="louvorja-eula://accept">${escapeHtml(labels.accept)}</a></footer></body></html>`;
		win.once("ready-to-show", () => {
			win.show();
			win.focus();
		});
		void win
			.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
			.catch(() => finish(false));
	});
}

/**
 * Markdown mínimo → HTML seguro (títulos ##, itens -, **bold**, ---).
 * Entrada é o CHANGELOG.md versionado no repo (fonte confiável), e a saída
 * passa por escapeHtml por pedaço — sem XSS mesmo se o texto mudar.
 * @param {string} md
 * @returns {string} html
 */
function markdownToHtml(md) {
	const inline = (text) =>
		escapeHtml(text)
			.replaceAll(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
	const lines = md.split("\n");
	const out = [];
	for (const line of lines) {
		const trimmed = line.trim();
		if (!trimmed) continue;
		if (trimmed.startsWith("## ")) out.push(`<h2>${inline(trimmed.slice(3))}</h2>`);
		else if (trimmed === "---") out.push("<hr>");
		else if (trimmed.startsWith("- ")) out.push(`<ul><li>${inline(trimmed.slice(2))}</li></ul>`);
		else out.push(`<p>${inline(trimmed)}</p>`);
	}
	// agrupa <li> consecutivos numa única <ul>
	return out
		.join("\n")
		.replaceAll("</ul>\n<ul>", "");
}

/**
 * Orquestra a verificação do EULA no startup.
 * Se já aceito na versao atual, retorna true sem exibir dialog.
 * Se não aceito, exibe o dialog e retorna a decisão do usuário.
 *
 * @param {string} locale - Locale do EULA ('pt-BR', 'en', 'es').
 * @returns {Promise<boolean>} true se EULA está aceito, false caso contrário.
 */
export async function checkEulaAcceptance(locale) {
	if (isEulaAccepted()) {
		return true;
	}

	// Re-aceite: usuário já aceitou uma versão anterior — mostra resumo
	// "o que mudou" antes do texto integral (transparência LGPD).
	const record = readWorkspaceRecord("eula");
	const previousVersion = record?.accepted === true ? Number(record.version ?? 0) : 0;
	const previous = parseEulaVersion(previousVersion);
	const current = parseEulaVersion(CURRENT_EULA_VERSION);
	if (
		previous &&
		current &&
		previous.major >= 1 &&
		isVersionLess(previous, current)
	) {
		const summary = getEulaChangeSummary(previousVersion);
		if (summary) {
			const presenter = changeSummaryPresenterOverride ?? presentChangeSummaryWindow;
			const accepted = await presenter(locale, summary);
			if (accepted) {
				// aceitou no resumo: grava e pula o texto integral
				acceptEula();
				return true;
			}
			return false;
		}
	}

	return showEulaDialog(locale);
}

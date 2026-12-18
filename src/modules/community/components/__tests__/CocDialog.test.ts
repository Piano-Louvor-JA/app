import { afterEach, describe, expect, it } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import CocDialog from "../CocDialog.vue";

// UX Rafael 17/12: o modal exibe o CÓDIGO COMPLETO dentro do app — sem mandar o
// usuário para a página externa. Texto vem do i18n (offline; o site bloqueia iframe
// no Electron, então nada de embed).
const SECTIONS = ["celebrate", "notAllowed", "moderation", "gameMasters", "transparency", "invitation"];

const messages = {
	"pt-BR": {
		media: {
			publishRules: {
				gotIt: "Entendi",
				conduct: {
					title: "Código de Conduta",
					lastUpdated: "Versão 1.0",
					intro: "Introdução do código.",
					purposeQuote: "Propósito do código.",
					tocLabel: "Seções",
					sections: {
						celebrate: { title: "O que celebramos", body: ["Glorifica a Deus.", "Respeito entre membros."] },
						notAllowed: { title: "O que não é permitido", body: ["Conteúdo impróprio."] },
						moderation: { title: "Moderação", body: ["Ocultar não é remover."] },
						gameMasters: { title: "Game Masters", body: ["Doze servos."] },
						transparency: { title: "Transparência", body: ["Nada é removido em silêncio."] },
						invitation: { title: "Um convite", body: ["Venha servir."], quote: "Tudo o que fizerem, façam de coração." },
					},
				},
			},
		},
	},
};

let wrapper: VueWrapper | undefined;
const q = (id: string) => document.querySelector(`[data-testid="${id}"]`);

function mountDialog(open: boolean, locale = "pt-BR") {
	wrapper = mount(CocDialog, {
		props: { open },
		global: {
			plugins: [createI18n({ legacy: false, locale, fallbackLocale: "pt-BR", messages })],
		},
		attachTo: document.body,
	});
	return wrapper;
}

// Teleport vive em document.body: desmonta e limpa (só limpeza de teste, sem conteúdo externo).
afterEach(() => {
	wrapper?.unmount();
	wrapper = undefined;
	document.body.replaceChildren();
});

describe("CocDialog — Código completo dentro do app", () => {
	it("fechado: não renderiza", () => {
		mountDialog(false);
		expect(q("coc-dialog")).toBeNull();
	});

	it("aberto: mostra título, versão, introdução e propósito", () => {
		mountDialog(true);
		const txt = q("coc-dialog")?.textContent ?? "";
		expect(txt).toContain("Código de Conduta");
		expect(txt).toContain("Versão 1.0");
		expect(txt).toContain("Introdução do código.");
		expect(txt).toContain("Propósito do código.");
	});

	it.each(SECTIONS)("seção %s aparece com título e parágrafos", (id) => {
		mountDialog(true);
		const sec = q(`coc-section-${id}`);
		expect(sec).not.toBeNull();
		expect(sec?.querySelector("h3")?.textContent?.trim().length).toBeGreaterThan(0);
		expect(sec?.querySelectorAll("p").length).toBeGreaterThan(0);
	});

	it("mostra o texto integral: todos os parágrafos de cada seção e a citação final", () => {
		mountDialog(true);
		const sec = q("coc-section-celebrate")?.textContent ?? "";
		expect(sec).toContain("Glorifica a Deus.");
		expect(sec).toContain("Respeito entre membros.");
		expect(q("coc-section-invitation")?.textContent).toContain("façam de coração.");
	});

	it("NÃO manda o usuário para fora: sem link externo, sem iframe", () => {
		mountDialog(true);
		expect(q("coc-dialog-full")).toBeNull();
		expect(q("coc-dialog")?.querySelector("a[href]")).toBeNull();
		expect(document.querySelector("iframe")).toBeNull();
	});

	it("o texto longo rola dentro do painel", () => {
		mountDialog(true);
		expect(q("coc-dialog-body")).not.toBeNull();
	});

	it("tem sumário por botões, um por seção", () => {
		mountDialog(true);
		expect(q("coc-dialog-toc")?.querySelectorAll("button").length).toBe(SECTIONS.length);
	});

	it("Entendi emite close", () => {
		const w = mountDialog(true);
		(q("coc-dialog-close") as HTMLButtonElement).click();
		expect(w.emitted("close")).toHaveLength(1);
	});

	it("clicar no backdrop emite close", () => {
		const w = mountDialog(true);
		(document.querySelector(".coc-dialog__backdrop") as HTMLElement).click();
		expect(w.emitted("close")).toHaveLength(1);
	});

	it("Esc fecha; é um diálogo modal acessível", () => {
		const w = mountDialog(true);
		const dlg = q("coc-dialog") as HTMLElement;
		expect(dlg.getAttribute("role")).toBe("dialog");
		expect(dlg.getAttribute("aria-modal")).toBe("true");
		dlg.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
		expect(w.emitted("close")).toHaveLength(1);
	});
});

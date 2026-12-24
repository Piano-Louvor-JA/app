import { afterEach, describe, expect, it } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import { nextTick } from "vue";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import CodeOfConductDialog from "../CodeOfConductDialog.vue";
import ptBR from "@modules/community/locales/pt-BR";
import en from "@modules/community/locales/en";
import es from "@modules/community/locales/es";
import ar from "@modules/community/locales/ar";

const SECTIONS = [
	"celebrate",
	"notAllowed",
	"moderation",
	"gameMasters",
	"transparency",
	"invitation",
] as const;

const messages = {
	"pt-BR": { ...ptBR, media: { publishRules: { gotIt: "Entendi" } } },
	en: { ...en, media: { publishRules: { gotIt: "Got it" } } },
	es: { ...es, media: { publishRules: { gotIt: "Entendido" } } },
	ar: { ...ar, media: { publishRules: { gotIt: "فهمت" } } },
};

let wrapper: VueWrapper | undefined;
const q = (id: string) => document.querySelector(`[data-testid="${id}"]`);

function mountDialog(open: boolean, locale = "pt-BR") {
	wrapper = mount(CodeOfConductDialog, {
		props: { open },
		global: {
			plugins: [createI18n({ legacy: false, locale, fallbackLocale: "pt-BR", messages })],
		},
		attachTo: document.body,
	});
	return wrapper;
}

afterEach(() => {
	wrapper?.unmount();
	wrapper = undefined;
	document.body.innerHTML = "";
});

describe("CodeOfConductDialog", () => {
	it("fechado: não renderiza", () => {
		mountDialog(false);
		expect(q("coc-dialog")).toBeNull();
	});

	it("aberto: role=dialog, aria-modal e aria-labelledby apontando p/ o título", () => {
		mountDialog(true);
		const dlg = q("coc-dialog") as HTMLElement;
		expect(dlg.getAttribute("role")).toBe("dialog");
		expect(dlg.getAttribute("aria-modal")).toBe("true");
		const id = dlg.getAttribute("aria-labelledby") as string;
		expect(document.getElementById(id)?.textContent).toContain(
			"Código de Conduta da Comunidade",
		);
	});

	it("AC1/AC3: mostra as 6 seções completas (todos os parágrafos) em pt-BR", () => {
		mountDialog(true);
		for (const id of SECTIONS) {
			const sec = q(`coc-section-${id}`) as HTMLElement;
			expect(sec, id).not.toBeNull();
			const body = (ptBR as any).conduct.sections[id].body as string[];
			expect(sec.querySelectorAll("p").length).toBeGreaterThanOrEqual(body.length);
			for (const p of body) expect(sec.textContent).toContain(p);
		}
		expect(q("coc-dialog")?.textContent).toContain(
			(ptBR as any).conduct.sections.invitation.quote,
		);
	});

	it("índice com 6 itens apontando para as seções", () => {
		mountDialog(true);
		const links = document.querySelectorAll('[data-testid="coc-toc"] button');
		expect(links.length).toBe(6);
	});

	it("AC1/AC2: sem link externo nem iframe (texto embutido)", () => {
		mountDialog(true);
		expect(document.querySelector("iframe")).toBeNull();
		expect(document.querySelector('[data-testid="coc-dialog"] a[href]')).toBeNull();
		expect(document.querySelector('[data-testid="coc-dialog"] [target="_blank"]')).toBeNull();
	});

	it.each([
		["en", "Code of Conduct"],
		["es", "Código de Conducta"],
		["ar", (ar as any).conduct.title],
	])("AC3: %s renderiza o texto do idioma da interface", (locale, titlePart) => {
		mountDialog(true, locale);
		const dlg = q("coc-dialog") as HTMLElement;
		expect(dlg.textContent).toContain(titlePart);
		const loc = { en, es, ar }[locale as "en" | "es" | "ar"] as any;
		expect(dlg.textContent).toContain(loc.conduct.sections.notAllowed.body[0]);
	});

	it("AC3: ar é RTL (dir=rtl); pt-BR e en são ltr", () => {
		mountDialog(true, "ar");
		expect((q("coc-dialog") as HTMLElement).getAttribute("dir")).toBe("rtl");
		wrapper?.unmount();
		document.body.innerHTML = "";
		mountDialog(true, "en");
		expect((q("coc-dialog") as HTMLElement).getAttribute("dir")).toBe("ltr");
	});

	it("AC4: Esc fecha", async () => {
		const w = mountDialog(true);
		(q("coc-dialog") as HTMLElement).dispatchEvent(
			new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
		);
		await nextTick();
		expect(w.emitted("close")).toHaveLength(1);
	});

	it("AC4: backdrop e botão Entendi fecham", () => {
		const w = mountDialog(true);
		(document.querySelector(".coc-dialog__backdrop") as HTMLElement).click();
		(q("coc-dialog-close") as HTMLButtonElement).click();
		expect(w.emitted("close")).toHaveLength(2);
	});

	it("AC4: foco entra no modal ao abrir e volta ao gatilho ao fechar", async () => {
		const trigger = document.createElement("button");
		document.body.appendChild(trigger);
		trigger.focus();
		const w = mountDialog(true);
		await nextTick();
		await nextTick();
		const dlg = q("coc-dialog") as HTMLElement;
		expect(dlg.contains(document.activeElement)).toBe(true);
		await w.setProps({ open: false });
		await nextTick();
		expect(document.activeElement).toBe(trigger);
	});

	it("AC4: Tab no último elemento volta ao primeiro (foco preso)", async () => {
		mountDialog(true);
		await nextTick();
		await nextTick();
		const dlg = q("coc-dialog") as HTMLElement;
		const focusables = dlg.querySelectorAll<HTMLElement>("button");
		const last = focusables[focusables.length - 1];
		last.focus();
		dlg.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
		await nextTick();
		expect(document.activeElement).toBe(focusables[0]);
	});

	it("AC5: corpo rolável interno (container com data-testid coc-scroll)", () => {
		mountDialog(true);
		expect(q("coc-scroll")).not.toBeNull();
	});

	it("empilha ACIMA do rules-dialog do editor (z-index > 90): CoC abre por dentro dele", () => {
		const src = readFileSync(resolve(__dirname, "../CodeOfConductDialog.vue"), "utf-8");
		const z = /\.coc-dialog\s*\{[^}]*z-index:\s*(\d+)/.exec(src);
		expect(Number(z?.[1])).toBeGreaterThan(90);
	});
});

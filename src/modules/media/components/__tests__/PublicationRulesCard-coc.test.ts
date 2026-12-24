import { afterEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import { nextTick } from "vue";
import PublicationRulesCard from "../PublicationRulesCard.vue";
import community from "@modules/community/locales/pt-BR";
import communityEn from "@modules/community/locales/en";

// AC1: "Ler o código completo" abre o modal in-app (texto embutido, offline);
// NÃO navega nem chama window.open. O resumo (RF-3) permanece no card.
// UX Rafael 16/12: "o modal abre todo o coc ... sem ser direcionado para link externo".
const media = {
	media: {
		publishRules: {
			title: "Regras da Comunidade",
			readFull: "Leia o Código completo",
			gotIt: "Entendi",
			visibleToAll: "a",
			displayName: "b",
			readOnlyCopy: "c",
			moderation: "d",
			ranking: "e",
			conduct: {
				title: "Conduta",
				summary:
					"Publique conteúdo que glorifique a Deus, com mensagem genuína e respeito aos direitos autorais.",
			},
		},
	},
};

let wrapper: VueWrapper | undefined;

function mountCard(locale: "pt-BR" | "en" = "pt-BR") {
	wrapper = mount(PublicationRulesCard, {
		global: {
			plugins: [
				createI18n({
					legacy: false,
					locale,
					fallbackLocale: "pt-BR",
					messages: {
						"pt-BR": { ...community, ...media },
						en: { ...communityEn, ...media },
					},
				}),
			],
		},
		attachTo: document.body,
	});
	return wrapper;
}

afterEach(() => {
	wrapper?.unmount();
	wrapper = undefined;
	document.body.innerHTML = "";
	vi.restoreAllMocks();
});

describe("PublicationRulesCard — CoC in-app (AC1)", () => {
	it("RF-3: mantém o resumo offline e as 5 regras originais", () => {
		const w = mountCard();
		const section = w.find('[data-testid="coc-conduct-summary"]');
		expect(section.text()).toContain("glorifique a Deus");
		expect(section.find("a").exists()).toBe(false);
		expect(w.findAll(".pub-rules__item").length).toBe(5);
	});

	it("não há mais link externo para o CoC (sem <a href>, sem target=_blank)", () => {
		const w = mountCard();
		expect(w.find("a[href]").exists()).toBe(false);
		expect(w.find('[target="_blank"]').exists()).toBe(false);
		expect(w.find('[data-testid="coc-full-link"]').exists()).toBe(false);
	});

	it("botão abre o modal com as 6 seções, sem window.open", async () => {
		const open = vi.spyOn(window, "open").mockImplementation(() => null);
		const w = mountCard();
		expect(document.querySelector('[data-testid="coc-dialog"]')).toBeNull();

		const btn = w.find('button[data-testid="coc-open-modal"]');
		expect(btn.exists()).toBe(true);
		expect(btn.text()).toContain("Leia o Código completo");
		await btn.trigger("click");
		await nextTick();

		const dlg = document.querySelector('[data-testid="coc-dialog"]') as HTMLElement;
		expect(dlg).not.toBeNull();
		expect(dlg.querySelectorAll('[data-testid^="coc-section-"]')).toHaveLength(6);
		expect(open).not.toHaveBeenCalled();
	});

	it("modal fecha pelo botão Entendi e o gatilho recupera o foco", async () => {
		const w = mountCard();
		const btn = w.find('button[data-testid="coc-open-modal"]');
		(btn.element as HTMLElement).focus();
		await btn.trigger("click");
		await nextTick();
		(document.querySelector('[data-testid="coc-dialog-close"]') as HTMLElement).click();
		await nextTick();
		await nextTick();
		expect(document.querySelector('[data-testid="coc-dialog"]')).toBeNull();
		expect(document.activeElement).toBe(btn.element);
	});

	it("modal segue o idioma da interface (en)", async () => {
		const w = mountCard("en");
		await w.find('button[data-testid="coc-open-modal"]').trigger("click");
		await nextTick();
		expect(document.querySelector('[data-testid="coc-dialog"]')?.textContent).toContain(
			(communityEn as any).conduct.title,
		);
	});
});

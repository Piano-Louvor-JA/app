import { afterEach, describe, expect, it } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import PublicationRulesCard from "../PublicationRulesCard.vue";

// SPEC comunidade-coc. UX Rafael 17/12: o CoC abre COMPLETO em modal dentro do app,
// sem página externa (iframe é bloqueado pelo site no Electron → texto vem do i18n).
const SECTION_IDS = ["celebrate", "notAllowed", "moderation", "gameMasters", "transparency", "invitation"];
const sections = Object.fromEntries(
	SECTION_IDS.map((id) => [id, { title: `T-${id}`, body: [`Corpo de ${id}.`], quote: "Citação." }]),
);
const messages = {
	"pt-BR": {
		media: {
			publishRules: {
				title: "Regras da Comunidade",
				readFull: "Leia o Código completo",
				gotIt: "Entendi",
				conduct: {
					title: "Conduta",
					lastUpdated: "Versão 1.0",
					intro: "Publique conteúdo que glorifique a Deus, com mensagem genuína.",
					purposeQuote: "Propósito.",
					tocLabel: "Seções",
					sections,
				},
			},
		},
	},
};
const i18n = createI18n({ legacy: false, locale: "pt-BR", messages });

let wrapper: VueWrapper | undefined;
const mountCard = () => {
	wrapper = mount(PublicationRulesCard, { attachTo: document.body, global: { plugins: [i18n] } });
	return wrapper;
};
afterEach(() => {
	wrapper?.unmount();
	wrapper = undefined;
	document.body.replaceChildren();
});

describe("PublicationRulesCard — CoC (SPEC comunidade-coc)", () => {
	it("RF-3: renderiza seção Conduta offline (texto fixo, sem rede)", () => {
		const section = mountCard().find('[data-testid="coc-conduct-summary"]');
		expect(section.exists()).toBe(true);
		expect(section.text()).toContain("glorifique a Deus");
		expect(section.find("a").exists()).toBe(false);
	});

	it("'Leia o Código completo' é BOTÃO que abre modal in-app (não link externo)", async () => {
		const w = mountCard();
		expect(w.find('a[href*="conduta"]').exists()).toBe(false);
		expect(document.querySelector('[data-testid="coc-dialog"]')).toBeNull();

		await w.find('button[data-testid="coc-open-modal"]').trigger("click");

		expect(document.querySelector('[data-testid="coc-dialog"]')).not.toBeNull();
		expect(document.querySelector("iframe")).toBeNull();
	});

	it("fechar o modal com 'Entendi' o remove", async () => {
		const w = mountCard();
		await w.find('button[data-testid="coc-open-modal"]').trigger("click");
		(document.querySelector('[data-testid="coc-dialog-close"]') as HTMLButtonElement).click();
		await w.vm.$nextTick();
		expect(document.querySelector('[data-testid="coc-dialog"]')).toBeNull();
	});

	it("mantém as 5 regras originais de publicação intactas", () => {
		expect(mountCard().findAll(".pub-rules__item").length).toBe(5);
	});
});

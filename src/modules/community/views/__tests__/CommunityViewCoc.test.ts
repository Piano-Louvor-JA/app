// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createI18n } from "vue-i18n";
import ptBR from "../../locales/pt-BR";

// AC2: ícone do CoC na Comunidade abre o MESMO modal in-app; nada de href externo.
vi.mock("@shared/composables/useMinimizablePage", () => ({
	useMinimizablePage: () => ({
		minimize: vi.fn(),
		prepare: vi.fn(),
		takeRestoredState: () => null,
	}),
}));
vi.mock("../../services/notifications", () => ({
	getNotifications: vi.fn(async () => []),
	markAllRead: vi.fn(),
}));
vi.mock("../../services/community-catalog", () => ({
	listCommunityCollectionsPage: vi.fn(async () => ({ items: [], page: 1, lastPage: 1, total: 0 })),
	saveCommunityCopy: vi.fn(),
	sortByRecentFirst: (xs: unknown[]) => xs,
}));
vi.mock("../../services/weekly-tasks", () => ({
	getWeeklyTasks: vi.fn(async () => null),
	completeWeeklyTask: vi.fn(),
}));
vi.mock("../../services/ranking", () => ({
	getRanking: vi.fn(async () => ({ data: [] })),
	registerUse: vi.fn(),
	reportCollection: vi.fn(),
}));
vi.mock("../../services/seasonal-event", () => ({ getSeasonalEvent: vi.fn(async () => null) }));
vi.mock("@modules/media/services/auth-client", () => ({
	getAuthSession: () => null,
	authTokenAsync: async () => null,
}));
vi.mock("@modules/auth/services/firebase-client", () => ({
	getAuthReadiness: () => Promise.resolve(null),
}));
vi.mock("@design-system/index", () => ({
	GlassCard: { name: "GlassCard", template: '<div class="glass-card-mock"><slot /></div>' },
}));
vi.mock("vue-router", () => ({
	useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
	useRoute: () => ({ name: "community" }),
}));
vi.mock("@modules/media/services/custom-catalog", () => ({
	toCustomCollectionId: (id: number) => id + 2_000_000,
	updateCustomCollection: vi.fn(),
	deleteCustomCollection: vi.fn(),
}));

import CommunityView from "../CommunityView.vue";

beforeEach(() => {
	Element.prototype.scrollTo = (() => {}) as unknown as typeof Element.prototype.scrollTo;
	setActivePinia(createPinia());
	document.body.innerHTML = "";
});

describe("CommunityView — Código de Conduta in-app (AC2)", () => {
	it("botão do CoC abre o modal com o texto completo e sem navegação externa", async () => {
		const open = vi.spyOn(window, "open").mockImplementation(() => null);
		const i18n = createI18n({
			legacy: false,
			locale: "pt-BR",
			messages: { "pt-BR": { ...ptBR, media: { publishRules: { gotIt: "Entendi" } } } },
		});
		const wrapper = mount(CommunityView, {
			global: { plugins: [i18n] },
			attachTo: document.body,
		});
		await flushPromises();

		const btn = wrapper.find('[data-test="community-coc"]');
		expect(btn.exists()).toBe(true);
		expect(btn.element.tagName).toBe("BUTTON");
		expect(btn.attributes("href")).toBeUndefined();
		expect(document.querySelector('[data-testid="coc-dialog"]')).toBeNull();

		await btn.trigger("click");
		await flushPromises();

		const dlg = document.querySelector('[data-testid="coc-dialog"]') as HTMLElement;
		expect(dlg).not.toBeNull();
		expect(dlg.querySelectorAll('[data-testid^="coc-section-"]')).toHaveLength(6);
		expect(dlg.querySelector("a[href]")).toBeNull();
		expect(open).not.toHaveBeenCalled();
		wrapper.unmount();
	});
});

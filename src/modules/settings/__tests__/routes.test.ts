import { describe, expect, it, vi } from "vitest";

const { isElectronShellMock } = vi.hoisted(() => ({
	isElectronShellMock: vi.fn(() => true),
}));

vi.mock("@shared/services/desktop-bridge", () => ({
	isElectronShell: isElectronShellMock,
}));

import { settingsRoutes } from "../routes";
import TransmissionView from "../views/TransmissionView.vue";

describe("settings routes", () => {
	it("exporta rota raiz de configurações com redirect", () => {
		expect(settingsRoutes).toHaveLength(1);
		const route = settingsRoutes[0];
		expect(route.path).toBe("settings");
		expect(route.meta).toEqual({ navKey: "settings" });
		expect(route.redirect).toEqual({ name: "settings-appearance" });
	});

	it("define as sub-rotas esperadas", () => {
		const children = (settingsRoutes[0].children ?? []).map(
			(child) => child.name,
		);
		expect(children).toContain("settings-appearance");
		expect(children).toContain("settings-general");
		expect(children).toContain("settings-media");
		expect(children).toContain("settings-projection");
		expect(children).toContain("settings-transmission");
	});

	it("a aba Transmissão abre a tela unificada", async () => {
		const transmission = settingsRoutes[0].children?.find(
			(child) => child.name === "settings-transmission",
		);
		// S2/perf: rota lazy — valida que o loader resolve exatamente a view
		// unificada TransmissionView (mesmo componente, agora por import()).
		const loader = transmission?.component as unknown as () => Promise<typeof TransmissionView>;
		expect(typeof loader).toBe("function");
		const resolved = await loader();
		expect(resolved.default).toBe(TransmissionView);
	});
});

describe("settings routes — branch remote", () => {
	it("todas as sub-rotas existem (inclui remote)", () => {
		const children = settingsRoutes[0].children ?? [];
		const names = children.map((child) => child.name);
		expect(names).toContain("settings-remote");
		const remote = children.find((child) => child.name === "settings-remote");
		expect(remote?.component).toBeTruthy();
	});
});

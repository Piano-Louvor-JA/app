// @vitest-environment jsdom

import type { DockNavItem } from "@design-system/types/navigation";
import { mount } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import { describe, expect, it } from "vitest";
/**
 * DockFooter — renderiza itens do dock, marca o ativo e emite select.
 */
import DockFooter from "../DockFooter.vue";

const i18n = createI18n({ legacy: false, locale: "pt-BR", messages: {} });

const items: DockNavItem[] = [
	{ key: "home", label: "Início", icon: "ti-home" },
	{ key: "media", label: "Mídia", icon: "ti-music" },
	{ key: "settings", label: "Config", icon: "ti-settings" },
];

describe("DockFooter", () => {
	it("renderiza todos os itens com label e ícone", () => {
		const wrapper = mount(DockFooter, { props: { items }, global: { plugins: [i18n] } });
		const buttons = wrapper.findAll("button");
		expect(buttons).toHaveLength(3);
		expect(wrapper.text()).toContain("Início");
		expect(wrapper.text()).toContain("Mídia");
		expect(wrapper.text()).toContain("Config");
		expect(wrapper.html()).toContain("ti-home");
	});

	it("activeKey marca o item ativo com dot", () => {
		const wrapper = mount(DockFooter, { props: { items, activeKey: "media" }, global: { plugins: [i18n] } });
		const active = wrapper.findAll(".ds-dock__item--active");
		expect(active).toHaveLength(1);
		expect(active[0]?.text()).toContain("Mídia");
		expect(wrapper.find(".ds-dock__dot").exists()).toBe(true);
	});

	it("sem activeKey -> nenhum ativo, sem dot", () => {
		const wrapper = mount(DockFooter, { props: { items }, global: { plugins: [i18n] } });
		expect(wrapper.findAll(".ds-dock__item--active")).toHaveLength(0);
		expect(wrapper.find(".ds-dock__dot").exists()).toBe(false);
	});

	it("clique emite select com a key", async () => {
		const wrapper = mount(DockFooter, { props: { items }, global: { plugins: [i18n] } });
		await wrapper.findAll("button")[2]?.trigger("click");
		expect(wrapper.emitted("select")?.[0]).toEqual(["settings"]);
	});

	it("expõe slot item-badges por item", () => {
		const wrapper = mount(DockFooter, {
			props: { items },
			global: { plugins: [i18n] },
			slots: {
				"item-badges": `<template #item-badges="{ item }"><span class="badge-stub">{{ item.key }}</span></template>`,
			},
		});
		const badges = wrapper.findAll(".badge-stub");
		expect(badges).toHaveLength(3);
		expect(badges.map((b) => b.text())).toEqual(["home", "media", "settings"]);
	});

	it("reserva slot de badges em cada item (visíveis só no hover via CSS)", () => {
		const wrapper = mount(DockFooter, {
			props: { items },
			global: { plugins: [i18n] },
			slots: {
				"item-badges": `<span class="badge-stub">1</span>`,
			},
		});
		expect(wrapper.findAll(".ds-dock__slot")).toHaveLength(3);
		expect(wrapper.findAll(".ds-dock__badges")).toHaveLength(3);
	});
});

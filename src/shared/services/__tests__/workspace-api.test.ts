// @vitest-environment jsdom
/// <reference types="vitest" />
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	getBrowserItem: vi.fn<(...args: unknown[]) => unknown>(() => null),
	setBrowserItem: vi.fn(),
	getDesktopBridge: vi.fn(),
	isDesktopApp: vi.fn(() => false),
}));

vi.mock("@shared/services/browser-storage", () => ({
	getBrowserItem: mocks.getBrowserItem,
	setBrowserItem: mocks.setBrowserItem,
}));
vi.mock("@shared/services/desktop-bridge", () => ({
	getDesktopBridge: mocks.getDesktopBridge,
	isDesktopApp: mocks.isDesktopApp,
}));

import { cacheGet, cacheSet } from "../workspace-cache";
import {
	__resetLegacyPurgeForTests,
	clearWorkspace,
	readCatalogRecord,
	resolveDatabaseUrl,
	resolveMediaUrl,
	writeCatalogRecord,
} from "../workspace-api";

const bridge = () => ({
	workspace: {
		getRecord: vi.fn(async () => null),
		saveRecord: vi.fn(async () => true),
		clear: vi.fn(async () => true),
	},
});

describe("readCatalogRecord", () => {
	beforeEach(async () => {
		vi.resetAllMocks();
		mocks.getBrowserItem.mockReturnValue(null);
		mocks.getDesktopBridge.mockReturnValue(null);
		__resetLegacyPurgeForTests();
		// limpa o cache IndexedDB entre testes
		await cacheSet("db:v2:album_1", null);
	});

	it("sem cache e sem bridge → null", async () => {
		expect(await readCatalogRecord("album_1")).toBeNull();
	});

	it("cache de versão antiga (db:<arq>, sem v2) é ignorado e relido do bridge", async () => {
		await cacheSet("db:album_1", { stale: "letra velha" });
		const bridgeMock = bridge();
		bridgeMock.workspace.getRecord = vi.fn(async () => ({ fresh: true }));
		mocks.getDesktopBridge.mockReturnValue(bridgeMock);
		expect(await readCatalogRecord("album_1")).toEqual({ fresh: true });
		expect(bridgeMock.workspace.getRecord).toHaveBeenCalledWith("album_1");
	});

	it("cache hit não consulta o bridge", async () => {
		await cacheSet("db:v2:album_1", { cached: true });
		const result = await readCatalogRecord("album_1");
		expect(result).toEqual({ cached: true });
		expect(mocks.getDesktopBridge).not.toHaveBeenCalled();
	});

	it("lê do bridge e cacheia quando data não é null", async () => {
		const b = bridge();
		b.workspace.getRecord.mockResolvedValue({ music: "data" });
		mocks.getDesktopBridge.mockReturnValue(b);
		const result = await readCatalogRecord("music_10");
		expect(result).toEqual({ music: "data" });
		expect(await cacheGet("db:v2:music_10")).toEqual({ music: "data" });
	});

	it("não cacheia quando o bridge retorna null", async () => {
		const b = bridge();
		mocks.getDesktopBridge.mockReturnValue(b);
		const result = await readCatalogRecord("music_404");
		expect(result).toBeNull();
		expect(await cacheGet("db:v2:music_404")).toBeNull();
	});

	it("migração: limpa keys db:* do sessionStorage (cache legado de 281MB)", async () => {
		sessionStorage.setItem("db:pt_musics", "legado");
		sessionStorage.setItem("user_data", "fica");
		await readCatalogRecord("album_1");
		expect(sessionStorage.getItem("db:pt_musics")).toBeNull();
		expect(sessionStorage.getItem("user_data")).toBe("fica");
	});
});

describe("writeCatalogRecord", () => {
	beforeEach(() => {
		vi.resetAllMocks();
		__resetLegacyPurgeForTests();
	});

	it("sem bridge → false", async () => {
		expect(await writeCatalogRecord("album_w2", { a: 1 })).toBe(false);
	});

	it("grava via bridge e cacheia", async () => {
		const b = bridge();
		mocks.getDesktopBridge.mockReturnValue(b);
		expect(await writeCatalogRecord("album_w2", { a: 1 })).toBe(true);
		expect(await cacheGet("db:v2:album_w2")).toEqual({ a: 1 });
	});

	it("falha de gravação não cacheia e retorna false", async () => {
		const b = bridge();
		b.workspace.saveRecord.mockResolvedValue(false);
		mocks.getDesktopBridge.mockReturnValue(b);
		expect(await writeCatalogRecord("album_w3", { a: 1 })).toBe(false);
		expect(await cacheGet("db:v2:album_w3")).toBeNull();
	});
});

describe("clearWorkspace", () => {
	beforeEach(() => {
		vi.resetAllMocks();
	});

	it("sem bridge → false", async () => {
		expect(await clearWorkspace()).toBe(false);
	});

	it("com bridge delega a chamada", async () => {
		const b = bridge();
		mocks.getDesktopBridge.mockReturnValue(b);
		expect(await clearWorkspace({ preserveMedia: true })).toBe(true);
		expect(b.workspace.clear).toHaveBeenCalledWith({ preserveMedia: true });
	});
});

describe("resolveMediaUrl", () => {
	it("desktop usa protocolo local://", () => {
		mocks.isDesktopApp.mockReturnValue(true);
		expect(resolveMediaUrl("audio/10.mp3")).toBe("local://media/audio/10.mp3");
	});

	it("desktop normaliza barra inicial", () => {
		mocks.isDesktopApp.mockReturnValue(true);
		expect(resolveMediaUrl("/audio/10.mp3")).toBe("local://media/audio/10.mp3");
	});

	it("web usa base R2 (SPEC bundle-sync ADR-04)", () => {
		mocks.isDesktopApp.mockReturnValue(false);
		expect(resolveMediaUrl("slides/1.png")).toBe(
			"https://files.louvorja.com.br/slides/1.png",
		);
	});

	it("web respeita VITE_URL_FILES definido", () => {
		mocks.isDesktopApp.mockReturnValue(false);
		(import.meta.env as Record<string, string>).VITE_URL_FILES =
			"https://cdn.test/file";
		expect(resolveMediaUrl("/slides/1.png")).toBe(
			"https://cdn.test/file/slides/1.png",
		);
		delete (import.meta.env as Record<string, string>).VITE_URL_FILES;
	});
});

describe("resolveDatabaseUrl", () => {
	it("usa default da API", () => {
		expect(resolveDatabaseUrl("album_1.json")).toBe(
			"https://api-stg.pianolouvorja.com.br/json_db/album_1.json",
		);
	});

	it("normaliza barra inicial duplicada", () => {
		expect(resolveDatabaseUrl("/album_1.json")).toBe(
			"https://api-stg.pianolouvorja.com.br/json_db/album_1.json",
		);
	});

	it("VITE_URL_DATABASE com barra final é normalizada", () => {
		(import.meta.env as Record<string, string>).VITE_URL_DATABASE =
			"https://cdn.test/db/";
		expect(resolveDatabaseUrl("/album_1.json")).toBe(
			"https://cdn.test/db/album_1.json",
		);
		delete (import.meta.env as Record<string, string>).VITE_URL_DATABASE;
	});
});

describe("resolveMediaUrl — ramos VITE_URL_FILES", () => {
	it("web sem VITE_URL_FILES usa default R2", () => {
		mocks.isDesktopApp.mockReturnValue(false);
		delete (import.meta.env as Record<string, unknown>).VITE_URL_FILES;
		expect(resolveMediaUrl("slides/2.png")).toBe(
			"https://files.louvorja.com.br/slides/2.png",
		);
	});

	it("desktop sem barra inicial", () => {
		mocks.isDesktopApp.mockReturnValue(true);
		expect(resolveMediaUrl("slides/2.png")).toBe("local://media/slides/2.png");
	});
});

describe("resolveDatabaseUrl — sem barra final", () => {
	it("base sem barra final normaliza path com barra", () => {
		delete (import.meta.env as Record<string, unknown>).VITE_URL_DATABASE;
		expect(resolveDatabaseUrl("x.json")).toBe(
			"https://api-stg.pianolouvorja.com.br/json_db/x.json",
		);
	});
});

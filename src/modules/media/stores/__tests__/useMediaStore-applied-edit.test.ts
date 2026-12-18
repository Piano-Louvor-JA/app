// @vitest-environment jsdom
// QA t_3a684738 D1 (BLOQUEANTE, AC-6/AC-10): letra corrigida APROVADA pelo
// concílio tem de chegar ao player e à projeção. Ambos consomem a sessão do
// useMediaStore, e open()/switchMode() chamavam loadMediaTrack direto
// (catálogo oficial cru), pulando a camada `applied` do resolveMediaTrack.

import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { loadMediaTrackMock, fetchMock, authSessionMock } = vi.hoisted(() => ({
	loadMediaTrackMock: vi.fn(),
	fetchMock: vi.fn(),
	authSessionMock: vi.fn<() => unknown>(() => null),
}));

vi.mock("@modules/media/services/media-catalog", () => ({
	loadMediaTrack: loadMediaTrackMock,
	resolveAlbumSubtitle: () => "",
}));

vi.mock("@modules/media/services/auth-client", () => ({
	getAuthSession: authSessionMock,
	authHeaders: () => ({}),
}));

vi.stubGlobal("fetch", fetchMock);

import { useMediaStore } from "@modules/media/stores/useMediaStore";

const slide = (order: number, lyric: string) => ({
	order,
	lyric,
	showSlide: true,
	time: "00:00:20",
	instrumentalTime: "00:00:00",
});

const OFFICIAL = {
	id: 1,
	name: "Somos a igreja",
	durationLabel: "03:00",
	audioUrl: "https://cdn.test/1.mp3",
	instrumentalUrl: null,
	coverUrl: null,
	coverPosition: null,
	albums: [{ id: 1, name: "Album" }],
	categories: [],
	lyrics: [slide(1, "Segunda estrofe de teste")],
};

function appliedResponse(lyric: string) {
	return {
		ok: true,
		json: async () => ({
			applied: [
				{
					musicId: 1,
					lyrics: JSON.stringify([slide(1, lyric)]),
					timing: null,
					stale: false,
				},
			],
		}),
	};
}

describe("useMediaStore.open — camada applied do concílio (QA D1)", () => {
	beforeEach(() => {
		setActivePinia(createPinia());
		localStorage.clear();
		fetchMock.mockReset();
		loadMediaTrackMock.mockReset();
		loadMediaTrackMock.mockResolvedValue(structuredClone(OFFICIAL));
		authSessionMock.mockReset();
	});

	it("música oficial COM edit aprovado: a sessão abre com a letra corrigida", async () => {
		fetchMock.mockResolvedValue(appliedResponse("Texto corrigido slides"));
		const store = useMediaStore();

		const r = await store.open({ musicId: 1 } as never);

		expect(r.ok).toBe(true);
		const texto = JSON.stringify(store.session);
		expect(texto).toContain("Texto corrigido slides");
		expect(texto).not.toContain("Segunda estrofe de teste");
	});

	it("música oficial SEM edit aprovado: segue a letra oficial (sem regressão)", async () => {
		fetchMock.mockResolvedValue({ ok: true, json: async () => ({ applied: [] }) });
		const store = useMediaStore();

		const r = await store.open({ musicId: 1 } as never);

		expect(r.ok).toBe(true);
		expect(JSON.stringify(store.session)).toContain("Segunda estrofe de teste");
	});

	it("API de edits fora do ar: cai na letra oficial, nunca derruba o player", async () => {
		fetchMock.mockRejectedValue(new Error("offline"));
		const store = useMediaStore();

		const r = await store.open({ musicId: 1 } as never);

		expect(r.ok).toBe(true);
		expect(JSON.stringify(store.session)).toContain("Segunda estrofe de teste");
	});
});

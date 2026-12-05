/**
 * app#331: importa um arquivo .slja e o transforma em música CUSTOM pronta
 * pra virar item de liturgia — o serviço devolve o id JÁ no namespace de
 * exibição (displayMusicId) que resolveMediaTrack()/player resolvem:
 * - deslogado → grava 100% LOCAL (localStorage, id negativo, áudio base64
 *   data:) e exibe via offset 1M+ — offline-first: nada depende de rede;
 * - logado → sobe pra API (coletânea "Importações .slja") e exibe via
 *   offset 1M+ (mesmo namespace de Minhas Coletâneas).
 *
 * Reusa EXATAMENTE o pipeline do media editor (MediaEditorView.onImportFile):
 * parse → coletânea → música → mídia → estrofes. Falha de upload de mídia
 * NÃO aborta o import (segue só com texto) — mesma semântica do editor.
 * Slides CAPA não viram estrofe (o player projeta a capa automática).
 */

import { getAuthSession } from "@modules/media/services/auth-client";
import {
	createCustomCollection,
	createCustomLyric,
	createCustomMusic,
	deleteCustomMusic,
	listCustomCollections,
	toCustomMusicId,
	updateCustomMusic,
	uploadCustomFile,
} from "@modules/media/services/custom-catalog";
import {
	sha256Hex,
	sha256ToUuid,
} from "@shared/services/content-hash";
import { parseSljaFile } from "@shared/services/slja";

export interface ImportedSljaLiturgyMusic {
	/**
	 * Id da música custom (sem offset): negativo = local (localStorage),
	 * positivo = API. Persiste no LiturgyItemDraft.musicId — o player
	 * resolve os dois namespaces.
	 */
	musicId: number;
	/**
	 * Id p/ EXIBIÇÃO/ligação no catálogo da liturgia: o MESMO que o player
	 * resolve. Custom API → offset 1M+ (namespace de Minhas Coletâneas);
	 * local NEGATIVO → cru (offsetar corromperia o namespace — cairia no
	 * intervalo morto 999.99x entre oficiais e o offset 1M+).
	 */
	displayMusicId: number;
	name: string;
	collectionId: number | null;
	slides: number;
	hasAudio: boolean;
	uploadedImages: number;
	/** Duração estimada (ms): último tempo_hms + margem. 0 = desconhecida. */
	durationMs: number;
	/** true = gravado só local (sem login); sync pra conta é versão futura. */
	local: boolean;
	/** SHA-256 do arquivo de origem — dedupe de re-import/migração (app#336). */
	sljaHash: string;
	/** true = arquivo já importado antes; a música existente foi ATUALIZADA. */
	updatedExisting: boolean;
	/** Imagens do .slja não couberam no armazenamento local e foram omitidas. */
	imagesOmitted: boolean;
}

/** Margem além do último slide (o MP3 real pode esticar). */
const DURATION_MARGIN_MS = 30_000;
const IMPORT_COLLECTION_NAME = "Importações .slja";

/** ms → HH:MM:SS SEMPRE 3 partes ("00:17" viraria 17 MINUTOS no player). */
export function formatSljaMsAsTime(ms: number): string {
	const totalSeconds = Math.floor(ms / 1000);
	const h = String(Math.floor(totalSeconds / 3600)).padStart(2, "0");
	const m = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, "0");
	const s = String(totalSeconds % 60).padStart(2, "0");
	return `${h}:${m}:${s}`;
}

/**
 * Duração estimada do item: último tempo_hms + margem (0 quando o .slja
 * não tem timing — item fica com a duração que o operador digitar).
 */
export function estimateSljaDurationMs(
	slides: Array<{ timeMs: number }>,
): number {
	const lastTimeMs = slides.reduce((max, s) => Math.max(max, s.timeMs), 0);
	return lastTimeMs > 0 ? lastTimeMs + DURATION_MARGIN_MS : 0;
}

/**
 * Nome da música: título do .slja, ignorando fallbacks genéricos do parser
 * (`v<versao>` / vazio) — nesses casos usa o nome do arquivo/innerName.
 * Mesma regra do media editor.
 */
export function sljaDisplayName(
	archive: { title?: string },
	fallback: string,
): string {
	const title = archive.title?.trim() ?? "";
	const generic =
		/^v[\d.]+$/.test(title) ||
		title.length === 0 ||
		title === "Sem título";
	if (generic) {
		return fallback
			.replace(/\.slja(\.zip)?$/i, "")
			.replace(/\.zip$/i, "")
			.trim();
	}
	return title;
}

async function ensureImportCollectionId(): Promise<number | null> {
	// Reaproveita a primeira "Importações .slja" existente (mesma regra do
	// media editor); só cria se ainda não houver nenhuma.
	try {
		const signal = AbortSignal.timeout(15_000);
		const collections = await listCustomCollections({ signal });
		if (signal.aborted) return null;
		const ownerId = getAuthSession()?.user?.id_user;
		// Id negativo é coletânea LOCAL. Coletânea pública de outro usuário
		// com o mesmo nome também não serve: o POST seguinte seria recusado.
		const existing = collections.find(
			(c) =>
				c.name === IMPORT_COLLECTION_NAME &&
				c.id > 0 &&
				ownerId != null &&
				c.ownerId === ownerId,
		);
		if (existing) return existing.id;
	} catch {
		// catálogo indisponível — tenta criar mesmo assim
	}
	const created = await createCustomCollection(
		IMPORT_COLLECTION_NAME,
		undefined,
		undefined,
		"private",
	);
	if (created == null || created.id <= 0) return null;
	return created.id;
}

/** Entrada mínima que o dialog tem em mão (File do input atende). */
export interface SljaImportSource {
	bytes: ArrayBuffer;
	name: string;
}

export interface SljaImportOptions {
	/**
	 * Aprovação explícita pra subir pra conta (regra do Rafael: banco só
	 * recebe após aprovação — import com consentimento). Logado sem isso
	 * = LOCAL.
	 */
	confirmUpload?: () => Promise<boolean>;
}

export async function importSljaAsLiturgyMusic(
	source: SljaImportSource,
	options?: SljaImportOptions,
): Promise<ImportedSljaLiturgyMusic> {
	const { bytes, name: fileName } = source;
	// Aceita .slja direto OU .slja.zip (wrapper do WhatsApp) — parser pronto.
	const archive = await parseSljaFile(bytes, fileName);
	const innerName = (archive as { innerName?: string }).innerName;

	const name = sljaDisplayName(archive, innerName ?? fileName);

	const slides = [...archive.slides]
		.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
		.filter((slide) => slide.type !== "CAPA" && slide.lyric.trim().length > 0);

	if (slides.length === 0) {
		throw new Error("SLJA_IMPORT_NO_LYRICS");
	}

	const durationMs = estimateSljaDurationMs(slides);

	// ── Deslogado: grava 100% LOCAL (regra de produto 12/09 — sem identidade
	// não há escrita confiável na API). Uso local sem conta é requisito
	// permanente (offline-first): áudio/estrofes ficam no localStorage.
	// Dedup (app#336 fase 3): hash do arquivo ANTES de qualquer caminho —
	// deslogado grava no local (dedupe de re-import), logado vira
	// client_uuid determinístico (re-import vira no-op na API).
	const sljaHash = await sha256Hex(new Uint8Array(bytes));

	const fileFallbackName = sljaDisplayName({}, innerName ?? fileName);
	const localInput = {
		name,
		fileFallbackName,
		archive,
		slides,
		durationMs,
		sljaHash,
	};

	if (!getAuthSession()) {
		return importSljaLocal(localInput);
	}

	// Gate de aprovação (regra do Rafael): logado SEM confirmUpload=true =
	// grava local (sem erro, sem API).
	const approved = options?.confirmUpload
		? await options.confirmUpload()
		: false;
	if (!approved) {
		return importSljaLocal(localInput);
	}

	// ── Logado: sobe pra API (Minhas Coletâneas → "Importações .slja").
	const collectionId = await ensureImportCollectionId();
	if (collectionId == null) {
		throw new Error("SLJA_IMPORT_COLLECTION_FAILED");
	}

	const clientUuid = sha256ToUuid(sljaHash);
	const created = await createCustomMusic(collectionId, {
		name,
		client_uuid: clientUuid,
		// Duração estimada (s) na criação: catálogo mostra e player usa como
		// fallback. No-update: PUT posterior sobrescreveria campos editáveis.
		...(durationMs > 0 ? { duration: durationMs / 1000 } : {}),
	});
	if (!created) {
		throw new Error("SLJA_IMPORT_MUSIC_FAILED");
	}
	const musicId = created.id;

	// Já existia (re-import): mídias já estão vinculadas — pular uploads.
	if (created.existed) {
		return {
			musicId,
			displayMusicId: toCustomMusicId(musicId),
			name,
			collectionId,
			slides: 0,
			hasAudio: false,
			uploadedImages: 0,
			durationMs: 0,
			local: false,
			sljaHash,
			updatedExisting: true,
			imagesOmitted: false,
		};
	}

	let uploadedImages = 0;
	const uploadedAssets: Array<{ path: string; url: string; idFile: number }> =
		[];
	// Upload do ÁUDIO em paralelo com as imagens (são independentes — o
	// link com o musicId vem depois via updateCustomMusic). Áudio é o
	// maior arquivo: não pode esperar a fila de imagens.
	const audioUpload: Promise<{ idFile: number } | null> | null =
		archive.audio?.bytes?.length
			? uploadCustomFile(
					archive.audio.bytes,
					archive.audio.name,
					"audio",
				)
			: null;

	if (archive.assets?.length) {
		// Uploads EM PARALELO (batch de 4): cada request à API custa ~0.7s de
		// RTT — em série, um .slja com 15 imagens levava 15×0.7s só de espera
		// ("o import deveria demorar? no web era rápido"). Ordem preservada
		// pelo map antes do all.
		const BATCH = 4;
		for (let i = 0; i < archive.assets.length; i += BATCH) {
			const batch = archive.assets.slice(i, i + BATCH);
			const results = await Promise.all(
				batch.map((asset) =>
					uploadCustomFile(asset.bytes, asset.path, "imagens").then(
						(up) => ({ asset, up }),
					),
				),
			);
			for (const { asset, up } of results) {
				if (up) {
					uploadedAssets.push({
						path: asset.path,
						url: up.url,
						idFile: up.idFile,
					});
					uploadedImages += 1;
				}
			}
		}
	}
	let hasAudio = false;
	if (audioUpload) {
		const uploadedAudio = await audioUpload;
		if (uploadedAudio) {
			const linked = await updateCustomMusic(musicId, {
				id_file_audio: uploadedAudio.idFile,
			});
			hasAudio = linked;
		}
	}

	const imageIdByUrl = new Map(uploadedAssets.map((a) => [a.url, a.idFile]));

	// Background da MÚSICA: o .slja clássico põe a imagem de fundo na CAPA
	// (Slide:1) e as estrofes herdam — mas a capa não vira estrofe no
	// import, então o bg precisa ser vinculado à custom_musics (é o que o
	// editor de letras usa como bg). Fallback: primeira imagem de estrofe.
	const coverImageName =
		archive.slides.find((sl) => sl.type === "CAPA")?.image?.name?.toLowerCase() ??
		archive.slides.find((sl) => sl.image?.name)?.image?.name?.toLowerCase();
	if (coverImageName && uploadedAssets.length) {
		const coverMatch = uploadedAssets.find(
			(a) =>
				coverImageName.includes(a.path.toLowerCase()) ||
				a.path.toLowerCase().includes(coverImageName),
		);
		if (coverMatch) {
			await updateCustomMusic(musicId, { id_file_image: coverMatch.idFile });
		}
	}

	// Lyrics em paralelo (batch de 5) com order EXPLÍCITO — a ordem é
	// garantida pelo campo, não pela sequência de requests. 15 slides caem
	// de 15 RTTs (~10s) para ~3.
	let slideCount = 0;
	const validSlides = slides.filter((slide) => slide.lyric.trim());
	const LYRIC_BATCH = 5;
	for (let i = 0; i < validSlides.length; i += LYRIC_BATCH) {
		const batch = validSlides.slice(i, i + LYRIC_BATCH);
		const created = await Promise.all(
			batch.map((slide, j) => {
				const imageUrl =
					matchUploadedAsset(slide.image?.name, uploadedAssets)?.url ?? "";
				return createCustomLyric(musicId, {
					lyric: slide.lyric.trim(),
					aux_lyric: (slide as { auxiliaryLyric?: string }).auxiliaryLyric
						?.trim() || undefined,
					time: formatSljaMsAsTime(slide.timeMs),
					order: i + j + 1,
					id_file_image: imageIdByUrl.get(imageUrl),
					image_position: (slide as { imagePosition?: number }).imagePosition,
				});
			}),
		);
		slideCount += created.filter(Boolean).length;
	}
	// Upload de mídia pode falhar e o import segue só com texto. Estrofe
	// incompleta não: a projeção ficaria truncada e o dialog trataria como sucesso.
	if (slideCount < validSlides.length) {
		await deleteCustomMusic(musicId);
		throw new Error("SLJA_IMPORT_LYRICS_INCOMPLETE");
	}

	return {
		musicId,
		displayMusicId: toCustomMusicId(musicId),
		name,
		collectionId,
		slides: slideCount,
		hasAudio,
		uploadedImages,
		durationMs,
		local: false,
		sljaHash,
		updatedExisting: false,
		imagesOmitted: false,
	};
}

/**
 * Import local (deslogado): áudio e capa viram BLOBS em IndexedDB
 * (local-media-store) — localStorage guarda só metadados (ids da mídia,
 * duração, nome). Bug slja-storage: base64 no localStorage estourava a
 * quota (~10 MB) e o saveDb silencioso descartava as estrofes 2..N.
 * Re-import do mesmo arquivo (dedupe por sljaHash) → no-op.
 */
/** Match de asset p/ background do slide: exato > basename único (evita
 * ambiguidade quando dois assets compartilham sufixo/prefixo). */
function matchUploadedAsset(
	imageName: string | undefined,
	assets: Array<{ path: string; url: string; idFile: number }>,
) {
	if (!imageName || assets.length === 0) return undefined;
	const normalize = (path: string) =>
		path.replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase();
	const needle = normalize(imageName);
	const exact = assets.find((asset) => normalize(asset.path) === needle);
	if (exact) return exact;
	const basename = needle.split("/").pop();
	const candidates = assets.filter(
		(asset) => normalize(asset.path).split("/").pop() === basename,
	);
	return candidates.length === 1 ? candidates[0] : undefined;
}

async function importSljaLocal({
	name,
	fileFallbackName,
	archive,
	slides,
	durationMs,
	sljaHash,
}: {
	name: string;
	/** Nome derivado do arquivo — o que imports antigos gravavam sem título. */
	fileFallbackName: string;
	archive: Awaited<ReturnType<typeof parseSljaFile>>;
	slides: Array<{ lyric: string; timeMs: number; order?: number }>;
	durationMs: number;
	sljaHash: string;
}): Promise<ImportedSljaLiturgyMusic> {
	// Import dinâmico: mantém a API fora do caminho local (offline-first e
	// testes sem rede nunca tocam fetch).
	const {
		createLocalCollection,
		createLocalMusic,
		createLocalLyric,
		updateLocalMusic,
		deleteLocalMusic,
		listLocalCollections,
		findLocalMusicBySljaHash,
		getLocalMusic,
	} = await import("@modules/media/services/local-custom-store");
	const { putMedia } = await import(
		"@modules/media/services/local-media-store"
	);

	// Dedupe (app#336): mesmo arquivo já importado → no-op (retorna a música
	// existente sem regravar mídia/estrofes). EXCETO se a música existente
	// estiver PARCIAL (import anterior interrompido por QuotaExceededError —
	// achado M1 do QA): nesse caso deleta e refaz o import completo (blobs
	// em IndexedDB são idempotentes por hash — putMedia sobrescreve).
	const expectedSlides = slides.filter((s) => s.lyric.trim().length > 0).length;
	const existing = findLocalMusicBySljaHash(sljaHash);
	if (existing && existing.lyrics.length >= expectedSlides) {
		// Só corrige o nome que veio do arquivo; renomeação manual fica.
		let existingName = existing.name || name;
		if (existing.name === fileFallbackName && name !== fileFallbackName) {
			updateLocalMusic(existing.id, { name });
			existingName = name;
		}
		return {
			musicId: existing.id,
			displayMusicId: existing.id,
			name: existingName,
			collectionId: existing.collectionId,
			slides: existing.lyrics.length,
			hasAudio: Boolean(existing.audioMediaId || existing.audioBase64),
			uploadedImages: 0,
			durationMs: existing.durationMs ?? durationMs,
			local: true,
			sljaHash,
			updatedExisting: true,
			imagesOmitted: false,
		};
	}
	if (existing) {
		// Parcial (import interrompido por quota): recomeça do zero — sem
		// estrofes/mídia órfãs (o saveDb que estourou já não persistiu o
		// excedente; a música com sljaHash sim, senão nem cairia aqui).
		deleteLocalMusic(existing.id);
	}

	let collectionId = listLocalCollections().find(
		(c) => c.name === IMPORT_COLLECTION_NAME,
	)?.id;
	if (collectionId == null) {
		collectionId = createLocalCollection(IMPORT_COLLECTION_NAME).id;
	}

	const created = createLocalMusic(collectionId, { name, sljaHash });
	const musicId = created.id;
	if (!getLocalMusic(musicId)) {
		throw new Error("SLJA_LOCAL_LYRIC_PERSIST_FAILED");
	}

	// Áudio → 1 blob em IndexedDB (id estável derivado do hash). localStorage
	// fica só com o id do blob (metadado).
	let hasAudio = false;
	if (archive.audio?.bytes?.length) {
		await putMedia(`slja-${sljaHash}-audio`, archive.audio.bytes);
		updateLocalMusic(musicId, {
			audioMediaId: `slja-${sljaHash}-audio`,
			audioName: archive.audio.name,
		});
		// Verificar persistência: updateLocalMusic grava via setItem (pode
		// jogar QuotaExceededError). Se o campo audioBase64/audioMediaId não
		// apareceu, significa que o write falhou silenciosamente.
		const savedAudio = getLocalMusic(musicId);
		if (!savedAudio?.audioBase64 && !savedAudio?.audioMediaId) {
			deleteLocalMusic(musicId);
			throw new Error("SLJA_LOCAL_AUDIO_PERSIST_FAILED");
		}
		hasAudio = true;
	}
	// Duração estimada do item (último tempo_hms + margem) — o dialog aplica
	// no draft e o catálogo da liturgia expõe; 0 = desconhecida.
	if (durationMs > 0) {
		updateLocalMusic(musicId, { durationMs });
	} else if (archive.audio?.bytes?.length) {
		// Sem timecodes nos slides (tudo 0): duração real do áudio.
		try {
			const AC: typeof AudioContext =
				window.AudioContext ??
				(window as unknown as { webkitAudioContext: typeof AudioContext })
					.webkitAudioContext;
			const ctx = new AC();
			const buf = await ctx.decodeAudioData(
				archive.audio.bytes.slice().buffer as ArrayBuffer,
			);
			const audioMs = Math.round(buf.duration * 1000);
			if (audioMs > 0) updateLocalMusic(musicId, { durationMs: audioMs });
			void ctx.close?.();
		} catch {
			// decode falhou — duração fica desconhecida (null), não bloqueia import
		}
	}

	// BG (16:9) → 1 blob em IndexedDB, VINCULADO À MÚSICA como background —
	// NÃO como cover (regra Rafael: cover 1:1 e BG 16:9 são distintos; definir
	// cover no editor nunca substitui o BG da projeção). O .slja clássico traz
	// fundo único: primeiro asset cobre todos os slides (padrão web#174),
	// resolvido na leitura via getMedia.
	if (archive.assets?.length && archive.assets[0]?.bytes?.length) {
		await putMedia(`slja-${sljaHash}-cover`, archive.assets[0].bytes);
		updateLocalMusic(musicId, {
			backgroundMediaId: `slja-${sljaHash}-cover`,
		});
	}

	let slideCount = 0;
	for (const slide of slides) {
		const text = slide.lyric.trim();
		if (!text) continue;
		try {
			createLocalLyric(musicId, {
				lyric: text,
				aux_lyric: (slide as { auxiliaryLyric?: string }).auxiliaryLyric?.trim() || undefined,
				time: formatSljaMsAsTime(slide.timeMs),
				// SEM image_url por estrofe — a capa compartilhada vive 1× na
				// música (coverMediaId) e o player herda (media-slides fallback).
			});
		} catch (err) {
			deleteLocalMusic(musicId);
			if (err instanceof Error && err.message === 'local-persist-failed') {
				throw new Error("SLJA_LOCAL_LYRIC_PERSIST_FAILED");
			}
			throw err;
		}
		slideCount += 1;
	}
	const validSlideCount = slides.filter(s => s.lyric.trim()).length;
	if (slideCount < validSlideCount) {
		deleteLocalMusic(musicId);
		throw new Error("SLJA_LOCAL_LYRIC_PERSIST_FAILED");
	}

	// Consistência: se localStorage não persistiu as letras (quota, IndexedDB,
	// etc.), slides count = 0 apesar de createLocalLyric não ter jogado.
	const persistedMusic = getLocalMusic(musicId);
	if (
		slideCount > 0 &&
		(persistedMusic?.lyrics?.length ?? 0) < slideCount
	) {
		deleteLocalMusic(musicId);
		throw new Error("SLJA_LOCAL_LYRIC_PERSIST_FAILED");
	}

	// Duração real: lida de volta do store (updateLocalMusic pode falhar sem
	// throw; se falhou durationMs permanece 0 no storage).
	const persistedDurationMs = persistedMusic?.durationMs ?? 0;

	return {
		musicId,
		// id local viaja CRU no item — offsetar (999.99x) cairia fora dos dois
		// namespaces que o player resolve (regra do namespace unificado).
		displayMusicId: musicId,
		name,
		collectionId,
		slides: slideCount,
		hasAudio,
		uploadedImages: 0,
		durationMs: persistedDurationMs,
		local: true,
		sljaHash,
		updatedExisting: false,
		imagesOmitted:
			Boolean((slides as Array<{ image?: { name?: string } }>).find(s => s.image?.name)) ||
			(archive.assets?.length ?? 0) > 0,
	};
}

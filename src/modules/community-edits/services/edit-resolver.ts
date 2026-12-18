/**
 * EditResolver — camada de override na resolução de faixa oficial (RF-02, RF-08).
 * Ordem: edit LOCAL do autor (draft ou published) vence; senão edit `applied`
 * remoto (aprovado pelo concilio); senão o registro oficial intacto.
 *
 * Risco da PLAN §4 tratado: lookup é O(1) em memória (localStorage parse
 * único), sem await na projeção — o fetcher remoto só roda quando não há
 * edit local e é injetado pelo caller (componente/boot), nunca no hot path.
 */
import type { MediaTrackRecord, MediaLyricSlide } from '../../media/types/media';

import { formatMs } from './edit-diff';
import { getLocalEdit } from './local-edits-store';

export type AppliedEdit = { lyrics: string | null; timing: string | null; stale?: boolean | null };
export type AppliedFetcher = (musicId: number) => Promise<AppliedEdit | null>;

/** API devolve segundos (number); o app trabalha com "MM:SS.mmm" (QA D2). */
function toAppTime(v: number): string {
  return Number.isFinite(v) ? formatMs(Math.round(v * 1000)) : '';
}

/**
 * Parse do JSON de slides do edit. A API devolve só `{lyric, time, timeEnd?}`:
 *  - `time`/`timeEnd` numéricos (segundos) viram "MM:SS.mmm" (QA D2);
 *  - `order`/`showSlide`/`instrumentalTime` ausentes são completados, senão o
 *    buildMediaSlides filtra o slide (showSlide undefined) e a correção
 *    aprovada nunca aparece no player/projeção (QA D1, provado no Electron).
 * Valores explícitos do edit nunca são sobrescritos.
 */
function parseSlides(json: string | null): MediaLyricSlide[] | null {
  if (!json) return null;
  try {
    const parsed = JSON.parse(json) as MediaLyricSlide[];
    if (!Array.isArray(parsed)) return null;
    return parsed.map((s, i) => {
      const raw = s as unknown as Record<string, unknown>;
      const out = { ...s } as unknown as Record<string, unknown>;
      if (typeof raw.time === 'number') out.time = toAppTime(raw.time);
      if (typeof raw.timeEnd === 'number') out.timeEnd = toAppTime(raw.timeEnd);
      if (typeof raw.order !== 'number') out.order = i + 1;
      if (typeof raw.showSlide !== 'boolean') out.showSlide = true;
      if (typeof raw.instrumentalTime !== 'string') out.instrumentalTime = '00:00.000';
      return out as unknown as MediaLyricSlide;
    });
  } catch {
    return null;
  }
}

/**
 * Aplica override de letra/timing por cima do registro oficial, PRESERVANDO
 * metadados (RF-01): nome, áudio, capa, álbuns, categorias permanecem oficiais.
 * Campos null no edit não apagam o conteúdo oficial (edit parcial).
 */
export function applyEditToTrack(
  official: MediaTrackRecord,
  edit: AppliedEdit,
): MediaTrackRecord {
  const lyrics = parseSlides(edit.lyrics);
  return {
    ...official,
    ...(lyrics ? { lyrics } : {}),
  };
}

/**
 * PLAN §1: aplica só se `stale === false`, ou se `stale` é null/ausente e a
 * contagem de estrofes bate com a oficial. Edit desatualizado cai no oficial.
 */
function appliedIsUsable(official: MediaTrackRecord, applied: AppliedEdit): boolean {
  if (applied.stale === false) return true;
  if (applied.stale === true) return false;
  const slides = parseSlides(applied.lyrics);
  if (!slides) return true; // só timing: sem contagem para comparar
  return slides.length === (official.lyrics?.length ?? 0);
}

export async function resolveEditOverride(
  musicId: number,
  official: MediaTrackRecord,
  fetchApplied: AppliedFetcher,
): Promise<MediaTrackRecord | null> {
  // 1) edit local do autor (RF-02) — offline, sem rede
  const local = getLocalEdit(musicId);
  if (local && (local.lyrics || local.timing)) {
    return applyEditToTrack(official, { lyrics: local.lyrics, timing: local.timing });
  }
  // 2) edit applied remoto (RF-08, promovido pelo concilio)
  const applied = await fetchApplied(musicId);
  if (applied && (applied.lyrics || applied.timing) && appliedIsUsable(official, applied)) {
    return applyEditToTrack(official, applied);
  }
  // 3) oficial intacta
  return official;
}

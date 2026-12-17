/**
 * Contrato de rede da fatia A (PLAN §3-A) — tipos consumidos pelo app.
 * Desenvolvido contra o contrato congelado; integração real = QA.
 */
export type EditSlide = { lyric: string; time: string; timeEnd?: string | null; [k: string]: unknown };

/** status persistido no servidor; "desatualizado" é derivado (stale), nunca status. */
export type ServerEditState = 'published' | 'approved' | 'rejected';

export type PublicEditItem = {
  id: number;
  musicId: number;
  displayName: string;
  createdAt: number | string;
  changedStanzas: number;
  stale: boolean | null;
};

export type PublicEditList = { edits: PublicEditItem[]; nextCursor: string | null };

export type PublicEditDetail = {
  id: number;
  musicId: number;
  displayName: string;
  createdAt: number | string;
  status: ServerEditState;
  reason?: string | null;
  stale: boolean | null;
  official: EditSlide[];
  proposed: EditSlide[];
};

/** Item da fila do GM (`GET /edits`). lyrics/timing = JSON de slides. */
export type QueueEdit = {
  id: number;
  musicId: number;
  displayName: string;
  authorId?: number;
  status: ServerEditState;
  lyrics: string | null;
  timing: string | null;
  createdAt?: number | string;
  updatedAtMs?: number;
  stale: boolean | null;
  baseHash?: string | null;
  mergedByConcilio?: boolean;
  promotedToCatalog?: boolean;
};

export type DecideBody = { decision: 'approve' | 'reject'; reason?: string; othersReason?: string };

/**
 * Cache de catálogo em IndexedDB (substitui o cache em sessionStorage).
 *
 * Motivação (evidência 2026-11-29): `db:pt_musics` etc. somam ~2,9MB por
 * janela; sessionStorage é POR JANELA e o Chromium persiste cada namespace
 * em LevelDB — main + popup duplicavam a escrita e o diretório
 * `Session Storage` do userData cresceu para 281MB. IndexedDB é por origin
 * (compartilhado entre janelas) e já é o storage de blobs do app
 * (`louvorja-media`), mantendo o mesmo padrão técnico.
 */

const DB_NAME = 'louvorja-workspace-cache'
const STORE = 'records'
const DB_VERSION = 1

let dbPromise: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null)
      return
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => resolve(null)
  })
  return dbPromise
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const db = await openDb()
  if (!db) return null
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).get(key)
    req.onsuccess = () => resolve((req.result ?? null) as T | null)
    req.onerror = () => resolve(null)
  })
}

export async function cacheSet(key: string, value: unknown): Promise<void> {
  const db = await openDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(value, key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => resolve()
    tx.onabort = () => resolve()
  })
}

/**
 * Migração one-shot: limpa keys `db:*` herdadas do sessionStorage.
 * Dados reais vivem no workspace (bridge/IDB de mídia) — as keys de
 * session eram só cache descartável, seguro apagar.
 */
export async function purgeLegacySessionCache(prefix: string): Promise<number> {
  if (typeof sessionStorage === 'undefined') return 0
  let removed = 0
  const keys: string[] = []
  for (let i = 0; i < sessionStorage.length; i++) {
    const k = sessionStorage.key(i)
    if (k && k.startsWith(prefix)) keys.push(k)
  }
  for (const k of keys) {
    sessionStorage.removeItem(k)
    removed++
  }
  return removed
}

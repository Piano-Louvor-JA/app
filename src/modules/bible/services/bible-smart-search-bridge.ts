/**
 * Abre a busca inteligente da Bíblia a partir de atalho global (Ctrl+B).
 * Se a view ainda não montou, o pedido fica pendente até o subscribe.
 */
const listeners = new Set<() => void>()
let pending = false

export function requestBibleSmartSearch(): void {
  if (listeners.size === 0) {
    pending = true
    return
  }
  for (const listener of listeners) {
    try {
      listener()
    } catch {
      /* listener nunca derruba o atalho */
    }
  }
}

export function subscribeBibleSmartSearch(listener: () => void): () => void {
  listeners.add(listener)
  if (pending) {
    pending = false
    try {
      listener()
    } catch {
      /* ignore */
    }
  }
  return () => {
    listeners.delete(listener)
  }
}

/**
 * Escolhe as janelas pré-aquecidas que vão para as telas, na ordem de criação.
 *
 * O renderer registra as suas na MESMA ordem. Pular uma que ainda não carregou
 * faria o main mostrar uma janela e o renderer registrar outra: ao fechar a
 * música, a janela visível ficava na tela só com o fundo.
 *
 * @template {{ win: { isDestroyed(): boolean }, layout: 'audience' | 'return' }} T
 * @param {T[]} pool
 * @param {{ layout?: unknown }[]} shows
 * @param {(win: T['win']) => boolean} isReady
 * @returns {T[] | null} null = ainda não dá; o renderer tenta de novo
 */
export function pickWarmWindows(pool, shows, isReady) {
  const available = pool.filter((item) => !item.win.isDestroyed())
  const picked = []
  for (const show of shows) {
    const layout = show?.layout === 'return' ? 'return' : 'audience'
    const item = available.find((entry) => entry.layout === layout && !picked.includes(entry))
    if (!item || !isReady(item.win)) return null
    picked.push(item)
  }
  return picked
}

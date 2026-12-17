/**
 * R1 (PLAN §1) — base_hash canônico: sha256 hex de
 * `${n}\u001f` + slides.map(lyric NFC+trim).join("\u001e").
 * Só texto + contagem (timing não invalida). Mesma função na API.
 */
export async function baseHash(slides: ReadonlyArray<{ lyric: string }>): Promise<string> {
  const body = `${slides.length}\u001f${slides.map((s) => s.lyric.normalize('NFC').trim()).join('\u001e')}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

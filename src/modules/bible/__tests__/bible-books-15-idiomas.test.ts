import { describe, expect, it, vi } from 'vitest'

import catalog from './fixtures/bible-books-15-idiomas.json'

/**
 * Catálogo real de livros/versões publicado pela API nos 15 idiomas.
 * livros: [id, número, nome, abreviação, capítulos]; versões: [id, abreviação, nome].
 */
type Entry = {
  versions: [number, string, string][]
  books: [number, number, string, string, number][]
}
const CATALOG = catalog as unknown as Record<string, Entry>

const state = vi.hoisted(() => ({ prefix: 'pt' }))

vi.mock('@modules/sync/services/library-catalog', () => ({
  getCurrentApiPrefix: () => state.prefix,
}))
vi.mock('@shared/services/workspace-api', () => ({
  readCatalogRecord: vi.fn(async () => null),
}))
vi.mock('@shared/services/remote-catalog', () => ({
  fetchRemoteCatalogJson: vi.fn(async (file: string) => {
    const [, prefix, kind] = /^(\w{2})_bible_(book|version)$/.exec(file) ?? []
    const entry = prefix ? CATALOG[prefix] : undefined
    if (!entry) return null
    return kind === 'book'
      ? entry.books.map(([id_bible_book, book_number, name, abbreviation, chapters]) => ({
          id_bible_book, book_number, name, abbreviation, chapters,
        }))
      : entry.versions.map(([id_bible_version, abbreviation, name]) => ({
          id_bible_version, abbreviation, name,
        }))
  }),
}))

import {
  booksForVersion,
  loadBibleBooks,
  loadBibleVersions,
  resolveTestament,
} from '../services/bible-catalog'

// Capítulos por livro no cânon de 66 livros (1189 no total).
const CANON = [
  50, 40, 27, 36, 34, 24, 21, 4, 31, 24, 22, 25, 29, 36, 10, 13, 10, 42, 150, 31, 12, 8, 66, 52,
  5, 48, 12, 14, 3, 9, 1, 4, 7, 3, 3, 3, 2, 14, 4, 28, 16, 24, 21, 28, 16, 16, 13, 6, 6, 4, 4,
  5, 3, 6, 4, 3, 1, 13, 5, 5, 3, 5, 1, 1, 1, 22,
]
// Diferenças conhecidas da fonte, por id do livro. Outra diferença é erro.
const CHAPTER_EXCEPTIONS: Record<number, number> = {
  853: 4, // coreano (KOR): 1 Pedro sem o capítulo 5 na fonte eBible
  2928: 4, // francês (JND): Joel na divisão hebraica
  2938: 3, // francês (JND): Malaquias na divisão hebraica
}

const PREFIXES = ['pt', 'en', 'es', 'fr', 'ru', 'uk', 'it', 'nl', 'pl', 'tr', 'ja', 'ko', 'zh', 'ar', 'hi']
const VERSIONS = PREFIXES.flatMap((prefix) =>
  (CATALOG[prefix]?.versions ?? []).map(([id, abbreviation]) => ({ prefix, id, abbreviation })),
)

describe('livros da Bíblia nos 15 idiomas', () => {
  it('todo idioma tem ao menos uma versão no catálogo', () => {
    expect(Object.keys(CATALOG).sort()).toEqual([...PREFIXES].sort())
    expect(new Set(VERSIONS.map((v) => v.prefix)).size).toBe(15)
  })

  it.each(VERSIONS)('$prefix/$abbreviation ($id): 66 livros certos, na ordem', async ({ prefix, id }) => {
    state.prefix = prefix
    const versions = await loadBibleVersions()
    expect(versions.map((v) => v.id)).toContain(id)

    const books = booksForVersion(await loadBibleBooks(), id)
    expect(books.map((b) => b.bookNumber)).toEqual(CANON.map((_, i) => i + 1))
    expect(books.map((b) => b.chapters)).toEqual(
      books.map((b, i) => CHAPTER_EXCEPTIONS[b.id] ?? CANON[i]),
    )
    expect(books.filter((b) => !b.name.trim() || !b.abbreviation.trim())).toEqual([])
    expect(new Set(books.map((b) => b.name)).size).toBe(66)
    expect(books.filter((b) => resolveTestament(b.bookNumber) === 'ot')).toHaveLength(39)
  })

  it('nenhum id de livro se repete entre idiomas e versões', () => {
    const ids = PREFIXES.flatMap((prefix) => CATALOG[prefix]!.books.map(([id]) => id))
    expect(new Set(ids).size).toBe(ids.length)
  })
})

// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import {
  compareVersions,
  findPreviousVersion,
  parseStableVersion,
  pickPreviousVersion,
  releaseDownloadBase,
} from '../updater-downgrade.mjs'

const releases = [
  { tag_name: 'v2.0.0', draft: false, prerelease: false },
  { tag_name: 'v1.38.0-pr624', draft: false, prerelease: true },
  { tag_name: 'v1.38.1', draft: false, prerelease: false },
  { tag_name: 'v1.38.0', draft: false, prerelease: false },
  { tag_name: 'v1.37.2', draft: false, prerelease: false },
  { tag_name: 'v1.39.0', draft: true, prerelease: false },
]

describe('updater-downgrade', () => {
  it('lê só versões estáveis X.Y.Z', () => {
    expect(parseStableVersion('v2.0.0')).toEqual([2, 0, 0])
    expect(parseStableVersion('1.38.1')).toEqual([1, 38, 1])
    expect(parseStableVersion('v1.38.0-pr624')).toBeNull()
    expect(parseStableVersion(undefined)).toBeNull()
    expect(compareVersions([1, 38, 1], [1, 38, 0])).toBeGreaterThan(0)
    expect(compareVersions([1, 9, 0], [1, 38, 0])).toBeLessThan(0)
  })

  it('pega sempre a anterior da versão atual, sem pré-release nem rascunho', () => {
    expect(pickPreviousVersion(releases, '2.0.0')).toBe('1.38.1')
    expect(pickPreviousVersion(releases, '1.38.1')).toBe('1.38.0')
    expect(pickPreviousVersion(releases, '2.1.0')).toBe('2.0.0')
    // build de teste instalado: compara pela base X.Y.Z
    expect(pickPreviousVersion(releases, '1.38.0-pr624')).toBe('1.37.2')
  })

  it('sem anterior ou entrada inválida devolve null', () => {
    expect(pickPreviousVersion(releases, '1.37.2')).toBeNull()
    expect(pickPreviousVersion(releases, 'abc')).toBeNull()
    expect(pickPreviousVersion(null, '2.0.0')).toBeNull()
    expect(pickPreviousVersion([null, { tag_name: 5 }], '2.0.0')).toBeNull()
  })

  it('aponta para a pasta de download da tag', () => {
    expect(releaseDownloadBase('1.38.1')).toBe(
      'https://github.com/Piano-Louvor-JA/app/releases/download/v1.38.1/',
    )
    expect(releaseDownloadBase('../x')).toBeNull()
  })

  it('consulta o GitHub e escolhe a anterior', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => releases }))
    await expect(findPreviousVersion('2.0.0', { fetchImpl })).resolves.toEqual({ version: '1.38.1' })
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toContain('api.github.com/repos/Piano-Louvor-JA/app/releases')
    expect(init.headers['User-Agent']).toBeTruthy()
  })

  it('falha de rede ou HTTP não lança: devolve o erro', async () => {
    const offline = vi.fn(async () => { throw new Error('net::ERR_INTERNET_DISCONNECTED') })
    await expect(findPreviousVersion('2.0.0', { fetchImpl: offline })).resolves.toEqual({
      version: null,
      error: 'net::ERR_INTERNET_DISCONNECTED',
    })
    const limited = vi.fn(async () => ({ ok: false, status: 403, json: async () => ({}) }))
    await expect(findPreviousVersion('2.0.0', { fetchImpl: limited })).resolves.toEqual({
      version: null,
      error: 'HTTP 403',
    })
    const weird = vi.fn(async () => ({ ok: true, json: async () => ({ message: 'x' }) }))
    await expect(findPreviousVersion('2.0.0', { fetchImpl: weird })).resolves.toEqual({ version: null })
  })
})

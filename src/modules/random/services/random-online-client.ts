/** Cadastro online do Sorteio: rotas /v1/raffles da API Piano. */
import { defaultApiOrigin } from '@shared/services/api-env'

export interface RaffleHost {
  base: string
  code: string
  hostToken: string
}

export interface RaffleOptions {
  title: string
  onePerDevice: boolean
  maxCompanions: number
}

export interface RaffleChange {
  id: number
  name: string
  last4: string
  holderId: number | null
  removed: boolean
}

export interface RafflePage {
  status: 'open' | 'closed'
  total: number
  entries: RaffleChange[]
  cursor: number
  more: boolean
}

/** `gone`: o sorteio venceu ou foi encerrado. `offline`: tentar de novo. */
export class RaffleError extends Error {
  constructor(readonly kind: 'gone' | 'offline') {
    super(`raffle-${kind}`)
  }
}

function apiBase(): string {
  const env = import.meta.env.VITE_RAFFLE_API_URL || import.meta.env.VITE_PALCO_API_URL
  return String(env || defaultApiOrigin()).replace(/\/+$/, '')
}

async function request<T>(
  url: string,
  method: string,
  options: { token?: string; body?: unknown } = {},
): Promise<T> {
  let response: Response
  let data: { error?: string } | null
  try {
    response = await fetch(url, {
      method,
      headers: {
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(10_000),
    })
    data = (await response.json()) as { error?: string } | null
  } catch {
    throw new RaffleError('offline')
  }
  if (response.ok) return data as T
  // 404 sem este corpo é rota ausente ou proxy: não dá o sorteio por encerrado.
  throw new RaffleError(response.status === 404 && data?.error === 'not_found' ? 'gone' : 'offline')
}

const hostUrl = (host: RaffleHost, path = '') =>
  `${host.base}/v1/raffles/${encodeURIComponent(host.code)}${path}`

export async function createRaffle(
  options: RaffleOptions,
): Promise<RaffleHost & { joinUrl: string; expiresAt: string }> {
  const base = apiBase()
  const created = await request<{
    code: string
    hostToken: string
    joinPath: string
    expiresAt: string
  }>(`${base}/v1/raffles`, 'POST', { body: options })
  return {
    base,
    code: created.code,
    hostToken: created.hostToken,
    joinUrl: `${base}${created.joinPath}`,
    expiresAt: created.expiresAt,
  }
}

export function fetchRaffleChanges(host: RaffleHost, after: number): Promise<RafflePage> {
  return request(hostUrl(host, `/entries?after=${after}`), 'GET', { token: host.hostToken })
}

export function setRaffleStatus(host: RaffleHost, status: 'open' | 'closed'): Promise<unknown> {
  return request(hostUrl(host), 'PATCH', { token: host.hostToken, body: { status } })
}

export function removeRaffleEntry(
  host: RaffleHost,
  id: number,
  withCompanions: boolean,
): Promise<unknown> {
  return request(hostUrl(host, `/entries/${id}${withCompanions ? '?companions=1' : ''}`), 'DELETE', {
    token: host.hostToken,
  })
}

export function endRaffle(host: RaffleHost): Promise<unknown> {
  return request(hostUrl(host), 'DELETE', { token: host.hostToken })
}

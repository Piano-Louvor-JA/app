import { defineStore } from 'pinia'
import { computed, ref, toRaw } from 'vue'

import { USER_PREFERENCE_KEYS } from '@shared/constants/storage-keys'
import { getUserPreference, setUserPreference } from '@shared/services/user-preferences'

import {
  createRaffle,
  endRaffle,
  fetchRaffleChanges,
  RaffleError,
  removeRaffleEntry,
  setRaffleStatus,
  type RaffleHost,
  type RaffleOptions,
} from '../services/random-online-client'
import { mergeChanges, nameKey, type OnlineEntry } from '../services/random-online-entries'
import { useRandomStore } from './useRandomStore'

const POLL_MS = 3_000

interface OnlineSession extends RaffleHost {
  joinUrl: string
  title: string
  status: 'open' | 'closed'
  cursor: number
  total: number
  entries: OnlineEntry[]
  /** Remoções feitas aqui que a API ainda não confirmou. */
  pendingRemovals: { id: number; withCompanions: boolean }[]
}

interface OnlineState {
  session: OnlineSession | null
  /** Encerrados aqui sem internet: a API ainda precisa apagar os dados. */
  ending: RaffleHost[]
}

function loadState(): OnlineState {
  const stored = getUserPreference<Partial<OnlineState> | null>(USER_PREFERENCE_KEYS.randomOnline, null)
  const session = stored?.session
  return {
    session: session?.code && session.hostToken && Array.isArray(session.entries) ? session : null,
    ending: Array.isArray(stored?.ending) ? stored.ending : [],
  }
}

/** Sorteio online: abre a sessão na API e traz os inscritos para a lista. */
export const useRandomOnlineStore = defineStore('random-online', () => {
  const random = useRandomStore()
  const session = ref<OnlineSession | null>(null)
  const ending = ref<RaffleHost[]>([])
  const offline = ref(false)
  const expired = ref(false)
  const busy = ref(false)
  const showingQr = computed(() => Boolean(random.runtime.join))

  let started = false
  let polling = false
  let timer: ReturnType<typeof setTimeout> | null = null

  function persist() {
    setUserPreference(USER_PREFERENCE_KEYS.randomOnline, {
      session: toRaw(session.value),
      ending: toRaw(ending.value),
    })
  }

  function schedule(delay = POLL_MS) {
    if (timer) clearTimeout(timer)
    timer = null
    if (session.value || ending.value.length > 0) timer = setTimeout(() => void poll(), delay)
  }

  /** Retoma a sessão salva. Só a janela do operador chama. */
  function start() {
    if (started) return
    started = true
    random.hydrate()
    const saved = loadState()
    session.value = saved.session
    ending.value = saved.ending
    // Controle remoto e tela usam as mesmas ações: a API acompanha as duas.
    random.$onAction(({ name, args, after }) => {
      if (!session.value) return
      if (name === 'removeAvailable' && random.session.mode === 'names') {
        const entry = entryByLabel(random.available[args[0] as number] ?? '')
        if (entry) after(() => removeEntry(entry.id, false))
      } else if (name === 'resetAll' || (name === 'clearAvailable' && random.session.mode === 'names')) {
        after(() => end())
      }
    })
    schedule(0)
  }

  function closeLocal() {
    session.value = null
    if (random.runtime.join) random.setJoin(null)
  }

  async function flushEnding() {
    for (const host of [...ending.value]) {
      try {
        await endRaffle(host)
      } catch (error) {
        if (!(error instanceof RaffleError) || error.kind !== 'gone') continue
      }
      ending.value = ending.value.filter((item) => item.code !== host.code)
      persist()
    }
  }

  /** Aplica uma página de mudanças; false = a sessão mudou durante a espera. */
  async function pullPage(code: string): Promise<boolean> {
    const current = session.value
    if (current?.code !== code) return false
    const page = await fetchRaffleChanges(current, current.cursor)
    if (session.value !== current) return false

    const pool = random.namesPool
    const merged = mergeChanges(current.entries, page.entries, [...pool.available, ...pool.drawn])
    const changed =
      page.cursor !== current.cursor || page.total !== current.total || page.status !== current.status
    current.entries = merged.entries
    current.cursor = page.cursor
    current.total = page.total
    current.status = page.status
    random.applyOnlineNames(merged.added, merged.removed)
    if (changed) {
      persist()
      if (random.runtime.join) random.setJoin(joinInfo())
    }
    return page.more
  }

  async function poll() {
    if (polling) return
    polling = true
    const code = session.value?.code
    try {
      await flushEnding()
      const current = session.value
      if (current && current.code === code) {
        for (const removal of [...current.pendingRemovals]) {
          await removeRaffleEntry(current, removal.id, removal.withCompanions).catch((error) => {
            // Já removido (ou sessão vencida, que a leitura abaixo confirma).
            if (!(error instanceof RaffleError) || error.kind !== 'gone') throw error
          })
          current.pendingRemovals = current.pendingRemovals.filter((item) => item.id !== removal.id)
          persist()
        }
        while (await pullPage(current.code)) { /* próxima página */ }
      }
      offline.value = false
    } catch (error) {
      if (error instanceof RaffleError && error.kind === 'gone') {
        if (session.value?.code === code) {
          closeLocal()
          persist()
          expired.value = true
        }
        offline.value = false
      } else {
        offline.value = true
      }
    } finally {
      polling = false
      schedule()
    }
  }

  async function open(options: RaffleOptions): Promise<boolean> {
    if (busy.value || session.value) return false
    busy.value = true
    expired.value = false
    try {
      const created = await createRaffle(options)
      session.value = {
        ...created,
        title: options.title,
        status: 'open',
        cursor: 0,
        total: 0,
        entries: [],
        pendingRemovals: [],
      }
      offline.value = false
      persist()
      schedule()
      return true
    } catch {
      return false
    } finally {
      busy.value = false
    }
  }

  async function setStatus(status: 'open' | 'closed'): Promise<boolean> {
    const current = session.value
    if (!current || busy.value) return false
    busy.value = true
    try {
      await setRaffleStatus(current, status)
      current.status = status
      persist()
      return true
    } catch {
      schedule(0)
      return false
    } finally {
      busy.value = false
    }
  }

  /** Encerra e apaga os dados na API; os nomes continuam na lista. */
  function end() {
    const current = session.value
    if (!current) return
    ending.value = [
      ...ending.value,
      { base: current.base, code: current.code, hostToken: current.hostToken },
    ]
    closeLocal()
    persist()
    schedule(0)
  }

  function entryByLabel(label: string): OnlineEntry | null {
    return session.value?.entries.find((entry) => entry.label === label) ?? null
  }

  function companionsOf(id: number): OnlineEntry[] {
    return session.value?.entries.filter((entry) => entry.holderId === id) ?? []
  }

  /** Há inscrito online com este nome? (sem diferenciar caixa e acento) */
  function hasName(name: string): boolean {
    const key = nameKey(name)
    return session.value?.entries.some((entry) => nameKey(entry.name) === key) ?? false
  }

  function removeEntry(id: number, withCompanions: boolean) {
    const current = session.value
    if (!current) return
    const gone = current.entries.filter(
      (entry) => entry.id === id || (withCompanions && entry.holderId === id),
    )
    if (gone.length === 0) return
    const ids = new Set(gone.map((entry) => entry.id))
    current.entries = current.entries.filter((entry) => !ids.has(entry.id))
    current.total = Math.max(0, current.total - gone.length)
    current.pendingRemovals = [...current.pendingRemovals, { id, withCompanions }]
    random.applyOnlineNames([], gone.map((entry) => entry.label))
    persist()
    schedule(0)
  }

  function joinInfo() {
    const current = session.value
    return current ? { url: current.joinUrl, title: current.title, count: current.total } : null
  }

  async function toggleQr() {
    if (random.runtime.join) return random.setJoin(null)
    random.setJoin(joinInfo())
    if (!random.isProjecting) await random.syncProjection()
  }

  return {
    session,
    offline,
    expired,
    busy,
    showingQr,
    start,
    open,
    setStatus,
    end,
    entryByLabel,
    companionsOf,
    hasName,
    removeEntry,
    toggleQr,
  }
})

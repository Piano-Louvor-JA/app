import { createRequire } from 'node:module'
import { Blob as NodeBlob } from 'node:buffer'

// vitest.setup.ts — roda após o environment setup.
//
// 1) jsdom 27+: populateGlobal do vitest não copia localStorage/sessionStorage
//    para o globalThis (não estão em KEYS). Injeta getters do jsdom.window —
//    só se ainda não existirem (testes com vi.stubGlobal não são sobrescritos).
// 2) Se NEM jsdom nem global têm storage (ambiente node puro), instala mock.
// 3) window.louvorja: simula browser (não Electron) no jsdom.
// 4) HTMLMediaElement.load/pause: não existem no jsdom — no-op.
//
// fake-indexeddb NÃO entra aqui: no jsdom, o structured clone do IDB
// devolve Blob como Object vazio e quebra URL.createObjectURL (slja/liturgia).
// Quem precisa de IndexedDB importa `fake-indexeddb/auto` no próprio teste
// (ex.: src/modules/libras/__tests__/libras-cache.test.ts).

const dom = (globalThis as any).jsdom
const win: any = dom?.window ?? globalThis.window

const makeStorageMock = () => {
  const store = new Map<string, string>()
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => void store.clear(),
  }
}

function defineStorage(name: 'localStorage' | 'sessionStorage') {
  if (globalThis[name]) return
  const real = win?.[name]
  if (real) {
    // jsdom: getter dinâmico (a referência do window pode ser recriada)
    Object.defineProperty(globalThis, name, {
      get: () => ((globalThis as any).jsdom?.window ?? globalThis.window)?.[name] ?? real,
      configurable: true,
      enumerable: true,
    })
  } else {
    // ambiente sem jsdom: mock in-memory
    Object.defineProperty(globalThis, name, {
      value: makeStorageMock(),
      writable: true,
      configurable: true,
      enumerable: true,
    })
  }
}
defineStorage('localStorage')
defineStorage('sessionStorage')

if (typeof globalThis.window !== 'undefined') {
  Object.assign(globalThis.window, {
    louvorja: { isElectron: false, platform: 'linux', version: '0.0.0-test' },
  })
}

if (typeof globalThis.HTMLMediaElement !== 'undefined') {
  if (!HTMLMediaElement.prototype.load) {
    HTMLMediaElement.prototype.load = () => {}
  }
  if (!HTMLMediaElement.prototype.pause) {
    HTMLMediaElement.prototype.pause = () => {}
  }
}

// 5) IntersectionObserver: não existe em jsdom nem em env node — o
// MediaEditorView observa a visibilidade do preview ao montar. Stub no-op
// como FALLBACK global; testes que precisam disparar callbacks de
// visibilidade fazem vi.stubGlobal com o mock interativo deles
// (padrão de MediaEditorFloatingPlayer/Shortcuts/PreviewCompact).
if (typeof globalThis.IntersectionObserver === 'undefined') {
  ;(globalThis as any).IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return []
    }
  }
}

// jsdom 30 guarda os bytes do Blob num campo privado. O Vitest 4.1.11 ainda
// procura um símbolo interno com `_buffer` e quebra URL.createObjectURL.
installJsdomBlobUrl()

function installJsdomBlobUrl() {
  const require = createRequire(import.meta.url)
  let implForWrapper: (wrapper: object) => { _bytes?: Uint8Array } | null
  try {
    implForWrapper = require('jsdom/lib/generated/idl/utils.js').implForWrapper
  } catch {
    return
  }

  const patch = (urlCtor: typeof URL) => {
    const original = urlCtor.createObjectURL.bind(urlCtor)
    urlCtor.createObjectURL = (blob: Blob) => {
      const bytes = implForWrapper(blob)?._bytes
      if (bytes) return original(new NodeBlob([bytes], { type: blob.type }))
      return original(blob)
    }
  }

  patch(globalThis.URL)
  const windowUrl = (globalThis as { window?: { URL?: typeof URL } }).window?.URL
  if (windowUrl && windowUrl.createObjectURL !== globalThis.URL.createObjectURL) {
    patch(windowUrl)
  }
}

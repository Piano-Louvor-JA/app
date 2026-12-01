import path from 'node:path'
import { readFileSync, realpathSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import tailwindcss from '@tailwindcss/vite'

import { resolvePartnerKey } from './electron/partner-key.mjs'
import { BAKED_PROFILE_FILE, rendererApiEnvFor } from './electron/profile.mjs'

const pkg = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { version: string }

// Contrato de perfil (SPEC piano-api-env-guard): o perfil efetivo é definido
// AQUI, uma única vez, a partir de PIANO_BUILD_PROFILE — nunca de .env local.
// O renderer recebe o perfil e os hosts derivados via import.meta.env.
// Caso real (v1.31.0): este define sumiu num merge e a release saiu em STG —
// `electron/guard/verify-bundle.mjs` confere o bundle depois do build.
const rendererEnv = rendererApiEnvFor(process.env)
const rendererDefine = Object.fromEntries(
  Object.entries(rendererEnv).map(([key, value]) => [`import.meta.env.${key}`, JSON.stringify(value)]),
)

/** Grava perfil + partner key em dist/ para o main empacotado (sem env no PC). */
function bakeBuildProfile(): Plugin {
  return {
    name: 'piano-bake-build-profile',
    apply: 'build',
    generateBundle() {
      const partnerKey = resolvePartnerKey(
        process.env,
        rendererEnv.VITE_PIANO_PROFILE,
      )
      this.emitFile({
        type: 'asset',
        fileName: BAKED_PROFILE_FILE,
        source: `${JSON.stringify({
          profile: rendererEnv.VITE_PIANO_PROFILE,
          ...(partnerKey ? { partnerKey } : {}),
        })}\n`,
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __DIAGNOSTICS_DSN__: JSON.stringify(process.env.DIAGNOSTICS_GLITCHTIP_DSN ?? ''),
    // Define também no dev: .env.local não pode fazer a bridge Firebase cair
    // no origin do Vite; rendererApiEnvFor falha fechado fora de STG.
    ...rendererDefine,
  },
  server: {
    // node_modules é symlink p/ outro worktree (api-env-wt) — fora do root,
    // o Vite nega /@fs/ dele (403 em fontes tabler/fontsource). Autorizar o
    // caminho real resolvido mantém o bloqueio para todo o resto.
    fs: {
      // Root do projeto + realpath do node_modules (symlink p/ outro worktree)
      // + caminho local absoluto (fontes @fontsource/tabler via /@fs/).
      allow: [
        fileURLToPath(new URL('.', import.meta.url)),
        path.dirname(realpathSync('node_modules')),
        path.resolve(__dirname, 'node_modules'),
        // pnpm: pacote é symlink p/ .pnpm store fora do root (403 em woff2).
        path.dirname(realpathSync('node_modules/@tabler/icons-webfont')),
        path.dirname(realpathSync('node_modules/@fontsource-variable/plus-jakarta-sans')),
      ],
    },
    watch: {
      // Worktrees de kanban geram milhares de arquivos — watcher satura e o
      // dev server para de responder (ENOSPC inotify / startup travado).
      // Worktrees de kanban vivem em symlink p/ volume NTFS
      // (/media/.../gauntlet-worktrees) — o glob '**/.worktrees/**' NÃO pega o
      // caminho real resolvido, e o watcher lê ~1.4GB até travar o server.
      ignored: [
        '**/.worktrees/**',
        '/media/rafaelejosi/NovoVolume/gauntlet-worktrees/**',
        '**/dist/**',
        '**/node_modules/**',
        '**/test-results/**',
        '**/coverage/**',
      ],
    },
    strictPort: true,
    port: 5173,
  },
  build: {
    // S4 code splitting: vendor estável em chunks separados melhora cache e
    // reduz o custo de parse/eval do chunk inicial no boot (evidência 29/11:
    // index-*.js único de 3,2MB). Rotas lazy estão nos routes.ts dos módulos.
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      // S2: popup de projeção é entrada própria (popup.html) — runtime leve,
      // sem router/Vuetify/AppShell. index.html segue como SPA principal.
      input: {
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        popup: fileURLToPath(new URL('./popup.html', import.meta.url)),
      },
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('vue-i18n')) return 'vendor-i18n'
          if (id.includes('/vuetify/') || id.includes('vuetify')) return 'vendor-vuetify'
          if (id.includes('/@vue/') || /node_modules\/vue\//.test(id) || id.includes('vue-router') || id.includes('pinia')) return 'vendor-vue'
          return 'vendor-misc'
        },
      },
    },
  },
  plugins: [
    vue(),
    vueDevTools(),
    tailwindcss(),
    bakeBuildProfile(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@app': path.resolve(__dirname, './src/app'),
      '@modules': path.resolve(__dirname, './src/modules'),
      '@shared': path.resolve(__dirname, './src/shared'),
      '@design-system': path.resolve(__dirname, './src/design-system'),
      '@layouts': path.resolve(__dirname, './src/layouts'),
      '@plugins': path.resolve(__dirname, './src/plugins'),
      '@themes': path.resolve(__dirname, './src/design-system/themes'),
      '@assets': path.resolve(__dirname, './src/assets'),
      '@styles': path.resolve(__dirname, './src/styles'),
      '@locales': path.resolve(__dirname, './src/locales'),
    },
  },
}))

// @ts-check
// E2E smoke — atalhos de teclado da Comunidade (editor de letras):
// Ctrl+N cria nova estrofe; Ctrl+N/L alternam o painel "Letra".
// Paridade com o registry v2.0.0 (module-shortcuts).
import { test, expect } from '@playwright/test'

const AUTH = `localStorage.setItem('eula_accepted_v1', 'true');
  localStorage.setItem('louvorja.custom.auth', JSON.stringify({
    token: 'e2e-token', user: { id_user: 1 },
  }));
  // 1º acesso abre o tour (aria-modal) e, em seguida, o seletor de layout.
  // Diálogo modal faz os atalhos globais recuarem; este smoke cobre o editor já visitado.
  localStorage.setItem('user_data', JSON.stringify({
    'editorTour.v1': { seenAt: 1 },
    'media.editorLayoutChosen': true,
  }));
  const rs = () => document.getElementById('boot-splash')?.remove();
  rs(); document.addEventListener('DOMContentLoaded', rs);`

const LYRICS = [
  { id_lyric: 90, lyric: 'Primeira estrofe', time: '00:01' },
  { id_lyric: 91, lyric: 'Segunda estrofe', time: '00:05' },
]

test.describe('Comunidade — atalhos de teclado do editor de letras', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(AUTH)
    await page.route('**/collections', (route) =>
      route.fulfill({
        json: {
          data: [
            {
              id_collection: 9,
              name: 'Coleção',
              description: null,
              owner_id: 1,
              is_owner: 1,
              visibility: 'public',
              musics_count: 1,
            },
          ],
        },
      }),
    )
    await page.route('**/collections/9/musics', (route) =>
      route.fulfill({
        json: {
          data: [
            { id_music: 71, name: 'Minha música', duration: null, audio_url: null, image_url: null, official_music_id: null },
          ],
        },
      }),
    )
    await page.route('**/musics/71', (route) =>
      route.fulfill({
        json: { id_music: 71, id_collection: 9, name: 'Minha música', lyric: LYRICS, audio_url: null },
      }),
    )
    // POST que cria a nova estrofe (Ctrl+N) no backend da Comunidade.
    await page.route('**/musics/71/lyrics', (route) =>
      route.fulfill({ json: { id: 92, lyric: 'Nova estrofe', time: '00:00' } }),
    )
    // API pública (índices oficiais) vazia para não interferir.
    await page.route('**/api.louvorja.com.br/**', (route) => route.fulfill({ json: [] }))
  })

  test('Ctrl+N cria nova estrofe e Ctrl+L alterna o painel de letra', async ({ page }) => {
    await page.goto('/media/editor', { waitUntil: 'domcontentloaded' })

    // F2 v1.2.0: a lateral lista coleção → músicas; clicar na coleção expande, clicar na música abre.
    await page.getByTestId('aside-collection-9').click()
    await page.getByTestId('aside-music-71').click()
    await expect(page.locator('.editor__lyric-pane')).toBeVisible()
    await expect(page.getByTestId('add-stanza-btn')).toBeVisible()
    await expect(page.getByTestId('editor-tour-popover')).toHaveCount(0)
    await expect(page.getByTestId('editor-layout-chooser')).toHaveCount(0)

    const count = () => page.locator('.editor__lyric-item').count()
    const before = await count()

    // Ctrl+N → nova estrofe (item novo aparece na lista do painel de letra)
    await page.keyboard.press('Control+n')
    await expect(page.locator('.editor__lyric-item')).toHaveCount(before + 1)

    // Ctrl+L → fecha o painel; toggle flutuante aparece
    await page.keyboard.press('Control+l')
    await expect(page.locator('.editor__lyric-pane')).toHaveCount(0)
    await expect(page.getByTestId('show-lyric-toggle')).toBeVisible()

    // Ctrl+L de novo → reabre
    await page.keyboard.press('Control+l')
    await expect(page.locator('.editor__lyric-pane')).toBeVisible()
  })
})

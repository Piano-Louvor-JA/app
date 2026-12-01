import { writeFile } from 'node:fs/promises'
import path from 'node:path'

import { app, BrowserWindow, dialog, ipcMain } from 'electron'

/**
 * @typedef {{ name: string, extensions: string[] }} FileFilter
 * @typedef {{ title?: string, filters?: FileFilter[], multiple?: boolean }} OpenFileDialogOptions
 */

export function registerDialogIpc() {
  ipcMain.handle('dialog:open-file', async (event, options = {}) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender)
      const multiple = Boolean(options?.multiple)
      const result = await dialog.showOpenDialog(win ?? undefined, {
        title: options?.title || (multiple ? 'Selecionar Arquivos' : 'Selecionar Arquivo'),
        filters: Array.isArray(options?.filters) && options.filters.length > 0
          ? options.filters
          : [{ name: 'Todos', extensions: ['*'] }],
        properties: multiple ? ['openFile', 'multiSelections'] : ['openFile'],
      })
      if (result.canceled || !result.filePaths?.length) return null
      return multiple ? result.filePaths : result.filePaths[0]
    } catch (error) {
      console.error('[ipc] dialog:open-file', error)
      return null
    }
  })

  // "Salvar como" com bytes prontos (export .slja, backup etc.). Devolve o
  // caminho final para o renderer mostrar ao usuário ONDE o arquivo ficou.
  ipcMain.handle('dialog:save-binary', async (event, payload = {}) => {
    try {
      const fileName = String(payload?.fileName || 'arquivo').replace(/[\\/]/g, '_')
      const win = BrowserWindow.fromWebContents(event.sender)
      const filters = Array.isArray(payload?.filters) && payload.filters.length > 0
        ? payload.filters
        : [{ name: 'Apresentação LouvorJA', extensions: ['slja'] }]
      const result = await dialog.showSaveDialog(win ?? undefined, {
        title: payload?.title || 'Salvar arquivo',
        defaultPath: path.join(app.getPath('documents'), fileName),
        filters,
      })
      if (result.canceled || !result.filePath) {
        return { ok: false, reason: 'cancelled' }
      }
      let dest = result.filePath
      const ext = `.${filters[0].extensions[0]}`
      if (!dest.toLowerCase().endsWith(ext)) dest = `${dest}${ext}`
      const bytes = payload?.bytes
      await writeFile(dest, Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(0)))
      return { ok: true, filePath: dest }
    } catch (error) {
      console.error('[ipc] dialog:save-binary', error)
      return { ok: false, reason: String(error?.message || error) }
    }
  })
}

/** Lê bytes de arquivo escolhido (o decode UTF-8/ANSI fica no renderer). */
export function registerReadBinaryFileIpc() {
  ipcMain.handle('dialog:read-binary-file', async (_event, path) => {
    try {
      const buffer = await readFile(String(path))
      return new Uint8Array(buffer)
    } catch (error) {
      console.error('[ipc] dialog:read-binary-file', error)
      return null
    }
  })
}

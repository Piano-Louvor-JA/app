/**
 * Vídeos de fundo padrão do sistema: baixados da API sob demanda (não vêm na
 * instalação). Local e VPS: Media/modulos/fundos-musicais/sistemas/<arquivo>.mp4
 */
export type FundoVideoDefault = {
  id: string
  title: string
  fileName: string
  remotePath: string
  /** Prévia (CSS) mostrada antes do download, com as cores do vídeo. */
  swatch: string
}

export const FUNDOS_VIDEO_DIR = 'modulos/fundos-musicais/sistemas'
export const FUNDOS_VIDEO_USER_DIR = 'modulos/fundos-musicais/usuario'

function entry(id: string, title: string, fileName: string, swatch: string): FundoVideoDefault {
  return { id, title, fileName, remotePath: `${FUNDOS_VIDEO_DIR}/${fileName}`, swatch }
}

export const FUNDOS_VIDEO_DEFAULTS: FundoVideoDefault[] = [
  entry('outono-na-floresta', 'Outono na floresta', '01-outono-na-floresta.mp4', 'linear-gradient(135deg, #3d4a2a, #a7742c 55%, #1d2414)'),
  entry('litoral', 'Litoral', '02-litoral.mp4', 'linear-gradient(135deg, #1d5560, #6fa3a8 50%, #3a3022)'),
  entry('costa-ao-entardecer', 'Costa ao entardecer', '03-costa-ao-entardecer.mp4', 'linear-gradient(135deg, #5b3b58, #d98a7a 55%, #2a1c2c)'),
  entry('lagos-e-florestas', 'Lagos e florestas', '04-lagos-e-florestas.mp4', 'linear-gradient(135deg, #2c3d45, #7d8f94 50%, #2f3a2a)'),
  entry('floresta-serena', 'Floresta serena', '05-floresta-serena.mp4', 'linear-gradient(135deg, #0f2a22, #4e7d68 55%, #0b1a14)'),
  entry('manha-na-floresta', 'Manhã na floresta', '06-manha-na-floresta.mp4', 'linear-gradient(135deg, #2f4a33, #9fb3a2 55%, #1e3022)'),
  entry('folhas-verdes', 'Folhas verdes', '07-folhas-verdes.mp4', 'linear-gradient(135deg, #1f4d1f, #6fbf5a 55%, #143214)'),
]

/** Nome legível de um vídeo do usuário a partir do arquivo. */
export function fundoVideoTitle(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim()
  return base ? base.charAt(0).toUpperCase() + base.slice(1) : fileName
}

/** Chaves de persistência no browser (localStorage / sessionStorage). */
export const BROWSER_STORAGE_KEYS = {
  userPreferences: 'user_data',
  recentCollections: 'history_recent_collections',
  topSongs: 'history_top_songs',
  catalogSessionPrefix: 'db:',
  playlists: 'louvorja-playlists-v1',
  /** Vídeos tocados no módulo YouTube (Central de Mídia), mais recente primeiro. */
  youtubeHistory: 'louvorja-youtube-history-v1',
  /** Vídeos favoritos do módulo YouTube, na ordem em que foram favoritados (mais recente primeiro). */
  youtubeFavorites: 'louvorja-youtube-favorites-v1',
  /** Coletâneas online (listas de vídeos do YouTube montadas pelo operador). */
  youtubeCollections: 'louvorja-youtube-collections-v1',
  /** Canais do YouTube cadastrados pelo operador (os padrão vêm no código). */
  youtubeChannels: 'louvorja-youtube-channels-v1',
  /** Ordem que o operador deu à aba "Baixados" do módulo YouTube (lista de IDs). */
  youtubeDownloadsOrder: 'louvorja-youtube-downloads-order-v1',
  /** Últimas buscas feitas no módulo YouTube. */
  youtubeRecentQueries: 'louvorja-youtube-queries-v1',
  /** sessionStorage: histórico de navegação (sobrevive a reload, não a fechar o app). */
  navigationHistory: 'navigation-history-v1',
  /** sessionStorage: páginas minimizadas (barra acima do dock). */
  minimizedPages: 'minimized-pages-v1',
} as const

/** Campos dentro de `user_data` (preferências do operador). */
export const USER_PREFERENCE_KEYS = {
  fonts: 'fonts.preferences.v1',
  theme: 'theme',
  blur: 'blur',
  accent: 'accent',
  /** Cor de realce livre (#RRGGBB); ausente/null = usa o acento pronto de `accent`. */
  accentCustom: 'accentCustom',
  interaction: 'interaction',
  /** Velocidade das interações (0 = mais lento, 50 = padrão, 100 = mais rápido). */
  interactionSpeed: 'interactionSpeed',
  autoBrightness: 'autoBrightness',
  bibleSelectedVersion: 'bible.selectedVersionId',
  projectionSettings: 'projection.settings',
  /** Abrir o player do Piano já projetando (sem clicar em Projetar). Padrão: desligado. */
  autoProjectOnOpen: 'projection.autoProjectOnOpen',
  homeLocation: 'home.location',
  /** Último distrito/igreja não vazios já digitados (por campo). Local: não sincroniza; usado no envio de telemetria quando o campo for apagado. */
  homeLocationLastKnown: 'home.locationLastKnown',
  /** Telemetria de dispositivos: UUID anônimo desta instalação. Local: não sincroniza. */
  telemetryInstallId: 'telemetry.installId',
  /** Assistente de primeira execução e lembrete de distrito/igreja. Local por instalação: não sincroniza. */
  onboarding: 'onboarding.state',
  /** Zoom da UI do operador (fator 0.7–1.5). */
  uiZoom: 'ui.zoom',
  clockConfig: 'clock.config',
  timerConfig: 'timer.config',
  countdownConfig: 'countdown.config',
  /** Agenda, idioma das narrações e marcos de áudio da Escola Sabatina. */
  sabbathSchoolConfig: 'sabbathSchool.config',
  /** Listas de avisos, lista ativa e config do carrossel (módulo Avisos). Local: não sincroniza (caminhos de arquivo). */
  announcementsState: 'announcements.state',
  randomConfig: 'random.config',
  randomSession: 'random.session',
  /** Cadastro online do Sorteio (código, chave do organizador e inscritos). Local: não sincroniza. */
  randomOnline: 'random.online',
  liturgyState: 'liturgy.state',
  /** Aparência da lista da liturgia (linha da categoria e cor de cada tipo). */
  liturgyAppearance: 'liturgy.appearance',
  /** Barra lateral da liturgia (resumo e notas) aberta; padrão: oculta. */
  liturgySidebarOpen: 'liturgy.sidebarOpen',
  /** Logo da Casa Publicadora Brasileira (foto do canal no YouTube). */
  youtubeCpbLogo: 'youtube.cpbLogo',
  scheduledState: 'scheduled.state',
  language: 'language',
  /** Posição (left/top em px) do player minimizado arrastado; ausente = canto padrão. */
  mediaChromePosition: 'media.chromePosition',
  /** Posição (left/top em px) do player do EDITOR flutuante (UX scroll 13/12). */
  editorPlayerPosition: 'media.editorPlayerPosition',
  /** Volume (0–1) do player do EDITOR (UX Rafael 13/12). */
  editorPlayerVolume: 'media.editorPlayerVolume',
  /** Layout do Editor de Letras (piano|slides|classic); ausente/inválido = piano. Local, não sincroniza. */
  editorLayout: 'media.editorLayout',
  /** Já viu/escolheu o layout (modal do 1º acesso ao Editor não reaparece). */
  editorLayoutChosen: 'media.editorLayoutChosen',
  /** Posição (left/top em px) da prévia flutuante da Bíblia; ausente = canto padrão. */
  bibleChromePosition: 'bible.chromePosition',
  /** Posição (left/top em px) da prévia flutuante do Timer; ausente = canto padrão. */
  countdownChromePosition: 'countdown.chromePosition',
  sabbathSchoolChromePosition: 'sabbathSchool.chromePosition',
  /** Posição (left/top em px) da prévia flutuante do Cronômetro; ausente = canto padrão. */
  timerChromePosition: 'timer.chromePosition',
  /** Posição (left/top em px) da prévia flutuante do Relógio; ausente = canto padrão. */
  clockChromePosition: 'clock.chromePosition',
  /** Posição (left/top em px) da prévia flutuante do Sorteio; ausente = canto padrão. */
  randomChromePosition: 'random.chromePosition',
  /** Posição (left/top em px) do miniplayer flutuante de Fundos Musicais. */
  fundosMusicaisChromePosition: 'fundosMusicais.chromePosition',
  /** Volume dos Fundos Musicais (0–1) e mudo; vale para todas as faixas. */
  fundosMusicaisVolume: 'fundosMusicais.volume',
  fundosMusicaisMuted: 'fundosMusicais.muted',
  /** Equalizar volume dos Fundos (todos na mesma altura, EBU R128). Padrão: ligado. */
  fundosMusicaisEqualize: 'fundosMusicais.equalize',
  /** Reprodução contínua (liga/desliga) e ordem (sequencial/aleatório) por painel. */
  fundosMusicaisPlayMode: 'fundosMusicais.playMode',
  /** Prefixo das personalizações do Palco por escopo (stage.settings.global|hymns|bible|...). */
  stageSettingsPrefix: 'stage.settings.',
  /** Atalhos de módulos/recursos (Ctrl+letra/número), mapa id → { key }. */
  moduleShortcuts: 'module.shortcuts.v1',
  /** Ocultar bolinhas de atalho nos botões/menus (consulta só no mapa). */
  moduleShortcutsHideBadges: 'module.shortcuts.hideBadges.v1',
  /** Atalhos Ctrl+letra/número ligados (padrão: sim). */
  moduleShortcutsEnabled: 'module.shortcuts.enabled.v1',
} as const

/** Registros do workspace em disco (`.sysdata/*.bin`). */
export const WORKSPACE_RECORD_KEYS = {
  bootstrapComplete: 'bootstrap_complete',
  downloadQueue: 'download_queue',
  coversSynced: 'covers_synced',
  downloadedAlbums: 'downloaded_albums',
  config: 'config',
  catalogRefreshCheckedAt: 'catalog_refresh_checked_at',
  catalogMusicsRefreshCheckedAt: 'catalog_musics_refresh_checked_at',
} as const

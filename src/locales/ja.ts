export default {
  closeProjection: {
    title: "投影を閉じますか？",
    message: "投影が有効です（聖書/賛美歌/動画/サイト）。今閉じますか？Enterで閉じます。",
    confirm: "閉じる",
  },
  auth: {
    wrongPassword: 'パスワードが正しくありません',
    reauthFailed: '本人確認できませんでした',
    accountDeleted: 'アカウントを削除しました',
    passwordRequired: '確認のためパスワードを入力してください',
    sessionExpired: 'セッションが期限切れです — 削除するには再度サインインしてください',
    deleteFailed: 'アカウントを削除できませんでした',
  },
  "palcoOutputs": {
    "title": "テレビ（Palco）",
    "empty": "Palco に接続されたテレビがありません。Palco を開く",
    "onHold": "{slot}・一時停止中"
  },
  "obsOutputs": {
    "detecting": "OBS 接続を検出して更新しています…",
    "active": "リモート接続",
    "activateHint": "ここで使用するには、設定 → 配信で接続を開始してください。",
    "title": "OBS 接続",
    "activeConnections": "接続中：{count} 件"
  },
  "floating": {
    "closeTitle": "{title} を閉じますか？",
    "closeMessage": "この機能を停止してプロジェクションを閉じますか？"
  },
  "updates": {
    checkFailed: "アップデートの確認に失敗しました",
    downloadFailedRetry: "アップデートをダウンロードできませんでした。後でもう一度お試しください。",
    downloadFailedConnection: "アップデートをダウンロードできませんでした。インターネット接続を確認してください。",
    verifyFailed: "アップデートを検証できませんでした。後でもう一度お試しください。",
    updateFailed: "アップデートに失敗しました。後でもう一度お試しください。",
    "downloadMacInstaller": "macOS 用インストーラーをダウンロード",
    "manualMacInstructions": "macOS では、この更新は手動でインストールします。 Download the installer below, quit LouvorJA, DMG を開き、アプリを「アプリケーション」フォルダにドラッグして以前のバージョンを置き換えてください。データと設定は保持されます。",
    "version": "バージョン {version}",
    "noReleaseNotes": "リリースノートはありません。",
    "download": "アップデートをダウンロード",
    "installRestart": "インストールして再起動",
    "later": "後で",
    "available": "バージョン {version} が利用可能",
    "update": "アップデート",
    "dismiss": "閉じる"
  },
  "windowControls": {
    "close": "閉じる",
    "minimize": "最小化",
    "maximize": "最大化"
  },
  "a11y": {
    "mainNav": "メインナビゲーション"
  },
  "videoCompat": {
    "loading": "Loading media…",
    "converting": "Converting and making the media compatible with the Piano player. Please wait, this only happens the first time.",
    "failed": "Could not convert “{name}”; the player will use the original file.",
  },
  "apiOffline": {
    "message": "サービスに接続できません — インターネット接続を確認してください",
    "retrying": "再接続を試みています..."
  },
  "projection": {
    liturgy: "投影",
    "minimizeProjection": "プロジェクションを最小化",
    "restoreProjection": "プロジェクションを元に戻す",
    "confirmClose": "プロジェクションの実行中です。このウィンドウを閉じると音楽が停止します。本当に閉じますか？"
  },
  "app": {
    "name": "Louvor JA",
    "nameLouvor": "Louvor",
    "nameJa": "JA"
  },
  "common": {
    "close": "閉じる",
    "ok": "Got it",
    "comingSoon": "近日公開",
    "openFolder": "フォルダーを開く",
    "addToPlaylist": "プレイリストに追加",
    "suggestFix": "歌詞・タイミングの修正を提案",
    "cancel": "キャンセル",
    "copied": "コピーしました！"
  },
  "shortcuts": {
    "mapTitle": "Shortcut map",
    "mapHint":
      "Ctrl + letter or number shortcuts. Click the badge to change; the app warns if the key is already in use.",
    "enabledLabel": "ショートカットを有効にする",
    "enabledHint": "Ctrl + 文字または数字で、どの画面からでも機能を開けます。",
    "disabledHint": "ショートカットはオフです。キーでは何も開かず、ボタンのバッジも消えます。",
    "hideBadgesMessage":
      "Hide shortcut badges on buttons and menus, and keep them only here for reference",
    "captureHint": "Press Ctrl + a letter or number to set the shortcut. Esc cancels.",
    "captureLegendTitle": "Set shortcut",
    "captureLegendBody": "Press Ctrl + a letter (A–Z) or number (0–9). Esc cancels.",
    "badgeTitle": "{action}: {combo}. Click to change.",
    "conflictTitle": "Shortcut already in use",
    "conflictMessage":
      "{combo} is already assigned to “{owner}”. Choose another letter or number.",
    "invalidTitle": "Invalid key",
    "invalidMessage": "Use a letter (A–Z) or a number (0–9) with Ctrl.",
    "groups": {
      "nav": "Footer",
      "albums": "Media Hub",
      "timers": "Timers",
      "utilities": "Utilities",
      "connections": "Remote connections",

      "community": "コミュニティ",
      "liturgy": "式次第",
    },
    "labels": {
      "nav": {
        "home": "Home",
        "albums": "Media Hub",
        "albumsLetter": "Media Hub (M)",
        "community": "Community",
        "liturgy": "Liturgy",
        "bible": "Bible",
        "bibleLetter": "Bible (search)",
        "utilities": "Utilities",
        "settings": "Settings"
      },
      "albums": {
        "youtube": "YouTube",
        "fundosMusicais": "Music beds",
        "playlists": "Playlists"
      },
      "utilities": {
        "clock": "Clock",
        "timer": "Stopwatch",
        "countdown": "Timer",
        "random": "Draw",
        "sabbathSchool": "Sabbath School",
        "announcements": "Announcements"
      },
      "settings": {
        "transmission": "Broadcast",
        "remote": "Remote Control",
        "palco": "Stage",
      },

      "community": {
        "newStanza": "新しいスタンザ",
        "showLyric": "歌詞を表示",

      },
      "liturgy": {
        "togglePanel": "概要とメモを表示／非表示",
        "newCategory": "新しい区分／区切り"
      },
    }
  },

  "independentProjection": {
    "title": "独立プロジェクション",
    "enableHint": "使用するには「画面」でオンにしてください",
    "unavailable": "拡張モニターが接続されている場合にのみ利用できます",
    "hint": "モニターを 1 台選択してください。この機能はそのモニターのプロジェクションの上に表示され、他のモニターはそのまま維持されます。",
    "monitor": "モニター {index}",
    "activeOn": "モニター {index} で独立プロジェクション中",
    "stop": "独立プロジェクションを停止",
    "sharedOn": "モニター {index} で共有プロジェクション中",
    "modeLabel": "プロジェクションモード",
    "status": {
      "stop": "停止",
      "overlay": "オーバーレイ中：",
      "share": "共有中：",
      "monitor": "モニター {index}"
    },
    "mode": {
      "overlay": "オーバーレイ",
      "share": "共有"
    },
    "hintShare": "モニターを 1 台選択してください。画面は既にプロジェクションされている内容と半分ずつに分割されます。片方が終了すると、もう片方が画面全体を使用します。",
      "hintShareLayouts": "Escolha o formato no palco e um monitor. Dividir a tela continua disponível; faixas e cantos ficam por cima sem encolher o que já está projetado.",
    "shareLayout": {
      "label": "Formato no palco",
      "hint": "Veja no palco onde o conteúdo aparece na tela compartilhada.",
      "split": "Dividir tela",
      "footer": "Rodapé",
      "header": "Topo",
      "bottom-center": "Centro inferior",
      "top-center": "Centro superior",
      "corner-tl": "Canto superior esquerdo",
      "corner-tr": "Canto superior direito",
      "corner-bl": "Canto inferior esquerdo",
      "corner-br": "Canto inferior direito"
    },
},
  "monitors": {
    "wiredTitle": "有線接続",
    "selectScreens": "画面を選択",
    "identify": "画面を検出",
    "hint": "リソースをプロジェクションするモニターを選択してください。",
    "loading": "モニターを検出しています…",
    "empty": "拡張モニターが見つかりません。",
    "primary": "メイン",
    "returnScreen": "画面を戻す",
    "selectedCount": "{count} 台選択中",
    "projectNeedsScreens": "プロジェクションするには拡張画面を 1 台以上選択してください",
    "projectWallpaper": "壁紙を投影",
    "clearWallpaper": "壁紙を解除"
  },
  "popupCount": {
    "label": "画面",
    "tooltip": "プロジェクション画面を選択"
  },
  "popupControls": {
    "closeAll": "すべての画面を閉じる"
  },
  "uiZoom": {
    "label": "ページの拡大率",
    "zoomIn": "拡大",
    "zoomOut": "縮小"
  },
  "nav": {
    "home": "ホーム",
    "albums": "メディアセンター",
    "community": "コミュニティ",
    "liturgy": "礼拝",
    "bible": "聖書",
    "utilities": "ユーティリティ",
    "settings": "設定",
    "history": {
      "label": "ナビゲーション履歴",
      "back": "戻る",
      "forward": "進む",
      "goTo": "{label} へ移動"
    },
    "historyDetail": {
      "player": "プレイヤー",
      "editor": "エディター"
    }
  },
  "connectedDevices": {
    "title": "接続されたデバイス",
    "remote": "リモコン",
    "speaker": "伝道者のクリッカー",
    "monitors": "モニター共有",
    "none": "接続なし",
    "monitorsInUse": "{device}（{host}）・モニター {n} 台",
    "palco": "テレビ（Palco）",
    "palcoTv": "{name}・{ip}",
    "transmission": "配信 (OBS/ブラウザ)",
    "transmissionGroup": "{connection}・{page}・{tabs}",
    "tabs": "タブ 1 個 | タブ {n} 個",
    "inObs": "OBS に {n} 件",
    "inBrowser": "ブラウザーで {n} 件",
    "and": " と ",
    "pages": {
      "espelho": "ミラー",
      "retorno": "Palco リターン",
      "legenda": "字幕",
      "other": "その他のページ"
    }
  },
  "minimize": {
    "playlistCount": "プレイリスト {n} 件",
    "pageNumber": "ページ {n}",
    "bar": "最小化されたページ",
    "close": "{title} を閉じる",
    "page": "ページを最小化",
    "search": "検索：{q}"
  },
  "sync": {
    "downloadQueue": {
      "title": "ダウンロード",
      "clearFinished": "完了を消去",
      "retry": "再試行",
      "cancel": "キャンセル"
    }
  },
  "sljaMigration": {
    "title": "インポートした {count} 曲の賛美歌をアカウントにアップロードしますか？",
    "message": "ログアウト中に .slja ファイルをインポートしました。アカウントにアップロードすると（重複することなく 1 つのコピーとして）、どのデバイスでも利用できるようになります。",
    "confirm": "アカウントにアップロード",
    "cancel": "このデバイスにのみ保持"
  },
  "download": {
    "indicatorTitle": "バックグラウンドダウンロード：{done}/{total}（{percent}%）",
    "indicatorCounts": "{done} / {total} 完了",
    "indicatorIdle": "ダウンロードを準備しています…"
  },
  "settings": {
    "appearance": {
      "changeTheme": "テーマを変更"
    },
    "general": {
      "checkUpdate": "更新を確認",
      "checking": "確認中…",
      "eulaHint": "同意済みの利用規約（EULA）を確認する",
      "eulaTitle": "利用規約（EULA）",
      "updateAvailable": "更新が利用可能",
      "updateDesktopOnly": "デスクトップのみ",
      "updateError": "更新エラー",
      "updateHint": "再起動すると適用されます",
      "updateNotAvailable": "更新はありません",
      "updateTitle": "アプリの更新"
    },

    "stage": {
      "title": "ステージのカスタマイズ",
      "scopeGlobal": "既定（グローバル）",
      "scope": {
        "hymns": "賛美歌",
        "bible": "聖書",
        "liturgy": "礼拝順序",
        "timer": "タイマー",
        "random": "ランダム選択",
        "clock": "時計",
        "countdown": "カウントダウン"
      },
      "inheritingHint": "このモジュールはグローバル既定を継承しています。ここで変更すると独自のカスタマイズが作られます。",
      "backgroundColor": "背景色",
      "backgroundImage": "背景画像",
      "officialBackground": "公式背景",
      "officialGalleryHint": "タップで適用、もう一度タップで解除。",
      "selectImage": "クリックして画像を選択",
      "removeImage": "画像を削除",
      "changeImage": "画像を変更",
      "textColor": "文字色",
      "fontSize": "フォントサイズ",
      "fontWeight": "太さ",
      "weightNormal": "標準",
      "weightMedium": "中細",
      "weightLightPlus": "ライト+",
      "weightStrong": "太字",
      "bibleAppearance": "聖書 — 独自の外観",
      "bibleTextColor": "文字色（聖書）",
      "bibleFontSize": "フォントサイズ（聖書）",
      "bibleFontWeight": "太さ（聖書）",
      "showBibleVersion": "フッターに聖書の訳名を表示",
      "footerRefColor": "参照の色（フッター）",
      "shadowAndBox": "影とボックス",
      "textShadow": "文字の影",
      "shadowIntensity": "影の強さ",
      "shadowBlur": "影のぼかし",
      "textBox": "歌詞の背後のボックス",
      "boxOpacity": "ボックスの不透明度",
      "boxBorder": "ボックスの縁",
      "alignment": "文字の配置",
      "horizontal": "Horizontal",
      "vertical": "Vertical",
      "alignLeft": "左",
      "alignCenter": "中央",
      "alignRight": "右",
      "alignTop": "上",
      "alignMiddle": "中央（縦）",
      "alignBottom": "下",
      "reset": "リセット",
      "resetConfirm": "このモジュールを既定に戻しますか？"
    },
    "placeholder": {
      "general": "一般的なアプリ設定は近日公開。",
      "media": "オーディオ・動画・プレーヤーの設定は近日公開。",
      "projection": "投影と画面の設定は近日公開。"
    }
  },
  "tickets": {
    "report": {
      "title": "問題を報告",
      "hint": "問題を説明してください。技術的な診断情報が自動的に添付され、チームが調査できます。",
      "placeholder": "何が起きましたか？どの画面で？",
      "send": "レポートを送信",
      "sending": "送信中…",
      "collecting": "診断情報を収集中…",
      "ok": "受信しました！プロトコル: {protocol}",
      "errorShort": "問題を説明してください（3文字以上）。",
      "errorSend": "送信に失敗しました：",
      "noDiagnostics": "デスクトップアプリ以外では技術診断を利用できません。",
      "requesterName": "PIANO アプリユーザー（デスクトップ）"
    }
  },
}

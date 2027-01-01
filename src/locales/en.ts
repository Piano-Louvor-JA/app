export default {
  closeProjection: {
    title: "Close projection?",
    message: "A projection is active (bible/hymns/video/site). Close now? Enter closes.",
    confirm: "Close",
  },
  auth: {
    wrongPassword: 'Incorrect password',
    reauthFailed: 'Could not confirm your identity',
    accountDeleted: 'Account deleted',
    passwordRequired: 'Type your password to confirm',
    sessionExpired: 'Session expired — sign in again to delete the account',
    deleteFailed: 'Could not delete the account',
  },
  "palcoOutputs": {
    "title": "Stage TVs",
    "empty": "No TV with Stage connected. Open Stage",
    "onHold": "{slot} · on hold"
  },
  "obsOutputs": {
    "detecting": "Detecting and refreshing OBS connections…",
    "active": "Remote connections",
    "activateHint": "Start a connection in Settings → Broadcast to use it here.",
    "title": "OBS connections",
    "activeConnections": "Active connections: {count}"
  },
  "floating": {
    "closeTitle": "Close {title}?",
    "closeMessage": "Stop this feature and close its projection?"
  },
  "updates": {
    checkFailed: "Failed to check for updates",
    downloadFailedRetry: "Could not download the update. Try again later.",
    downloadFailedConnection: "Could not download the update. Check your internet connection.",
    verifyFailed: "The update could not be verified. Try again later.",
    updateFailed: "Update failed. Try again later.",
    "downloadMacInstaller": "Download macOS installer",
    "manualMacInstructions": "On macOS, install this update manually. Download the installer below, quit LouvorJA, open the DMG and drag the app to Applications, replacing the previous version. Your data and preferences will be kept.",
    "version": "Version {version}",
    "noReleaseNotes": "No release notes.",
    "download": "Download update",
    "installRestart": "Install and restart",
    "later": "Later",
    "available": "Version {version} available",
    "update": "Update",
    "dismiss": "Dismiss"
  },
  "windowControls": {
    "close": "Close",
    "minimize": "Minimize",
    "maximize": "Maximize"
  },
  "a11y": {
    "mainNav": "Main navigation"
  },
  "videoCompat": {
    "loading": "Loading media…",
    "converting": "Converting and making the media compatible with the Piano player. Please wait, this only happens the first time.",
    "failed": "Could not convert “{name}”; the player will use the original file.",
  },
  "apiOffline": {
    "message": "No connection to the service — check your internet",
    "retrying": "Trying to reconnect..."
  },
  "projection": {
    liturgy: "Projection",
    "minimizeProjection": "Minimize projection",
    "restoreProjection": "Restore projection",
    "confirmClose": "Projection is in progress. Closing this window stops the music. Really leave?"
  },
  "app": {
    "name": "Louvor JA",
    "nameLouvor": "Louvor",
    "nameJa": "JA"
  },
  "common": {
    "close": "Close",
    "ok": "Got it",
    "comingSoon": "Coming soon",
    "openFolder": "Open folder",
    "addToPlaylist": "Add to playlist",
    "suggestFix": "Suggest lyric/timing fix",
    "cancel": "Cancel",
    "copied": "Copied!"
  },
  "shortcuts": {
    "mapTitle": "Shortcut map",
    "mapHint":
      "Ctrl + letter or number shortcuts. Click the badge to change; the app warns if the key is already in use.",
    "enabledLabel": "Enable shortcuts",
    "enabledHint": "Ctrl + letter or number opens features from any screen.",
    "disabledHint": "Shortcuts off: keys do nothing and the badges disappear from buttons.",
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

      "community": "Community",
      "liturgy": "Liturgy",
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
        "newStanza": "New stanza",
        "showLyric": "Show lyrics",

      },
      "liturgy": {
        "togglePanel": "Show/hide summary and notes",
        "newCategory": "New Category/Divider"
      },
    }
  },
  "independentProjection": {
    "title": "Independent projection",
    "enableHint": "Turn on in Screens to use",
    "unavailable": "Only available with extended monitors connected",
    "hint": "Pick one monitor. This feature appears on top of whatever is projected there; the other monitors stay the same.",
    "monitor": "Monitor {index}",
    "activeOn": "Independent projection on monitor {index}",
    "stop": "Stop independent projection",
    "sharedOn": "Shared projection on monitor {index}",
    "modeLabel": "Projection mode",
    "status": {
      "stop": "Stop",
      "overlay": "Overlaying on:",
      "share": "Sharing on:",
      "monitor": "Monitor {index}"
    },
    "mode": {
      "overlay": "Overlay",
      "share": "Share"
    },
    "hintShare": "Pick one monitor. Its screen is split in half with whatever is already projected; if one side leaves, the other takes the whole screen again.",
    "hintShareLayouts": "Pick a stage layout and a monitor. Split screen remains available; bands and corners sit on top without shrinking what is already projected.",
    "shareLayout": {
      "label": "Stage layout",
      "hint": "Preview where the content appears on the shared screen.",
      "split": "Split screen",
      "footer": "Footer",
      "header": "Header",
      "bottom-center": "Bottom center",
      "top-center": "Top center",
      "corner-tl": "Top-left corner",
      "corner-tr": "Top-right corner",
      "corner-bl": "Bottom-left corner",
      "corner-br": "Bottom-right corner"
    }
  },
  "monitors": {
    "wiredTitle": "Wired connections",
    "selectScreens": "Select screens",
    "identify": "Detect screens",
    "hint": "Check the monitors where the resource should be projected.",
    "loading": "Detecting monitors…",
    "empty": "No extended monitors found.",
    "primary": "Primary",
    "returnScreen": "Return screen",
    "selectedCount": "{count} selected",
    "projectNeedsScreens": "Select at least one extended screen to project",
    "projectWallpaper": "Project wallpaper",
    "clearWallpaper": "Remove wallpaper"
  },
  "popupCount": {
    "label": "Screens",
    "tooltip": "Select projection screens"
  },
  "popupControls": {
    "closeAll": "Close all screens"
  },
  "uiZoom": {
    "label": "Page zoom",
    "zoomIn": "Zoom in",
    "zoomOut": "Zoom out"
  },
  "nav": {
    "home": "Home",
    "albums": "Media Center",
    "community": "Community",
    "liturgy": "Liturgy",
    "bible": "Bible",
    "utilities": "Utilities",
    "settings": "Settings",
    "history": {
      "label": "Navigation history",
      "back": "Back",
      "forward": "Forward",
      "goTo": "Go to {label}"
    },
    "historyDetail": {
      "player": "Player",
      "editor": "Editor"
    }
  },
  "connectedDevices": {
    "title": "Connected devices",
    "remote": "Remote control",
    "speaker": "Preacher's clicker",
    "monitors": "Monitor sharing",
    "none": "None connected",
    "monitorsInUse": "{device} ({host}) · {n} monitor(s)",
    "palco": "Stage (TVs)",
    "palcoTv": "{name} · {ip}",
    "transmission": "Broadcasts (OBS/browsers)",
    "transmissionGroup": "{connection} · {page} · {tabs}",
    "tabs": "1 tab | {n} tabs",
    "inObs": "{n} in OBS",
    "inBrowser": "{n} in the browser",
    "and": " and ",
    "pages": {
      "espelho": "Mirror",
      "retorno": "Stage return",
      "legenda": "Caption",
      "other": "Other page"
    }
  },
  "minimize": {
    "playlistCount": "{n} playlist(s)",
    "pageNumber": "Page {n}",
    "bar": "Minimized pages",
    "close": "Close {title}",
    "page": "Minimize page",
    "search": "Search: {q}"
  },
  "sync": {
    "downloadQueue": {
      "title": "Downloads",
      "clearFinished": "Clear finished",
      "retry": "Retry",
      "cancel": "Cancel"
    }
  },
  "sljaMigration": {
    "title": "Upload {count} imported hymn(s) to your account?",
    "message": "You imported .slja files while logged out. They can go to your account (a single copy, never duplicated) and be available on any device.",
    "confirm": "Upload to account",
    "cancel": "Keep on this device only"
  },
  "download": {
    "indicatorTitle": "Background downloads: {done}/{total} ({percent}%)",
    "indicatorCounts": "{done} of {total} completed",
    "indicatorIdle": "Preparing download…"
  },
  "settings": {
    "appearance": {
      "changeTheme": "Change theme"
    },
    "general": {
      "checkUpdate": "Check for updates",
      "checking": "Checking…",
      "eulaHint": "View the accepted End User License Agreement (EULA)",
      "eulaTitle": "Terms of Use (EULA)",
      "updateAvailable": "Update available",
      "updateDesktopOnly": "Desktop only",
      "updateError": "Update error",
      "updateHint": "Restart to apply",
      "updateNotAvailable": "No updates",
      "updateTitle": "App update"
    },

    "stage": {
      "title": "Customize Stage",
      "scopeGlobal": "Default (global)",
      "scope": {
        "hymns": "Hymns",
        "bible": "Bible",
        "liturgy": "Liturgy",
        "timer": "Timer",
        "random": "Random draw",
        "clock": "Clock",
        "countdown": "Countdown"
      },
      "inheritingHint": "This module is inheriting the global default. Any change here creates its own customization.",
      "backgroundColor": "Background color",
      "backgroundImage": "Background image",
      "officialBackground": "Official background",
      "officialGalleryHint": "Tap to apply; tap again to remove.",
      "selectImage": "Click to select an image",
      "removeImage": "Remove image",
      "changeImage": "Change image",
      "textColor": "Text color",
      "fontSize": "Font size",
      "fontWeight": "Font weight",
      "weightNormal": "Normal",
      "weightMedium": "Medium",
      "weightLightPlus": "Leve+",
      "weightStrong": "Forte",
      "bibleAppearance": "Bible — own appearance",
      "bibleTextColor": "Text color (Bible)",
      "bibleFontSize": "Font size (Bible)",
      "bibleFontWeight": "Font weight (Bible)",
      "showBibleVersion": "Show Bible version in the footer",
      "footerRefColor": "Reference color (footer)",
      "shadowAndBox": "Shadow and box",
      "textShadow": "Text shadow",
      "shadowIntensity": "Shadow intensity",
      "shadowBlur": "Shadow blur",
      "textBox": "Box behind lyrics",
      "boxOpacity": "Box opacity",
      "boxBorder": "Box border",
      "alignment": "Text alignment",
      "horizontal": "Horizontal",
      "vertical": "Vertical",
      "alignLeft": "Left",
      "alignCenter": "Center",
      "alignRight": "Right",
      "alignTop": "Top",
      "alignMiddle": "Middle",
      "alignBottom": "Bottom",
      "reset": "Reset",
      "resetConfirm": "Reset this module to default?"
    },
    "placeholder": {
      "general": "General app preferences coming soon.",
      "media": "Audio, video and player settings coming soon.",
      "projection": "Projection and screens settings coming soon."
    }
  },
  "tickets": {
    "report": {
      "title": "Report a problem",
      "hint": "Describe the issue — technical diagnostics are attached automatically so the team can investigate.",
      "placeholder": "What happened? On which screen?",
      "send": "Send report",
      "sending": "Sending…",
      "collecting": "Collecting diagnostics…",
      "ok": "Received! Protocol: {protocol}",
      "errorShort": "Please describe the problem (at least 3 characters).",
      "errorSend": "Failed to send:",
      "noDiagnostics": "Technical diagnostics unavailable outside the desktop app.",
      "requesterName": "PIANO app user (desktop)"
    }
  },
}

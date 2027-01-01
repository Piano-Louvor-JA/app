export default {
  closeProjection: {
    title: "إغلاق العرض؟",
    message: "هناك عرض نشط (الكتاب المقدس/الترانيم/فيديو/موقع). هل تُغلق الآن؟ Enter للإغلاق.",
    confirm: "إغلاق",
  },
  auth: {
    wrongPassword: "كلمة المرور غير صحيحة",
    reauthFailed: "تعذّر التحقق من هويتك",
    accountDeleted: "تم حذف الحساب",
    passwordRequired: "اكتب كلمة المرور للتأكيد",
    sessionExpired: "انتهت صلاحية الجلسة — سجّل الدخول مرة أخرى لحذف الحساب",
    deleteFailed: "تعذّر حذف الحساب",
  },
  "palcoOutputs": {
    "title": "تلفزيونات المنصة",
    "empty": "لا يوجد تلفزيون متصل بالمنصة. افتح المنصة",
    "onHold": "{slot} · قيد الانتظار"
  },
  "obsOutputs": {
    "detecting": "جارٍ اكتشاف اتصالات OBS وتحديثها…",
    "active": "اتصالات بعيدة",
    "activateHint": "ابدأ اتصالاً في الإعدادات ← البث لاستخدامه هنا.",
    "title": "اتصالات OBS",
    "activeConnections": "الاتصالات النشطة: {count}"
  },
  "floating": {
    "closeTitle": "إغلاق {title}؟",
    "closeMessage": "إيقاف هذه الميزة وإغلاق عرضها؟"
  },
  "updates": {
    checkFailed: "فشل التحقق من التحديثات",
    downloadFailedRetry: "تعذّر تنزيل التحديث. حاول مرة أخرى لاحقاً.",
    downloadFailedConnection: "تعذّر تنزيل التحديث. تحقق من اتصالك بالإنترنت.",
    verifyFailed: "تعذّر التحقق من التحديث. حاول مرة أخرى لاحقاً.",
    updateFailed: "فشل التحديث. حاول مرة أخرى لاحقاً.",
    "downloadMacInstaller": "تنزيل مثبّت macOS",
    "manualMacInstructions": "على macOS، ثبّت هذا التحديث يدويًا. نزّل المثبّت أدناه، وأغلق LouvorJA، وافتح ملف DMG واسحب التطبيق إلى مجلد التطبيقات لاستبدال الإصدار السابق. سيتم الاحتفاظ ببياناتك وتفضيلاتك.",
    "version": "الإصدار {version}",
    "noReleaseNotes": "لا توجد ملاحظات إصدار.",
    "download": "تنزيل التحديث",
    "installRestart": "تثبيت وإعادة التشغيل",
    "later": "لاحقاً",
    "available": "الإصدار {version} متوفر",
    "update": "تحديث",
    "dismiss": "تجاهل"
  },
  "windowControls": {
    "close": "إغلاق",
    "minimize": "تصغير",
    "maximize": "تكبير"
  },
  "a11y": {
    "mainNav": "التنقل الرئيسي"
  },
  "videoCompat": {
    "loading": "Loading media…",
    "converting": "Converting and making the media compatible with the Piano player. Please wait, this only happens the first time.",
    "failed": "Could not convert “{name}”; the player will use the original file.",
  },
  "apiOffline": {
    "message": "لا يوجد اتصال بالخدمة — تحقق من اتصالك بالإنترنت",
    "retrying": "جارٍ محاولة إعادة الاتصال..."
  },
  "projection": {
    liturgy: "عرض",
    "minimizeProjection": "تصغير العرض",
    "restoreProjection": "استعادة العرض",
    "confirmClose": "العرض جارٍ. إغلاق هذه النافذة يوقف الموسيقى. هل تريد الخروج حقاً؟"
  },
  "app": {
    "name": "Louvor JA",
    "nameLouvor": "Louvor",
    "nameJa": "JA"
  },
  "common": {
    "close": "إغلاق",
    "ok": "Got it",
    "comingSoon": "قريباً",
    "openFolder": "فتح المجلد",
    "addToPlaylist": "إضافة إلى قائمة التشغيل",
    "suggestFix": "اقتراح تصحيح الكلمات/التوقيت",
    "cancel": "إلغاء",
    "copied": "تم النسخ!"
  },
  "shortcuts": {
    "mapTitle": "Shortcut map",
    "mapHint":
      "Ctrl + letter or number shortcuts. Click the badge to change; the app warns if the key is already in use.",
    "enabledLabel": "تفعيل الاختصارات",
    "enabledHint": "Ctrl + حرف أو رقم يفتح الميزات من أي شاشة.",
    "disabledHint": "الاختصارات معطلة: لا تفتح المفاتيح شيئًا وتختفي الشارات من الأزرار.",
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

      "community": "المجتمع",
      "liturgy": "الليتورجيا",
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
        "newStanza": "مقطع جديد",
        "showLyric": "إظهار الكلمات",

      },
      "liturgy": {
        "togglePanel": "إظهار/إخفاء الملخص والملاحظات",
        "newCategory": "فئة/فاصل جديد"
      },
    }
  },

  "independentProjection": {
    "title": "عرض مستقل",
    "enableHint": "قم بتفعيله في الشاشات للاستخدام",
    "unavailable": "متاح فقط عند توصيل شاشات موسّعة",
    "hint": "اختر شاشة واحدة. تظهر هذه الميزة فوق ما يُعرض عليها؛ وتبقى الشاشات الأخرى كما هي.",
    "monitor": "شاشة {index}",
    "activeOn": "عرض مستقل على الشاشة {index}",
    "stop": "إيقاف العرض المستقل",
    "sharedOn": "عرض مشترك على الشاشة {index}",
    "modeLabel": "وضع العرض",
    "status": {
      "stop": "إيقاف",
      "overlay": "طبقة فوق:",
      "share": "مشاركة على:",
      "monitor": "شاشة {index}"
    },
    "mode": {
      "overlay": "طبقة فوق",
      "share": "مشاركة"
    },
    "hintShare": "اختر شاشة واحدة. تُقسم شاشتها إلى نصفين مع ما يُعرض عليها بالفعل؛ وإذا غادر أحد الجانبين، استعاد الجانب الآخر الشاشة كاملة.",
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
    "wiredTitle": "اتصالات سلكية",
    "selectScreens": "تحديد الشاشات",
    "identify": "كشف الشاشات",
    "hint": "حدّد الشاشات التي سيُعرض عليها المحتوى.",
    "loading": "جارٍ كشف الشاشات…",
    "empty": "لم يتم العثور على شاشات موسّعة.",
    "primary": "الرئيسية",
    "returnScreen": "شاشة العودة",
    "selectedCount": "تم تحديد {count}",
    "projectNeedsScreens": "حدّد شاشة موسّعة واحدة على الأقل للعرض",
    "projectWallpaper": "عرض الخلفية",
    "clearWallpaper": "إزالة الخلفية"
  },
  "popupCount": {
    "label": "الشاشات",
    "tooltip": "تحديد شاشات العرض"
  },
  "popupControls": {
    "closeAll": "إغلاق جميع الشاشات"
  },
  "uiZoom": {
    "label": "تكبير الصفحة",
    "zoomIn": "تكبير",
    "zoomOut": "تصغير"
  },
  "nav": {
    "home": "الرئيسية",
    "albums": "مركز الوسائط",
    "community": "المجتمع",
    "liturgy": "الليتورجيا",
    "bible": "الكتاب المقدس",
    "utilities": "الأدوات",
    "settings": "الإعدادات",
    "history": {
      "label": "سجل التنقل",
      "back": "رجوع",
      "forward": "تقدّم",
      "goTo": "الانتقال إلى {label}"
    },
    "historyDetail": {
      "player": "المشغّل",
      "editor": "المحرّر"
    }
  },
  "connectedDevices": {
    "title": "الأجهزة المتصلة",
    "remote": "التحكم عن بعد",
    "speaker": "جهاز الوعظ",
    "monitors": "مشاركة الشاشات",
    "none": "لا يوجد اتصال",
    "monitorsInUse": "{device} ({host}) · {n} شاشة",
    "palco": "المنصة (تلفزيونات)",
    "palcoTv": "{name} · {ip}",
    "transmission": "البث (OBS/المتصفحات)",
    "transmissionGroup": "{connection} · {page} · {tabs}",
    "tabs": "علامة تبويب واحدة | {n} علامات تبويب",
    "inObs": "{n} في OBS",
    "inBrowser": "{n} في المتصفح",
    "and": " و ",
    "pages": {
      "espelho": "مرآة",
      "retorno": "شاشة عودة المنصة",
      "legenda": "ترجمة",
      "other": "صفحة أخرى"
    }
  },
  "minimize": {
    "playlistCount": "{n} قائمة/قوائم تشغيل",
    "pageNumber": "صفحة {n}",
    "bar": "الصفحات المصغّرة",
    "close": "إغلاق {title}",
    "page": "تصغير الصفحة",
    "search": "بحث: {q}"
  },
  "sync": {
    "downloadQueue": {
      "title": "التنزيلات",
      "clearFinished": "مسح المكتملة",
      "retry": "إعادة المحاولة",
      "cancel": "إلغاء"
    }
  },
  "sljaMigration": {
    "title": "رفع {count} نشيداً مستورداً إلى حسابك؟",
    "message": "لقد استوردت ملفات .slja أثناء تسجيل الخروج. يمكن رفعها إلى حسابك (نسخة واحدة فقط، دون تكرار أبداً) لتكون متاحة على أي جهاز.",
    "confirm": "رفع إلى الحساب",
    "cancel": "الإبقاء على هذا الجهاز فقط"
  },
  "download": {
    "indicatorTitle": "تنزيلات في الخلفية: {done}/{total} ({percent}%)",
    "indicatorCounts": "{done} من {total} مكتملة",
    "indicatorIdle": "جارٍ تحضير التنزيل…"
  },
  "settings": {
    "appearance": {
      "changeTheme": "تغيير السمة"
    },
    "general": {
      "checkUpdate": "التحقق من التحديثات",
      "checking": "جارٍ التحقق…",
      "eulaHint": "عرض اتفاقية ترخيص المستخدم النهائي المقبولة (EULA)",
      "eulaTitle": "شروط الاستخدام (EULA)",
      "updateAvailable": "يتوفر تحديث",
      "updateDesktopOnly": "سطح المكتب فقط",
      "updateError": "خطأ في التحديث",
      "updateHint": "أعد التشغيل للتطبيق",
      "updateNotAvailable": "لا تحديثات",
      "updateTitle": "تحديث التطبيق"
    },

    "stage": {
      "title": "تخصيص المسرح",
      "scopeGlobal": "الافتراضي (عام)",
      "scope": {
        "hymns": "ترانيم",
        "bible": "الكتاب المقدس",
        "liturgy": "الطقس",
        "timer": "المؤقّت",
        "random": "سحب عشوائي",
        "clock": "الساعة",
        "countdown": "العد التنازلي"
      },
      "inheritingHint": "هذه الوحدة ترث الافتراضي العام. أي تغيير هنا ينشئ تخصيصًا خاصًا بها.",
      "backgroundColor": "لون الخلفية",
      "backgroundImage": "صورة الخلفية",
      "officialBackground": "الخلفية الرسمية",
      "officialGalleryHint": "انقر للتطبيق؛ وانقر مجددًا للإزالة.",
      "selectImage": "انقر لاختيار صورة",
      "removeImage": "إزالة الصورة",
      "changeImage": "تغيير الصورة",
      "textColor": "لون النص",
      "fontSize": "حجم الخط",
      "fontWeight": "سماكة الخط",
      "weightNormal": "عادي",
      "weightMedium": "متوسط",
      "weightLightPlus": "خفيف+",
      "weightStrong": "غامق",
      "bibleAppearance": "الكتاب المقدس — مظهر خاص",
      "bibleTextColor": "لون النص (الكتاب المقدس)",
      "bibleFontSize": "حجم الخط (الكتاب المقدس)",
      "bibleFontWeight": "سماكة الخط (الكتاب المقدس)",
      "showBibleVersion": "إظهار ترجمة الكتاب المقدس في التذييل",
      "footerRefColor": "لون المرجع (التذييل)",
      "shadowAndBox": "الظل والصندوق",
      "textShadow": "ظل النص",
      "shadowIntensity": "شدة الظل",
      "shadowBlur": "انتشار الظل",
      "textBox": "صندوق خلف الكلمات",
      "boxOpacity": "عتامة الصندوق",
      "boxBorder": "حدود الصندوق",
      "alignment": "محاذاة النص",
      "horizontal": "أفقي",
      "vertical": "عمودي",
      "alignLeft": "يسار",
      "alignCenter": "وسط",
      "alignRight": "يمين",
      "alignTop": "أعلى",
      "alignMiddle": "منتصف",
      "alignBottom": "أسفل",
      "reset": "إعادة تعيين",
      "resetConfirm": "إعادة هذه الوحدة إلى الوضع الافتراضي؟"
    },
    "placeholder": {
      "general": "التفضيلات العامة للتطبيق قريبًا.",
      "media": "إعدادات الصوت والفيديو والمشغّل قريبًا.",
      "projection": "إعدادات العرض والشاشات قريبًا."
    }
  },
  "tickets": {
    "report": {
      "title": "الإبلاغ عن مشكلة",
      "hint": "صف المشكلة — يتم إرفاق التشخيص الفني تلقائيًا ليتحقق الفريق.",
      "placeholder": "ماذا حدث؟ في أي شاشة؟",
      "send": "إرسال التقرير",
      "sending": "جارٍ الإرسال…",
      "collecting": "جارٍ جمع التشخيص…",
      "ok": "تم الاستلام! البروتوكول: {protocol}",
      "errorShort": "صف المشكلة (3 أحرف على الأقل).",
      "errorSend": "فشل الإرسال:",
      "noDiagnostics": "التشخيص الفني غير متاح خارج تطبيق سطح المكتب.",
      "requesterName": "مستخدم تطبيق PIANO (سطح المكتب)"
    }
  },
}

"use strict";
/**
 * HackHub Ctrl+Tab Window Switcher (v1.0.2)
 *
 * HackHub 2.0.37 ships theme keymaps containing `"switch-window": ["Alt+Tab"]`,
 * but no handler is implemented; Windows captures Alt+Tab before Electron sees
 * it, so using Alt+Tab in-game kicks the player out of the game.
 *
 * Default hotkey is Ctrl+Tab, and it can be rebound in the mod's settings page
 * (a key-recorder custom settings panel: SettingsHTML = "settings.html"):
 *   * Hotkey opens the in-game switcher and cycles forward
 *     through open in-game windows in MRU (z-index) order, wrapping around.
 *   * Releasing the modifier key (Ctrl by default) focuses the selected window through the game's own
 *     Surfaces focus mechanism (pointerdown on `.program_animator` -> `eo.Focus`).
 *   * Esc cancels.
 *
 * Multi-language:
 *   The renderer follows the active HackHub UI language (read from the
 *   ContentSDK Localization API / live `languageChanged` event) and localises
 *   both the switcher overlay and the custom settings page in all 29 locales
 *   shipped by the game (en, zh-cn, zh-tw, ja,
 *   ko, ru, es, pt, pt-br, fr, de, it, pl, tr, uk, vi, id, th, ar, bg, cs, da,
 *   fi, hu, nb, nl, ro, sv, el). Changing the language in-game updates the
 *   overlay and the open settings page live.
 *
 * Theme adaptation:
 *   HackHub exposes the active OS theme on its OS root element as
 *   `data-os` = "doors" (Windows 11 style) | "pearos" (macOS style) |
 *   "rabbitos" (Linux style), plus `data-os-scheme` (dark/light) and CSS
 *   design tokens (`--os-accent`, `--os-text`, `--os-popover`, ...).
 *   The overlay renders a Windows 11 Alt+Tab-like grid for "doors", a macOS
 *   Cmd+Tab-like icon strip with a floating label for "pearos", and a
 *   GNOME/Linux-style icon-and-label switcher for "rabbitos".
 *
 * Because the listeners live in the game's own renderer, the shortcut is
 * automatically active ONLY while the game is focused and does nothing outside
 * the game — no global keyboard hook, helper process, or administrator rights.
 */
const sdk = require("@hotbunny/hackhub-content-sdk");
const {
  Bootstrap,
  RegisterModPackage,
  ModSettings: SettingsApi,
} = sdk;
const Localization = sdk.Localization || null;

const MOD_TAG = "[hackhub-ctrl-tab]";
const OVERLAY_ID = "hh-ctrl-tab-switcher";
const STYLE_ID = "hh-ctrl-tab-switcher-style";
const GLOBAL_FLAG = "__HH_CTRL_TAB_MOD__";
const VERSION = "1.0.2";
const DEFAULT_HOTKEY = "Ctrl+Tab";
const SETTINGS_MSG_SOURCE = "hh-ctrl-tab-settings";
const SETTING_KEYS = ["enabled", "showOverlay", "includeMinimized", "hotkey"];

const KNOWN_THEMES = ["doors", "pearos", "rabbitos"];
const THEME_NAMES = { doors: "Doors (Windows 11)", pearos: "PearOS (macOS)", rabbitos: "RabbitOS (Linux)" };

const LOCALE_LIST = [
  "en", "zh-cn", "zh-tw", "ja", "ko", "ru", "es", "pt-br", "pt", "fr", "de", "it", "pl", "tr",
  "uk", "vi", "id", "th", "ar", "bg", "cs", "da", "fi", "hu", "nb", "nl", "ro", "sv", "el",
];
const RTL_LOCALES = ["ar"];

/* Overlay strings. The settings page carries the full dictionary in i18n.js;
 * only the strings rendered by the overlay renderer live here. */
const OVERLAY_I18N = {
  "en": { foot: "Press {combo} to switch · {commit} · Esc to cancel", ctrl: "release Ctrl to confirm", alt: "release Alt to confirm", meta: "release Win to confirm", shift: "release Shift to confirm", key: "release the key to confirm", min: "minimized" },
  "zh-cn": { foot: "按 {combo} 切换 · {commit} · Esc 取消", ctrl: "松开 Ctrl 确认", alt: "松开 Alt 确认", meta: "松开 Win 确认", shift: "松开 Shift 确认", key: "松开按键确认", min: "最小化" },
  "zh-tw": { foot: "按 {combo} 切換 · {commit} · Esc 取消", ctrl: "鬆開 Ctrl 確認", alt: "鬆開 Alt 確認", meta: "鬆開 Win 確認", shift: "鬆開 Shift 確認", key: "鬆開按鍵確認", min: "最小化" },
  "ja": { foot: "{combo} で切り替え · {commit} · Esc でキャンセル", ctrl: "Ctrl を離して確定", alt: "Alt を離して確定", meta: "Win を離して確定", shift: "Shift を離して確定", key: "キーを離して確定", min: "最小化" },
  "ko": { foot: "{combo}로 전환 · {commit} · Esc로 취소", ctrl: "Ctrl을 놓아 확인", alt: "Alt를 놓아 확인", meta: "Win를 놓아 확인", shift: "Shift를 놓아 확인", key: "키를 놓아 확인", min: "최소화됨" },
  "ru": { foot: "Нажмите {combo} для переключения · {commit} · Esc — отмена", ctrl: "отпустите Ctrl для подтверждения", alt: "отпустите Alt для подтверждения", meta: "отпустите Win для подтверждения", shift: "отпустите Shift для подтверждения", key: "отпустите клавишу для подтверждения", min: "свёрнуто" },
  "es": { foot: "Pulsa {combo} para cambiar · {commit} · Esc para cancelar", ctrl: "suelta Ctrl para confirmar", alt: "suelta Alt para confirmar", meta: "suelta Win para confirmar", shift: "suelta Shift para confirmar", key: "suelta la tecla para confirmar", min: "minimizada" },
  "pt-br": { foot: "Pressione {combo} para alternar · {commit} · Esc para cancelar", ctrl: "solte Ctrl para confirmar", alt: "solte Alt para confirmar", meta: "solte Win para confirmar", shift: "solte Shift para confirmar", key: "solte a tecla para confirmar", min: "minimizada" },
  "pt": { foot: "Prima {combo} para alternar · {commit} · Esc para cancelar", ctrl: "largue Ctrl para confirmar", alt: "largue Alt para confirmar", meta: "largue Win para confirmar", shift: "largue Shift para confirmar", key: "largue a tecla para confirmar", min: "minimizada" },
  "fr": { foot: "Appuyez sur {combo} pour changer · {commit} · Échap pour annuler", ctrl: "relâchez Ctrl pour valider", alt: "relâchez Alt pour valider", meta: "relâchez Win pour valider", shift: "relâchez Maj pour valider", key: "relâchez la touche pour valider", min: "réduite" },
  "de": { foot: "Mit {combo} wechseln · {commit} · Esc zum Abbrechen", ctrl: "Ctrl loslassen zum Bestätigen", alt: "Alt loslassen zum Bestätigen", meta: "Win loslassen zum Bestätigen", shift: "Shift loslassen zum Bestätigen", key: "Taste loslassen zum Bestätigen", min: "minimiert" },
  "it": { foot: "Premi {combo} per cambiare · {commit} · Esc per annullare", ctrl: "rilascia Ctrl per confermare", alt: "rilascia Alt per confermare", meta: "rilascia Win per confermare", shift: "rilascia Shift per confermare", key: "rilascia il tasto per confermare", min: "ridotta a icona" },
  "pl": { foot: "Naciśnij {combo}, aby przełączać · {commit} · Esc anuluje", ctrl: "puść Ctrl, aby zatwierdzić", alt: "puść Alt, aby zatwierdzić", meta: "puść Win, aby zatwierdzić", shift: "puść Shift, aby zatwierdzić", key: "puść klawisz, aby zatwierdzić", min: "zminimalizowane" },
  "tr": { foot: "Değiştirmek için {combo} · {commit} · İptal için Esc", ctrl: "onaylamak için Ctrl'ü bırak", alt: "onaylamak için Alt'ı bırak", meta: "onaylamak için Win'yı bırak", shift: "onaylamak için Shift'i bırak", key: "onaylamak için tuşu bırak", min: "küçültüldü" },
  "uk": { foot: "Натисніть {combo} для перемикання · {commit} · Esc — скасувати", ctrl: "відпустіть Ctrl для підтвердження", alt: "відпустіть Alt для підтвердження", meta: "відпустіть Win для підтвердження", shift: "відпустіть Shift для підтвердження", key: "відпустіть клавішу для підтвердження", min: "згорнуто" },
  "vi": { foot: "Nhấn {combo} để chuyển · {commit} · Esc để hủy", ctrl: "nhả Ctrl để xác nhận", alt: "nhả Alt để xác nhận", meta: "nhả Win để xác nhận", shift: "nhả Shift để xác nhận", key: "nhả phím để xác nhận", min: "thu nhỏ" },
  "id": { foot: "Tekan {combo} untuk beralih · {commit} · Esc untuk batal", ctrl: "lepas Ctrl untuk konfirmasi", alt: "lepas Alt untuk konfirmasi", meta: "lepas Win untuk konfirmasi", shift: "lepas Shift untuk konfirmasi", key: "lepas tombol untuk konfirmasi", min: "diminimalkan" },
  "th": { foot: "กด {combo} เพื่อสลับ · {commit} · Esc เพื่อยกเลิก", ctrl: "ปล่อย Ctrl เพื่อยืนยัน", alt: "ปล่อย Alt เพื่อยืนยัน", meta: "ปล่อย Win เพื่อยืนยัน", shift: "ปล่อย Shift เพื่อยืนยัน", key: "ปล่อยปุ่มเพื่อยืนยัน", min: "ย่อแล้ว" },
  "ar": { foot: "اضغط {combo} للتبديل · {commit} · Esc للإلغاء", ctrl: "حرّر Ctrl للتأكيد", alt: "حرّر Alt للتأكيد", meta: "حرّر Win للتأكيد", shift: "حرّر Shift للتأكيد", key: "حرّر المفتاح للتأكيد", min: "مصغّرة" },
  "bg": { foot: "Натиснете {combo} за превключване · {commit} · Esc за отказ", ctrl: "отпуснете Ctrl за потвърждение", alt: "отпуснете Alt за потвърждение", meta: "отпуснете Win за потвърждение", shift: "отпуснете Shift за потвърждение", key: "отпуснете клавиша за потвърждение", min: "минимизирано" },
  "cs": { foot: "Stisknutím {combo} přepnete · {commit} · Esc pro zrušení", ctrl: "uvolněte Ctrl pro potvrzení", alt: "uvolněte Alt pro potvrzení", meta: "uvolněte Win pro potvrzení", shift: "uvolněte Shift pro potvrzení", key: "uvolněte klávesu pro potvrzení", min: "minimalizováno" },
  "da": { foot: "Tryk {combo} for at skifte · {commit} · Esc for at annullere", ctrl: "slip Ctrl for at bekræfte", alt: "slip Alt for at bekræfte", meta: "slip Win for at bekræfte", shift: "slip Shift for at bekræfte", key: "slip tasten for at bekræfte", min: "minimeret" },
  "fi": { foot: "Vaihda painamalla {combo} · {commit} · Esc peruu", ctrl: "vapauta Ctrl vahvistaaksesi", alt: "vapauta Alt vahvistaaksesi", meta: "vapauta Win vahvistaaksesi", shift: "vapauta Shift vahvistaaksesi", key: "vapauta näppäin vahvistaaksesi", min: "pienennetty" },
  "hu": { foot: "Váltás: {combo} · {commit} · Esc a megszakításhoz", ctrl: "Ctrl elengedése a megerősítéshez", alt: "Alt elengedése a megerősítéshez", meta: "Win elengedése a megerősítéshez", shift: "Shift elengedése a megerősítéshez", key: "a billentyű elengedése a megerősítéshez", min: "kis méretű" },
  "nb": { foot: "Trykk {combo} for å bytte · {commit} · Esc for å avbryte", ctrl: "slipp Ctrl for å bekrefte", alt: "slipp Alt for å bekrefte", meta: "slipp Win for å bekrefte", shift: "slipp Shift for å bekrefte", key: "slipp tasten for å bekrefte", min: "minimert" },
  "nl": { foot: "Druk op {combo} om te wisselen · {commit} · Esc om te annuleren", ctrl: "laat Ctrl los om te bevestigen", alt: "laat Alt los om te bevestigen", meta: "laat Win los om te bevestigen", shift: "laat Shift los om te bevestigen", key: "laat de toets los om te bevestigen", min: "geminimaliseerd" },
  "ro": { foot: "Apasă {combo} pentru a comuta · {commit} · Esc pentru a anula", ctrl: "eliberează Ctrl pentru a confirma", alt: "eliberează Alt pentru a confirma", meta: "eliberează Win pentru a confirma", shift: "eliberează Shift pentru a confirma", key: "eliberează tasta pentru a confirma", min: "minimizată" },
  "sv": { foot: "Tryck {combo} för att växla · {commit} · Esc för att avbryta", ctrl: "släpp Ctrl för att bekräfta", alt: "släpp Alt för att bekräfta", meta: "släpp Win för att bekräfta", shift: "släpp Shift för att bekräfta", key: "släpp tangenten för att bekräfta", min: "minimerat" },
  "el": { foot: "Πάτησε {combo} για εναλλαγή · {commit} · Esc για ακύρωση", ctrl: "άφησε Ctrl για επιβεβαίωση", alt: "άφησε Alt για επιβεβαίωση", meta: "άφησε Win για επιβεβαίωση", shift: "άφησε Shift για επιβεβαίωση", key: "άφησε το πλήκτρο για επιβεβαίωση", min: "ελαχιστοποιημένο" },
};

let currentLocale = normalizeLocale((typeof navigator !== "undefined" && navigator.language) || "en");
let localeInitialized = false;
let localeTimer = null;
let localeUnsubscribe = null;
let settingsSource = null;

function normalizeLocale(raw) {
  if (!raw) return "en";
  let s = String(raw).trim().toLowerCase().replace(/_/g, "-");
  if (!s) return "en";
  if (s === "zh" || s.startsWith("zh-hans") || s === "zh-cn" || s === "zh-sg") return "zh-cn";
  if (s.startsWith("zh-hant") || s === "zh-tw" || s === "zh-hk" || s === "zh-mo") return "zh-tw";
  if (s === "pt-br") return "pt-br";
  if (s.startsWith("pt")) return "pt";
  if (s.startsWith("nb") || s === "no" || s.startsWith("nn")) return "nb";
  const base = s.split("-")[0];
  if (LOCALE_LIST.includes(base)) return base;
  if (LOCALE_LIST.includes(s)) return s;
  return "en";
}

function isRtlLocale(locale) {
  return RTL_LOCALES.includes(normalizeLocale(locale));
}

function overlayT(key, vars) {
  const dict = OVERLAY_I18N[currentLocale] || {};
  let text = dict[key];
  if (text === undefined) text = OVERLAY_I18N.en[key];
  if (text === undefined) text = key;
  if (vars) {
    text = text.replace(/\{(\w+)\}/g, (match, name) =>
      vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : match);
  }
  return text;
}

function readGameLanguageRaw() {
  try {
    if (Localization && typeof Localization.language === "function") {
      const lang = Localization.language();
      if (lang) return String(lang);
    }
  } catch {}
  return null;
}

function pushSettingsValues() {
  try {
    if (settingsSource && typeof settingsSource.postMessage === "function") {
      settingsSource.postMessage({
        source: SETTINGS_MSG_SOURCE,
        type: "values",
        values: settingsSnapshot(),
      }, "*");
    }
  } catch {}
}

function applyLocaleFromRaw(raw, source) {
  if (!raw) return false;
  const next = normalizeLocale(raw);
  const changed = next !== currentLocale || !localeInitialized;
  if (!changed) return false;
  const prev = currentLocale;
  currentLocale = next;
  localeInitialized = true;
  if (source === "init") log("language:", raw, "->", next);
  else log("locale changed:", prev, "->", next, source ? "(" + source + ")" : "");
  if (state) renderOverlay();
  pushSettingsValues();
  return true;
}

function refreshLocale() {
  try {
    return applyLocaleFromRaw(readGameLanguageRaw(), "poll");
  } catch {
    return false;
  }
}

// Temporary visual-test override. Keep null in the shipped mod.
const TEST_THEME = null; // e.g. { id: "pearos", scheme: "dark" }

const PALETTES = {
  doors: {
    dark: { accent: "#4cc2ff", text: "#ffffff", textDim: "#c9c9c9", panel: "#202020", surface: "#2c2c2c", hover: "#363636", border: "#3d3d3d" },
    light: { accent: "#0067c0", text: "#1a1a1a", textDim: "#5c5c5c", panel: "#f3f3f3", surface: "#ffffff", hover: "#e6e6e6", border: "#d0d0d0" },
  },
  pearos: {
    dark: { accent: "#0a84ff", text: "#ffffff", textDim: "#d1d1d6", panel: "#2c2c30", surface: "#3a3a3e", hover: "#4a4a4f", border: "#5a5a5f" },
    light: { accent: "#007aff", text: "#1d1d1f", textDim: "#6e6e73", panel: "#f2f2f7", surface: "#ffffff", hover: "#e5e5ea", border: "#c7c7cc" },
  },
  rabbitos: {
    dark: { accent: "#3584e4", text: "#ffffff", textDim: "#c0bfbc", panel: "#303030", surface: "#3d3d3d", hover: "#484848", border: "#5a5a5a" },
    light: { accent: "#1c71d8", text: "#1a1a1a", textDim: "#5e5c64", panel: "#f6f5f4", surface: "#ffffff", hover: "#e4e4e4", border: "#cdcdcd" },
  },
};

function cfg(key, fallback) {
  try {
    const v = SettingsApi.get(key);
    return v === undefined || v === null ? fallback : v;
  } catch {
    return fallback;
  }
}

/* ------------------------------------------------------------------ */
/* Hotkey parsing / matching (default Ctrl+Tab, configurable)          */
/* ------------------------------------------------------------------ */

const MODIFIER_LABELS = { ctrl: "Ctrl", alt: "Alt", shift: "Shift", meta: "Win" };
const KEY_ALIASES = {
  "space": "Space", "spacebar": "Space", " ": "Space",
  "tab": "Tab", "enter": "Enter", "return": "Enter", "backspace": "Backspace",
  "delete": "Delete", "del": "Delete", "insert": "Insert", "home": "Home", "end": "End",
  "pageup": "PageUp", "pagedown": "PageDown", "esc": "Escape", "escape": "Escape",
  "up": "ArrowUp", "down": "ArrowDown", "left": "ArrowLeft", "right": "ArrowRight",
  "arrowup": "ArrowUp", "arrowdown": "ArrowDown", "arrowleft": "ArrowLeft", "arrowright": "ArrowRight",
  "`": "Backquote", "backquote": "Backquote", "~": "Backquote",
  "-": "Minus", "minus": "Minus", "=": "Equal", "equal": "Equal",
  "[": "BracketLeft", "bracketleft": "BracketLeft", "]": "BracketRight", "bracketright": "BracketRight",
  "\\": "Backslash", "backslash": "Backslash", ";": "Semicolon", "semicolon": "Semicolon",
  "'": "Quote", "quote": "Quote", ",": "Comma", "comma": "Comma", ".": "Period", "period": "Period",
  "/": "Slash", "slash": "Slash"
};
const KEY_LABELS = {
  Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]",
  Backslash: "\\", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/",
  Space: "Space", Tab: "Tab", Enter: "Enter", Backspace: "Backspace", Delete: "Delete",
  Insert: "Insert", Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown",
  ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", Escape: "Esc"
};

function normalizeKeyToken(token) {
  if (token === null || token === undefined) return null;
  const t = String(token).trim();
  if (!t) return null;
  const lower = t.toLowerCase();
  if (KEY_ALIASES[lower]) return KEY_ALIASES[lower];
  if (/^f([1-9]|1[0-9]|2[0-4])$/.test(lower)) return "F" + lower.slice(1);
  if (/^[a-z]$/.test(lower)) return lower;
  if (/^[0-9]$/.test(lower)) return lower;
  return null;
}

function keyTokenFromEvent(e) {
  const code = e.code || "";
  if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  const codeMap = {
    Backquote: "Backquote", Minus: "Minus", Equal: "Equal", BracketLeft: "BracketLeft",
    BracketRight: "BracketRight", Backslash: "Backslash", Semicolon: "Semicolon", Quote: "Quote",
    Comma: "Comma", Period: "Period", Slash: "Slash", Space: "Space", Tab: "Tab",
    Enter: "Enter", NumpadEnter: "Enter", Backspace: "Backspace", Delete: "Delete",
    Insert: "Insert", Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown",
    ArrowUp: "ArrowUp", ArrowDown: "ArrowDown", ArrowLeft: "ArrowLeft", ArrowRight: "ArrowRight"
  };
  if (codeMap[code]) return codeMap[code];
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code;
  const key = e.key || "";
  if (key.length === 1) {
    const lower = key.toLowerCase();
    if (KEY_ALIASES[lower]) return KEY_ALIASES[lower];
    if (/^[a-z0-9]$/.test(lower)) return lower;
  }
  return normalizeKeyToken(key);
}

function parseHotkey(str) {
  if (typeof str !== "string") return null;
  const parts = str.split("+").map((p) => p.trim()).filter(Boolean);
  const mods = { ctrl: false, alt: false, shift: false, meta: false };
  let key = null;
  for (const part of parts) {
    const p = part.toLowerCase();
    if (p === "ctrl" || p === "control") mods.ctrl = true;
    else if (p === "alt" || p === "option") mods.alt = true;
    else if (p === "shift") mods.shift = true;
    else if (p === "meta" || p === "win" || p === "cmd" || p === "command" || p === "super") mods.meta = true;
    else {
      const k = normalizeKeyToken(part);
      if (k) key = k;
    }
  }
  if (!key) return null;
  return { ctrl: mods.ctrl, alt: mods.alt, shift: mods.shift, meta: mods.meta, key };
}

// System-reserved combinations that the mod must never record or use.
// Matched on the exact normalized combination (modifiers + key):
//   Alt+Tab  (Windows task switcher)
//   Win+Tab  (Windows Task View)
//   Win+D    (Windows show desktop)
function isReservedHotkey(hk) {
  if (!hk || !hk.key) return false;
  if (hk.key === "Tab") {
    const altTab = hk.alt && !hk.ctrl && !hk.shift && !hk.meta;
    const winTab = hk.meta && !hk.ctrl && !hk.alt && !hk.shift;
    return !!(altTab || winTab);
  }
  if (hk.key === "d") {
    return !!(hk.meta && !hk.ctrl && !hk.alt && !hk.shift);
  }
  return false;
}

function isValidHotkey(hk) {
  if (!hk || !hk.key) return false;
  if (isReservedHotkey(hk)) return false;
  const isFn = /^F([1-9]|1[0-9]|2[0-4])$/.test(hk.key);
  return !!(hk.ctrl || hk.alt || hk.meta || isFn);
}

function formatHotkey(hk) {
  const parts = [];
  if (hk.ctrl) parts.push(MODIFIER_LABELS.ctrl);
  if (hk.alt) parts.push(MODIFIER_LABELS.alt);
  if (hk.shift) parts.push(MODIFIER_LABELS.shift);
  if (hk.meta) parts.push(MODIFIER_LABELS.meta);
  const key = hk.key;
  let label;
  if (KEY_LABELS[key]) label = KEY_LABELS[key];
  else if (key.length === 1) label = key.toUpperCase();
  else label = key;
  parts.push(label);
  return parts.join("+");
}

function getHotkey() {
  const parsed = parseHotkey(cfg("hotkey", DEFAULT_HOTKEY));
  if (parsed && isValidHotkey(parsed)) return parsed;
  return parseHotkey(DEFAULT_HOTKEY);
}

function hotkeyMatchesEvent(hk, e) {
  if (!hk) return false;
  if (!!e.ctrlKey !== !!hk.ctrl) return false;
  if (!!e.altKey !== !!hk.alt) return false;
  if (!!e.shiftKey !== !!hk.shift) return false;
  if (!!e.metaKey !== !!hk.meta) return false;
  return keyTokenFromEvent(e) === hk.key;
}

function releasedModifierFromEvent(e) {
  const key = e.key || "";
  const code = e.code || "";
  if (key === "Control" || code === "ControlLeft" || code === "ControlRight") return "ctrl";
  if (key === "Alt" || code === "AltLeft" || code === "AltRight") return "alt";
  if (key === "Shift" || code === "ShiftLeft" || code === "ShiftRight") return "shift";
  if (key === "Meta" || key === "OS" || code === "MetaLeft" || code === "MetaRight" || code === "OSLeft" || code === "OSRight") return "meta";
  return null;
}

function hotkeyCommitHint(hk) {
  if (hk.ctrl) return overlayT("ctrl");
  if (hk.alt) return overlayT("alt");
  if (hk.meta) return overlayT("meta");
  if (hk.shift) return overlayT("shift");
  return overlayT("key");
}

/* ------------------------------------------------------------------ */
/* Settings page bridge (mod-asset iframe <-> renderer)                */
/* ------------------------------------------------------------------ */

/**
 * The game's own settings iframe bridge (window.HackhubSDK) is only attached
 * when the renderer has loaded ContentSDK mods, so it can be absent for a
 * plain JS mod. The custom settings page therefore talks to this renderer via
 * window.postMessage, which works regardless of the iframe's mod-asset origin.
 */
/**
 * Read the game's design tokens so the settings iframe can draw controls
 * identical to the native mod-settings widgets (`--hh-u`, `--hh-accent`, ...).
 */
function uiTokens() {
  try {
    const cs = window.getComputedStyle(window.document.documentElement);
    const val = (name, fallback) => {
      const v = (cs.getPropertyValue(name) || "").trim();
      return v || fallback;
    };
    let u = 16;
    try {
      const probe = window.document.createElement("div");
      probe.style.cssText =
        "position:absolute;left:-9999px;top:0;visibility:hidden;pointer-events:none;width:var(--hh-u,16px);";
      window.document.documentElement.appendChild(probe);
      const w = probe.getBoundingClientRect().width;
      if (w > 0) u = Math.round(w * 100) / 100;
      probe.remove();
    } catch {}
    return {
      u,
      accent: val("--hh-accent", "#ffffff"),
      onAccent: val("--hh-on-accent", "#0a0a0a"),
      surface3: val("--hh-surface-3", "#2b2b2b"),
      borderStrong: val("--hh-border-strong", "rgba(245,245,245,0.22)"),
      textMuted: val("--hh-text-muted", "#9a9a9a"),
      focus: val("--hh-focus", "rgba(255,255,255,0.7)"),
    };
  } catch {
    return null;
  }
}

function settingsSnapshot() {
  return {
    enabled: cfg("enabled", true) !== false,
    showOverlay: cfg("showOverlay", true) !== false,
    includeMinimized: cfg("includeMinimized", true) !== false,
    hotkey: formatHotkey(getHotkey()),
    locale: currentLocale,
    ui: uiTokens(),
  };
}

function onSettingsMessage(e) {
  const data = e && e.data;
  if (!data || typeof data !== "object" || data.source !== SETTINGS_MSG_SOURCE) return;
  const reply = (msg) => {
    try {
      if (e.source && typeof e.source.postMessage === "function") {
        e.source.postMessage(Object.assign({ source: SETTINGS_MSG_SOURCE }, msg), "*");
      }
    } catch {}
  };
  if (data.type === "ready") {
    settingsSource = e.source || null;
    reply({ type: "values", values: settingsSnapshot() });
    return;
  }
  if (data.type === "set") {
    const key = data.key;
    if (!SETTING_KEYS.includes(key)) {
      reply({ type: "error", key, message: "unknown setting", code: "unknown_setting" });
      return;
    }
    try {
      if (key === "hotkey") {
        const hk = parseHotkey(data.value);
        if (!hk || !isValidHotkey(hk)) {
          const reserved = !!(hk && isReservedHotkey(hk));
          reply({
            type: "error",
            key,
            message: reserved ? "reserved hotkey" : "invalid hotkey",
            code: reserved ? "reserved_hotkey" : "invalid_hotkey",
          });
          return;
        }
        const combo = formatHotkey(hk);
        SettingsApi.set(key, combo);
        reply({ type: "saved", key, value: combo });
        log("hotkey changed to " + combo);
      } else {
        const value = data.value !== false;
        SettingsApi.set(key, value);
        reply({ type: "saved", key, value });
        log("setting changed: " + key + " = " + value);
      }
    } catch (err) {
      reply({ type: "error", key, message: String((err && err.message) || err) });
    }
  }
}

function log(...args) {
  try { console.log(MOD_TAG, ...args); } catch {}
}

function getPrograms() {
  const doc = window.document;
  const nodes = Array.from(doc.querySelectorAll(".program[data-app]"));
  const includeMinimized = cfg("includeMinimized", true) !== false;
  return nodes
    .filter((el) => {
      if (!el.isConnected) return false;
      const cs = window.getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") return false;
      const cls = String(el.className || "");
      const minimized = /minimi[sz]ed|hidden/i.test(cls);
      if (minimized && !includeMinimized) return false;
      return true;
    })
    .map((el) => ({
      el,
      app: el.getAttribute("data-app") || "",
      z: Number.parseInt(el.style.zIndex || "0", 10) || 0,
      minimized: /minimi[sz]ed|hidden/i.test(String(el.className || "")),
    }))
    .sort((a, b) => b.z - a.z || a.app.localeCompare(b.app));
}

function getTitle(entry) {
  const doc = window.document;
  const drag = entry.el.querySelector(".window_drag_handler");
  if (drag) {
    const spans = Array.from(drag.querySelectorAll("span"));
    const titleSpan = spans.find((s) => /title/i.test(String(s.className || "")));
    if (titleSpan && titleSpan.textContent.trim()) return titleSpan.textContent.trim();
  }
  try {
    const tb = doc.querySelector(`.taskbar-app-${CSS.escape(entry.app)}`);
    if (tb && tb.textContent.trim()) return tb.textContent.trim();
  } catch {}
  return entry.app || "Window";
}

function getIcon(entry) {
  const doc = window.document;
  // 1) The taskbar / dock / panel button uses the app's real icon in every
  //    OS shell (Doors taskbar, PearOS dock, RabbitOS panel all render
  //    <button class="... taskbar-app-<AppName>"><AppIcon/></button>).
  try {
    const tb = doc.querySelector(`.taskbar-app-${CSS.escape(entry.app)}`);
    const icon = tb && tb.querySelector("svg, img");
    if (icon) return icon.cloneNode(true);
  } catch {}
  // 2) Explicit title-bar app icon (e.g. Kisscord's .titleIcon img).
  try {
    const titleIcon = entry.el.querySelector(".titleIcon, [class*='titleIcon'], [class*='TitleIcon']");
    if (titleIcon && /^(IMG|SVG)$/i.test(titleIcon.tagName)) return titleIcon.cloneNode(true);
  } catch {}
  // 3) Last resort: an icon inside the drag handler. RabbitOS's FileExplorer
  //    drag handler also contains sidebar toolbar buttons, so pick the first
  //    reasonably sized non-control graphic instead of blindly taking any svg.
  try {
    const drag = entry.el.querySelector(".window_drag_handler");
    if (drag) {
      const icons = Array.from(drag.querySelectorAll("svg, img"));
      for (const icon of icons) {
        const rect = icon.getBoundingClientRect();
        const cls = String((icon.getAttribute("class") || "") + " " + ((icon.parentElement && icon.parentElement.className) || ""));
        const looksLikeControl = icon.closest("button") && rect.width < 28;
        if (!looksLikeControl && rect.width >= 16 && rect.height >= 16 && !/chevron|arrow|close|minimi|maximi/i.test(cls)) {
          return icon.cloneNode(true);
        }
      }
    }
  } catch {}
  return null;
}

/* ------------------------------------------------------------------ */
/* Theme detection + design tokens                                     */
/* ------------------------------------------------------------------ */

function getOsRoot(entry) {
  try {
    if (entry && entry.el) {
      const root = entry.el.closest("[data-os]") || entry.el.querySelector("[data-os]");
      if (root) return root;
    }
  } catch {}
  try {
    const prog = window.document.querySelector(".program[data-app]");
    const root = prog && (prog.closest("[data-os]") || prog.querySelector("[data-os]"));
    if (root) return root;
  } catch {}
  return window.document.querySelector("[data-os]");
}

function readToken(root, name) {
  if (!root) return "";
  try {
    const inline = root.style.getPropertyValue(name);
    if (inline && inline.trim()) return inline.trim();
  } catch {}
  try {
    const computed = window.getComputedStyle(root).getPropertyValue(name);
    if (computed && computed.trim()) return computed.trim();
  } catch {}
  return "";
}

function resolveTheme(entry) {
  const root = getOsRoot(entry);
  let rawId = "";
  let rawScheme = "dark";
  try {
    rawId = String((root && root.getAttribute("data-os")) || "").toLowerCase();
    rawScheme = String((root && root.getAttribute("data-os-scheme")) || "dark").toLowerCase();
  } catch {}
  let id = KNOWN_THEMES.includes(rawId) ? rawId : "rabbitos";
  let scheme = rawScheme === "light" ? "light" : "dark";
  if (TEST_THEME) {
    id = TEST_THEME.id;
    scheme = TEST_THEME.scheme || scheme;
  }
  return { id, scheme, root, rawId, rawScheme };
}

function applyThemeVars(ov, theme) {
  const pal = (PALETTES[theme.id] || PALETTES.rabbitos)[theme.scheme] || PALETTES.rabbitos.dark;
  const t = (name, fallback) => readToken(theme.root, name) || fallback;
  const vars = {
    "--ct-accent": t("--os-accent", pal.accent),
    "--ct-text": t("--os-text", pal.text),
    "--ct-text-dim": t("--os-text-dim", pal.textDim),
    "--ct-panel": t("--os-popover", t("--os-panel", t("--os-window", pal.panel))),
    "--ct-surface": t("--os-surface", t("--os-hover", pal.surface)),
    "--ct-hover": t("--os-hover", pal.hover),
    "--ct-border": t("--os-border", pal.border),
    "--ct-radius-window": t("--os-radius-window", theme.id === "pearos" ? "18px" : theme.id === "rabbitos" ? "18px" : "10px"),
    "--ct-radius-control": t("--os-radius-control", "8px"),
    "--ct-font": t("--os-font-ui", '"Segoe UI", "Microsoft YaHei UI", system-ui, sans-serif'),
  };
  for (const [k, v] of Object.entries(vars)) {
    if (v) ov.style.setProperty(k, v);
  }
}

/* ------------------------------------------------------------------ */
/* Overlay styles                                                      */
/* ------------------------------------------------------------------ */

function ensureStyles() {
  const doc = window.document;
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
#${OVERLAY_ID} {
  position: fixed; inset: 0; z-index: 2147483647;
  display: flex; align-items: center; justify-content: center;
  pointer-events: none; user-select: none;
  font-family: var(--ct-font, "Segoe UI", "Microsoft YaHei UI", system-ui, sans-serif);
  color: var(--ct-text, #f2f6ff);
  animation: hh-ct-fade 100ms ease-out;
}
#${OVERLAY_ID}[hidden] { display: none !important; }
#${OVERLAY_ID} .hh-ct-wrap {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  max-width: 94vw; max-height: 88vh;
}
#${OVERLAY_ID} .hh-ct-panel {
  box-sizing: border-box; overflow: hidden;
  display: flex; flex-direction: column; align-items: stretch;
  animation: hh-ct-pop 130ms cubic-bezier(.2,.85,.25,1);
}
#${OVERLAY_ID} .hh-ct-grid {
  display: flex; flex-wrap: wrap; align-items: stretch; justify-content: center;
  overflow: hidden;
}
#${OVERLAY_ID} .hh-ct-tile {
  box-sizing: border-box; position: relative;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  flex: 0 0 auto; min-width: 0;
  transition: background-color 80ms linear, border-color 80ms linear, box-shadow 80ms linear;
}
#${OVERLAY_ID} .hh-ct-icon {
  display: flex; align-items: center; justify-content: center; flex: 0 0 auto;
}
#${OVERLAY_ID} .hh-ct-icon svg,
#${OVERLAY_ID} .hh-ct-icon img {
  width: 100%; height: 100%; object-fit: contain; display: block;
}
#${OVERLAY_ID} .hh-ct-name {
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  max-width: 100%; text-align: center; line-height: 1.3;
}
#${OVERLAY_ID} .hh-ct-badge {
  font-size: 10px; line-height: 1; color: var(--ct-text-dim, #9ab0d8);
}
#${OVERLAY_ID} .hh-ct-foot {
  text-align: center; line-height: 1.3;
  color: var(--ct-text-dim, #8fa4c8);
}
#${OVERLAY_ID} .hh-ct-heading { display: none; }
#${OVERLAY_ID} .hh-ct-label { display: none; }
#${OVERLAY_ID} .hh-ct-bgblur { display: none; }

@keyframes hh-ct-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes hh-ct-pop { from { opacity: 0; transform: scale(.96); } to { opacity: 1; transform: scale(1); } }

/* ---------------- Doors 12 (Windows 11 style) ---------------- */
#${OVERLAY_ID}.hh-ct-doors { background: rgba(0, 0, 0, 0.02); }
#${OVERLAY_ID}.hh-ct-doors .hh-ct-panel {
  padding: 16px 16px 10px;
  max-width: min(88vw, 980px);
  border-radius: 10px;
  background: color-mix(in srgb, var(--ct-panel, #202020) 82%, transparent);
  border: 1px solid color-mix(in srgb, var(--ct-text, #fff) 9%, transparent);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.45), 0 2px 10px rgba(0, 0, 0, 0.25);
  backdrop-filter: blur(42px) saturate(1.5);
  -webkit-backdrop-filter: blur(42px) saturate(1.5);
}
#${OVERLAY_ID}.hh-ct-doors .hh-ct-grid { gap: 4px; }
#${OVERLAY_ID}.hh-ct-doors .hh-ct-tile {
  width: 156px; padding: 16px 10px 16px; gap: 10px;
  border-radius: 8px; border: 1px solid transparent;
  background: color-mix(in srgb, var(--ct-surface, #2c2c2c) 42%, transparent);
}
#${OVERLAY_ID}.hh-ct-doors .hh-ct-tile.active {
  background: color-mix(in srgb, var(--ct-hover, #363636) 88%, transparent);
  border-color: color-mix(in srgb, var(--ct-text, #fff) 15%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ct-text, #fff) 5%, transparent);
}
#${OVERLAY_ID}.hh-ct-doors .hh-ct-tile.active::after {
  content: ""; position: absolute; left: 50%; bottom: 6px; transform: translateX(-50%);
  width: 18px; height: 3px; border-radius: 3px; background: var(--ct-accent, #4cc2ff);
}
#${OVERLAY_ID}.hh-ct-doors .hh-ct-icon { width: 40px; height: 40px; }
#${OVERLAY_ID}.hh-ct-doors .hh-ct-name { font-size: 12.5px; max-width: 132px; }
#${OVERLAY_ID}.hh-ct-doors .hh-ct-foot { margin-top: 10px; font-size: 11px; }

/* ---------------- PearOS (macOS style) ---------------- */
#${OVERLAY_ID}.hh-ct-pearos { background: transparent; }
#${OVERLAY_ID}.hh-ct-pearos .hh-ct-panel {
  padding: 14px 18px;
  border-radius: 26px;
  background: color-mix(in srgb, var(--ct-panel, #2c2c30) 56%, transparent);
  border: 1px solid color-mix(in srgb, var(--ct-text, #fff) 17%, transparent);
  box-shadow: 0 22px 60px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.10);
  backdrop-filter: blur(46px) saturate(1.8);
  -webkit-backdrop-filter: blur(46px) saturate(1.8);
}
#${OVERLAY_ID}.hh-ct-pearos .hh-ct-grid { gap: 6px; flex-wrap: nowrap; }
#${OVERLAY_ID}.hh-ct-pearos .hh-ct-tile {
  width: 78px; height: 78px; padding: 0; gap: 0;
  border-radius: 18px; border: 1px solid transparent; background: transparent;
}
#${OVERLAY_ID}.hh-ct-pearos .hh-ct-tile.active {
  background: color-mix(in srgb, var(--ct-text, #fff) 19%, transparent);
  border-color: color-mix(in srgb, var(--ct-text, #fff) 10%, transparent);
}
#${OVERLAY_ID}.hh-ct-pearos .hh-ct-icon { width: 54px; height: 54px; }
#${OVERLAY_ID}.hh-ct-pearos .hh-ct-name { display: none; }
#${OVERLAY_ID}.hh-ct-pearos .hh-ct-badge {
  position: absolute; bottom: 6px; left: 50%; transform: translateX(-50%);
  width: 4px; height: 4px; border-radius: 50%; font-size: 0; overflow: hidden;
  color: transparent; background: var(--ct-text, #fff);
}
#${OVERLAY_ID}.hh-ct-pearos .hh-ct-foot { display: none; }
#${OVERLAY_ID}.hh-ct-pearos .hh-ct-label {
  display: block; margin-top: 14px; padding: 5px 16px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ct-panel, #2c2c30) 66%, transparent);
  border: 1px solid color-mix(in srgb, var(--ct-text, #fff) 11%, transparent);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);
  backdrop-filter: blur(26px) saturate(1.4);
  -webkit-backdrop-filter: blur(26px) saturate(1.4);
  font-size: 15px; font-weight: 600; letter-spacing: 0.01em;
  max-width: 70vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
#${OVERLAY_ID}.hh-ct-pearos.hh-ct-dark .hh-ct-label { text-shadow: 0 1px 2px rgba(0, 0, 0, 0.3); }
#${OVERLAY_ID}.hh-ct-pearos .hh-ct-tile.active .hh-ct-icon { transform: scale(1.04); }
#${OVERLAY_ID}.hh-ct-pearos .hh-ct-icon { transition: transform 90ms ease-out; }

/* ---------------- RabbitOS (Linux / GNOME Shell style) ---------------- */
#${OVERLAY_ID}.hh-ct-rabbitos { background: rgba(0, 0, 0, 0.28); }
#${OVERLAY_ID}.hh-ct-rabbitos .hh-ct-panel {
  padding: 18px 18px 14px;
  max-width: min(90vw, 1040px);
  border-radius: 22px;
  background: color-mix(in srgb, var(--ct-panel, #1e1e22) 88%, transparent);
  border: 1px solid color-mix(in srgb, var(--ct-text, #fff) 9%, transparent);
  box-shadow: 0 22px 60px rgba(0, 0, 0, 0.50), inset 0 1px 0 rgba(255, 255, 255, 0.05);
  backdrop-filter: blur(42px) saturate(1.5);
  -webkit-backdrop-filter: blur(42px) saturate(1.5);
}
#${OVERLAY_ID}.hh-ct-rabbitos .hh-ct-grid {
  gap: 6px; max-width: 900px; margin: 0 auto;
}
#${OVERLAY_ID}.hh-ct-rabbitos .hh-ct-tile {
  width: 132px; padding: 18px 12px 16px; gap: 10px;
  border-radius: 14px; border: 1px solid transparent; background: transparent;
}
#${OVERLAY_ID}.hh-ct-rabbitos .hh-ct-tile.active {
  background: color-mix(in srgb, var(--ct-text, #fff) 10%, transparent);
  border-color: transparent;
  box-shadow: none;
}
/* GNOME-style active app indicator: the same short accent underline that
   RabbitOS's own bottom panel uses under the focused app button. */
#${OVERLAY_ID}.hh-ct-rabbitos .hh-ct-tile.active::after {
  content: ""; position: absolute; left: 50%; bottom: 7px; transform: translateX(-50%);
  width: 26px; height: 3px; border-radius: 3px; background: var(--ct-accent, #3584e4);
}
#${OVERLAY_ID}.hh-ct-rabbitos .hh-ct-icon { width: 56px; height: 56px; }
#${OVERLAY_ID}.hh-ct-rabbitos .hh-ct-name { font-size: 13px; max-width: 108px; font-weight: 500; }
#${OVERLAY_ID}.hh-ct-rabbitos .hh-ct-foot { margin-top: 10px; font-size: 11px; opacity: 0.9; }

/* Light-scheme fine tuning */
#${OVERLAY_ID}.hh-ct-light .hh-ct-panel { box-shadow: 0 22px 56px rgba(0, 0, 0, 0.20), 0 2px 10px rgba(0, 0, 0, 0.10); }
#${OVERLAY_ID}.hh-ct-light.hh-ct-pearos .hh-ct-panel { border-color: rgba(0, 0, 0, 0.10); }
#${OVERLAY_ID}.hh-ct-light.hh-ct-pearos .hh-ct-label { box-shadow: 0 10px 26px rgba(0, 0, 0, 0.14); }
#${OVERLAY_ID}.hh-ct-light.hh-ct-rabbitos .hh-ct-panel { box-shadow: 0 20px 48px rgba(0, 0, 0, 0.20), 0 2px 8px rgba(0, 0, 0, 0.08); }
`;
  (doc.head || doc.documentElement).appendChild(style);
}

/* ------------------------------------------------------------------ */
/* Overlay rendering                                                   */
/* ------------------------------------------------------------------ */

let state = null;
let attached = false;
let ctrlDown = false;
let listeners = [];

function getOverlay() {
  const doc = window.document;
  ensureStyles();
  let ov = doc.getElementById(OVERLAY_ID);
  if (!ov) {
    ov = doc.createElement("div");
    ov.id = OVERLAY_ID;
    ov.setAttribute("hidden", "");
    (doc.body || doc.documentElement).appendChild(ov);
  }
  return ov;
}

function hideOverlay() {
  const ov = window.document.getElementById(OVERLAY_ID);
  if (ov) ov.setAttribute("hidden", "");
  state = null;
}

function renderOverlay() {
  if (!state || cfg("showOverlay", true) === false) return;
  const ov = getOverlay();
  const theme = state.theme || resolveTheme(state.programs[state.index]);
  const hk = state.hotkey || getHotkey();
  const combo = formatHotkey(hk);
  ov.className = `hh-ct-${theme.id} hh-ct-${theme.scheme}`;
  ov.setAttribute("data-hh-theme", theme.id);
  ov.setAttribute("data-hh-scheme", theme.scheme);
  applyThemeVars(ov, theme);
  ov.removeAttribute("hidden");

  const items = state.programs;
  const tiles = items.map((p, i) => {
    const active = i === state.index ? " active" : "";
    const icon = getIcon(p);
    const iconHtml = icon ? icon.outerHTML : `<span style="font-size:24px">🗔</span>`;
    const badge = p.minimized ? `<div class="hh-ct-badge">${overlayT("min")}</div>` : "";
    return `<div class="hh-ct-tile${active}" data-index="${i}">
      <div class="hh-ct-icon">${iconHtml}</div>
      <div class="hh-ct-name"></div>
      ${badge}
    </div>`;
  }).join("");

  const rtl = isRtlLocale(currentLocale) ? ' dir="rtl"' : "";
  ov.innerHTML = `<div class="hh-ct-wrap"${rtl}>
    <div class="hh-ct-panel">
      <div class="hh-ct-heading">HackHub · ${combo}</div>
      <div class="hh-ct-grid">${tiles}</div>
      <div class="hh-ct-foot">${overlayT("foot", { combo, commit: hotkeyCommitHint(hk) })}</div>
    </div>
    <div class="hh-ct-label"></div>
  </div>`;

  const nameEls = ov.querySelectorAll(".hh-ct-name");
  items.forEach((p, i) => {
    if (nameEls[i]) nameEls[i].textContent = getTitle(p);
  });
  const label = ov.querySelector(".hh-ct-label");
  if (label && items[state.index]) label.textContent = getTitle(items[state.index]);
}

function focusProgram(entry) {
  if (!entry || !entry.el.isConnected) return false;
  const anim = entry.el.querySelector(".program_animator") || entry.el;
  const rect = entry.el.getBoundingClientRect();
  const cx = rect.left + Math.min(100, Math.max(10, rect.width / 2));
  const cy = rect.top + Math.min(14, Math.max(4, rect.height / 2));
  try {
    anim.dispatchEvent(new window.PointerEvent("pointerdown", {
      bubbles: true, cancelable: true, composed: true,
      button: 0, buttons: 1, pointerId: 1, pointerType: "mouse",
      clientX: cx, clientY: cy, screenX: cx, screenY: cy, isPrimary: true,
    }));
  } catch (e) { log("pointerdown failed", e); }
  try { anim.focus({ preventScroll: true }); } catch {}
  return true;
}

function startSwitch() {
  const programs = getPrograms();
  const hk = getHotkey();
  const combo = formatHotkey(hk);
  if (programs.length < 2) {
    log("fewer than 2 windows; ignoring " + combo);
    return;
  }
  const theme = resolveTheme(programs[0]);
  // MRU order: z-index descending. Start at the second entry so a single
  // Ctrl+Tab switches to the previously used window.
  state = { programs, index: 1, ctrlDown: true, theme, hotkey: hk };
  renderOverlay();
  log("switcher opened", "[" + theme.id + "/" + theme.scheme + "]",
    programs.map((p) => p.app + (p.z ? ":" + p.z : "")));
}

function stepSwitch() {
  if (!state) { startSwitch(); return; }
  const n = state.programs.length;
  if (n <= 0) return;
  state.index = (state.index + 1) % n;
  renderOverlay();
}

function commitSwitch() {
  if (!state) return;
  const chosen = state.programs[state.index];
  hideOverlay();
  if (chosen) {
    log("focusing", chosen.app, getTitle(chosen));
    focusProgram(chosen);
  }
}

function isControlKey(e) {
  return e.key === "Control" || e.code === "ControlLeft" || e.code === "ControlRight";
}

function onKeyDown(e) {
  try {
    if (cfg("enabled", true) === false) return;
    // Only active while the game window itself has focus (game-on / game-off gate).
    if (!window.document.hasFocus()) return;
    if (isControlKey(e)) ctrlDown = true;
    if (e.key === "Escape" && state) {
      e.preventDefault();
      e.stopPropagation();
      hideOverlay();
      log("cancelled");
      return;
    }
    const hk = getHotkey();
    if (hotkeyMatchesEvent(hk, e)) {
      e.preventDefault();
      e.stopPropagation();
      if (state) stepSwitch();
      else startSwitch();
    }
  } catch (err) { log("onKeyDown error", err); }
}

function onKeyUp(e) {
  try {
    if (!state) return;
    const hk = state.hotkey || getHotkey();
    const hasMods = !!(hk.ctrl || hk.alt || hk.shift || hk.meta);
    if (hasMods) {
      const released = releasedModifierFromEvent(e);
      if (released && hk[released]) {
        e.preventDefault();
        e.stopPropagation();
        ctrlDown = false;
        commitSwitch();
      }
    } else if (keyTokenFromEvent(e) === hk.key) {
      // No modifier (e.g. F8): commit when the trigger key itself is released.
      e.preventDefault();
      e.stopPropagation();
      commitSwitch();
    }
  } catch (err) { log("onKeyUp error", err); }
}

function onBlur() {
  ctrlDown = false;
  if (state) {
    log("game window lost focus; cancelling switcher");
    hideOverlay();
  }
}

function themeInfo() {
  const programs = getPrograms();
  const theme = resolveTheme(programs[0]);
  return {
    id: theme.id,
    name: THEME_NAMES[theme.id] || theme.id,
    scheme: theme.scheme,
    rawId: theme.rawId,
    rawScheme: theme.rawScheme,
    hasOsRoot: !!theme.root,
    tokens: theme.root ? {
      accent: readToken(theme.root, "--os-accent"),
      text: readToken(theme.root, "--os-text"),
      textDim: readToken(theme.root, "--os-text-dim"),
      window: readToken(theme.root, "--os-window"),
      surface: readToken(theme.root, "--os-surface"),
      hover: readToken(theme.root, "--os-hover"),
      popover: readToken(theme.root, "--os-popover"),
      border: readToken(theme.root, "--os-border"),
      radiusWindow: readToken(theme.root, "--os-radius-window"),
    } : null,
  };
}

function attach() {
  if (attached) return;
  attached = true;
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("keyup", onKeyUp, true);
  window.addEventListener("blur", onBlur, true);
  window.addEventListener("message", onSettingsMessage, true);
  window.addEventListener("focus", refreshLocale);
  listeners = [
    ["keydown", onKeyDown],
    ["keyup", onKeyUp],
    ["blur", onBlur],
    ["message", onSettingsMessage],
    ["focus", refreshLocale],
  ];
  applyLocaleFromRaw(readGameLanguageRaw(), "init");
  try {
    if (Localization && typeof Localization.onLanguageChange === "function") {
      localeUnsubscribe = Localization.onLanguageChange((lng) => {
        applyLocaleFromRaw(lng || readGameLanguageRaw(), "event");
      });
    }
  } catch (err) {
    log("locale listener failed", err);
  }
  refreshLocale();
  if (!localeTimer) localeTimer = setInterval(refreshLocale, 1500);
  window[GLOBAL_FLAG] = {
    version: VERSION,
    getPrograms: () => getPrograms().map((p) => ({ app: p.app, z: p.z, title: getTitle(p), minimized: p.minimized })),
    focusApp: (app) => {
      const p = getPrograms().find((x) => x.app === app);
      return p ? focusProgram(p) : false;
    },
    trigger: () => startSwitch(),
    step: () => stepSwitch(),
    commit: () => commitSwitch(),
    cancel: () => hideOverlay(),
    isOpen: () => !!state,
    themeInfo: () => themeInfo(),
    settings: () => settingsSnapshot(),
    locale: () => currentLocale,
  };
  log("attached to game renderer");
}

function detach() {
  if (!attached) return;
  attached = false;
  for (const [type, fn] of listeners) window.removeEventListener(type, fn, true);
  listeners = [];
  if (localeTimer) { clearInterval(localeTimer); localeTimer = null; }
  try { if (typeof localeUnsubscribe === "function") localeUnsubscribe(); } catch {}
  localeUnsubscribe = null;
  settingsSource = null;
  hideOverlay();
  delete window[GLOBAL_FLAG];
  log("detached");
}

class CtrlTabMod extends Bootstrap {
  constructor() {
    super();
    this.Settings = [
      { key: "enabled", label: "Enable window switcher", type: "toggle", default: true },
      { key: "showOverlay", label: "Show switcher overlay", type: "toggle", default: true },
      { key: "includeMinimized", label: "Include minimized windows", type: "toggle", default: true },
      { key: "hotkey", label: "Switcher shortcut", type: "text", default: DEFAULT_HOTKEY },
    ];
    // Custom settings page with a live key-recorder for the hotkey setting.
    // The declarative Settings above still provide defaults for ModSettings.
    this.SettingsHTML = "settings.html";
  }

  OnModPackageLoaded() {
    attach();
    log("loaded v" + VERSION);
  }

  OnModPackageUnloaded() {
    detach();
  }
}

RegisterModPackage(CtrlTabMod);
// Also attach immediately in case the host does not instantiate the Bootstrap class.
attach();

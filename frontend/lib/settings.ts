import type { LanguageCode } from "@/lang";
import type { ConsoleLogLevel } from "./ws/terminal";
import type { ConfigFile } from "@/app/panel/paper-config/page";
import type { RenderSettings } from "./map/tile-worker-protocol";
import {
  AvatarProvider,
  type CommandShortcut,
  SkinProvider,
  type EditorOptionsType
} from "./types";
import { getLocalStorage, isPreviewVersion } from "./utils";
import { version } from "./global";

const storageKey = "opanel.settings";

export type SettingsStorageType = {
  "dashboard.ping-interval": number
  "map.render-settings": RenderSettings
  "players.avatar-provider": AvatarProvider | string
  "players.skin-provider": SkinProvider | string
  // "players.cape-provider": CapeProvider | string
  "terminal.autocomplete": boolean
  "terminal.word-wrap": boolean
  "terminal.font-size": number
  "terminal.max-log-lines": number
  "terminal.log-levels": ConsoleLogLevel[]
  "terminal.log-time": boolean
  "terminal.thread-name": boolean
  "terminal.source-name": boolean
  "terminal.rich-style": boolean
  "terminal.shortcuts": CommandShortcut[]
  "code-of-conduct.auto-saving-interval": number
  "monaco.word-wrap": boolean
  "monaco.font-size": number
  "server.launch-command"?: never
  "server.map-feature"?: never
  "system.login-banner"?: never
  "system.language": LanguageCode
  "system.preview-channel": boolean
  "system.mcp"?: never
  "system.oidc"?: never
  "system.access-key"?: never
  "system.check-update"?: never
  "state.sidebar.open": boolean
  "state.players.tab": "player-list" | "banned-list"
  "state.plugins.tab": "enabled-list" | "disabled-list"
  "state.terminal.history": string[]
  "state.code-of-conduct.current-editing"?: string
  "state.paper-config.current-editing": ConfigFile
};

const defaultSettings: SettingsStorageType = {
  "dashboard.ping-interval": 5000, // ms
  "map.render-settings": {
    biomeColoring: true,
    renderShadows: true,
    showPlayers: true,
    debugMode: false
  },
  "players.avatar-provider": AvatarProvider.MINOTAR,
  "players.skin-provider": SkinProvider.MINOTAR,
  // "players.cape-provider": CapeProvider.CRAFATAR,
  "terminal.autocomplete": true,
  "terminal.word-wrap": false,
  "terminal.font-size": 12, // px
  "terminal.max-log-lines": 1000,
  "terminal.log-levels": ["INFO", "WARN", "ERROR"],
  "terminal.log-time": true,
  "terminal.thread-name": true,
  "terminal.source-name": true,
  "terminal.rich-style": true,
  "terminal.shortcuts": [
    { name: "设为白天", command: "time set day" },
    { name: "设为正午", command: "time set noon" },
    { name: "设为晚上", command: "time set night" },
    { name: "和平模式", command: "difficulty peaceful" },
    { name: "简单模式", command: "difficulty easy" },
    { name: "困难模式", command: "difficulty hard" },
  ],
  "code-of-conduct.auto-saving-interval": 2000, // ms
  "monaco.word-wrap": false,
  "monaco.font-size": 13, // px
  "system.language": "zh-cn",
  "system.preview-channel": isPreviewVersion(version),
  "state.sidebar.open": true,
  "state.players.tab": "player-list",
  "state.plugins.tab": "enabled-list",
  "state.terminal.history": [],
  "state.code-of-conduct.current-editing": undefined,
  "state.paper-config.current-editing": "bukkit"
};

let cachedSettings: SettingsStorageType | null = null;

export const monacoSettingsOptions: EditorOptionsType = {
  wordWrap: getSettings("monaco.word-wrap") ? "on" : "off",
  fontSize: getSettings("monaco.font-size"),
  unicodeHighlight: {
    ambiguousCharacters: false
  },
  quickSuggestions: true,
  wordBasedSuggestions: "currentDocument",
  fontFamily: "googleSansCode"
};

function cloneSettings(settings: SettingsStorageType): SettingsStorageType {
  return JSON.parse(JSON.stringify(settings));
}

function parseSettings(settingsStr: string): SettingsStorageType {
  const settings = JSON.parse(settingsStr);
  for(const key in defaultSettings) {
    if(settings[key] === undefined) {
      settings[key] = defaultSettings[key as keyof SettingsStorageType];
    }
  }

  // To be compatible with older versions of `map.render-settings`
  settings["map.render-settings"] = {
    ...defaultSettings["map.render-settings"],
    ...settings["map.render-settings"]
  };

  return settings;
}

function getSettingsStorage(): SettingsStorageType {
  if(cachedSettings) return cachedSettings;

  let storage: Storage;
  try {
    storage = getLocalStorage();
  } catch {
    cachedSettings = cloneSettings(defaultSettings);
    return cachedSettings;
  }

  const settingsStr = storage.getItem(storageKey);
  if(!settingsStr) {
    const defaults = cloneSettings(defaultSettings);
    storage.setItem(storageKey, JSON.stringify(defaults));
    cachedSettings = defaults;
    return defaults;
  }
  
  const settings = parseSettings(settingsStr);

  // Write back only when the merge above actually changed the stored snapshot
  const mergedSettingsStr = JSON.stringify(settings);
  if(mergedSettingsStr !== settingsStr) {
    storage.setItem(storageKey, mergedSettingsStr);
  }

  cachedSettings = settings;
  return settings;
}

export function getSettings<K extends keyof SettingsStorageType>(key: K): SettingsStorageType[K] {
  return getSettingsStorage()[key];
}

export function changeSettings<K extends keyof SettingsStorageType>(key: K, value: SettingsStorageType[K]) {
  const storage = getLocalStorage();
  // Re-read before writing so a stale cache cannot clobber changes saved by other tabs
  const settingsStr = storage.getItem(storageKey);
  const settings = settingsStr ? parseSettings(settingsStr) : cloneSettings(defaultSettings);
  settings[key] = value;
  storage.setItem(storageKey, JSON.stringify(settings));
  cachedSettings = settings;
}

export function resetSettings() {
  const defaults = cloneSettings(defaultSettings);
  getLocalStorage().setItem(storageKey, JSON.stringify(defaults));
  cachedSettings = defaults;
}

if(typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if(event.key === storageKey) cachedSettings = null;
  });
}

import type { Editor, OnMount } from "@monaco-editor/react";
import type { ServerGamerules } from "./gamerules";

export type ArrayItem<A> = A extends (infer T)[] ? T : never;
export type SetState<T> = React.Dispatch<React.SetStateAction<T>>;

export type APIResponse<T> = {
  code: number
  error: string
} & T;

export type ServerType = "Paper" | "Fabric" | "Forge" | "NeoForge" | "Folia" | "Leaves" | "Pumpkin";

export enum GameMode {
  ADVENTURE = "adventure",
  SURVIVAL = "survival",
  CREATIVE = "creative",
  SPECTATOR = "spectator"
}

export enum Difficulty {
  PEACEFUL = "peaceful",
  EASY = "easy",
  NORMAL = "normal",
  HARD = "hard"
}

export enum Dimension {
  OVERWORLD = "overworld",
  NETHER = "nether",
  THE_END = "the_end"
}

export interface MonitorData {
  cpu: number
  memory: number
  jvmMemory: number
  tps: number
  networkUpload: number
  networkDownload: number
  diskRead: number
  diskWrite: number
}

export interface MonitorHistoryPoint {
  timestamp: number
  durationMs: number
  sampleCount: number
  average: MonitorData
  minimum: MonitorData
  maximum: MonitorData
}

export interface MonitorHistoryResponse {
  from: number
  to: number
  resolutionMs: number
  points: MonitorHistoryPoint[]
}

export interface Save {
  name: string
  displayName: string // base64
  path: string
  size: number
  isPrimaryWorld: boolean
  isLoaded?: boolean
  isSelected: boolean
  defaultGameMode: GameMode
  difficulty: Difficulty
  isDifficultyLocked: boolean
  isHardcore: boolean
  datapacks: Record<string, boolean>
}

export type PermissionLevel = 0 | 1 | 2 | 3 | 4;

export interface Player {
  name: string
  uuid: string
  isOnline: boolean
  isOp: boolean
  permissionLevel?: PermissionLevel
  isBanned: boolean
  gamemode: GameMode
  position: {
    save?: string
    x: number
    y: number
    z: number
  }
  banReason?: string // base64
  isWhitelisted?: boolean
  ping?: number
  ip?: string
  joinTime?: number
}

/** Bot player may not have a name */
export interface UnnamedPlayer extends Player {
  name: never
}

export type EconomyAccount = {
  uuid: string
  name?: string
  isOnline: boolean
} & ({
  status: "AVAILABLE"
  balance: number
  formattedBalance: string
} | {
  status: "NO_ACCOUNT"
});

export interface LuckPermsPlayer {
  uuid: string
  name?: string
  isOnline: boolean
  groups: string[]
}

export interface LuckPermsGroup {
  name: string
  displayName?: string
  weight?: number
}

export interface LuckPermsNode {
  type: string
  key: string
  value: boolean
  contexts: Record<string, string[]>
  expiry?: number // Unix timestamp in seconds
  source?: string
  group?: string
  priority?: number
  text?: string
  weight?: number
}

export interface LuckPermsHolder {
  nodes: LuckPermsNode[]
  inheritedNodes: LuckPermsNode[]
  inheritedGroups: string[]
  contexts: Record<string, string[]>
}

export interface ItemStack {
  /**
   * - `slot !== -1`: Normal item stack
   * - `slot === -1`: Item stack from item explorer
   */
  slot: number
  id: string
  count: number
  snbt?: string
}

export enum InventoryType {
  MAIN = "main",
  EQUIPMENTS = "equipments",
  ENDER_CHEST = "enderChest"
}

export interface InventoryData {
  size: number
  items: ItemStack[]
}

export interface PlayerInventory {
  hash: string
  main: InventoryData
  equipments: InventoryData
  enderChest: InventoryData
}

export type Whitelist = {
  name: string
  uuid: string
}[];

export interface Plugin {
  fileName: string // base64
  name: string
  version?: string
  description?: string // base64
  authors: string[]
  website?: string
  icon?: string
  size: number
  enabled: boolean
  loaded: boolean
}

export interface Extension {
  fileName: string // base64
  extId: string
  name: string
  version: string
  description: string // base64
  author: string
  size: number
  enabled: boolean
  hasWebIndex: boolean
}

export interface ExtensionPage {
  name: string
  url: string
}

export interface ScheduledTask {
  id: string
  name: string // base64
  cron: string
  commands: string[]
  enabled: boolean
}

export interface ActivityData {
  date: string | null // yyyy-MM-dd'T'HH:mm:ss
  players: { name: string, uuid: string }[]
}

export type EditorRefType = Parameters<OnMount>[0];
export type EditorOptionsType = React.ComponentProps<typeof Editor>["options"];

export enum AvatarProvider {
  MINOTAR = "https://minotar.net/avatar/",
  MINEATAR = "https://api.mineatar.io/face/",
  MCHEADS = "https://api.mcheads.org/head/"
}

export enum SkinProvider {
  MINOTAR = "https://minotar.net/skin/",
  MINEATAR = "https://api.mineatar.io/skin/",
  MCHEADS = "https://api.mcheads.org/skin/"
}

// export enum CapeProvider {
//   /** @see https://github.com/crafatar/crafatar/issues/329#issuecomment-3559253664 */
//   CRAFATAR = "https://avatars.cloudhaven.gg/capes/"
// }

export interface CommandShortcut {
  name: string
  command: string
}

/** `/api/terminal/shortcuts` */
export interface TerminalShortcutsResponse {
  shortcuts: Record<string, string>
}

/** `/api/version` */
export interface VersionResponse {
  serverType: ServerType
  version: string
  map: boolean
  mcdr: boolean
  luckPerms: boolean
  economy: boolean
  monitorHistoryEnabled: boolean
  codeOfConduct: boolean
}

/** `/api/info` */
export interface InfoResponse {
  favicon: string | null
  motd: string // base64
  realtimeMotd?: string // base64, Paper only
  port: number
  maxPlayerCount: number
  whitelist: boolean
  uptime: number
  ingameTime: {
    current: number
    doDaylightCycle: boolean
    paused: boolean
    mspt: number
  }
  system: {
    os: string
    arch: string
    cpuName: string
    cpuCore: number
    cpuThread: number
    memory: number
    jvmMemory: number
    gpus: string[]
    java: string
  }
}

/** `/api/control/properties` */
export interface ServerPropertiesResponse {
  properties: string // base64
}

/** `/api/control/code-of-conduct` */
export interface CodeOfConductResponse {
  codeOfConducts: Record<string, string> // base64
}

/** `/api/control/paper-config` */
export interface PaperServerConfigResponse {
  bukkit: string // base64
  spigot: string // base64
  paper: string // base64
  leaves?: string // base64
}

/** `/api/gamerules` */
export interface GamerulesResponse {
  gamerules: ServerGamerules
}

/** `/api/logs` */
export interface LogsResponse {
  logs: string[]
}

/** `/api/saves` */
export interface SavesResponse {
  saves: Save[]
}

/** `/api/saves/{saveName}` */
export interface DownloadSaveResponse {
  download: string
}

/** `/api/players` */
export interface PlayersResponse {
  maxPlayerCount: number
  whitelist: boolean
  defaultOpPermissionLevel?: PermissionLevel
}

/** `/api/economy` */
export interface EconomyResponse {
  provider: string
  currencyUnit: string // Empty string if the provider does not specify a currency unit
  fractionalDigits: number // -1 if the provider does not round amounts
  totalBalance: string
  accounts: EconomyAccount[]
}

/** `/api/luckperms/users` */
export interface LuckPermsUsersResponse {
  users: LuckPermsPlayer[]
}

/** `/api/luckperms/users?groupsOnly=1` */
export interface LuckPermsUserGroupsResponse {
  users: Pick<LuckPermsPlayer, "uuid" | "groups">[]
}

/** `/api/luckperms/users/{uuid}` */
export interface LuckPermsUserResponse {
  user: LuckPermsHolder & {
    uuid: string
    name?: string
    primaryGroup: string
  }
}

/** `/api/luckperms/groups` */
export interface LuckPermsGroupsResponse {
  groups: LuckPermsGroup[]
}

/** `/api/luckperms/groups/{name}` */
export interface LuckPermsGroupResponse {
  group: LuckPermsGroup & LuckPermsHolder
}

/** `/api/whitelist` */
export interface WhitelistResponse {
  whitelist: Whitelist
}

/** `/api/banned-ips` */
export interface BannedIpsResponse {
  bannedIps: string[]
}

/** `/api/plugins` */
export interface PluginsResponse {
  plugins: Plugin[]
  folderPath: string
}

/** `/api/extensions` */
export interface ExtensionsResponse {
  extensions: Extension[]
  folderPath: string
}

/** `/api/extension-res` */
export interface ExtensionPagesResponse {
  pages: ExtensionPage[]
}

/** `/api/tasks` */
export interface TasksResponse {
  tasks: ScheduledTask[]
}

/** `/api/tasks/{id}` */
export interface CreateTaskResponse {
  taskId: string
}

/** `/api/auth/oidc/config` */
export interface OidcConfigResponse {
  enabled: boolean
  displayName?: string
  discoveryUrl?: string
  clientId?: string
}

/** `/api/monitor/activity` */
export interface ActivityResponse {
  activities: ActivityData[]
}

/** `https://api.github.com/repos/opanel-mc/opanel/releases` */
export type GithubReleaseResponse = {
  id: number
  tag_name: string
  name: string
  prerelease: boolean
  published_at: string
  body: string
}[];

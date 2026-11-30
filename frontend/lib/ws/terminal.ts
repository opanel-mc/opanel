import type { ServerType } from "../types";
import { toast } from "sonner";
import { WebSocketClient } from ".";
import { $ } from "../i18n";
import { isPaperSeries, isPumpkin } from "../server-type";

export type ConsoleLogLevel = "INFO" | "WARN" | "ERROR";

export function getLogLevels(info = true, warn = true, error = true): ConsoleLogLevel[] {
  const levels: ConsoleLogLevel[] = [];
  if(info) levels.push("INFO");
  if(warn) levels.push("WARN");
  if(error) levels.push("ERROR");

  return levels;
}

export const consoleLogTypes = ["CHAT", "COMMAND"] as const;
export type ConsoleLogType = (typeof consoleLogTypes)[number];

export function getSupportedConsoleLogTypes(serverType: ServerType): readonly ConsoleLogType[] {
  if(isPumpkin(serverType)) return [];
  return isPaperSeries(serverType) ? consoleLogTypes : ["CHAT"];
}

export function resolveConsoleLogTypes(
  savedTypes: ConsoleLogType[] | null,
  levels: ConsoleLogLevel[],
  supportedTypes: readonly ConsoleLogType[]
): ConsoleLogType[] {
  return savedTypes ?? (levels.includes("INFO") ? [...supportedTypes] : []);
}

export function getConsoleLogType(log: ConsoleLog, supportedTypes: readonly ConsoleLogType[]): ConsoleLogLevel | ConsoleLogType {
  if(log.level !== "INFO" || log.mcdr) return log.level;

  const source = log.source.split(".").at(-1);
  if(supportedTypes.includes("CHAT") && source === "MinecraftServer" && /^(?:\[Not Secure\] )?<\w{1,16}> /.test(log.line)) return "CHAT";
  const isCommandLogger = source === "ServerGamePacketListenerImpl" || source === "PlayerConnection";
  if(supportedTypes.includes("COMMAND") && isCommandLogger && /^\w{1,16} issued server command: \/\S/.test(log.line)) return "COMMAND";
  return log.level;
}

export interface ConsoleLog {
  time: number
  level: ConsoleLogLevel
  thread: string
  source: string
  line: string
  thrownMessage: string | null
  mcdr: boolean
  uuid?: string
}

export type TerminalMessageType = (
  /* server packet */
  "init"
  | "log"
  | "mcdr-log"
  /* client packet */
  | "command"
  /* common packet */
  | "autocomplete"
);

export class TerminalClient extends WebSocketClient<TerminalMessageType> {
  constructor() {
    super("/socket/terminal");
  }

  protected override onOpen() {
    console.log("Terminal connected.");
  }
  
  protected override onClose() {
    console.log("Terminal disconnected.");
  }

  protected override onError(err: Event) {
    console.log("Terminal connection failed. ", err);
    toast.error($("terminal.ws.error"));
  }
}

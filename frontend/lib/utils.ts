import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import locale from "locale-codes";
import { toast } from "sonner";
import { NbtObject, NbtString } from "@/lib/snbt";
import { Dimension, type GameMode, type SetState } from "./types";
import { $ } from "./i18n";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function gameModeToString(gameMode: GameMode) {
  return $(`common.gamemode.${gameMode}`);
}

export function getRandom(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1) + min);
}

export function generateRandomString(length: number): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let result = "";
  for(let i = 0; i < length; i++) {
    result += chars[getRandom(0, chars.length - 1)];
  }
  return result;
}

export function getRandomArrayItem<T>(arr: T[]): T {
  if(arr.length === 0) throw new Error("Array is empty.");
  return arr[getRandom(0, arr.length - 1)];
}

export function getCurrentState<T>(setState: SetState<T>): Promise<T> {
  return new Promise((resolve) => {
    setState((currentState) => {
      resolve(currentState);
      return currentState;
    });
  });
}

/**
 * @example
 * ```ts
 * getInputtedArgumentStr("do hello world", 5); // "he"
 * getInputtedArgumentStr("do hello world", 13); // "worl"
 * ```
 */
export function getInputtedArgumentStr(str: string, cursor: number): string {
  if(cursor < 0 || cursor > str.length) throw new Error("Cursor position is out of the length of the string.");

  const trimmed = str.substring(0, cursor);
  const arr = trimmed.split(" ");
  return arr[arr.length - 1];
}

/**
 * @example
 * ```ts
 * getCurrentArgumentIndex("do hello world", 5); // 2
 * getCurrentArgumentIndex("do hello world", 13); // 3
 * ```
 */
export function getCurrentArgumentIndex(str: string, cursor: number): number {
  if(cursor < 0 || cursor > str.length) throw new Error("Cursor position is out of the length of the string.");

  const trimmed = str.substring(0, cursor);
  const arr = trimmed.split(" ");
  return arr.length;
}

export function objectToMap<V>(obj: Record<string, V>): Map<string, V> {
  const map = new Map<string, V>();
  for(const key in obj) {
    map.set(key, obj[key]);
  }
  return map;
}

export function formatDataSize(bytes: number): string {
  const kb = bytes / 1024;
  const mb = kb / 1024;
  const gb = mb / 1024;
  const tb = gb / 1024;
  const pb = tb / 1024;

  if(tb >= 1024) return `${pb.toFixed(2)} PB`;
  if(gb >= 1024) return `${tb.toFixed(2)} TB`;
  if(mb >= 1024) return `${gb.toFixed(2)} GB`;
  if(kb >= 1024) return `${mb.toFixed(2)} MB`;
  return `${kb.toFixed(2)} KB`;
}

export function stringToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  const binStr = String.fromCharCode(...bytes);
  return btoa(binStr);
}

export function base64ToString(base64: string): string {
  const binStr = atob(base64);
  const bytes = Uint8Array.from(binStr, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function isNumeric(str: string): boolean {
  str = str.trim();
  if(str === "") return false;
  return !Number.isNaN(Number(str));
}

export function validateLocaleCode(localeCode: string): boolean {
  if(localeCode === "") return false;
  return locale.getByTag(localeCode.toLowerCase().replaceAll("_", "-")) !== undefined;
}

/** @see https://stackoverflow.com/questions/5284147/validating-ipv4-addresses-with-regexp */
export function validateIpv4Address(ip: string): boolean {
  return /^((25[0-5]|(2[0-4]|1\d|[1-9]|)\d)\.?\b){4}$/.test(ip);
}

export async function fileToDataUrl(file: File): Promise<string> {
  const reader = new FileReader();
  return new Promise((resolve, reject) => {
    reader.addEventListener("load", () => {
      resolve(reader.result as string);
    });
    reader.addEventListener("error", () => {
      reject(reader.error);
    });
    reader.readAsDataURL(file);
  });
}

export function purifyUnsafeText(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&apos;");
}

export async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function isPreviewVersion(version: string): boolean {
  return version.includes("pre") || version.includes("rc");
}

export function textComponentToString(component: NbtString | NbtObject): string | null {
  if(component instanceof NbtString) {
    return component.value;
  }
  if(component instanceof NbtObject) {
    return component.get<NbtString>("text")?.value ?? null;
  }
  return null;
}

export async function copyToClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (e) {
    // Clipboard API is unavailable on HTTP server addresses.
    const textarea = document.createElement("textarea");
    const activeElement = document.activeElement;
    textarea.value = text;
    textarea.readOnly = true;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";

    try {
      // Radix keeps focus inside the open sheet or dialog.
      const container = activeElement?.closest('[role="dialog"], [role="alertdialog"]') ?? document.body;
      container.appendChild(textarea);
      textarea.focus({ preventScroll: true });
      textarea.select();

      if(document.activeElement !== textarea || !document.execCommand("copy")) {
        throw new Error("Copy failed.");
      }
    } catch (e) {
      toast.error($("common.copy.error"));
      return;
    } finally {
      textarea.remove();
      if(activeElement instanceof HTMLElement) {
        activeElement.focus({ preventScroll: true });
      }
    }
  }
  toast.success($("common.copy.success"));
}

export function getLocalStorage() {
  if(globalThis.window?.localStorage) {
    return globalThis.window.localStorage;
  }
  throw new Error("localStorage is not defined.");
}

export function getDimensionByName(name: string): Dimension {
  switch(name) {
    case "overworld": return Dimension.OVERWORLD;
    case "nether": return Dimension.NETHER;
    case "the_end": return Dimension.THE_END;
    default: return Dimension.OVERWORLD;
  }
}

export function pingValueToColorClassName(ping: number): string {
  return (
    ping! < 100
    ? "text-green-600"
    : (
      ping! < 200
      ? "text-yellow-600"
      : "text-red-700"
    )
  );
}

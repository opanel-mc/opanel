import { toDate } from "date-format-parse";
import { type BulletinItem, type BulletinPayload, bulletinPayloadSchema } from "./schema";
import { getLocalStorage } from "../utils";

const storageKey = "opanel.bulletin";
const maxDismissedKeys = 50;

export interface BulletinStorageState {
  baseUrl?: string
  keyId?: string
  lastCheckedAt?: number
  pollIntervalSec?: number
  dismissedKeys: string[]
  cachedPayload?: BulletinPayload
}

const defaultStorageState: BulletinStorageState = {
  dismissedKeys: [],
};

export function getBulletinReadKey(bulletin: Pick<BulletinItem, "id" | "revision">): string {
  return `${bulletin.id}:${bulletin.revision}`;
}

export function getBulletinStorage(): BulletinStorageState {
  let storage: Storage;
  try {
    storage = getLocalStorage();
  } catch {
    return { ...defaultStorageState, dismissedKeys: [] };
  }

  try {
    const raw = storage.getItem(storageKey);
    if(!raw) return { ...defaultStorageState, dismissedKeys: [] };

    const parsed = JSON.parse(raw) as Partial<BulletinStorageState>;
    return {
      baseUrl: typeof parsed.baseUrl === "string" ? parsed.baseUrl : undefined,
      keyId: typeof parsed.keyId === "string" ? parsed.keyId : undefined,
      lastCheckedAt: typeof parsed.lastCheckedAt === "number" ? parsed.lastCheckedAt : undefined,
      pollIntervalSec: typeof parsed.pollIntervalSec === "number" ? parsed.pollIntervalSec : undefined,
      dismissedKeys: (
        Array.isArray(parsed.dismissedKeys)
        ? parsed.dismissedKeys.filter((item): item is string => typeof item === "string")
        : []
      ),
      cachedPayload: parsed.cachedPayload,
    };
  } catch {
    return { ...defaultStorageState, dismissedKeys: [] };
  }
}

function writeBulletinStorage(state: BulletinStorageState) {
  try {
    getLocalStorage().setItem(storageKey, JSON.stringify(state));
  } catch {
    // Ignore storage errors (e.g. private browsing / quota exceeded)
  }
}

function pruneDismissedKeys(dismissedKeys: string[], cachedPayload?: BulletinPayload): string[] {
  const activeKeys = new Set<string>();
  if(Array.isArray(cachedPayload?.bulletins)) {
    for(const item of cachedPayload.bulletins) {
      if(
        item
        && typeof item === "object"
        && typeof item.id === "string"
        && typeof item.revision === "number"
      ) {
        activeKeys.add(getBulletinReadKey(item));
      }
    }
  }

  const historicalKeys = dismissedKeys.filter((key) => !activeKeys.has(key));
  const excessCount = historicalKeys.length - maxDismissedKeys;
  if(excessCount <= 0) {
    return dismissedKeys;
  }

  const keysToDrop = new Set(historicalKeys.slice(0, excessCount));
  return dismissedKeys.filter((key) => !keysToDrop.has(key));
}

export function markBulletinDismissed(readKey: string) {
  const state = getBulletinStorage();
  const nextKeys = state.dismissedKeys.filter((key) => key !== readKey);
  nextKeys.push(readKey);
  writeBulletinStorage({
    ...state,
    dismissedKeys: pruneDismissedKeys(nextKeys, state.cachedPayload),
  });
}

export function saveBulletinCache(
  baseUrl: string,
  keyId: string,
  payload: BulletinPayload,
  now: number = Date.now()
): {
  payload: BulletinPayload
  accepted: boolean
} {
  const state = getBulletinStorage();
  const existingPayload = (
    state.baseUrl === baseUrl && state.keyId === keyId
    ? bulletinPayloadSchema.safeParse(state.cachedPayload)
    : null
  );

  // Compare server-signed `updatedAt` so local clock rollbacks cannot block cache refreshes
  // and stale out-of-order/mirror responses cannot overwrite a newer published payload.
  if(existingPayload?.success) {
    const existingUpdatedMs = toDate(existingPayload.data.updatedAt).getTime();
    const incomingUpdatedMs = toDate(payload.updatedAt).getTime();
    if(
      !Number.isNaN(existingUpdatedMs)
      && !Number.isNaN(incomingUpdatedMs)
      && existingUpdatedMs > incomingUpdatedMs
    ) {
      return {
        payload: existingPayload.data,
        accepted: false,
      };
    }
  }

  writeBulletinStorage({
    ...state,
    baseUrl,
    keyId,
    lastCheckedAt: now,
    pollIntervalSec: payload.pollIntervalSec,
    dismissedKeys: pruneDismissedKeys(state.dismissedKeys, payload),
    cachedPayload: payload,
  });

  return {
    payload,
    accepted: true,
  };
}

export function getValidCachedPayload(baseUrl: string, keyId: string, now: number = Date.now()): BulletinPayload | null {
  const state = getBulletinStorage();
  if(
    !state.cachedPayload
    || state.baseUrl !== baseUrl
    || state.keyId !== keyId
    || state.lastCheckedAt === undefined
    || state.pollIntervalSec === undefined
  ) {
    return null;
  }

  const elapsedMs = now - state.lastCheckedAt;
  if(elapsedMs < 0 || elapsedMs >= state.pollIntervalSec * 1000) {
    return null;
  }

  const validated = bulletinPayloadSchema.safeParse(state.cachedPayload);
  return validated.success ? validated.data : null;
}

/**
 * Resets cached poll timing (e.g. after a fresh login) while keeping dismissed read records intact.
 */
export function resetBulletinCheckState() {
  const state = getBulletinStorage();
  writeBulletinStorage({
    dismissedKeys: state.dismissedKeys,
  });
}

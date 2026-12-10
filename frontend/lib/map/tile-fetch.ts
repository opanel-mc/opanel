import type { APIResponse } from "../types";
import axios from "axios";

// Sync with `/frontend/lib/api.ts`
const apiUrl = (
  (process.env.NODE_ENV === "development")
  ? `http://localhost:3000` // dev
  : "" // prod
);

// Sync with `/frontend/lib/api.ts`
async function sendGetRequest<R>(route: string, timeout: number): Promise<APIResponse<R>> {
  return (await axios.request({
    method: "get",
    url: apiUrl + route,
    withCredentials: true,
    timeout,
  })).data as APIResponse<R>;
}

// Sync with `/frontend/lib/api.ts`
async function sendPostBlobRequest<T = any>(route: string, body?: T): Promise<Blob> {
  const data = body ? (
    typeof body === "string"
    ? body
    : JSON.stringify(body)
  ) : "";
  
  return (await axios.request({
    method: "post",
    maxBodyLength: Infinity,
    url: apiUrl + route,
    withCredentials: true,
    responseType: "blob",
    headers: { "Content-Type": "text/plain" },
    data
  })).data;
}

export async function fetchAvailableTiles(saveName: string, revalidate = false): Promise<[number, number][] | null> {
  try {
    const { tiles } = await sendGetRequest<{ tiles: [number, number][] }>(
      // The route is cached for a few seconds; a manual refresh must bypass it
      `/api/map/${encodeURIComponent(saveName)}${revalidate ? `?t=${Date.now()}` : ""}`,
      // A hung index request would keep the worker's reload queue blocked forever
      10_000
    );
    return tiles;
  } catch {
    return null;
  }
}

/**
 * Fetch every available tile inside the chunk rectangle spanned by the two
 * opposite corners. The response is an OTILES-formatted binary that bundles
 * multiple .otile tiles; the wasm side decodes it. All failure modes (network
 * error, non-2xx) resolve to `null` so the worker can silently skip.
 */
export async function fetchTilesInRange(
  saveName: string,
  x1: number, z1: number,
  x2: number, z2: number,
): Promise<ArrayBuffer | null> {
  try {
    const blob = await sendPostBlobRequest(
      `/api/map/${encodeURIComponent(saveName)}/tiles-range`,
      { x1, z1, x2, z2 }
    );
    return await blob.arrayBuffer();
  } catch {
    return null;
  }
}

export async function fetchTiles(
  saveName: string,
  coords: [number, number][]
): Promise<ArrayBuffer | null> {
  try {
    const blob = await sendPostBlobRequest(
      `/api/map/${encodeURIComponent(saveName)}/tiles`,
      { tileCoords: coords }
    );
    return await blob.arrayBuffer();
  } catch {
    return null;
  }
}

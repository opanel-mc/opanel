import { sendGetRequest, sendPostBlobRequest } from "@/lib/api";

export async function fetchAvailableTiles(saveName: string): Promise<[number, number][] | null> {
  try {
    const { tiles } = await sendGetRequest<{ tiles: [number, number][] }>(
      `/api/map/${encodeURIComponent(saveName)}`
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

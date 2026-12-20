import axios from "axios";

// Sync with `/frontend/lib/api.ts`
const apiUrl = (
  (process.env.NODE_ENV === "development")
  ? "http://localhost:3000" // dev
  : "" // prod
);

// Sync with `/frontend/lib/api.ts`
async function sendPostBlobRequest<T = any>(route: string, body?: T): Promise<Blob> {
  const data = (
    body
    ? (
      typeof body === "string"
      ? body
      : JSON.stringify(body)
    )
    : ""
  );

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

/** Missing tiles are omitted from the bundle. Only an unavailable map returns null. */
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
  } catch (e) {
    if(
      axios.isAxiosError(e)
      && (e.response?.status === 404 || e.response?.status === 503)
    ) {
      return null;
    }
    throw e;
  }
}

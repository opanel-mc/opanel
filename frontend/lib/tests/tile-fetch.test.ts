import { beforeEach, describe, expect, it, vi } from "vitest";
import { sendGetRequest } from "@/lib/api";
import { fetchAvailableTiles } from "../map/tile-fetch";

vi.mock("@/lib/api", () => ({
  sendGetRequest: vi.fn(),
  sendPostBlobRequest: vi.fn()
}));

describe("fetchAvailableTiles", () => {
  beforeEach(() => {
    vi.mocked(sendGetRequest).mockReset();
  });

  it("returns the tile list without a cache-busting parameter by default", async () => {
    vi.mocked(sendGetRequest).mockResolvedValue({ tiles: [[1, 2]] } as never);

    await expect(fetchAvailableTiles("world")).resolves.toEqual([[1, 2]]);
    expect(sendGetRequest).toHaveBeenCalledWith("/api/map/world", true, expect.any(AbortSignal));
  });

  it("appends a timestamp when revalidating", async () => {
    vi.mocked(sendGetRequest).mockResolvedValue({ tiles: [] } as never);

    await fetchAvailableTiles("world", true);
    expect(sendGetRequest).toHaveBeenCalledWith(
      expect.stringMatching(/^\/api\/map\/world\?t=\d+$/),
      true,
      expect.any(AbortSignal)
    );
  });

  it("returns null when the request fails", async () => {
    vi.mocked(sendGetRequest).mockRejectedValue(new Error("404"));

    await expect(fetchAvailableTiles("world")).resolves.toBeNull();
  });
});

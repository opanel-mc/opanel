import { beforeEach, describe, expect, it, vi } from "vitest";
import axios from "axios";
import { fetchAvailableTiles } from "../map/tile-fetch";

vi.mock("axios", () => ({
  default: {
    request: vi.fn()
  }
}));

describe("fetchAvailableTiles", () => {
  beforeEach(() => {
    vi.mocked(axios.request).mockReset();
  });

  it("returns the tile list without a cache-busting parameter by default", async () => {
    vi.mocked(axios.request).mockResolvedValue({ data: { tiles: [[1, 2]] } });

    await expect(fetchAvailableTiles("world")).resolves.toEqual([[1, 2]]);
    expect(axios.request).toHaveBeenCalledWith({
      method: "get",
      url: "/api/map/world",
      withCredentials: true,
      timeout: 10_000
    });
  });

  it("appends a timestamp when revalidating", async () => {
    vi.mocked(axios.request).mockResolvedValue({ data: { tiles: [] } });

    await fetchAvailableTiles("world", true);
    expect(axios.request).toHaveBeenCalledWith({
      method: "get",
      url: expect.stringMatching(/^\/api\/map\/world\?t=\d+$/),
      withCredentials: true,
      timeout: 10_000
    });
  });

  it("returns null when the request fails", async () => {
    vi.mocked(axios.request).mockRejectedValue(new Error("404"));

    await expect(fetchAvailableTiles("world")).resolves.toBeNull();
  });
});

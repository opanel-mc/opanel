import type { Viewport } from "./tile-worker-protocol";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

vi.mock("@/wasm-lib/pkg/wasm_lib.js", () => ({
  initSync: vi.fn(),
  init_panic_hook: vi.fn(),
  // Every bundle decodes to one tile at chunk (0, 0)
  render_tile_bundle_rgba: vi.fn(() => ({
    len: () => 1,
    x_at: () => 0,
    z_at: () => 0,
    rgba_at: () => new Uint8Array(16 * 16 * 4),
  })),
}));

vi.mock("./tile-fetch", () => ({
  fetchAvailableTiles: vi.fn(async () => [[0, 0], [1, 0]]),
  fetchTiles: vi.fn(async () => new ArrayBuffer(0)),
  fetchTilesInRange: vi.fn(async () => new ArrayBuffer(0)),
}));

class FakeOffscreenCanvas {
  width = 0;
  height = 0;
  getContext() {
    return {
      fillRect: vi.fn(),
      drawImage: vi.fn(),
      clearRect: vi.fn(),
      imageSmoothingEnabled: true,
      fillStyle: "",
    };
  }
}

class FakeImageData {
  constructor(_data: Uint8ClampedArray, _w: number, _h: number) {}
}

const tileFetch = await import("./tile-fetch");

function viewport(xMin: number, xMax: number, zMin: number, zMax: number): Viewport {
  return {
    generation: 0,
    camera: { x: 0, z: 0 },
    zoom: 1,
    viewportPx: { width: 256, height: 256 },
    tileBounds: { xMin, xMax, zMin, zMax },
  };
}

beforeAll(() => {
  vi.stubGlobal("OffscreenCanvas", FakeOffscreenCanvas);
  vi.stubGlobal("ImageData", FakeImageData);
  vi.stubGlobal("createImageBitmap", async () => ({ close: () => {} }));
  vi.spyOn(self, "postMessage").mockImplementation(() => {});
});

afterEach(() => {
  vi.clearAllMocks();
});

// Importing the worker registers its message handler on `self`
await import("./tile-worker");

function send(data: object) {
  return (self as any).onmessage({ data });
}

it("only requests the missing tiles of the viewport, not the whole rectangle", async () => {
  await send({
    type: "init",
    canvas: new FakeOffscreenCanvas(),
    saveName: "world",
    wasmModule: new ArrayBuffer(0),
    settings: { biomeColoring: false, renderShadows: false, showPlayers: false, debugMode: false },
  });

  // First viewport loads tile (0, 0)
  await send({ type: "requestTiles", viewport: viewport(0, 0, 0, 0) });
  await vi.waitFor(() => {
    expect(vi.mocked(self.postMessage)).toHaveBeenCalledWith({ type: "tilesLoaded", value: 1 });
  });
  await new Promise((resolve) => setTimeout(resolve, 0));

  // Panning one column: only (1, 0) is new
  await send({ type: "requestTiles", viewport: viewport(0, 1, 0, 0) });
  await vi.waitFor(() => {
    expect(tileFetch.fetchTiles).toHaveBeenLastCalledWith("world", [[1, 0]]);
  });
  expect(tileFetch.fetchTilesInRange).not.toHaveBeenCalled();

  // A tile rendered after the initial index must also be requested.
  await new Promise((resolve) => setTimeout(resolve, 0));
  await send({ type: "requestTiles", viewport: viewport(0, 2, 0, 0) });
  await vi.waitFor(() => {
    expect(tileFetch.fetchTiles).toHaveBeenLastCalledWith("world", [[1, 0], [2, 0]]);
  });
});

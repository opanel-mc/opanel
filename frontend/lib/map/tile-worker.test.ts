import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { render_tile_bundle_rgba } from "@/wasm-lib/pkg/wasm_lib.js";
import { fetchAvailableTiles, fetchTilesInRange } from "./tile-fetch";

vi.mock("@/wasm-lib/pkg/wasm_lib.js", () => ({
  initSync: vi.fn(),
  init_panic_hook: vi.fn(),
  render_tile_bundle_rgba: vi.fn(),
}));

vi.mock("./tile-fetch", () => ({
  fetchAvailableTiles: vi.fn(),
  fetchTiles: vi.fn(),
  fetchTilesInRange: vi.fn(),
}));

class FakeOffscreenCanvas {
  width: number;
  height: number;
  private readonly ctx = {
    imageSmoothingEnabled: true,
    fillStyle: "",
    fillRect: vi.fn(),
    drawImage: vi.fn(),
    clearRect: vi.fn(),
  };
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }
  getContext() {
    return this.ctx;
  }
}

class FakeImageData {
  constructor(public data: Uint8ClampedArray, public width: number, public height: number) {}
}

describe("tile worker bitmap lifecycle", () => {
  const createdBitmaps: { closed: boolean; close: () => void }[] = [];

  beforeAll(async () => {
    vi.stubGlobal("OffscreenCanvas", FakeOffscreenCanvas);
    vi.stubGlobal("ImageData", FakeImageData);
    vi.stubGlobal("createImageBitmap", vi.fn(async () => {
      const bitmap = {
        closed: false,
        close() {
          this.closed = true;
        },
      };
      createdBitmaps.push(bitmap);
      return bitmap;
    }));
    (self as unknown as { postMessage: unknown }).postMessage = vi.fn();
    await import("./tile-worker");
  });

  beforeEach(() => {
    createdBitmaps.length = 0;
    vi.mocked(fetchAvailableTiles).mockResolvedValue([[0, 0]]);
    vi.mocked(fetchTilesInRange).mockResolvedValue(new ArrayBuffer(0));
    vi.mocked(render_tile_bundle_rgba).mockReturnValue({
      len: () => 1,
      x_at: () => 0,
      z_at: () => 0,
      rgba_at: () => new Uint8Array(16 * 16 * 4),
    } as unknown as ReturnType<typeof render_tile_bundle_rgba>);
  });

  it("closes a decoded tile bitmap once it has been drawn into the macro canvas", async () => {
    const onmessage = (self as unknown as { onmessage: (e: MessageEvent) => Promise<void> }).onmessage;
    const canvas = new FakeOffscreenCanvas(64, 64);
    const viewport = {
      generation: 1,
      camera: { x: 0, z: 0 },
      zoom: 1,
      viewportPx: { width: 64, height: 64 },
      tileBounds: { xMin: 0, xMax: 0, zMin: 0, zMax: 0 },
    };

    await onmessage({
      data: { type: "init", canvas, saveName: "world", wasmModule: new ArrayBuffer(0), settings: { biomeColoring: false, renderShadows: false, showPlayers: false, debugMode: false } },
    } as unknown as MessageEvent);
    await onmessage({ data: { type: "requestTiles", viewport } } as unknown as MessageEvent);

    await vi.waitFor(() => expect(createdBitmaps.length).toBe(1));
    await vi.waitFor(() => expect(createdBitmaps[0].closed).toBe(true));
  });
});

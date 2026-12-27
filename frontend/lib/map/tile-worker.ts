import type {
  ChunksFlushMessage,
  InitMessage,
  MainToWorker,
  RefreshMessage,
  RenderSettings,
  RequestTilesMessage,
  SetFpsReportingMessage,
  SetSettingsMessage,
  Viewport,
  ViewportMessage,
  WorkerToMain,
} from "./tile-worker-protocol";
import axios from "axios";
import {
  initSync,
  init_panic_hook,
  render_tile_bundle_rgba,
} from "@/wasm-lib/pkg/wasm_lib.js";
import { fetchTiles } from "./tile-fetch";
import { mapProjection, TILE_BLOCKS } from "./projection";

const MACRO_BLOCKS_PER_TILE = 16;
const MACRO_PX = MACRO_BLOCKS_PER_TILE * TILE_BLOCKS;
const BASE_COLOR = "#222";
const FPS_WINDOW_MS = 1000;
const FPS_REPORT_INTERVAL_MS = 200;

function getTileKey(save: string, x: number, z: number): string {
  return `${save}/${x}.${z}`;
}

class TileWorker {
  private canvas: OffscreenCanvas | null = null;
  private ctx: OffscreenCanvasRenderingContext2D | null = null;
  private saveName = "";
  private currentViewport: Viewport | null = null;
  // Bumped when the tile cache is invalidated; stale downloads must not repopulate it
  private cacheGeneration = 0;
  // Flushed tile coordinates waiting for an in-flight download to release them
  private readonly pendingTilesToReload = new Map<string, [number, number]>();
  private settings!: RenderSettings;

  private readonly loadedTiles = new Set<string>();
  private readonly macroCanvases = new Map<string, OffscreenCanvas>();
  private readonly inflight = new Set<string>();

  private pendingFrame: number | null = null;
  private readonly frameTimes: number[] = [];
  private fpsReportTimer: NodeJS.Timeout | null = null;

  constructor() {
    self.onmessage = ({ data }: MessageEvent<MainToWorker>) => {
      switch(data.type) {
        case "init":
          return this.handleInit(data);
        case "setSettings":
          return this.handleSetSettings(data);
        case "setFpsReporting":
          return this.handleSetFpsReporting(data);
        case "viewport":
          return this.handleViewport(data);
        case "requestTiles":
          return this.handleRequestTiles(data);
        case "refresh":
          return this.handleRefresh(data);
        case "chunksFlush":
          return this.handleChunksFlush(data);
      }
    };
  }

  private static inBounds(viewport: Viewport, x: number, z: number): boolean {
    return (
      x >= viewport.tileBounds.xMin && x <= viewport.tileBounds.xMax
      && z >= viewport.tileBounds.zMin && z <= viewport.tileBounds.zMax
    );
  }

  private handleInit(msg: InitMessage) {
    this.canvas = msg.canvas;
    this.ctx = this.canvas.getContext("2d");
    this.saveName = msg.saveName;
    if(msg.settings) this.settings = msg.settings;
    if(this.ctx) this.ctx.imageSmoothingEnabled = false;
    initSync({ module: new Uint8Array(msg.wasmModule) });
    init_panic_hook();

    self.postMessage({ type: "ready" } satisfies WorkerToMain);
  }

  private handleSetSettings({ settings }: SetSettingsMessage) {
    this.settings = settings;

    this.loadedTiles.clear();
    this.macroCanvases.clear();

    if(this.currentViewport) {
      this.render(this.currentViewport);
      this.loadTilesInBounds(this.currentViewport);
    }
  }

  private handleSetFpsReporting({ enabled }: SetFpsReportingMessage) {
    if(enabled && !this.fpsReportTimer) {
      this.fpsReportTimer = setInterval(() => this.reportFps(), FPS_REPORT_INTERVAL_MS);
    } else if(!enabled && this.fpsReportTimer) {
      clearInterval(this.fpsReportTimer);
      this.fpsReportTimer = null;
      this.frameTimes.length = 0;
    }
  }

  private handleViewport({ viewport }: ViewportMessage) {
    this.currentViewport = viewport;
    this.render(viewport);
  }

  private handleRequestTiles({ viewport }: RequestTilesMessage) {
    this.currentViewport = viewport;
    this.render(viewport);
    this.loadTilesInBounds(viewport);
  }

  private handleRefresh({ viewport }: RefreshMessage) {
    this.cacheGeneration++;
    this.loadedTiles.clear();
    this.macroCanvases.clear();
    this.inflight.clear();

    this.currentViewport = viewport;
    this.render(viewport);
    this.loadTilesInBounds(viewport);
    this.reloadPendingTiles();
  }

  private handleChunksFlush({ flushedChunks }: ChunksFlushMessage) {
    if(!this.currentViewport) return;

    const chunksToReload = flushedChunks.filter(([chunkX, chunkZ]) => (
      TileWorker.inBounds(this.currentViewport!, chunkX, chunkZ)
    ));

    this.forceLoadTiles(chunksToReload);
  }

  private loadTilesInBounds(viewport: Viewport) {
    const { xMin, xMax, zMin, zMax } = viewport.tileBounds;

    const pendingKeys: string[] = [];
    const pendingCoords: [number, number][] = [];
    for(let z = zMin; z <= zMax; z++) {
      for(let x = xMin; x <= xMax; x++) {
        const key = getTileKey(this.saveName, x, z);
        if(this.loadedTiles.has(key) || this.inflight.has(key)) continue;

        pendingKeys.push(key);
        pendingCoords.push([x, z]);
      }
    }
    this.requestTiles(pendingKeys, pendingCoords, true);
  }

  private forceLoadTiles(tileCoords: [number, number][]) {
    const pendingKeys: string[] = [];
    const coords: [number, number][] = [];
    for(const [x, z] of tileCoords) {
      const key = getTileKey(this.saveName, x, z);
      if(this.inflight.has(key)) {
        this.pendingTilesToReload.set(key, [x, z]);
        continue;
      }

      pendingKeys.push(key);
      coords.push([x, z]);
    }
    this.requestTiles(pendingKeys, coords, false);
  }

  private async requestTiles(pendingKeys: string[], coords: [number, number][], useCache: boolean) {
    if(pendingKeys.length === 0) return;

    const generation = this.cacheGeneration;
    for(const key of pendingKeys) {
      this.inflight.add(key);
    }

    try {
      const bytes = await fetchTiles(this.saveName, coords);
      if(generation !== this.cacheGeneration) return;
      if(bytes === null) {
        if(useCache) self.postMessage({ type: "mapUnavailable" } satisfies WorkerToMain);
        return;
      }

      await this.cacheTileBundle(bytes, useCache, generation);
    } catch (e) {
      if(generation === this.cacheGeneration && useCache) {
        self.postMessage({
          type: "mapError",
          status: axios.isAxiosError(e) ? e.response?.status ?? e.status : undefined,
          message: e instanceof Error ? e.message : String(e),
        } satisfies WorkerToMain);
      }
    } finally {
      if(generation === this.cacheGeneration) {
        for(const key of pendingKeys) {
          this.inflight.delete(key);
        }
      } else if(!useCache) {
        // A flush can precede the server-side render. Retry if a refresh interrupted it.
        this.forceLoadTiles(coords);
      }
      this.reloadPendingTiles();
    }
  }

  /** Retry flushed coordinates once the downloads blocking them have finished. */
  private reloadPendingTiles() {
    if(this.pendingTilesToReload.size === 0) return;

    const coords: [number, number][] = [];
    for(const [key, coord] of this.pendingTilesToReload) {
      if(this.inflight.has(key)) continue;
      this.pendingTilesToReload.delete(key);
      coords.push(coord);
    }
    if(coords.length > 0) {
      this.forceLoadTiles(coords);
    }
  }

  private async cacheTileBundle(bytes: ArrayBuffer, useCache: boolean, generation: number) {
    const bundle = render_tile_bundle_rgba(
      new Uint8Array(bytes),
      this.settings.biomeColoring,
      this.settings.renderShadows,
    );
    const count = bundle.len();
    for(let i = 0; i < count; i++) {
      if(generation !== this.cacheGeneration) return;

      const x = bundle.x_at(i);
      const z = bundle.z_at(i);
      const key = getTileKey(this.saveName, x, z);
      if(useCache && this.loadedTiles.has(key)) continue;

      const rgba = bundle.rgba_at(i);
      const clamped = new Uint8ClampedArray(rgba);
      const imageData = new ImageData(clamped, TILE_BLOCKS, TILE_BLOCKS);
      const bitmap = await createImageBitmap(imageData);
      if(generation !== this.cacheGeneration) {
        bitmap.close();
        return;
      }

      let stamped: boolean;
      try {
        stamped = this.stampTileIntoMacro(x, z, bitmap);
      } finally {
        // drawImage copies the pixels into the macro canvas, so the GPU bitmap can be released now
        bitmap.close();
      }
      if(!stamped) continue;

      this.loadedTiles.add(key);
      if(
        this.pendingFrame === null
        && this.currentViewport
        && TileWorker.inBounds(this.currentViewport, x, z)
      ) {
        this.pendingFrame = requestAnimationFrame(() => {
          this.pendingFrame = null;
          if(this.currentViewport) this.render(this.currentViewport);
        });
      }
    }
  }

  private render(viewport: Viewport) {
    if(!this.canvas || !this.ctx) return;

    if(this.pendingFrame !== null) {
      cancelAnimationFrame(this.pendingFrame);
      this.pendingFrame = null;
    }
    if(this.fpsReportTimer) this.frameTimes.push(performance.now());

    const {
      width, 
      height, 
      tilePx, 
      originX, 
      originY 
    } = mapProjection(viewport);
    let resized = false;
    if(this.canvas.width !== width) {
      this.canvas.width = width;
      resized = true;
    }
    if(this.canvas.height !== height) {
      this.canvas.height = height;
      resized = true;
    }
    if(resized) this.ctx.imageSmoothingEnabled = false;

    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    const macroBlockPx = MACRO_BLOCKS_PER_TILE * tilePx;
    const mxMin = Math.floor(viewport.tileBounds.xMin / MACRO_BLOCKS_PER_TILE);
    const mxMax = Math.floor(viewport.tileBounds.xMax / MACRO_BLOCKS_PER_TILE);
    const mzMin = Math.floor(viewport.tileBounds.zMin / MACRO_BLOCKS_PER_TILE);
    const mzMax = Math.floor(viewport.tileBounds.zMax / MACRO_BLOCKS_PER_TILE);

    for(let mz = mzMin; mz <= mzMax; mz++) {
      for(let mx = mxMin; mx <= mxMax; mx++) {
        const macro = this.macroCanvases.get(getTileKey(this.saveName, mx, mz));
        if(!macro) continue;
        // Round both edges so adjacent macros share an exact pixel boundary;
        // raw fractional positions leave 1px seams at non-integer zoom levels.
        const x0 = Math.round(originX + mx * macroBlockPx);
        const y0 = Math.round(originY + mz * macroBlockPx);
        const x1 = Math.round(originX + (mx + 1) * macroBlockPx);
        const y1 = Math.round(originY + (mz + 1) * macroBlockPx);
        this.ctx.drawImage(
          macro, 
          x0, 
          y0, 
          x1 - x0, 
          y1 - y0
        );
      }
    }
  }

  private getOrCreateMacro(mx: number, mz: number): OffscreenCanvas {
    const key = getTileKey(this.saveName, mx, mz);
    let macro = this.macroCanvases.get(key);
    if(!macro) {
      macro = new OffscreenCanvas(MACRO_PX, MACRO_PX);
      const mctx = macro.getContext("2d");
      if(mctx) mctx.imageSmoothingEnabled = false;
      this.macroCanvases.set(key, macro);
    }
    return macro;
  }

  private stampTileIntoMacro(x: number, z: number, bitmap: ImageBitmap): boolean {
    const mx = Math.floor(x / MACRO_BLOCKS_PER_TILE);
    const mz = Math.floor(z / MACRO_BLOCKS_PER_TILE);
    const localX = x - mx * MACRO_BLOCKS_PER_TILE;
    const localZ = z - mz * MACRO_BLOCKS_PER_TILE;
    const macro = this.getOrCreateMacro(mx, mz);
    const mctx = macro.getContext("2d");
    if(!mctx) return false;

    mctx.fillStyle = BASE_COLOR;
    mctx.fillRect(localX * TILE_BLOCKS, localZ * TILE_BLOCKS, TILE_BLOCKS, TILE_BLOCKS);
    mctx.drawImage(bitmap, localX * TILE_BLOCKS, localZ * TILE_BLOCKS);
    return true;
  }

  private reportFps() {
    const cutoff = performance.now() - FPS_WINDOW_MS;
    while(this.frameTimes.length > 0 && this.frameTimes[0] < cutoff) {
      this.frameTimes.shift();
    }
    // Reuse the FPS timer to avoid sending a debug update for every tile.
    self.postMessage({ type: "tilesLoaded", value: this.loadedTiles.size } satisfies WorkerToMain);
    self.postMessage({ type: "fps", value: this.frameTimes.length } satisfies WorkerToMain);
  }
}

new TileWorker();

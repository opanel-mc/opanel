"use client";

import type { MainToWorker, MapErrorMessage, RenderSettings, WorkerToMain } from "@/lib/map/tile-worker-protocol";
import type { PlayerMoveData } from "@/lib/ws/players";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type PointerEvent,
  type WheelEvent,
} from "react";
import MapTileWorker from "@/lib/map/tile-worker?worker";
import wasmUrl from "@/wasm-lib/pkg/wasm_lib_bg.wasm?url";
import {
  DEFAULT_ZOOM, 
  MAX_ZOOM, 
  MIN_ZOOM, 
  ZOOM_DECIMALS, 
  useMapTiles 
} from "@/hooks/use-map-tiles";
import { useLatestRef } from "@/hooks/use-latest-ref";
import { useWebSocket } from "@/hooks/use-websocket";
import { type ChunksFlushedPayload, MapClient } from "@/lib/ws/map";
import { PlayerAvatar } from "@/components/player-avatar";
import { mapProjection, TILE_BLOCKS } from "@/lib/map/projection";
import { cn } from "@/lib/utils";
import { minecraftAE } from "@/lib/fonts";

export interface MapCanvasHandle {
  zoomIn: () => void
  zoomOut: () => void
  setCenter: (coord: { x: number, z: number }) => void
  getCenter: () => { x: number, z: number }
  refresh: () => void
}

interface MapCanvasProps {
  save: string
  settings: RenderSettings
  players?: PlayerMoveData[]
  onCoordChange?: (coord: { x: number, z: number } | null) => void
  onFpsChange?: (fps: number) => void
  onTilesLoadedChange?: (count: number) => void
  onZoomChange?: (zoom: number) => void
  onResize?: (width: number, height: number) => void
  onLoad?: () => void
  onMapUnavailable?: () => void
  onMapError?: (error: MapErrorMessage) => void
}

const MapCanvas = forwardRef<MapCanvasHandle, MapCanvasProps>(function MapCanvas({
  save,
  settings,
  players,
  onCoordChange,
  onFpsChange,
  onTilesLoadedChange,
  onZoomChange,
  onResize,
  onLoad,
  onMapUnavailable,
  onMapError
}, ref) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const dragRef = useRef({ active: false, lastX: 0, lastY: 0 });
  const settingsRef = useRef(settings);
  const onFpsChangeRef = useLatestRef(onFpsChange);
  const onTilesLoadedChangeRef = useLatestRef(onTilesLoadedChange);
  const onZoomChangeRef = useLatestRef(onZoomChange);
  const onResizeRef = useLatestRef(onResize);
  const onLoadRef = useLatestRef(onLoad);
  const onMapUnavailableRef = useLatestRef(onMapUnavailable);
  const onMapErrorRef = useLatestRef(onMapError);
  const saveRef = useLatestRef(save);
  const client = useWebSocket(MapClient);
  const showPlayers = players !== undefined;
  const [projection, setProjection] = useState<ReturnType<typeof mapProjection> | null>(null);

  const {
    viewportRef,
    postViewport,
    postRequestTiles,
    setViewportSize,
    refresh,
  } = useMapTiles({
    postWorkerMessage: (msg) => {
      workerRef.current?.postMessage(msg);
      if(showPlayers && "viewport" in msg) {
        setProjection(mapProjection(msg.viewport));
      }
    },
  });

  useEffect(() => {
    if(showPlayers) postViewport();
  }, [showPlayers, postViewport]);

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    dragRef.current.active = true;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const reportCoord = (e: PointerEvent<HTMLDivElement>) => {
    if(!onCoordChange) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const {
      width, 
      height, 
      zoom, 
      originX, 
      originY 
    } = mapProjection(viewportRef.current);
    if(!width || !height || !rect.width || !rect.height) return;

    const px = (e.clientX - rect.left) * width / rect.width;
    const py = (e.clientY - rect.top) * height / rect.height;
    onCoordChange({ x: (px - originX) / zoom, z: (py - originY) / zoom });
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if(dragRef.current.active) {
      const dx = e.clientX - dragRef.current.lastX;
      const dy = e.clientY - dragRef.current.lastY;
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastY = e.clientY;
      const tilePx = viewportRef.current.zoom * TILE_BLOCKS;
      viewportRef.current.camera.x -= dx / tilePx;
      viewportRef.current.camera.z -= dy / tilePx;
      postViewport();
    }

    reportCoord(e);
  };

  const handlePointerLeave = () => {
    onCoordChange?.(null);
  };

  const handlePointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    const wasDragging = dragRef.current.active;
    dragRef.current.active = false;
    if(e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if(wasDragging) postRequestTiles();
  };

  const applyZoom = (factor: number, anchorPx: number, anchorPy: number) => {
    const oldZoom = viewportRef.current.zoom;
    const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, oldZoom * factor));
    if(newZoom === oldZoom) return;

    // Keep the world point under the anchor stationary on screen.
    const oldTilePx = oldZoom * TILE_BLOCKS;
    const newTilePx = newZoom * TILE_BLOCKS;
    viewportRef.current.camera.x += anchorPx / oldTilePx - anchorPx / newTilePx;
    viewportRef.current.camera.z += anchorPy / oldTilePx - anchorPy / newTilePx;
    viewportRef.current.zoom = newZoom;
    postRequestTiles();

    onZoomChange?.(newZoom);
  };

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left - rect.width / 2;
    const py = e.clientY - rect.top - rect.height / 2;
    applyZoom(e.deltaY > 0 ? 0.9 : 1.1, px, py);
  };

  // `transferControlToOffscreen` can only be called once per canvas element.
  // Initialize the worker exactly once per mount. Save changes remount the
  // whole component via `key={save}` in the parent, which gives us a fresh
  // canvas and a fresh worker. Settings changes go through a postMessage.
  const initWorker = useCallback(async () => {
    // Skip until we have a save: the page mounts with an empty `save` and only
    // fills it in after fetching the world list. Initializing here would spin
    // up a throwaway worker and consume the canvas's one-shot transfer.
    if(workerRef.current || !canvasRef.current || !save) return;

    const wasmResp = await fetch(wasmUrl);
    const wasmBuffer = await wasmResp.arrayBuffer();
    // return early if one of workerRef and canvasRef is changed while awaiting
    if(workerRef.current || !canvasRef.current) return;

    const offscreen = canvasRef.current.transferControlToOffscreen();

    const worker = new MapTileWorker({ type: "module" });
    workerRef.current = worker;

    worker.onmessage = (e: MessageEvent<WorkerToMain>) => {
      switch(e.data.type) {
        case "ready":
          // First tiles fetch
          postRequestTiles();
          onLoadRef.current?.();
          return;
        case "fps":
          onFpsChangeRef.current?.(e.data.value);
          return;
        case "tilesLoaded":
          onTilesLoadedChangeRef.current?.(e.data.value);
          return;
        case "mapUnavailable":
          onMapUnavailableRef.current?.();
          return;
        case "mapError":
          onMapErrorRef.current?.(e.data);
          return;
      }
    };

    worker.postMessage({
      type: "init",
      canvas: offscreen,
      saveName: save,
      wasmModule: wasmBuffer,
      settings: settingsRef.current,
    }, [offscreen, wasmBuffer]);

    if(settingsRef.current?.debugMode) {
      worker.postMessage({ type: "setFpsReporting", enabled: true } satisfies MainToWorker);
    }
  }, [save, onFpsChangeRef, onTilesLoadedChangeRef, onLoadRef, onMapUnavailableRef, onMapErrorRef, postRequestTiles]);

  const setCenter = (coord: { x: number, z: number }) => {
    viewportRef.current.camera.x = coord.x / TILE_BLOCKS;
    viewportRef.current.camera.z = coord.z / TILE_BLOCKS;
    postRequestTiles();
  };

  const getCenter = () => ({
    x: viewportRef.current.camera.x * TILE_BLOCKS,
    z: viewportRef.current.camera.z * TILE_BLOCKS,
  });

  useImperativeHandle(ref, () => ({
    zoomIn: () => applyZoom(1.1, 0, 0),
    zoomOut: () => applyZoom(0.9, 0, 0),
    setCenter,
    getCenter,
    refresh: () => refresh(),
  }));

  useEffect(() => {
    initWorker();

    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, [initWorker]);

  useEffect(() => {
    onZoomChangeRef.current?.(viewportRef.current.zoom);
  // oxlint-disable-next-line react/exhaustive-deps
  }, []);

  useEffect(() => {
    if(!client) return;

    client.subscribe("chunks-flush", ({ saveName, flushedChunks }: ChunksFlushedPayload) => {
      if(saveName !== saveRef.current) return;

      workerRef.current?.postMessage({ type: "chunksFlush", flushedChunks } satisfies MainToWorker);
    });
  // oxlint-disable-next-line react/exhaustive-deps
  }, [client]);

  const { biomeColoring, renderShadows, debugMode } = settings;
  settingsRef.current = settings;

  useEffect(() => {
    if(!workerRef.current) return;
    workerRef.current.postMessage({ type: "setSettings", settings: settingsRef.current } satisfies MainToWorker);
  }, [biomeColoring, renderShadows]);

  useEffect(() => {
    if(!workerRef.current) return;
    workerRef.current.postMessage({ type: "setFpsReporting", enabled: debugMode } satisfies MainToWorker);
  }, [debugMode]);

  // Resize observer keeps the worker's OffscreenCanvas in sync with the
  // container's CSS box.
  useEffect(() => {
    const containerElem = containerRef.current;
    if(!containerElem) return;

    const resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if(!rect) return;

      setViewportSize(rect.width, rect.height);
      onResizeRef.current?.(rect.width, rect.height);
    });
    resizeObserver.observe(containerElem);

    return () => resizeObserver.disconnect();
  }, [setViewportSize, onResizeRef]);

  const hideName = projection !== null && Number(projection.zoom.toFixed(ZOOM_DECIMALS)) < DEFAULT_ZOOM;

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onPointerLeave={handlePointerLeave}
      onWheel={handleWheel}
      className="relative isolate w-full h-full overflow-clip touch-none cursor-grab active:cursor-grabbing select-none">
      <canvas ref={canvasRef} className="w-full h-full block image-pixelated"/>

      {/** Player avatars (Realtime player positions) */}
      {projection && players?.map(({ uuid, name, position }) => {
        const {
          width, 
          height, 
          zoom, 
          originX, 
          originY 
        } = projection;
        const x = originX + position.x * zoom;
        const z = originY + position.z * zoom;
        if(!width || !height || x < 0 || x > width || z < 0 || z > height) return null;

        return (
          <div
            key={uuid}
            onDragStart={(e) => e.preventDefault()}
            tabIndex={hideName ? 0 : undefined}
            className={cn(
              "absolute flex flex-col items-center gap-0.5 -translate-x-1/2 -translate-y-full hover:z-10 focus:z-10 group/player-marker",
              hideName && "pointer-events-none"
            )}
            style={{ left: `${x / width * 100}%`, top: `${z / height * 100}%` }}>
            <span className={cn(
              "pointer-events-none pt-0.5 pl-1 pr-0.5 rounded-xs bg-black/60 text-xs text-white shadow-sm",
              minecraftAE.className,
              hideName && "invisible group-hover/player-marker:visible group-focus/player-marker:visible"
            )}>
              {name}
            </span>
            <PlayerAvatar name={name} className={cn("size-6 shadow-md", hideName ? "pointer-events-auto" : "pointer-events-none")}/>
          </div>
        );
      })}
    </div>
  );
});

export default MapCanvas;

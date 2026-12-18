"use client";

import type { Player, Save, SavesResponse } from "@/lib/types";
import type { MapCanvasHandle } from "./map-canvas";
import type { RenderSettings } from "@/lib/map/tile-worker-protocol";
import type { PlayerMoveData } from "@/lib/ws/players";
import dynamic from "next/dynamic";
import { type PropsWithChildren, useEffect, useRef, useState } from "react";
import { House, MapPinned, Minus, Plus, RotateCw, Search, Settings, Users } from "lucide-react";
import { toast } from "sonner";
import { SubPage } from "../sub-page";
import { ButtonGroup } from "@/components/ui/button-group";
import { Button } from "@/components/ui/button";
import { PlayerAvatar } from "@/components/player-avatar";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { googleSansCode } from "@/lib/fonts";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger
} from "@/components/ui/popover";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { sendGetRequest, toastError } from "@/lib/api";
import { $ } from "@/lib/i18n";
import { changeSettings, getSettings } from "@/lib/settings";
import { DEFAULT_ZOOM } from "@/hooks/use-map-tiles";
import { useIsMobile } from "@/hooks/use-mobile";
import { PlayersClient } from "@/lib/ws/players";
import { emitter } from "@/lib/emitter";
import { serverType } from "@/lib/global";
import { isPumpkin } from "@/lib/server-type";
import { CoordDialog } from "./coord-dialog";

const MapCanvas = dynamic(() => import("./map-canvas"), { ssr: false });

function MapSettingsPopover({
  children,
  asChild,
  settings,
  onSettingsChange,
}: PropsWithChildren<{
  asChild?: boolean
  settings: RenderSettings
  onSettingsChange: (newSettings: RenderSettings) => void
}>) {
  return (
    <Popover>
      <PopoverTrigger asChild={asChild}>{children}</PopoverTrigger>
      <PopoverContent align="end" className="w-xs mb-1 bg-accent">
        <PopoverHeader className="mb-4">
          <PopoverTitle>{$("map.settings.title")}</PopoverTitle>
          <PopoverDescription>
            {$("map.settings.description")}
          </PopoverDescription>
        </PopoverHeader>
        <FieldGroup className="gap-4">
          <Field orientation="horizontal">
            <FieldLabel>{$("map.settings.biome-coloring")}</FieldLabel>
            <Switch
              checked={settings.biomeColoring}
              onCheckedChange={(checked) => onSettingsChange({ ...settings, biomeColoring: checked })}/>
          </Field>
          <Field orientation="horizontal">
            <FieldLabel>{$("map.settings.render-shadows")}</FieldLabel>
            <Switch
              checked={settings.renderShadows}
              onCheckedChange={(checked) => onSettingsChange({ ...settings, renderShadows: checked })}/>
          </Field>
          {!isPumpkin(serverType) && (
            <Field orientation="horizontal">
              <FieldLabel htmlFor="map-show-players">{$("map.settings.show-players")}</FieldLabel>
              <Switch
                id="map-show-players"
                checked={settings.showPlayers}
                onCheckedChange={(checked) => onSettingsChange({ ...settings, showPlayers: checked })}/>
            </Field>
          )}
          <Field orientation="horizontal">
            <FieldLabel>{$("map.settings.debug-mode")}</FieldLabel>
            <Switch
              checked={settings.debugMode}
              onCheckedChange={(checked) => onSettingsChange({ ...settings, debugMode: checked })}/>
          </Field>
        </FieldGroup>
      </PopoverContent>
    </Popover>
  );
}

function PlayerList({
  players,
  onLocate
}: {
  players?: PlayerMoveData[]
  onLocate: (position: PlayerMoveData["position"]) => void
}) {
  const isMobile = useIsMobile();
  const [search, setSearch] = useState<string | null>(null);
  const query = search?.trim().toLowerCase();
  const results = query ? players?.filter(({ name }) => name.toLowerCase().includes(query)) : players;

  return (
    <Popover open={!!players && search !== null} onOpenChange={(open) => setSearch(open ? "" : null)}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          className="absolute top-6 right-6 bg-accent! shadow-xl cursor-pointer"
          disabled={!players}>
          <Users />
          <span className="sr-only">{$("dashboard.players.title")} </span>
          {players?.length ?? "—"}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label={$("dashboard.players.title")}
        className="flex max-h-[50dvh] w-60 flex-col gap-1 p-2"
        onOpenAutoFocus={(e) => {
          if(!isMobile) return;
          e.preventDefault();
          if(e.target instanceof HTMLElement) e.target.focus();
        }}>
        <InputGroup className="shrink-0">
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            placeholder={$("players.search.placeholder")}
            value={search ?? ""}
            onChange={(e) => {
              const value = e.target.value;
              setSearch((current) => current === null ? null : value);
            }}/>
        </InputGroup>
        <div className="overflow-y-auto o-scrollbar">
          {!results?.length && <p className="p-2 text-sm text-muted-foreground">{$("players.empty")}</p>}
          {results?.map(({ uuid, name, position }, i) => (
            <Button
              key={uuid}
              variant="ghost"
              className={cn("w-full justify-start px-2 cursor-pointer", !query && "motion-safe:animate-in fade-in duration-150 fill-mode-backwards")}
              style={{ animationDelay: `${Math.min(i * 30, 240)}ms` }}
              onClick={() => {
                onLocate(position);
                if(isMobile) setSearch(null);
              }}>
              <PlayerAvatar name={name} className="size-5 shrink-0"/>
              <span className="truncate">{name}</span>
            </Button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export default function ServerMap() {
  const [saves, setSaves] = useState<Save[]>([]);
  const [save, setSave] = useState<string>("");
  const [coord, setCoord] = useState<{ x: number, z: number } | null>(null);
  const [settings, setSettings] = useState<RenderSettings>(getSettings("map.render-settings"));
  const [fps, setFps] = useState(0);
  const [tilesLoaded, setTilesLoaded] = useState(0);
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [players, setPlayers] = useState<PlayerMoveData[]>();
  const mapRef = useRef<MapCanvasHandle | null>(null);
  const showPlayers = !isPumpkin(serverType) && settings.showPlayers;
  const mapPlayers = showPlayers && save ? players?.filter(({ position }) => position.save === save) : undefined;

  const fetchServerWorlds = async () => {
    try {
      const { saves } = await sendGetRequest<SavesResponse>("/api/saves");
      const filteredSaves = saves.filter((item) => item.isPrimaryWorld);
      setSaves(filteredSaves);
      setSave(filteredSaves[0]?.name ?? "");
    } catch (e: any) {
      toastError(e, $("saves.fetch.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")]
      ]);
    }
  };

  const handleSettingsChange = (newSettings: RenderSettings) => {
    setSettings(newSettings);
    changeSettings("map.render-settings", newSettings);
  };

  useEffect(() => {
    fetchServerWorlds();
  }, []);

  useEffect(() => {
    if(!settings.debugMode) setFps(0);
  }, [settings.debugMode]);

  useEffect(() => {
    if(!showPlayers) return;

    const online = new Map<string, PlayerMoveData>();

    let active = true;
    const client = new PlayersClient({
      onlineOnly: true,
      positionOnly: true,
      onDisconnected: () => {
        if(!active) return;

        active = false;
        online.clear();
        setPlayers(undefined);
      }
    });

    client.subscribe("init", (players: Player[]) => {
      if(!active) return;

      online.clear();
      for(const { uuid, name, position, isOnline } of players) {
        if(isOnline && name) {
          online.set(uuid, { uuid, name, position });
        }
      }

      setPlayers([...online.values()]);
    });

    client.subscribe("join", ({ uuid, name, position }: Player) => {
      if(!active || !name) return;

      online.set(uuid, { uuid, name, position });
      setPlayers([...online.values()]);
    });

    client.subscribe("leave", ({ uuid }: Player) => {
      if(!active) return;

      if(online.delete(uuid)) {
        setPlayers([...online.values()]);
      }
    });

    client.subscribe("move", (moves: PlayerMoveData[]) => {
      if(!active) return;

      let updated = false;
      for(const move of moves) {
        if(!online.has(move.uuid)) continue;

        online.set(move.uuid, move);
        updated = true;
      }

      if(updated) {
        setPlayers([...online.values()]);
      }
    });

    return () => {
      active = false;
      client.close();
      setPlayers(undefined);
    };
  }, [showPlayers]);

  return (
    <SubPage
      title={$("map.title")}
      showHeader={false}
      className="min-h-0 bg-background p-0!">
      <div className="relative w-full h-full shadow-[inset_0px_0px_20px_4px_rgba(0,0,0,0.14)]">
        <MapCanvas
          key={save}
          ref={mapRef}
          save={save}
          settings={settings}
          players={mapPlayers}
          onCoordChange={setCoord}
          onFpsChange={setFps}
          onTilesLoadedChange={setTilesLoaded}
          onZoomChange={setZoom}
          onResize={(width, height) => setViewportSize({ width, height })}
          onLoad={() => emitter.emit("loading-done")}
          onMapUnavailable={() => toast.warning($("map.unavailable"), { id: "map-unavailable" })}
          onMapError={(e: any) => toastError(e, $("map.load-tiles.error"), [
            [400, $("common.error.400")],
            [401, $("common.error.401")],
            [500, $("common.error.500")]
          ])}/>

        {showPlayers && (
          <PlayerList players={mapPlayers} onLocate={(position) => mapRef.current?.setCenter(position)}/>
        )}

        <div className="absolute bottom-6 left-6 bg-accent border min-w-xs max-sm:min-w-40 h-10 rounded-lg shadow-xl flex items-center max-sm:flex-row-reverse">
          <Select value={save} onValueChange={setSave}>
            <SelectTrigger className="w-38 shrink-0 bg-transparent! border-0 ring-0! outline-none px-4 max-sm:hidden cursor-pointer">
              <SelectValue>
                <span className="truncate">{save}</span>
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {saves.map(({ name }, i) => (
                <SelectItem value={name} key={i}>{name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className={cn("ml-auto shrink-0 whitespace-nowrap max-sm:mr-1 px-2 text-xs", googleSansCode.className)}>
            {coord ? `${coord.x.toFixed(0)} ${coord.z.toFixed(0)}` : ""}
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="cursor-pointer"
            onClick={() => mapRef.current?.refresh()}>
            <RotateCw />
          </Button>
          <MapSettingsPopover
            settings={settings}
            onSettingsChange={handleSettingsChange}
            asChild>
            <Button variant="ghost" size="icon" className="cursor-pointer">
              <Settings />
            </Button>
          </MapSettingsPopover>
        </div>

        <div className="absolute bottom-6 right-6 flex flex-col gap-2 [&_button]:shadow-xl [&_button]:bg-accent! [&_button]:cursor-pointer">
          <Button
            variant="outline"
            size="icon"
            aria-label={$("map.origin")}
            onClick={() => mapRef.current?.setCenter({ x: 0, z: 0 })}>
            <House />
          </Button>
          <CoordDialog
            getInitialCoord={() => mapRef.current?.getCenter() ?? null}
            onTeleport={(coord) => mapRef.current?.setCenter(coord)}
            asChild>
            <Button variant="outline" size="icon">
              <MapPinned />
            </Button>
          </CoordDialog>
          <ButtonGroup orientation="vertical">
            <Button variant="outline" size="icon" onClick={() => mapRef.current?.zoomIn()}>
              <Plus />
            </Button>
            <Button variant="outline" size="icon" onClick={() => mapRef.current?.zoomOut()}>
              <Minus />
            </Button>
          </ButtonGroup>
        </div>

        {settings.debugMode && (
          <div className={cn("pointer-events-none absolute top-2 right-2 min-w-24 px-1 py-0.5 bg-accent/50 text-xs flex flex-col items-end gap-1", showPlayers && "top-18", googleSansCode.className)}>
            <span>W: {viewportSize.width.toFixed(2)}</span>
            <span>H: {viewportSize.height.toFixed(2)}</span>
            <span>{fps} FPS</span>
            <span>Zoom: {zoom.toFixed(3)}</span>
            <span>X: {coord?.x.toFixed(2)}</span>
            <span>Z: {coord?.z.toFixed(2)}</span>
            <span>{tilesLoaded} tiles</span>
          </div>
        )}
      </div>
    </SubPage>
  );
}

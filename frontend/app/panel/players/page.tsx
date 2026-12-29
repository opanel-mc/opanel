"use client";

import type { AxiosError } from "axios";
import type {
  APIResponse,
  LuckPermsUserGroupsResponse,
  Player,
  PlayersResponse,
  UnnamedPlayer
} from "@/lib/types";
import useSWR from "swr";
import { useContext, useEffect, useMemo, useState } from "react";
import {
  Ban, 
  Contact, 
  Download, 
  Ellipsis, 
  RotateCw, 
  Search, 
  UserPen, 
  Users 
} from "lucide-react";
import download from "downloadjs";
import { base64ToString } from "@/lib/utils";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable } from "@/components/data-table";
import { VersionContext } from "@/contexts/api-context";
import { toastError } from "@/lib/api";
import { bannedColumns, playerColumns } from "./columns";
import { SubPage } from "../sub-page";
import { Button } from "@/components/ui/button";
import { WhitelistSheet } from "./whitelist-sheet";
import { PLAYERS_KEY } from "./player-utils";
import { USER_GROUPS_KEY } from "@/hooks/use-permission-groups";
import { useSetWhitelistEnabled } from "./use-set-whitelist-enabled";
import { emitter } from "@/lib/emitter";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { changeSettings, getSettings, type SettingsStorageType } from "@/lib/settings";
import { BannedIpsDialog } from "./banned-ips-dialog";
import { $ } from "@/lib/i18n";
import { PlayersClient, type PlayerMoveData } from "@/lib/ws/players";
import { useWebSocket } from "@/hooks/use-websocket";
import { useKeydown } from "@/hooks/use-keydown";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";

type ExportPlayer = Omit<Player, "isOnline" | "ping" | "ip" | "joinTime">;

export default function Players() {
  type TabValueType = SettingsStorageType["state.players.tab"];

  const versionCtx = useContext(VersionContext);
  const [players, setPlayers] = useState<Player[]>([]);
  const [unnamedPlayers, setUnnamedPlayers] = useState<UnnamedPlayer[]>([]);
  const [currentTab, setCurrentTab] = useState<TabValueType>(getSettings("state.players.tab"));
  const [searchString, setSearchString] = useState<string>("");
  const playerCount = players.length + unnamedPlayers.length;
  const sortedPlayers = useMemo(() => [...players].sort((a, b) => a.name.localeCompare(b.name)), [players]);
  const nonBannedPlayers = useMemo(() => sortedPlayers.filter(({ isBanned }) => !isBanned), [sortedPlayers]);
  const bannedPlayers = useMemo(() => sortedPlayers.filter(({ isBanned }) => isBanned), [sortedPlayers]);
  const client = useWebSocket(PlayersClient);

  const setWhitelistEnabled = useSetWhitelistEnabled();
  const { data, mutate: refreshConfig } = useSWR<APIResponse<PlayersResponse>, AxiosError>(PLAYERS_KEY, {
    onError(e) {
      toastError(e, $("players.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")]
      ]);
    }
  });
  const { data: memberships, mutate: refreshGroups } = useSWR<APIResponse<LuckPermsUserGroupsResponse>, AxiosError>(
    versionCtx?.luckPerms && playerCount ? USER_GROUPS_KEY : null,
    {
      onError(e) {
        toastError(e, $("permissions.fetch.error"), [
          [400, $("common.error.400")],
          [401, $("common.error.401")],
          [503, $("permissions.error.503")],
          [500, $("common.error.500")]
        ]);
      }
    }
  );
  const isWhitelistEnabled = data?.whitelist ?? false;
  const permissionGroups = useMemo(() => (
    new Map(memberships?.users.map(({ uuid, groups }) => [uuid, groups]))
  ), [memberships]);

  const toPlayerRow = (player: Player) => ({
    ...player,
    defaultOpPermissionLevel: data?.defaultOpPermissionLevel,
    permissionGroups: versionCtx?.luckPerms ? permissionGroups.get(player.uuid) ?? [] : undefined
  });

  const handleExportList = () => {
    const exportPlayers: ExportPlayer[] = players
      .map(({
        name, 
        uuid, 
        isOp, 
        isBanned, 
        gamemode, 
        position, 
        banReason, 
        isWhitelisted 
      }) => ({
        name,
        uuid,
        isOp,
        isBanned,
        gamemode,
        position,
        banReason: banReason ? base64ToString(banReason) : "",
        isWhitelisted
      }));
    download(JSON.stringify(exportPlayers, null, 2), "players.json", "application/json");
  };

  const handleRefresh = () => {
    refreshConfig();
    client?.send("fetch", null);
  };

  useEffect(() => {
    if(!client) return;

    let pingTimer: ReturnType<typeof setInterval> | undefined;

    client.subscribe("init", (players: Player[]) => {
      const namedPlayers = players.filter(({ name }) => name !== undefined);

      setPlayers(namedPlayers);
      setUnnamedPlayers(players.filter(({ name }) => name === undefined) as UnnamedPlayer[]);

      clearInterval(pingTimer);
      pingTimer = setInterval(() => {
        client.send("fetch-ping", null);
      }, getSettings("dashboard.ping-interval"));

      refreshGroups();
      emitter.emit("loading-done");
    });

    client.subscribe("join", (player: Player) => {
      refreshGroups();
      setPlayers((prev) => {
        const index = prev.findIndex((p) => p.uuid === player.uuid);
        if(index > -1) {
          return prev.map((p, i) => i === index ? player : p);
        }
        return [...prev, player];
      });
    });

    client.subscribe("leave", (player: Player) => {
      setPlayers((prev) => prev.map((p) => p.uuid === player.uuid ? player : p));
    });

    client.subscribe("move", (movedPlayers: PlayerMoveData[]) => {
      const movedPlayerMap = new Map(movedPlayers.map((player) => [player.uuid, player]));
      setPlayers((prev) => prev.map((player) => {
        const movedPlayer = movedPlayerMap.get(player.uuid);
        if(!movedPlayer) return player;

        return { ...player, name: movedPlayer.name, position: movedPlayer.position };
      }));
    });

    client.subscribe("gamemode-change", (player: Player) => {
      setPlayers((prev) => prev.map((p) => p.uuid === player.uuid ? player : p));
    });

    client.subscribe("ping", (pings: Record<string, number>) => {
      setPlayers((prev) => prev.map((player) => (
        player.isOnline && pings[player.uuid] !== undefined
        ? { ...player, ping: pings[player.uuid] }
        : player
      )));
    });

    const refresh = () => client.send("fetch", null);
    emitter.on("refresh-data", refresh);

    return () => {
      clearInterval(pingTimer);
      emitter.off("refresh-data", refresh);
    };
  }, [client, refreshGroups]);

  useKeydown("ArrowRight", { ctrl: true }, () => setCurrentTab("banned-list"));
  useKeydown("ArrowLeft", { ctrl: true }, () => setCurrentTab("player-list"));

  return (
    <SubPage
      title={$("players.title")}
      subTitle={currentTab === "player-list" ? $("players.player-list.title") : $("players.banned-list.title")}
      description={$("players.description")}
      category={$("sidebar.management")}
      icon={<Users />}
      className="flex flex-col gap-3">
      <span className="text-sm text-muted-foreground">{$("players.hint")}</span>
      <Tabs
        value={currentTab}
        onValueChange={(value) => {
          setCurrentTab(value as TabValueType);
          changeSettings("state.players.tab", value as TabValueType);
        }}>
        {/* Mobile only */}
        <div className="flex min-sm:hidden flex-col gap-2">
          <div className="flex gap-2">
            <Button
              variant="ghost"
              title={$("players.action.refresh")}
              onClick={handleRefresh}>
              <RotateCw />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="ml-auto">
                  <Ellipsis />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuGroup>
                  <BannedIpsDialog asChild>
                    <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                      <Ban />
                      {$("players.banned-ips")}
                    </DropdownMenuItem>
                  </BannedIpsDialog>
                  {
                    isWhitelistEnabled
                    ? (
                      <WhitelistSheet asChild>
                        <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                          <UserPen />
                          {$("players.edit-whitelist")}
                        </DropdownMenuItem>
                      </WhitelistSheet>
                    )
                    : (
                      <DropdownMenuItem disabled={!data} onClick={() => setWhitelistEnabled(true, false)}>
                        <Contact />
                        {$("players.enable-whitelist")}
                      </DropdownMenuItem>
                    )
                  }
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              variant="outline"
              onClick={() => handleExportList()}>
              <Download />
              {$("players.action.export")}
            </Button>
          </div>
          <InputGroup>
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
            <InputGroupInput
              value={searchString}
              placeholder={$("players.search.placeholder")}
              onChange={(e) => setSearchString(e.target.value)}/>
          </InputGroup>
        </div>
        
        <div className="flex lg:flex-row 2xl:flex-row flex-col-reverse xl:flex-col-reverse lg:justify-between 2xl:justify-between items-start lg:items-end xl:items-start 2xl:items-end gap-2 lg:gap-0 xl:gap-2 2xl:gap-0">
          <TabsList>
            <TabsTrigger value="player-list">
              {$("players.player-list.title")}
              <Badge variant="outline">
                {`${players.filter(({ isOnline }) => isOnline).length} / ${data?.maxPlayerCount ?? 0}`}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="banned-list">
              {$("players.banned-list.title")}
              <Badge variant="outline">
                {players.filter(({ isBanned }) => isBanned).length}
              </Badge>
            </TabsTrigger>
          </TabsList>

          <div className="min-w-fit pb-1 border-b border-b-transparent lg:border-b-sidebar-border xl:border-b-transparent 2xl:border-b-sidebar-border flex max-sm:hidden gap-2 *:cursor-pointer">
            <Button
              variant="ghost"
              title={$("players.action.refresh")}
              onClick={handleRefresh}>
              <RotateCw />
            </Button>
            <InputGroup>
              <InputGroupAddon>
                <Search />
              </InputGroupAddon>
              <InputGroupInput
                value={searchString}
                placeholder={$("players.search.placeholder")}
                onChange={(e) => setSearchString(e.target.value)}/>
            </InputGroup>
            <Button
              variant="outline"
              onClick={() => handleExportList()}>
              <Download />
              {$("players.action.export")}
            </Button>
            <BannedIpsDialog asChild>
              <Button variant="outline">
                <Ban />
                {$("players.banned-ips")}
              </Button>
            </BannedIpsDialog>
            {
              isWhitelistEnabled
              ? (
                <WhitelistSheet asChild>
                  <Button variant="outline">
                    <UserPen />
                    {$("players.edit-whitelist")}
                  </Button>
                </WhitelistSheet>
              )
              : (
                <Button
                  variant="outline"
                  disabled={!data}
                  onClick={() => setWhitelistEnabled(true, false)}>
                  <Contact />
                  {$("players.enable-whitelist")}
                </Button>
              )
            }
          </div>
        </div>
        <TabsContent value="player-list">
          <DataTable
            columns={playerColumns}
            columnVisibility={{ isWhitelisted: isWhitelistEnabled, permissionGroups: !!versionCtx?.luckPerms }}
            data={
              [
                ...nonBannedPlayers.filter(({ name, isOnline }) => name.toLowerCase().includes(searchString.toLowerCase()) && isOnline),
                ...nonBannedPlayers.filter(({ name, isOnline, isOp }) => name.toLowerCase().includes(searchString.toLowerCase()) && !isOnline && isOp),
                ...nonBannedPlayers.filter(({ name, isOnline, isOp }) => name.toLowerCase().includes(searchString.toLowerCase()) && !isOnline && !isOp),
                ...unnamedPlayers,
              ].map(toPlayerRow)
            }
            getRowId={(player) => player.uuid}
            pagination
            paginationQueryKey="page"
            fallbackMessage={$("players.empty")}/>
        </TabsContent>
        <TabsContent value="banned-list">
          <DataTable
            columns={bannedColumns}
            data={bannedPlayers.filter(({ name }) => name.toLowerCase().includes(searchString.toLowerCase())).map(toPlayerRow)}
            getRowId={(player) => player.uuid}
            pagination
            paginationQueryKey="banned-page"
            fallbackMessage={$("players.empty")}/>
        </TabsContent>
      </Tabs>
    </SubPage>
  );
}

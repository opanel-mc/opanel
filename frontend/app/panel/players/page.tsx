"use client";

import type {
  LuckPermsUserGroupsResponse,
  PermissionLevel,
  Player,
  PlayersResponse,
  UnnamedPlayer
} from "@/lib/types";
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
import { sendGetRequest, toastError } from "@/lib/api";
import { bannedColumns, playerColumns } from "./columns";
import { SubPage } from "../sub-page";
import { Button } from "@/components/ui/button";
import { WhitelistSheet } from "./whitelist-sheet";
import { setWhitelistEnabled } from "./player-utils";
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
  const [permissionGroups, setPermissionGroups] = useState<Record<string, string[]>>({});
  const [maxPlayerCount, setMaxPlayerCount] = useState<number>(0);
  const [defaultOpPermissionLevel, setDefaultOpPermissionLevel] = useState<PermissionLevel>();
  const [isWhitelistEnabled, setWhitelistEnabledState] = useState(false);
  const [currentTab, setCurrentTab] = useState<TabValueType>(getSettings("state.players.tab"));
  const [searchString, setSearchString] = useState<string>("");
  const playerCount = players.length + unnamedPlayers.length;
  const sortedPlayers = useMemo(() => players.sort((a, b) => a.name.localeCompare(b.name)), [players]);
  const nonBannedPlayers = useMemo(() => sortedPlayers.filter(({ isBanned }) => !isBanned), [sortedPlayers]);
  const bannedPlayers = useMemo(() => sortedPlayers.filter(({ isBanned }) => isBanned), [sortedPlayers]);
  const client = useWebSocket(PlayersClient);

  const toPlayerRow = (player: Player) => ({
    ...player,
    defaultOpPermissionLevel,
    permissionGroups: versionCtx?.luckPerms ? permissionGroups[player.uuid] ?? [] : undefined
  });

  const fetchPlayerList = async () => {
    try {
      const res = await sendGetRequest<PlayersResponse>("/api/players");
      setMaxPlayerCount(res.maxPlayerCount);
      setDefaultOpPermissionLevel(res.defaultOpPermissionLevel);
      setWhitelistEnabledState(res.whitelist);
    } catch (e: any) {
      toastError(e, $("players.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")]
      ]);
    }
  };

  const fetchPermissionGroups = async () => {
    try {
      const res = await sendGetRequest<LuckPermsUserGroupsResponse>("/api/luckperms/users?groupsOnly=1");
      setPermissionGroups(Object.fromEntries(res.users.map(({ uuid, groups }) => [uuid, groups])));
    } catch (e: any) {
      toastError(e, $("permissions.fetch.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [503, $("permissions.error.503")],
        [500, $("common.error.500")]
      ]);
    }
  };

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

  const handleEnableWhitelist = async () => {
    await setWhitelistEnabled(true, false);
    await fetchPlayerList();
    /**
     * We need to set the state manually here
     * because the whitelist state fetched from the server has a delay.
     */
    setWhitelistEnabledState(true);
    emitter.emit("refresh-data");
  };

  const handleDisableWhitelist = () => {
    setWhitelistEnabledState(false);
    emitter.emit("refresh-data");
  };

  useEffect(() => {
    fetchPlayerList();

    emitter.on("refresh-data", fetchPlayerList);
    return () => {
      emitter.off("refresh-data", fetchPlayerList);
    };
  }, []);

  useEffect(() => {
    if(!versionCtx?.luckPerms || !playerCount) return;

    fetchPermissionGroups();
    emitter.on("refresh-data", fetchPermissionGroups);
    return () => {
      emitter.off("refresh-data", fetchPermissionGroups);
    };
  }, [versionCtx?.luckPerms, playerCount]);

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

      emitter.emit("loading-done");
    });

    client.subscribe("join", (player: Player) => {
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
  }, [client]);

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
              onClick={() => emitter.emit("refresh-data")}>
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
                      <WhitelistSheet
                        onDisableWhitelist={() => handleDisableWhitelist()}
                        asChild>
                        <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                          <UserPen />
                          {$("players.edit-whitelist")}
                        </DropdownMenuItem>
                      </WhitelistSheet>
                    )
                    : (
                      <DropdownMenuItem onClick={() => handleEnableWhitelist()}>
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
                {`${players.filter(({ isOnline }) => isOnline).length} / ${maxPlayerCount}`}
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
              onClick={() => emitter.emit("refresh-data")}>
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
                <WhitelistSheet
                  onDisableWhitelist={() => handleDisableWhitelist()}
                  asChild>
                  <Button variant="outline">
                    <UserPen />
                    {$("players.edit-whitelist")}
                  </Button>
                </WhitelistSheet>
              )
              : (
                <Button
                  variant="outline"
                  onClick={() => handleEnableWhitelist()}>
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

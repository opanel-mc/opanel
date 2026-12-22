import type { Player } from "@/lib/types";
import { useContext, useEffect, useState } from "react";
import { Users } from "lucide-react";
import { InfoContext } from "@/contexts/api-context";
import { FunctionalCard } from "@/components/functional-card";
import { PlayerAvatar } from "@/components/player-avatar";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from "@/components/ui/tooltip";
import { cn, gameModeToString, pingValueToColorClassName } from "@/lib/utils";
import { googleSansCode } from "@/lib/fonts";
import { $ } from "@/lib/i18n";
import { useWebSocket } from "@/hooks/use-websocket";
import { PlayersClient } from "@/lib/ws/players";
import { getSettings } from "@/lib/settings";

export function PlayersCard({
  className,
}: Readonly<{
  className?: string
}>) {
  const ctx = useContext(InfoContext);
  const client = useWebSocket(PlayersClient, { onlineOnly: true });
  const [onlinePlayers, setOnlinePlayers] = useState<Player[]>();

  useEffect(() => {
    if(!client) return;

    let pingTimer: ReturnType<typeof setInterval> | undefined;

    client.subscribe("init", (players: Player[]) => {
      setOnlinePlayers(players.filter(({ isOnline }) => isOnline));

      clearInterval(pingTimer);
      pingTimer = setInterval(() => {
        client.send("fetch-ping", null);
      }, getSettings("dashboard.ping-interval"));
    });

    client.subscribe("join", (player: Player) => {
      setOnlinePlayers((prev) => {
        if(!prev) return prev;

        const index = prev.findIndex((p) => p.uuid === player.uuid);
        if(index === -1) return [...prev, player];
        return prev.map((p, i) => i === index ? player : p);
      });
    });

    client.subscribe("leave", ({ uuid }: Player) => {
      setOnlinePlayers((prev) => prev?.filter((p) => p.uuid !== uuid));
    });

    client.subscribe("ping", (pings: Record<string, number>) => {
      setOnlinePlayers((prev) => prev?.map((player) => (
        pings[player.uuid] !== undefined ? { ...player, ping: pings[player.uuid] } : player
      )));
    });

    return () => clearInterval(pingTimer);
  }, [client]);
  
  return (
    <FunctionalCard
      icon={Users}
      title={`${$("dashboard.players.title")} (${onlinePlayers?.length ?? 0} / ${ctx?.maxPlayerCount ?? 0})`}
      moreLink="/panel/players"
      className={cn("min-h-36 max-h-80 @min-[960px]:max-h-none @min-[960px]:[contain:size]", className)}
      innerClassName="mr-1 mb-2 px-4 grow o-scrollbar">
      {
        !onlinePlayers?.length
        ? (
          <div className="h-full grid place-items-center text-sm text-muted-foreground">
            {onlinePlayers ? $("dashboard.players.empty") : <Spinner />}
          </div>
        )
        : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{$("dashboard.players.table.player")}</TableHead>
                <TableHead className="text-center">{$("dashboard.players.table.gamemode")}</TableHead>
                <TableHead className="text-right">{$("dashboard.players.table.ping")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {onlinePlayers.map(({ name, uuid, gamemode, ping }) => (
                <TableRow key={uuid}>
                  <TableCell className="font-semibold">
                    <Tooltip>
                      <TooltipTrigger className="flex items-center gap-2" aria-label={name}>
                        {name && <PlayerAvatar name={name} className="shrink-0"/>}
                        {name}
                      </TooltipTrigger>
                      <TooltipContent>{uuid}</TooltipContent>
                    </Tooltip>
                  </TableCell>
                  <TableCell className="text-center">{gameModeToString(gamemode)}</TableCell>
                  <TableCell className={cn("text-right", googleSansCode.className, pingValueToColorClassName(ping!))}>
                    {ping! +"ms"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )
      }
    </FunctionalCard>
  );
}

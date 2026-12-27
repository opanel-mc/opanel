import type { ColumnDef } from "@tanstack/react-table";
import type { PermissionLevel, Player } from "@/lib/types";
import Link from "next/link";
import {
  Backpack, 
  Ban, 
  BrushCleaning, 
  Check, 
  Pencil, 
  ShieldHalf, 
  ShieldOff, 
  UserMinus, 
  UserStar 
} from "lucide-react";
import { base64ToString, gameModeToString } from "@/lib/utils";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/alert";
import { Prompt } from "@/components/prompt";
import { OnlineBadge } from "@/components/online-badge";
import {
  ban,
  giveOp,
  depriveOp,
  kick,
  pardon,
} from "./player-utils";
import { PlayerSheet } from "./player-sheet";
import { EditPermissionGroupsDialog } from "./edit-permission-groups-dialog";
import { emitter } from "@/lib/emitter";
import { $ } from "@/lib/i18n";
import { PlayerAvatar } from "@/components/player-avatar";

type PlayerRow = Player & {
  defaultOpPermissionLevel?: PermissionLevel
  permissionGroups?: string[]
};

function PlayerHoverInfo({
  name,
  uuid,
  isOp
}: Player) {
  return (
    <div className="flex gap-3" onClick={(e) => e.stopPropagation()}>
      <PlayerAvatar
        name={name}
        className="w-14 h-14 aspect-square"/>
      <div className="flex flex-col gap-2">
        <span className="flex items-center gap-1.5 font-semibold">
          {name}
          {isOp && <ShieldHalf size={13} className="stroke-muted-foreground"/>}
        </span>
        <span className="text-sm text-muted-foreground">{uuid}</span>
      </div>
    </div>
  );
}

export const playerColumns: ColumnDef<PlayerRow>[] = [
  {
    accessorKey: "name",
    enableSorting: true,
    header: $("players.player-list.columns.name"),
    cell: ({ row }) => {
      const { name } = row.original;
      return (
        <PlayerSheet
          player={row.original}
          defaultOpPermissionLevel={row.original.defaultOpPermissionLevel}
          permissionGroups={row.original.permissionGroups}
          asChild>
          {
            name
            ? (
              <div className="flex items-center gap-2 cursor-pointer">
                <HoverCard closeDelay={100}>
                  <HoverCardTrigger>
                    <PlayerAvatar name={name}/>
                  </HoverCardTrigger>
                  <HoverCardContent side="top">
                    <PlayerHoverInfo {...row.original}/>
                  </HoverCardContent>
                </HoverCard>
                <span className="font-semibold truncate">{name}</span>
              </div>
            )
            : (
              <span className="text-muted-foreground italic cursor-pointer">
                &lt;{$("players.unnamed")}&gt;
              </span>
            )
          }
        </PlayerSheet>
      );
    }
  },
  {
    accessorKey: "isOnline",
    enableSorting: true,
    header: () => <span className="block text-center">{$("players.player-list.columns.is-online")}</span>,
    cell: ({ row }) => {
      const { isOnline } = row.original;
      return (
        <div className="text-center">
          <OnlineBadge isOnline={isOnline}/>
        </div>
      );
    }
  },
  {
    id: "gamemode",
    accessorFn: ({ gamemode }) => gamemode ? gameModeToString(gamemode) : undefined,
    enableSorting: true,
    header: () => <span className="block text-center">{$("players.player-list.columns.gamemode")}</span>,
    cell: ({ getValue }) => <div className="text-center truncate">{getValue<string>()}</div>
  },
  {
    accessorKey: "permissionGroups",
    header: $("players.player-list.columns.permission-groups"),
    cell: ({ row }) => {
      const { permissionGroups } = row.original;
      if(!permissionGroups) return null;

      return (
        <div className="flex items-center gap-1.5">
          {permissionGroups.length > 0 && (
            <Badge variant="secondary">{permissionGroups[0]}</Badge>
          )}
          {permissionGroups.length > 1 && (
            <Badge variant="outline">+{permissionGroups.length - 1}</Badge>
          )}
          <EditPermissionGroupsDialog player={row.original} asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="h-4 cursor-pointer"
              title={$("players.action.edit-permission-groups")}
              aria-label={$("players.action.edit-permission-groups")}>
              <Pencil className="size-3.5"/>
            </Button>
          </EditPermissionGroupsDialog>
        </div>
      );
    }
  },
  {
    accessorKey: "isWhitelisted",
    enableSorting: true,
    header: () => <span className="block text-center">{$("players.player-list.columns.is-whitelisted")}</span>,
    cell: ({ row }) => (
      <div className="flex justify-center">
        {
          row.original.isWhitelisted
          ? <Check size={18} color="var(--color-muted-foreground)"/>
          : <></>
        }
      </div>
    ),
  },
  {
    accessorKey: "isOp",
    enableSorting: true,
    header: () => <span className="block text-center">OP</span>,
    cell: ({ row }) => {
      const { isOp, permissionLevel } = row.original;
      if(!isOp) return null;

      return (
        <div className="flex justify-center items-center gap-1.5">
          <Check size={18} color="var(--color-muted-foreground)"/>
          {permissionLevel !== undefined && (
            <Badge variant="outline" title={$("players.edit.form.permission-level.label")}>
              {permissionLevel}
            </Badge>
          )}
        </div>
      );
    }
  },
  {
    id: "actions",
    header: "",
    enableResizing: false,
    cell: ({ row }) => {
      const { uuid, isOnline, isOp } = row.original;
      return (
        <div className="flex justify-end *:h-4 *:cursor-pointer *:hover:bg-transparent!">
          {
            isOp
            ? (
              <Button
                variant="ghost"
                size="icon"
                title={$("players.action.deop")}
                onClick={async () => {
                  await depriveOp(uuid);
                  emitter.emit("refresh-data");
                }}>
                <UserMinus />
              </Button>
            )
            : (
              <Button
                variant="ghost"
                size="icon"
                title={$("players.action.op")}
                onClick={async () => {
                  await giveOp(uuid);
                  emitter.emit("refresh-data");
                }}>
                <UserStar />
              </Button>
            )
          }
          <Button
            variant="ghost"
            size="icon"
            title={$("players.action.edit-inventory")}
            asChild>
            <Link href={`/panel/players/inventory?uuid=${uuid}`}>
              <Backpack />
            </Link>
          </Button>
          <Prompt
            title={$("players.action.kick.prompt.title")}
            description={$("players.action.kick.prompt.description")}
            label={$("players.action.kick.prompt.label")}
            placeholder={$("players.action.kick.prompt.placeholder")}
            onAction={async (reason) => {
              await kick(uuid, reason);
              emitter.emit("refresh-data");
            }}
            asChild>
            <Button
              variant="ghost"
              size="icon"
              disabled={!isOnline}
              title={$("players.action.kick")}>
              <BrushCleaning />
            </Button>
          </Prompt>
          <Prompt
            title={$("players.action.ban.prompt.title")}
            description={$("players.action.ban.prompt.description")}
            label={$("players.action.ban.prompt.label")}
            placeholder={$("players.action.ban.prompt.placeholder")}
            onAction={async (reason) => {
              await ban(uuid, reason);
              emitter.emit("refresh-data");
            }}
            asChild>
            <Button
              variant="ghost"
              size="icon"
              title={$("players.action.ban")}>
              <Ban className="stroke-red-400"/>
            </Button>
          </Prompt>
        </div>
      );
    }
  }
];

export const bannedColumns: ColumnDef<PlayerRow>[] = [
  {
    accessorKey: "name",
    enableSorting: true,
    header: $("players.banned-list.columns.name"),
    cell: ({ row }) => {
      const { name } = row.original;
      return (
        <PlayerSheet
          player={row.original}
          defaultOpPermissionLevel={row.original.defaultOpPermissionLevel}
          permissionGroups={row.original.permissionGroups}
          asChild>
          <div className="flex items-center gap-2 cursor-pointer">
            <HoverCard closeDelay={100}>
              <HoverCardTrigger>
                <PlayerAvatar name={name}/>
              </HoverCardTrigger>
              <HoverCardContent side="top">
                <PlayerHoverInfo {...row.original}/>
              </HoverCardContent>
            </HoverCard>
            <span className="font-semibold truncate">{name}</span>
          </div>
        </PlayerSheet>
      );
    }
  },
  {
    id: "banReason",
    accessorFn: ({ banReason }) => banReason ? base64ToString(banReason) : undefined,
    header: $("players.banned-list.columns.ban-reason"),
    cell: ({ getValue }) => {
      const reason = getValue<string | undefined>();
      if(!reason) return null;

      return (
        <Alert
          title={$("players.banned-list.columns.ban-reason")}
          description={(
            <span className="max-h-[50dvh] block overflow-y-auto text-left whitespace-pre-wrap wrap-anywhere o-scrollbar">
              {reason}
            </span>
          )}
          cancellable={false}
          asChild>
          <button
            type="button"
            className="max-w-full block text-left truncate cursor-pointer in-[.table-auto]:max-w-96">
            {reason}
          </button>
        </Alert>
      );
    }
  },
  {
    accessorKey: "isOp",
    enableSorting: true,
    header: () => <span className="block text-center">OP</span>,
    cell: ({ row }) => {
      const { isOp, permissionLevel } = row.original;
      if(!isOp) return null;

      return (
        <div className="flex justify-center items-center gap-1.5">
          <Check size={18} color="var(--color-muted-foreground)"/>
          {permissionLevel !== undefined && (
            <Badge variant="outline" title={$("players.edit.form.permission-level.label")}>
              {permissionLevel}
            </Badge>
          )}
        </div>
      );
    }
  },
  {
    id: "actions",
    header: "",
    enableResizing: false,
    cell: ({ row }) => (
      <Button
        variant="ghost"
        size="icon"
        className="float-right h-4 hover:bg-transparent! cursor-pointer"
        title={$("players.action.pardon")}
        onClick={async () => {
          await pardon(row.original.uuid);
          emitter.emit("refresh-data");
        }}>
        <ShieldOff className="stroke-green-600"/>
      </Button>
    )
  }
];

import type { ColumnDef } from "@tanstack/react-table";
import type { Plugin } from "@/lib/types";
import { useSWRConfig } from "swr";
import {
  Ban, 
  Check, 
  Download, 
  PackagePlus, 
  Trash2 
} from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { base64ToString, cn, formatDataSize } from "@/lib/utils";
import { googleSansCode } from "@/lib/fonts";
import { Button } from "@/components/ui/button";
import { PLUGINS_KEY, deletePlugin, downloadPlugin, togglePlugin } from "./plugin-utils";
import { $ } from "@/lib/i18n";
import { PluginDialog } from "./plugin-dialog";

export const enabledPluginColumns: ColumnDef<Plugin>[] = [
  {
    accessorKey: "name",
    enableSorting: true,
    header: $("plugins.columns.name"),
    cell: ({ row }) => {
      const { fileName, name, loaded } = row.original;
      return (
        <Tooltip>
          <TooltipTrigger className="max-w-full truncate">
            {
              loaded
              ? (
                <PluginDialog plugin={row.original} asChild>
                  <span className="font-semibold cursor-pointer">{name}</span>
                </PluginDialog>
              )
              : <span className="font-semibold">{name}</span>
            }
          </TooltipTrigger>
          <TooltipContent>{base64ToString(fileName)}</TooltipContent>
        </Tooltip>
      );
    }
  },
  {
    accessorKey: "version",
    header: $("plugins.columns.version"),
    cell: ({ row }) => row.original.version ?? ""
  },
  {
    id: "description",
    accessorFn: ({ description }) => description ? base64ToString(description) : undefined,
    header: $("plugins.columns.description"),
    cell: ({ getValue }) => {
      const text = getValue<string>();
      return <span className="block truncate [.table-auto_&]:max-w-96" title={text}>{text}</span>;
    }
  },
  {
    accessorKey: "size",
    enableSorting: true,
    header: $("plugins.columns.size"),
    cell: ({ row }) => (
      <span className={cn("text-xs", googleSansCode.className)}>
        {formatDataSize(row.original.size)}
      </span>
    )
  },
  {
    accessorKey: "loaded",
    enableSorting: true,
    header: () => <span className="block text-center">{$("plugins.columns.loaded")}</span>,
    cell: ({ row }) => (
      <div className="flex justify-center">
        {
          row.original.loaded
          ? <Check size={18} color="var(--color-muted-foreground)"/>
          : <></>
        }
      </div>
    )
  },
  {
    id: "actions",
    header: "",
    enableResizing: false,
    cell: ({ row }) => {
      // oxlint-disable-next-line react-hooks/rules-of-hooks
      const { mutate } = useSWRConfig();
      const { fileName: rawFileName } = row.original;
      const fileName = base64ToString(rawFileName);
      return (
        <div className="flex justify-end [&>*]:h-4 [&>*]:cursor-pointer [&>*]:hover:!bg-transparent">
          <Button
            variant="ghost"
            size="icon"
            title={$("plugins.action.toggle.disable")}
            onClick={async () => {
              if(await togglePlugin(fileName, false)) mutate(PLUGINS_KEY);
            }}>
            <Ban className="stroke-red-400"/>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title={$("plugins.action.download")}
            onClick={() => downloadPlugin(fileName)}>
            <Download />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title={$("plugins.action.delete")}
            onClick={async () => {
              if(await deletePlugin(fileName)) mutate(PLUGINS_KEY);
            }}>
            <Trash2 />
          </Button>
        </div>
      );
    }
  }
];

export const disabledPluginColumns: ColumnDef<Plugin>[] = [
  {
    accessorKey: "name",
    enableSorting: true,
    header: $("plugins.columns.name"),
    cell: ({ row }) => (
      <Tooltip>
        <TooltipTrigger className="max-w-full truncate">
          <span className="font-semibold">{row.original.name}</span>
        </TooltipTrigger>
        <TooltipContent>{base64ToString(row.original.fileName)}</TooltipContent>
      </Tooltip>
    )
  },
  {
    accessorKey: "size",
    enableSorting: true,
    header: $("plugins.columns.size"),
    cell: ({ row }) => (
      <span className={cn("text-xs", googleSansCode.className)}>
        {formatDataSize(row.original.size)}
      </span>
    )
  },
  {
    id: "actions",
    header: "",
    enableResizing: false,
    cell: ({ row }) => {
      // oxlint-disable-next-line react-hooks/rules-of-hooks
      const { mutate } = useSWRConfig();
      const { fileName: rawFileName } = row.original;
      const fileName = base64ToString(rawFileName);
      return (
        <div className="flex justify-end [&>*]:h-4 [&>*]:cursor-pointer [&>*]:hover:!bg-transparent">
          <Button
            variant="ghost"
            size="icon"
            title={$("plugins.action.toggle.enable")}
            onClick={async () => {
              if(await togglePlugin(fileName, true)) mutate(PLUGINS_KEY);
            }}>
            <PackagePlus className="stroke-green-600"/>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title={$("plugins.action.download")}
            onClick={() => downloadPlugin(fileName)}>
            <Download />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title={$("plugins.action.delete")}
            onClick={async () => {
              if(await deletePlugin(fileName)) mutate(PLUGINS_KEY);
            }}>
            <Trash2 />
          </Button>
        </div>
      );
    }
  }
];

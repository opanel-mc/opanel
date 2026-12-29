import type { ColumnDef } from "@tanstack/react-table";
import Link from "next/link";
import { Download, Trash2 } from "lucide-react";
import { useSWRConfig } from "swr";
import { Button } from "@/components/ui/button";
import { deleteLog, downloadLog, LOGS_KEY } from "./log-utils";
import { $ } from "@/lib/i18n";

export interface Log {
  name: string
  type: "gzip" | "log"
}

export const columns: ColumnDef<Log>[] = [
  {
    accessorKey: "name",
    enableSorting: true,
    sortingFn: "alphanumeric",
    header: () => (
      <span className="pl-3">{$("logs.columns.name")}</span>
    ),
    cell: ({ row }) => {
      const name = row.getValue<string>("name") ?? "";
      return (
        <Button
          variant="link"
          size="sm"
          className="max-w-full h-4 text-foreground font-semibold"
          asChild>
          <Link href={`/panel/logs/view?log=${name}`} title={name}>
            <span className="truncate">{name}</span>
          </Link>
        </Button>
      );
    }
  },
  {
    accessorKey: "type",
    header: $("logs.columns.type"),
    cell: ({ row }) => (
      <span className="text-muted-foreground">{row.getValue("type")}</span>
    )
  },
  {
    id: "actions",
    header: "",
    enableResizing: false,
    cell: ({ row }) => {
      // oxlint-disable-next-line react-hooks/rules-of-hooks
      const { mutate } = useSWRConfig();
      const name = row.getValue<string>("name") ?? "";
      return (
        <div className="flex justify-end [&>*]:h-4 [&>*]:cursor-pointer [&>*]:hover:!bg-transparent">
          <Button
            variant="ghost"
            size="icon"
            title={$("logs.action.download")}
            onClick={() => downloadLog(name)}>
            <Download />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title={$("logs.action.delete")}
            disabled={name.endsWith(".log")}
            onClick={async () => {
              if(await deleteLog(name) !== "failed") mutate(LOGS_KEY);
            }}>
            <Trash2 />
          </Button>
        </div>
      );
    }
  }
];

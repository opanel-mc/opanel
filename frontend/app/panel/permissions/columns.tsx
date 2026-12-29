import type { ColumnDef } from "@tanstack/react-table";
import type { LuckPermsNode } from "@/lib/types";
import { useSWRConfig } from "swr";
import { format } from "date-format-parse";
import { Pencil, Trash2 } from "lucide-react";
import { Alert } from "@/components/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { $ } from "@/lib/i18n";
import { isGroupKey } from "@/hooks/use-permission-groups";
import { EditNodeDialog } from "./edit-node-dialog";
import { editMeta, removeParent, removePermission } from "./permission-utils";
import { googleSansCode } from "@/lib/fonts";

type GroupNode = LuckPermsNode & {
  groupName?: string
};

function handleRemoveNode(groupName: string, node: LuckPermsNode) {
  switch(node.type) {
    case "permission":
      return removePermission(groupName, node);
    case "inheritance":
      return removeParent(groupName, node);
    case "prefix":
    case "suffix":
    case "weight":
      return editMeta(groupName, node);
  }
}

export const columns: ColumnDef<GroupNode>[] = [
  {
    accessorKey: "key",
    header: () => (
      <span className="pl-1">
        {$("permissions.nodes.key")}
      </span>
    ),
    enableSorting: true,
    cell: ({ row }) => (
      <div className="min-w-36 pl-1 whitespace-normal">
        <code className="break-all">{row.original.key}</code>
      </div>
    )
  },
  {
    accessorKey: "value",
    header: $("permissions.nodes.value"),
    cell: ({ row }) => {
      const { type, value } = row.original;

      return (
        type === "permission"
        ? (
          <Badge variant="outline" className={value ? "text-green-700 dark:text-green-400" : "text-destructive"}>
            {value ? $("permissions.nodes.allow") : $("permissions.nodes.deny")}
          </Badge>
        )
        : <span className={googleSansCode.className}>{String(value)}</span>
      );
    }
  },
  {
    accessorKey: "source",
    header: $("permissions.nodes.source"),
    enableSorting: true,
    cell: ({ row }) => (
      row.original.source
      ? <Badge variant="secondary">{row.original.source}</Badge>
      : <span className="text-muted-foreground">{$("permissions.nodes.direct")}</span>
    )
  },
  {
    accessorKey: "expiry",
    header: $("permissions.nodes.expiry"),
    enableSorting: true,
    cell: ({ row }) => (
      row.original.expiry
      ? format(new Date(row.original.expiry * 1000), "YYYY-MM-DD HH:mm:ss")
      : <span className="text-muted-foreground">{$("permissions.nodes.permanent")}</span>
    )
  },
  {
    accessorKey: "contexts",
    header: $("permissions.form.context.label"),
    cell: ({ row }) => (
      <div className="flex flex-col items-start gap-1">
        {Object.entries(row.original.contexts).map(([name, values]) => (
          <Badge key={name} variant="outline" className="whitespace-normal break-all">
            <span className="text-muted-foreground">{name} =</span>
            {values.join(", ")}
          </Badge>
        ))}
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
      const node = row.original;
      const { groupName, type } = node;
      if(!groupName) return null;
      if(!["permission", "inheritance", "prefix", "suffix", "weight"].includes(type)) return null;
      if(type === "inheritance" && !node.group) return null;

      return (
        <div className="flex justify-end *:h-4 *:cursor-pointer *:hover:bg-transparent!">
          {type !== "inheritance" && (
            <EditNodeDialog groupName={groupName} node={node}>
              <Button
                variant="ghost"
                size="icon"
                className="cursor-pointer"
                title={$("permissions.nodes.edit")}
                aria-label={$("permissions.nodes.edit")}>
                <Pencil />
              </Button>
            </EditNodeDialog>
          )}
          <Alert
            title={$("permissions.nodes.remove.title")}
            description={(
              <span className="wrap-anywhere">
                {$("permissions.nodes.remove.confirm", node.key, groupName)}
              </span>
            )}
            onAction={async () => {
              if(await handleRemoveNode(groupName, node)) mutate(isGroupKey);
            }}
            asChild>
            <Button
              variant="ghost"
              size="icon"
              className="cursor-pointer"
              title={$("permissions.nodes.remove")}
              aria-label={$("permissions.nodes.remove")}>
              <Trash2 className="stroke-red-400"/>
            </Button>
          </Alert>
        </div>
      );
    }
  }
];

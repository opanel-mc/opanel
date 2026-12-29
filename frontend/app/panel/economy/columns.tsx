import type { ColumnDef } from "@tanstack/react-table";
import type { EconomyAccount } from "@/lib/types";
import { useSWRConfig } from "swr";
import { useContext, useState } from "react";
import { Minus, Plus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Alert } from "@/components/alert";
import { OnlineBadge } from "@/components/online-badge";
import { PlayerAvatar } from "@/components/player-avatar";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { $ } from "@/lib/i18n";
import { AdjustBalanceDialog } from "./adjust-balance-dialog";
import { ECONOMY_KEY, createAccount } from "./economy-utils";
import { EconomyContext } from "@/contexts/api-context";
import { googleSansCode } from "@/lib/fonts";

function CreateAccountButton({ uuid, name }: { uuid: string, name: string }) {
  const { mutate } = useSWRConfig();
  const [creating, setCreating] = useState(false);

  const handleCreate = async () => {
    setCreating(true);
    const success = await createAccount(uuid);
    setCreating(false);
    if(!success) return;

    toast.success($("economy.create-account.success", name));
    mutate(ECONOMY_KEY);
  };

  return (
    <Alert
      title={$("economy.create-account.alert.title")}
      description={$("economy.create-account.alert.description", name)}
      onAction={handleCreate}
      asChild>
      <Button
        variant="ghost"
        disabled={creating}>
        {creating ? <Spinner /> : <UserPlus />}
        {$("economy.create-account")}
      </Button>
    </Alert>
  );
}

export const columns: ColumnDef<EconomyAccount>[] = [
  {
    accessorKey: "name",
    enableSorting: true,
    header: $("players.player-list.columns.name"),
    cell: ({ row }) => {
      const { name } = row.original;
      return (
        name
        ? (
          <div className="flex items-center gap-2">
            <PlayerAvatar name={name}/>
            <span className="font-semibold truncate">{name}</span>
          </div>
        )
        : (
          <span className="text-muted-foreground italic">
            &lt;{$("players.unnamed")}&gt;
          </span>
        )
      );
    }
  },
  {
    accessorKey: "isOnline",
    enableSorting: true,
    header: () => <span className="block text-center">{$("players.player-list.columns.is-online")}</span>,
    cell: ({ row }) => (
      <div className="text-center">
        <OnlineBadge isOnline={row.original.isOnline}/>
      </div>
    )
  },
  {
    accessorKey: "balance",
    enableSorting: true,
    sortDescFirst: true,
    header: () => <span className="block text-center">{$("economy.balance")}</span>,
    cell: ({ row }) => (
      <div className="text-center truncate">
        {
          row.original.status === "AVAILABLE"
          ? <span className={googleSansCode.className}>{row.original.formattedBalance}</span>
          : <span className="text-muted-foreground">{$("economy.no-account")}</span>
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
      const { refreshing } = useContext(EconomyContext)!;
      const account = row.original;
      return (
        <div className="flex justify-end *:h-4 *:cursor-pointer *:hover:bg-transparent!">
          {
            account.status === "NO_ACCOUNT"
            ? <CreateAccountButton uuid={account.uuid} name={account.name ?? account.uuid}/>
            : (
              <>
                <AdjustBalanceDialog
                  account={account}
                  action="deposit"
                  asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={refreshing}
                    title={$("economy.deposit")}
                    aria-label={$("economy.deposit")}>
                    <Plus />
                  </Button>
                </AdjustBalanceDialog>
                <AdjustBalanceDialog
                  account={account}
                  action="withdraw"
                  asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={refreshing}
                    title={$("economy.withdraw")}
                    aria-label={$("economy.withdraw")}>
                    <Minus />
                  </Button>
                </AdjustBalanceDialog>
              </>
            )
          }
        </div>
      );
    }
  }
];

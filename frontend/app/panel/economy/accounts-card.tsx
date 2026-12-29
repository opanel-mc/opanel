import { useSWRConfig } from "swr";
import { useContext, useMemo, useState } from "react";
import { RotateCw, Search, Wallet } from "lucide-react";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput
} from "@/components/ui/input-group";
import { EconomyContext } from "@/contexts/api-context";
import { $ } from "@/lib/i18n";
import { ECONOMY_KEY } from "./economy-utils";
import { cn } from "@/lib/utils";
import { columns } from "./columns";

export function AccountsCard({ refreshing }: { refreshing: boolean }) {
  const { mutate } = useSWRConfig();
  const { accounts } = useContext(EconomyContext)!;
  const [search, setSearch] = useState("");
  const filteredAccounts = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if(!keyword) return accounts;

    return accounts.filter(({ name, uuid }) => (
      name?.toLowerCase().includes(keyword) || uuid.toLowerCase().includes(keyword)
    ));
  }, [accounts, search]);

  return (
    <Card className="min-w-0 p-4 rounded-sm gap-3">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div className="pl-2 flex items-center gap-3">
          <Wallet size={20}/>
          <h2 className="text-lg font-semibold">{$("economy.accounts.title")}</h2>
        </div>
        <div className="w-full flex items-center gap-2 @min-[540px]:w-80">
          <InputGroup>
            <InputGroupAddon><Search /></InputGroupAddon>
            <InputGroupInput
              value={search}
              aria-label={$("players.search.placeholder")}
              placeholder={$("players.search.placeholder")}
              onChange={(e) => setSearch(e.target.value)}/>
          </InputGroup>
          <Button
            variant="ghost"
            size="icon"
            className="cursor-pointer"
            title={$("economy.action.refresh")}
            aria-label={$("economy.action.refresh")}
            disabled={refreshing}
            onClick={() => mutate(ECONOMY_KEY)}>
            <RotateCw className={cn(refreshing && "animate-spin")}/>
          </Button>
        </div>
      </div>
      <DataTable
        columns={columns}
        data={filteredAccounts}
        getRowId={(row) => row.uuid}
        initialSorting={[{ id: "balance", desc: true }]}
        pagination
        paginationQueryKey="page"
        fallbackMessage={$("players.empty")}/>
    </Card>
  );
}

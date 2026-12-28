import { useContext } from "react";
import { Globe } from "lucide-react";
import { FunctionalCard } from "@/components/functional-card";
import { EconomyContext } from "@/contexts/api-context";
import { googleSansCode } from "@/lib/fonts";
import { $ } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function OverviewCard() {
  const { totalBalance, provider } = useContext(EconomyContext)!;

  return (
    <FunctionalCard
      icon={Globe}
      title={$("economy.overview.title")}
      innerClassName="px-6 pb-4 flex-1 flex flex-col">
      <div className="flex-1 py-6 flex flex-col justify-center gap-2">
        <span className="text-sm text-muted-foreground">{$("economy.overview.total-balance")}</span>
        <span className={cn("text-3xl font-bold tracking-tight wrap-anywhere", googleSansCode.className)}>
          {totalBalance}
        </span>
      </div>
      <div className="pt-3 border-t flex flex-wrap justify-between items-center gap-2 text-sm">
        <span className="text-muted-foreground">{$("economy.overview.provider")}</span>
        <span className="font-medium wrap-anywhere">{provider}</span>
      </div>
    </FunctionalCard>
  );
}

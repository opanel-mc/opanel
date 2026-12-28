"use client";

import type { APIResponse, EconomyResponse } from "@/lib/types";
import { useContext, useEffect, useState } from "react";
import { DollarSign, RotateCw, TriangleAlert } from "lucide-react";
import { SubPage } from "../sub-page";
import { Button } from "@/components/ui/button";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { EconomyContext, VersionContext } from "@/contexts/api-context";
import { sendGetRequest, toastError } from "@/lib/api";
import { emitter } from "@/lib/emitter";
import { $ } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { AccountsCard } from "./accounts-card";
import { BalanceChartCard } from "./balance-chart-card";
import { OverviewCard } from "./overview-card";

export default function Economy() {
  const versionCtx = useContext(VersionContext);
  const [economy, setEconomy] = useState<APIResponse<EconomyResponse> | null>();
  const [refreshing, setRefreshing] = useState(false);

  const fetchEconomy = async () => {
    setRefreshing(true);
    try {
      const res = await sendGetRequest<EconomyResponse>("/api/economy");
      setEconomy(res);
    } catch (e: any) {
      setEconomy(null);
      toastError(e, $("economy.fetch.error"), [
        [401, $("common.error.401")],
        [500, $("common.error.500")],
        [503, $("economy.error.503")]
      ]);
    } finally {
      setRefreshing(false);
      emitter.emit("loading-done");
    }
  };

  useEffect(() => {
    if(!versionCtx) return;
    if(!versionCtx.economy) {
      emitter.emit("loading-done");
      return;
    }

    fetchEconomy();
    emitter.on("refresh-data", fetchEconomy);
    return () => {
      emitter.off("refresh-data", fetchEconomy);
    };
  }, [versionCtx]);

  return (
    <SubPage
      title={$("economy.title")}
      category={$("sidebar.server")}
      icon={<DollarSign />}
      pageClassName="@container mx-auto w-full max-w-[calc(1600px+4rem)]"
      className="flex flex-col gap-3">
      {
        !versionCtx || (versionCtx.economy && economy === undefined)
        ? (
          <>
            <div className="grid grid-cols-1 gap-3 @min-[800px]:grid-cols-3 *:rounded-sm *:bg-background">
              <Skeleton className="h-44 @min-[800px]:h-66"/>
              <Skeleton className="h-66 @min-[800px]:col-span-2"/>
            </div>
            <Skeleton className="h-80 rounded-sm bg-background"/>
          </>
        )
        : versionCtx.economy && economy
        ? (
          <EconomyContext value={economy}>
            <div className="grid grid-cols-1 gap-3 @min-[800px]:grid-cols-3 *:min-w-0">
              <OverviewCard />
              <BalanceChartCard />
            </div>
            <AccountsCard refreshing={refreshing}/>
          </EconomyContext>
        )
        : (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon"><TriangleAlert /></EmptyMedia>
              <EmptyTitle>{versionCtx.economy ? $("economy.fetch.error") : $("economy.error.503")}</EmptyTitle>
            </EmptyHeader>
            {versionCtx.economy && (
              <Button size="sm" className="cursor-pointer" disabled={refreshing} onClick={fetchEconomy}>
                <RotateCw className={cn(refreshing && "animate-spin")}/>
                {$("economy.action.refresh")}
              </Button>
            )}
          </Empty>
        )
      }
    </SubPage>
  );
}

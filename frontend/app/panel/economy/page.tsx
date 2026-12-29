"use client";

import type { AxiosError } from "axios";
import type { APIResponse, EconomyResponse } from "@/lib/types";
import useSWR from "swr";
import { useContext } from "react";
import { DollarSign, RotateCw, TriangleAlert } from "lucide-react";
import { SubPage } from "../sub-page";
import { VersionError } from "../version-error";
import { Button } from "@/components/ui/button";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { EconomyContext, VersionContext } from "@/contexts/api-context";
import { toastError } from "@/lib/api";
import { ECONOMY_KEY } from "./economy-utils";
import { useLoadingDone } from "@/hooks/use-loading-done";
import { revalidateBeforePaint } from "@/lib/swr";
import { $ } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { AccountsCard } from "./accounts-card";
import { BalanceChartCard } from "./balance-chart-card";
import { OverviewCard } from "./overview-card";

export default function Economy() {
  const versionCtx = useContext(VersionContext);
  const { data: economy, error, isValidating, mutate } = useSWR<APIResponse<EconomyResponse>, AxiosError>(
    versionCtx?.economy ? ECONOMY_KEY : null,
    {
      use: [revalidateBeforePaint],
      onError(e) {
        toastError(e, $("economy.fetch.error"), [
          [401, $("common.error.401")],
          [500, $("common.error.500")],
          [503, $("economy.error.503")]
        ]);
      }
    }
  );

  useLoadingDone(!!versionCtx && (!versionCtx.economy || !!economy || !!error));

  if(versionCtx === null) return <VersionError />;

  return (
    <SubPage
      title={$("economy.title")}
      category={$("sidebar.server")}
      icon={<DollarSign />}
      pageClassName="@container mx-auto w-full max-w-[calc(1600px+4rem)]"
      className="flex flex-col gap-3">
      {
        !versionCtx || (versionCtx.economy && !economy && !error)
        ? (
          <>
            <div className="grid grid-cols-1 gap-3 @min-[800px]:grid-cols-3 *:rounded-sm *:bg-background">
              <Skeleton className="h-44 @min-[800px]:h-66"/>
              <Skeleton className="h-66 @min-[800px]:col-span-2"/>
            </div>
            <Skeleton className="h-80 rounded-sm bg-background"/>
          </>
        )
        : versionCtx.economy && economy && !error
        ? (
          <EconomyContext value={{ ...economy, refreshing: isValidating }}>
            <div className="grid grid-cols-1 gap-3 @min-[800px]:grid-cols-3 *:min-w-0">
              <OverviewCard />
              <BalanceChartCard />
            </div>
            <AccountsCard />
          </EconomyContext>
        )
        : (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon"><TriangleAlert /></EmptyMedia>
              <EmptyTitle>{versionCtx.economy ? $("economy.fetch.error") : $("economy.error.503")}</EmptyTitle>
            </EmptyHeader>
            {versionCtx.economy && (
              <Button size="sm" className="cursor-pointer" disabled={isValidating} onClick={() => mutate()}>
                <RotateCw className={cn(isValidating && "animate-spin")}/>
                {$("economy.action.refresh")}
              </Button>
            )}
          </Empty>
        )
      }
    </SubPage>
  );
}

"use client";

import type { APIResponse, InfoResponse } from "@/lib/types";
import { useContext, useEffect, useRef, useState } from "react";
import { Gauge, RotateCw, TriangleAlert } from "lucide-react";
import { InfoContext, MonitorContext, VersionContext } from "@/contexts/api-context";
import { sendGetRequest, toastError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { InfoCard } from "./info-card";
import { TimeCard } from "./time-card";
import { PlayersCard } from "./players-card";
import { MONITOR_BUFFER_SIZE, MonitorCard } from "./monitor-card";
import { TerminalCard } from "./terminal-card";
import { SubPage } from "../sub-page";
import { emitter } from "@/lib/emitter";
import { $ } from "@/lib/i18n";
import { SystemCard } from "./system-card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/i18n-text";
import { useMonitor } from "@/hooks/use-monitor";

function CardSkeleton({ className }: { className?: string }) {
  return (
    <Skeleton className={cn("rounded-sm bg-background", className)}/>
  );
}

export default function Dashboard() {
  const versionCtx = useContext(VersionContext);
  const monitorDataList = useMonitor(50 + MONITOR_BUFFER_SIZE);
  const [info, setInfo] = useState<APIResponse<InfoResponse>>();
  const [isError, setError] = useState(false);
  const doneRef = useRef(false);

  const fetchServerInfo = async () => {
    try {
      const res = await sendGetRequest<InfoResponse>("/api/info");
      setInfo(res);
    } catch (e: any) {
      setError(true);
      toastError(e, $("dashboard.error"), [
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
    }
  };

  useEffect(() => {
    fetchServerInfo();

    emitter.on("refresh-data", () => fetchServerInfo());
  }, []);

  useEffect(() => {
    // oxlint-disable-next-line legibility/prefer-guard-clauses
    if(info && monitorDataList && versionCtx && !doneRef.current) {
      doneRef.current = true;
      emitter.emit("loading-done");
    }
  }, [info, monitorDataList, versionCtx]);

  return (
    <SubPage
      title={$("dashboard.title")}
      category={$("sidebar.server")}
      icon={<Gauge />}
      pageClassName="@container mx-auto w-full max-w-[calc(1600px+4rem)]"
      className="flex flex-col gap-3 @min-[960px]:grow">
      {
        !isError
        ? (
          <InfoContext.Provider value={info}>
            <MonitorContext.Provider value={monitorDataList}>
              <div className="grid grid-cols-1 gap-3 @min-[960px]:grid-cols-3 *:min-w-0">
                {
                  info && versionCtx
                  ? <InfoCard className="@min-[960px]:col-span-2"/>
                  : <CardSkeleton className="h-36 max-lg:h-52 @min-[960px]:col-span-2"/>
                }
                {info ? <TimeCard /> : <CardSkeleton className="h-36"/>}
              </div>

              <div className="grid grid-cols-1 gap-3 @min-[640px]:grid-cols-3 *:h-32 *:min-w-0 @min-[640px]:*:h-40">
                {(["cpu", "memory", "tps"] as const).map((metric) => (
                  info ? <MonitorCard key={metric} metric={metric}/> : <CardSkeleton key={metric}/>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 @min-[960px]:grow @min-[960px]:grid-cols-3 *:min-w-0">
                {
                  info
                  ? <TerminalCard className="h-100 @min-[960px]:col-span-2 @min-[960px]:h-auto @min-[960px]:[contain:size]"/>
                  : <CardSkeleton className="h-100 @min-[960px]:col-span-2 @min-[960px]:h-auto"/>
                }
                <div className="grid grid-cols-1 gap-3 @min-[640px]:grid-cols-2 @min-[960px]:grid-cols-1 @min-[960px]:grid-rows-[minmax(14rem,1fr)_auto] *:min-w-0">
                  {info ? <PlayersCard /> : <CardSkeleton className="min-h-55"/>}
                  {info ? <SystemCard className="self-start"/> : <CardSkeleton className="h-32"/>}
                </div>
              </div>
            </MonitorContext.Provider>
          </InfoContext.Provider>
        )
        : (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <TriangleAlert />
              </EmptyMedia>
              <EmptyTitle>{$("dashboard.empty.title")}</EmptyTitle>
              <EmptyDescription>
                <Text
                  id="dashboard.empty.description"
                  args={[
                    <><kbd>ctrl</kbd>+<kbd>shift</kbd>+<kbd>i</kbd></>
                  ]}/>
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent className="flex-row justify-center gap-2 *:cursor-pointer">
              <Button size="sm" onClick={() => window.location.reload()}>
                <RotateCw />
                {$("dashboard.empty.refresh")}
              </Button>
            </EmptyContent>
          </Empty>
        )
      }
    </SubPage>
  );
}

"use client";

import type { APIResponse, InfoResponse } from "@/lib/types";
import { useContext, useEffect, useRef, useState } from "react";
import { Gauge, RotateCw, TriangleAlert } from "lucide-react";
import { InfoContext, MonitorContext, VersionContext, VersionRetryContext } from "@/contexts/api-context";
import { sendGetRequest, toastError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { InfoCard } from "./info-card";
import { TimeCard } from "./time-card";
import { PlayersCard } from "./players-card";
import { MonitorCard } from "./monitor-card";
import { TerminalCard } from "./terminal-card";
import { TPSCard } from "./tps-card";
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
  const retryVersion = useContext(VersionRetryContext);
  const versionFailed = retryVersion !== undefined;
  const monitorDataList = useMonitor(50);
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
    if(!doneRef.current && (versionFailed || (info && monitorDataList && versionCtx))) {
      doneRef.current = true;
      emitter.emit("loading-done");
    }
  }, [info, monitorDataList, versionCtx, versionFailed]);

  return (
    <SubPage
      title={$("dashboard.title")}
      category={$("sidebar.server")}
      icon={<Gauge />}
      pageClassName="min-h-0 min-2xl:px-[5%] max-xl:flex-none max-xl-h:flex-none"
      className="flex-1 min-h-0 min-xl:h-full max-xl:flex-none max-xl-h:min-h-[600px] min-xl:max-xl-h:h-[600px] min-xl:max-xl-h:flex-none flex max-xl:flex-col gap-2">
      {
        !isError
        ? (
          <InfoContext.Provider value={info}>
            <MonitorContext.Provider value={monitorDataList}>
              {/* Left side */}
              <div className="flex-2 max-xl:flex-none flex flex-col gap-2">
                {/* Upper */}
                {
                  info && versionCtx
                  ? <InfoCard className="row-start-1 col-span-2"/>
                  : retryVersion ? (
                    <div className="flex items-center gap-2">
                      <p role="alert" className="text-muted-foreground">{$("common.error.server-info")}</p>
                      <Button variant="outline" size="sm" onClick={retryVersion}>{$("common.retry")}</Button>
                    </div>
                  ) : <CardSkeleton className="row-start-1 col-span-2 min-lg:min-h-36 min-lg:max-h-36 min-h-52"/>
                }

                {/* Center */}
                <div className="flex-1 min-h-0 max-xl:flex-none flex max-lg:flex-col gap-2 *:flex-1 max-lg:*:flex-none">
                  {
                    info
                    ? <PlayersCard className="row-span-3"/>
                    : <CardSkeleton className="row-span-3 max-lg:min-h-36"/>
                  }
                  {
                    info
                    ? <MonitorCard className="row-span-3"/>
                    : <CardSkeleton className="row-span-3 max-lg:min-h-36"/>
                  }
                </div>

                {/* Lower */}
                <div className="min-lg:h-36 flex max-lg:flex-col gap-2 *:flex-1">
                  {
                    info
                    ? <TimeCard />
                    : <CardSkeleton className="max-lg:min-h-36"/>
                  }
                  {
                    info
                    ? <TPSCard />
                    : <CardSkeleton className="max-lg:min-h-36"/>
                  }
                </div>
              </div>

              {/* Right side */}
              <div className="flex-1 min-w-0 min-h-0 max-xl:flex-none flex flex-col gap-2 min-xl:overflow-hidden">
                {
                  info
                  ? <SystemCard />
                  : <CardSkeleton className="min-h-72"/>
                }
                {
                  info
                  ? <TerminalCard className="flex-1 min-h-0 max-xl:h-128 max-xl:flex-none"/>
                  : <CardSkeleton className="flex-1 min-h-0 max-xl:h-128 max-xl:flex-none"/>
                }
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

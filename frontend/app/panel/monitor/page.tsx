"use client";

import type { PropsWithChildren } from "react";
import { useContext } from "react";
import { Activity } from "lucide-react";
import { $ } from "@/lib/i18n";
import { SubPage } from "../sub-page";
import { VersionError } from "../version-error";
import { InfoContext, MonitorContext, VersionContext } from "@/contexts/api-context";
import { useMonitor } from "@/hooks/use-monitor";
import {
  ActivityMonitorBlock,
  CpuMonitorBlock,
  DiskIOMonitorBlock,
  JvmMemoryMonitorBlock,
  MemoryMonitorBlock,
  NetworkMonitorBlock,
  TpsMonitorBlock
} from "./monitor-block";
import { useLoadingDone } from "@/hooks/use-loading-done";
import { useServerInfo } from "@/hooks/use-server-info";
import { MonitorHistoryProvider } from "./monitor-history-context";
import { cn } from "@/lib/utils";
import { isPumpkin } from "@/lib/server-type";
import { serverType } from "@/lib/global";

function RealtimeMonitorProvider({ children }: PropsWithChildren) {
  const monitorDataList = useMonitor(200);

  return <MonitorContext.Provider value={monitorDataList}>{children}</MonitorContext.Provider>;
}

export default function Monitor() {
  const versionCtx = useContext(VersionContext);
  const { data: info, error } = useServerInfo();

  useLoadingDone(!!versionCtx && (!!info || !!error));

  if(versionCtx === null) return <VersionError />;
  if(!versionCtx) return <></>;

  return (
    <SubPage
      title={$("monitor.title")}
      category={$("sidebar.server")}
      icon={<Activity />}
      className="grid grid-cols-2 gap-5">
      <InfoContext.Provider value={info}>
        <RealtimeMonitorProvider>
          <MonitorHistoryProvider enabled={versionCtx?.monitorHistoryEnabled ?? false}>
            {!isPumpkin(serverType) && (
              <ActivityMonitorBlock className="col-span-2"/>
            )}
            <CpuMonitorBlock className="col-span-2"/>
            <MemoryMonitorBlock
              className={cn(
                "max-lg:col-span-2",
                isPumpkin(serverType) && "col-span-2"
              )}/>
            {!isPumpkin(serverType) && (
              <JvmMemoryMonitorBlock className="max-lg:col-span-2"/>
            )}
            <TpsMonitorBlock className="max-lg:col-span-2"/>
            <NetworkMonitorBlock className="max-lg:col-span-2"/>
            <DiskIOMonitorBlock className="col-span-2"/>
          </MonitorHistoryProvider>
        </RealtimeMonitorProvider>
      </InfoContext.Provider>
    </SubPage>
  );
}

import { useContext, useRef, useState } from "react";
import {
  Box, 
  Pencil, 
  PenLine, 
  Power, 
  RefreshCw, 
  RotateCw, 
  Settings, 
  UserPen 
} from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { base64ToString, cn } from "@/lib/utils";
import { isPumpkin } from "@/lib/server-type";
import { apiUrl, sendPostRequest, restartServer, stopServer } from "@/lib/api";
import { InfoContext, MonitorContext, VersionContext } from "@/contexts/api-context";
import { MinecraftText } from "@/components/mc-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/alert";
import { Spinner } from "@/components/ui/spinner";
import { WhitelistSheet } from "../players/whitelist-sheet";
import { PumpkinServerSheet } from "./pumpkin-server-sheet";
import { ServerSheet } from "./server-sheet";
import { MotdEditor } from "./motd-editor";
import { FaviconDialog } from "./favicon-dialog";
import { googleSansCode } from "@/lib/fonts";
import { $ } from "@/lib/i18n";
import { ButtonGroup } from "@/components/ui/button-group";
import { serverType } from "@/lib/global";

import PackIcon from "@/assets/images/pack.png";

function ControlButtonGroup({
  className
}: {
  className?: string
}) {
  const ctx = useContext(InfoContext);
  const [isReloadingServer, setIsReloadingServer] = useState(false);
  const [isRestartingServer, setIsRestartingServer] = useState(false);
  const [isStoppingServer, setIsStoppingServer] = useState(false);
  const ServerConfigSheet = (
    isPumpkin(serverType)
    ? PumpkinServerSheet
    : ServerSheet
  );

  return (
    <div className={cn("flex gap-1 [&>*]:cursor-pointer", className)}>
      {ctx?.whitelist && (
        <WhitelistSheet asChild>
          <Button
            variant="ghost"
            size="icon"
            title={$("dashboard.info.controls.edit-whitelist")}>
            <UserPen />
          </Button>
        </WhitelistSheet>
      )}
      <MotdEditor motd={base64ToString(ctx?.motd ?? "")} asChild>
        <Button
          variant="ghost"
          size="icon"
          title={$("dashboard.info.controls.edit-motd")}>
          <PenLine />
        </Button>
      </MotdEditor>
      <ServerConfigSheet asChild>
        <Button
          variant="ghost"
          size="icon"
          title={
            serverType === "Pumpkin"
            ? $("dashboard.info.controls.edit-pumpkin-config")
            : $("dashboard.info.controls.edit-properties")
          }>
          <Settings />
        </Button>
      </ServerConfigSheet>
      <Button
        variant="ghost"
        size="icon"
        title={$("dashboard.info.controls.reload")}
        disabled={serverType === "Folia" || isReloadingServer}
        onClick={() => {
          setIsReloadingServer(true);
          toast.promise(sendPostRequest("/api/control/reload"), {
            loading: $("dashboard.info.controls.reload.loading"),
            success: () => {
              setIsReloadingServer(false);
              if(
                serverType === "Paper"
                || serverType === "Folia"
              ) {
                window.location.reload();
              }
              return {
                message: $("dashboard.info.controls.reload.success")
              };
            },
            error: $("dashboard.info.controls.reload.error")
          });
        }}>
        <RotateCw />
      </Button>
      <ButtonGroup>
        <Alert
          title={$("dashboard.info.controls.restart.alert.title")}
          description={$("dashboard.info.controls.restart.alert.description")}
          onAction={() => {
            setIsRestartingServer(true);
            restartServer();
          }}
          asChild>
          <Button
            variant="outline"
            size="icon"
            title={$("dashboard.info.controls.restart")}
            disabled={isRestartingServer}>
            {
              isRestartingServer
              ? <Spinner />
              : <RefreshCw />
            }
          </Button>
        </Alert>
        <Alert
          title={$("dashboard.info.controls.stop.alert.title")}
          description={$("dashboard.info.controls.stop.alert.description")}
          onAction={() => {
            setIsStoppingServer(true);
            stopServer();
          }}
          asChild>
          <Button
            variant="outline"
            size="icon"
            title={$("dashboard.info.controls.stop")}
            disabled={isStoppingServer}>
            {
              isStoppingServer
              ? <Spinner />
              : <Power />
            }
          </Button>
        </Alert>
      </ButtonGroup>
    </div>
  );
}

export function InfoCard({
  statusUnavailable,
  className,
}: Readonly<{
  statusUnavailable: boolean
  className?: string
}>) {
  const versionCtx = useContext(VersionContext);
  const ctx = useContext(InfoContext);
  const monitorCtx = useContext(MonitorContext);
  const [showingJavaVersion, setShowingJavaVersion] = useState(false);
  const faviconRef = useRef<HTMLImageElement>(null);
  const latest = monitorCtx.at(-1);
  const status = (
    statusUnavailable
    ? "unknown"
    : !ctx
    ? "stopped"
    : latest && (latest.cpu >= 80 || latest.tps <= 16)
    ? "warning"
    : "running"
  );

  return (
    <Card className={cn(className, "lg:h-36 p-0 max-lg:p-4 rounded-sm gap-3 overflow-hidden shadow-none")}>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] lg:grid-cols-[auto_minmax(0,1fr)_auto] gap-x-4 gap-y-3 2xl:gap-x-6">
        <div className="relative size-20 row-span-2 lg:size-[142px] group/favicon">
          <img
            className="size-full rounded-xs lg:rounded-none image-pixelated"
            src={(ctx && ctx.favicon) ? (apiUrl + ctx.favicon) : PackIcon.src}
            alt="favicon"
            ref={faviconRef}/>
          <FaviconDialog asChild>
            <Button
              variant="secondary"
              size="icon-sm"
              className="absolute bottom-0 mb-2 ml-2 flex md:group-hover/favicon:flex md:hidden cursor-pointer">
              <Pencil />
            </Button>
          </FaviconDialog>
        </div>
        
        <div className="min-w-0 lg:row-span-2 lg:py-4 flex flex-col gap-2">
          <div className="flex flex-wrap gap-x-4 gap-y-1 [&>*]:space-x-2">
            <div>
              <span className="text-nowrap font-semibold">{$("dashboard.info.version")}</span>
              <span
                className="cursor-pointer select-none"
                onClick={() => setShowingJavaVersion(!showingJavaVersion)}>
                {
                  !showingJavaVersion
                  ? `${versionCtx?.serverType} ${versionCtx?.version}`
                  : `Java ${ctx?.system.java}`
                }
              </span>
            </div>
            <div>
              <span className="text-nowrap font-semibold">{$("dashboard.info.port")}</span>
              <span className={cn("text-emerald-500", googleSansCode.className)}>{ctx ? ctx.port : ""}</span>
            </div>
          </div>
          <div className="h-fit text-sm *:leading-6">
            {ctx && (
              <MinecraftText
                maxLines={2}
                maxCharPerLine={45}
                className="whitespace-nowrap truncate">
                {"§7"+ base64ToString(ctx.realtimeMotd ?? ctx.motd)}
              </MinecraftText>
            )}
          </div>
        </div>
        <div className="lg:pt-4 lg:pr-4 flex flex-wrap lg:justify-end items-start gap-2">
          {versionCtx?.mcdr && (
            <Badge
              variant="outline"
              className="cursor-default">
              <Box stroke="var(--color-foreground)"/>
              MCDR
            </Badge>
          )}
          <Badge
            variant="outline"
            title={status === "warning" ? $("dashboard.info.status.warning.title") : ""}
            className="cursor-help">
            <div className={cn("w-2 h-2 rounded-full", {
              "bg-muted-foreground": status === "unknown",
              "bg-red-700": status === "stopped",
              "bg-yellow-600": status === "warning",
              "bg-green-600": status === "running"
            })}/>
            {$(`dashboard.info.status.${status}`)}
          </Badge>
        </div>
        <ControlButtonGroup className="max-lg:col-span-full max-lg:pt-3 lg:pb-4 lg:pr-4 max-lg:border-t max-lg:flex-row-reverse lg:self-end max-lg:justify-end lg:justify-self-end"/>
      </div>
    </Card>
  );
}

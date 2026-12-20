import { useContext, useRef, useState } from "react";
import { Box, Pencil, PenLine, Power, RefreshCw, RotateCw, Settings, UserPen } from "lucide-react";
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
  className,
}: Readonly<{
  className?: string
}>) {
  const versionCtx = useContext(VersionContext);
  const ctx = useContext(InfoContext);
  const monitorCtx = useContext(MonitorContext);
  const [showingJavaVersion, setShowingJavaVersion] = useState(false);
  const faviconRef = useRef<HTMLImageElement>(null);
  const warningState = monitorCtx[monitorCtx.length - 1].cpu >= 80 || monitorCtx[monitorCtx.length - 1].tps <= 16;

  return (
    <Card className={cn(className, "min-lg:min-h-36 min-lg:max-h-36 p-0 max-lg:p-4 rounded-sm flex flex-col max-lg:gap-3 min-xl:overflow-hidden shadow-none")}>
      <div className="min-lg:flex-1 max-lg:pb-3 max-lg:border-b flex max-md:flex-col gap-6">
        <div className="aspect-square max-md:aspect-auto relative group/favicon">
          <img
            className="aspect-square max-md:w-32 h-full max-md:h-32 rounded-xs min-xl:rounded-none image-pixelated"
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
        
        <div className="flex-1 min-w-0 p-4 pl-0 flex flex-col gap-2">
          <div className="flex max-lg:flex-col gap-4 max-lg:gap-1 [&>*]:space-x-2 [&>*]:whitespace-nowrap">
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
        <div className="p-4 max-lg:p-1 shrink-0 flex flex-col justify-between">
          <div className="flex justify-end gap-2">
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
              title={warningState ? $("dashboard.info.status.warning.title") : ""}
              className="cursor-help">
              <div className={cn("w-2 h-2 rounded-full", ctx ? (warningState ? "bg-yellow-600" : "bg-green-600") : "bg-red-700")}/>
              {
                ctx
                ? (
                  warningState
                  ? $("dashboard.info.status.warning")
                  : $("dashboard.info.status.running")
                )
                : $("dashboard.info.status.stopped")
              }
            </Badge>
          </div>
          <ControlButtonGroup className="self-end max-lg:hidden"/>
        </div>
      </div>
      <ControlButtonGroup className="max-lg:flex hidden self-start flex-row-reverse"/>
    </Card>
  );
}

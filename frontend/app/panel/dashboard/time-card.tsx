import { useContext, useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { FunctionalCard } from "@/components/functional-card";
import { InfoContext } from "@/contexts/api-context";
import { gameTickToTime, millisToTime } from "@/lib/time";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { $ } from "@/lib/i18n";

const dayTicks = 24000;

export function TimeCard({
  className,
}: Readonly<{
  className?: string
}>) {
  const ctx = useContext(InfoContext);
  const serverUptime = ctx?.uptime ?? 0;
  const serverTime = ctx?.ingameTime.current ?? 0;
  const [uptime, setUptime] = useState(serverUptime);
  const [ingameTime, setIngameTime] = useState(serverTime);

  useEffect(() => {
    setUptime(serverUptime);
    setIngameTime(serverTime);
  }, [serverUptime, serverTime]);

  useEffect(() => {
    const timer = setInterval(() => {
      setUptime((current) => current + 1000);
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if(!ctx?.ingameTime.doDaylightCycle || ctx.ingameTime.paused) return;

    const timer = setInterval(() => {
      setIngameTime((current) => current + 16.6);
    }, ctx.ingameTime.mspt * 16.6);

    return () => clearInterval(timer);
  }, [ctx?.ingameTime.doDaylightCycle, ctx?.ingameTime.paused, ctx?.ingameTime.mspt]);

  return (
    <FunctionalCard
      icon={Clock}
      title={$("dashboard.time.title")}
      className={className}
      innerClassName="flex-1 flex p-4 pt-0 tabular-nums *:flex-1 max-xs:flex-col max-xs:gap-4">
      {
        ctx && (
          <>
            <div className="flex flex-col justify-center items-center gap-1">
              <div className="text-2xl font-bold">{millisToTime(uptime)}</div>
              <span className="text-xs text-center text-muted-foreground max-xl:text-sm">{$("dashboard.time.uptime")}</span>
            </div>
            <Tooltip>
              <TooltipTrigger>
                <div className="h-full flex flex-col justify-center items-center gap-1">
                  <div className="text-2xl font-bold">{gameTickToTime(ingameTime % dayTicks)}</div>
                  <span className="text-xs text-muted-foreground max-xl:text-sm">{$("dashboard.time.ingame-time")}</span>
                </div>
              </TooltipTrigger>
              <TooltipContent>{$("dashboard.time.ingame-time.tooltip")}</TooltipContent>
            </Tooltip>
          </>
        )
      }
    </FunctionalCard>
  );
}

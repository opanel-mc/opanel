import { type ExoticComponent, type PropsWithChildren, useContext } from "react";
import {
  type LucideIcon, 
  Computer, 
  Cpu, 
  Gpu, 
  MemoryStick, 
  Server 
} from "lucide-react";
import { FunctionalCard } from "@/components/functional-card";
import { InfoContext } from "@/contexts/api-context";
import { cn, formatDataSize } from "@/lib/utils";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from "@/components/ui/dialog";
import { googleSansCode } from "@/lib/fonts";
import { $ } from "@/lib/i18n";
import { Button } from "@/components/ui/button";

function SystemInfoItem({
  name,
  children,
  className,
  ...props
}: PropsWithChildren & {
  icon: LucideIcon
  name: string
  className?: string
}) {
  return (
    <div className={cn("min-w-0 flex items-center gap-4", className)}>
      <div className="min-w-20 shrink-0 flex items-center self-start gap-2">
        <props.icon size={18}/>
        <span>{name}:</span>
      </div>
      <div
        className={cn("min-w-0 space-y-1 text-sm text-muted-foreground", googleSansCode.className)}
        title={typeof children === "string" ? children : undefined}>
        {children}
      </div>
    </div>
  );
}

function SystemDialog({
  children,
  asChild
}: PropsWithChildren & {
  asChild?: boolean
}) {
  const ctx = useContext(InfoContext);

  if(!ctx) return <></>;

  return (
    <Dialog>
      <DialogTrigger asChild={asChild}>{children}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{$("dashboard.system.dialog.title")}</DialogTitle>
          <DialogDescription>
            {$("dashboard.system.dialog.description")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <h3 className="text-lg font-semibold">{ctx.system.os}</h3>
          <div className="flex flex-col gap-2">
            <SystemInfoItem
              icon={Computer}
              name={$("dashboard.system.item.arch")}>
              {ctx.system.arch ?? "-"}
            </SystemInfoItem>
            <SystemInfoItem
              icon={Cpu}
              name="CPU">
              <div>{ctx.system.cpuName ?? "-"}</div>
              <div className="text-foreground">({ctx.system.cpuCore} Core(s) / {ctx.system.cpuThread} Thread(s))</div>
            </SystemInfoItem>
            {ctx.system.gpus.length > 0 && (
              <SystemInfoItem
                icon={Gpu}
                name="GPU">
                {
                  ctx.system.gpus.map((gpu, i) => (
                    <div key={i}>{gpu}</div>
                  ))
                }
              </SystemInfoItem>
            )}
            <SystemInfoItem
              icon={MemoryStick}
              name={$("dashboard.system.item.memory")}
              className="*:text-foreground">
              {formatDataSize(ctx?.system.memory ?? 0)}
            </SystemInfoItem>
          </div>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{$("dialog.close")}</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SystemCard({
  className,
}: Readonly<{
  className?: string
}>) {
  const system = useContext(InfoContext)?.system;

  if(!system) return null;

  return (
    <FunctionalCard
      icon={Cpu}
      title={$("dashboard.system.title")}
      moreDialog={SystemDialog as ExoticComponent}
      className={className}
      innerClassName="flex flex-col gap-2 px-6 pb-4 text-sm">
      <div className="flex items-center gap-2">
        <Server size={16} className="shrink-0 text-muted-foreground"/>
        <span className="truncate" title={system.os}>{system.os ?? "-"}</span>
        <span className={cn("shrink-0 text-muted-foreground", googleSansCode.className)}>{system.arch ?? "-"}</span>
      </div>
      <dl className="flex flex-wrap gap-6 *:flex *:items-center *:gap-2">
        <div>
          <dt className="flex items-center gap-2 text-muted-foreground">
            <Cpu size={16}/>
            {$("dashboard.system.item.core")}
          </dt>
          <dd className={googleSansCode.className}>{system.cpuCore ?? "-"}</dd>
        </div>
        <div>
          <dt className="flex items-center gap-2 text-muted-foreground">
            <MemoryStick size={16}/>
            {$("dashboard.system.item.memory")}
          </dt>
          <dd className={googleSansCode.className}>{formatDataSize(system.memory)}</dd>
        </div>
      </dl>
    </FunctionalCard>
  );
}

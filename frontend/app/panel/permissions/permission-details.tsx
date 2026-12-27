import type { PropsWithChildren } from "react";
import type { LuckPermsGroupResponse } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { $ } from "@/lib/i18n";

export function PermissionDetails({
  holder,
  children
}: PropsWithChildren & {
  holder: LuckPermsGroupResponse["group"]
}) {
  return (
    <header className="min-lg:max-h-1/2 shrink-0 p-4 border-b flex flex-col gap-2 overflow-y-auto o-scrollbar">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div className="min-w-0 flex flex-wrap items-center gap-2 break-all">
          <h2 className="text-lg font-semibold">{holder.name}</h2>
          {(holder.displayName && holder.displayName !== holder.name) && (
            <span className="text-sm text-muted-foreground">{holder.displayName}</span>
          )}
          {holder.weight !== undefined && (
            <Badge variant="secondary">{$("permissions.groups.weight")} {holder.weight}</Badge>
          )}
        </div>
        <div className="flex items-center gap-2">{children}</div>
      </div>
      <dl className="flex empty:hidden flex-col gap-2 text-sm [&>div]:flex [&>div]:flex-wrap [&>div]:gap-2 [&_dt]:text-muted-foreground">
        {holder.inheritedGroups.length > 0 && (
          <div>
            <dt>{$("permissions.inherited-groups")}</dt>
            <dd className="flex flex-wrap gap-1.5">
              {holder.inheritedGroups.map((group) => <Badge key={group} variant="secondary">{group}</Badge>)}
            </dd>
          </div>
        )}
        {Object.keys(holder.contexts).length > 0 && (
          <div>
            <dt>{$("permissions.contexts")}</dt>
            <dd className="flex flex-wrap gap-1.5">
              {Object.entries(holder.contexts).map(([name, values]) => (
                <Badge key={name} variant="outline" className="whitespace-normal break-all">
                  {name}={values.join(", ")}
                </Badge>
              ))}
            </dd>
          </div>
        )}
      </dl>
    </header>
  );
}

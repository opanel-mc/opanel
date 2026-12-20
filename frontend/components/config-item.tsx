import type { PropsWithChildren } from "react";
import type { LucideIcon } from "lucide-react";

export function ConfigSection({ children }: PropsWithChildren) {
  return (
    <section className="mb-4 rounded-md border flex flex-col bg-background dark:bg-transparent">
      {children}
    </section>
  );
}

export function ConfigItem({
  icon,
  name,
  description,
  children
}: PropsWithChildren & {
  icon?: LucideIcon
  name: string
  description?: string
}) {
  const Icon = icon;

  return (
    <div className="px-4 py-3 border-b last:border-b-0 flex flex-wrap items-center gap-2">
      {Icon && <Icon size={17}/>}
      <div className="mr-auto flex flex-col gap-1">
        <span className="text-sm">{name}</span>
        {description && (
          <span className="text-xs text-muted-foreground">{description}</span>
        )}
      </div>
      {children}
    </div>
  );
}

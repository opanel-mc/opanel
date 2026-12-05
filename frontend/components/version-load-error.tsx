"use client";

import { useContext, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { VersionRetryContext } from "@/contexts/api-context";
import { emitter } from "@/lib/emitter";
import { $ } from "@/lib/i18n";

export function VersionLoadError() {
  const retry = useContext(VersionRetryContext);
  const failed = retry !== undefined;

  useEffect(() => {
    if(failed) emitter.emit("loading-done");
  }, [failed]);

  if(!retry) return null;

  return (
    <div className="flex items-center gap-2 p-4">
      <p role="alert" className="text-muted-foreground">{$("common.error.server-info")}</p>
      <Button variant="outline" size="sm" onClick={retry}>{$("common.retry")}</Button>
    </div>
  );
}

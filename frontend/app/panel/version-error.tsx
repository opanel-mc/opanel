import useSWR from "swr";
import { RotateCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { useLoadingDone } from "@/hooks/use-loading-done";
import { $ } from "@/lib/i18n";
import { SubPage } from "./sub-page";

export const VERSION_KEY = "/api/version";

export function VersionError() {
  const { isValidating, mutate } = useSWR(VERSION_KEY, null);
  useLoadingDone();

  return (
    <SubPage title={$("common.error.version")} showHeader={false}>
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon"><TriangleAlert /></EmptyMedia>
          <EmptyTitle>{$("common.error.version")}</EmptyTitle>
        </EmptyHeader>
        <Button size="sm" className="cursor-pointer" disabled={isValidating} onClick={() => mutate()}>
          <RotateCw />
          {$("dashboard.empty.refresh")}
        </Button>
      </Empty>
    </SubPage>
  );
}

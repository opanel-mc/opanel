"use client";

import type { AxiosError } from "axios";
import type { APIResponse, ExtensionPagesResponse, VersionResponse } from "@/lib/types";
import { type PropsWithChildren, useEffect, useMemo, useState } from "react";
import useSWR, { SWRConfig } from "swr";
import { AppSidebar } from "@/components/app-sidebar";
import { Bulletin } from "@/components/bulletin";
import {
  SidebarInset,
  SidebarProvider
} from "@/components/ui/sidebar";
import { ExtensionsContext, VersionContext } from "@/contexts/api-context";
import { EXTENSION_PAGES_KEY } from "./settings/extensions-utils";
import { swrConfig } from "@/lib/swr";
import { useKeydown } from "@/hooks/use-keydown";
import { useCheckAuth } from "@/hooks/use-check-auth";
import { useLoadingDone } from "@/hooks/use-loading-done";
import { toastError } from "@/lib/api";
import { $ } from "@/lib/i18n";
import { changeSettings, getSettings } from "@/lib/settings";

export default function PanelLayout({ children }: PropsWithChildren) {
  return (
    <SWRConfig value={swrConfig}>
      <PanelContent>{children}</PanelContent>
    </SWRConfig>
  );
}

function PanelContent({ children }: PropsWithChildren) {
  const [authenticated, setAuthenticated] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const { data: version, error: versionError } = useSWR<APIResponse<VersionResponse>, AxiosError>(
    authenticated ? "/api/version" : null,
    {
      onError(e) {
        toastError(e, $("dashboard.error"), [
          [401, $("common.error.401")],
          [500, $("common.error.500")]
        ]);
      }
    }
  );
  const { data: extensions } = useSWR<APIResponse<ExtensionPagesResponse>>(authenticated ? EXTENSION_PAGES_KEY : null, {
    onError(error) {
      console.error("Error fetching extension pages:", error);
    }
  });
  const versionInfo = useMemo(() => {
    if(!version || version.version.split(".").length !== 2) return version;
    return { ...version, version: version.version + ".0" };
  }, [version]);

  useEffect(() => {
    setSidebarOpen(getSettings("state.sidebar.open"));
  }, []);

  useEffect(() => {
    changeSettings("state.sidebar.open", sidebarOpen);
  }, [sidebarOpen]);

  useCheckAuth(() => setAuthenticated(true));
  useLoadingDone(!!versionError);

  useKeydown("a", { ctrl: true }, (e) => {
    if(
      e.target instanceof HTMLElement
      && (e.target.matches("input, textarea") || e.target.isContentEditable)
    ) return;
    e.preventDefault();
  });
  useKeydown("p", { ctrl: true }, (e) => e.preventDefault());
  useKeydown("s", { ctrl: true }, (e) => e.preventDefault());

  return (
    <SidebarProvider
      open={sidebarOpen}
      onOpenChange={setSidebarOpen}
      className="h-[100dvh] min-h-0 overflow-hidden">
      <VersionContext value={versionInfo}>
        <ExtensionsContext value={extensions?.pages ?? []}>
          <AppSidebar />
          <SidebarInset className="min-w-0" suppressHydrationWarning>
            {authenticated && children}
          </SidebarInset>
          <Bulletin enabled={authenticated}/>
        </ExtensionsContext>
      </VersionContext>
    </SidebarProvider>
  );
}

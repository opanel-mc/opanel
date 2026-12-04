"use client";

import type { APIResponse, ExtensionPage, ExtensionPagesResponse, VersionResponse } from "@/lib/types";
import { useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { AppSidebar } from "@/components/app-sidebar";
import { Button } from "@/components/ui/button";
import { $ } from "@/lib/i18n";
import { Bulletin } from "@/components/bulletin";
import {
  SidebarInset,
  SidebarProvider
} from "@/components/ui/sidebar";
import { ExtensionsContext, VersionContext, VersionRetryContext } from "@/contexts/api-context";
import { emitter } from "@/lib/emitter";
import { sendGetRequest } from "@/lib/api";
import { useKeydown } from "@/hooks/use-keydown";
import { useCheckAuth } from "@/hooks/use-check-auth";
import { changeSettings, getSettings } from "@/lib/settings";

export default function PanelLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const [mounted, setMounted] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [versionInfo, setVersionInfo] = useState<APIResponse<VersionResponse>>();
  const [authUnavailable, setAuthUnavailable] = useState(false);
  const [versionFailed, setVersionFailed] = useState(false);
  const [extensionPages, setExtensionPages] = useState<ExtensionPage[]>([]);

  const fetchVersionInfo = async () => {
    setVersionFailed(false);
    try {
      const res = await sendGetRequest<VersionResponse>("/api/version", true, 5000);
      if(res.version.split(".").length === 2) {
        res.version += ".0";
      }
      setVersionInfo(res);
    } catch (error) {
      if(isAxiosError(error) && error.response?.status === 401) {
        window.location.href = "/login";
        return;
      }
      setVersionFailed(true);
      emitter.emit("loading-done");
    }
  };

  const fetchExtensionPages = async () => {
    try {
      const res = await sendGetRequest<ExtensionPagesResponse>("/api/extension-res");
      setExtensionPages(res.pages);
    } catch (error) {
      console.error("Error fetching extension pages:", error);
    }
  };

  useEffect(() => {
    setMounted(true);
    setSidebarOpen(getSettings("state.sidebar.open"));
  }, []);

  useEffect(() => {
    changeSettings("state.sidebar.open", sidebarOpen);
  }, [sidebarOpen]);

  const retryAuth = useCheckAuth(() => {
    setAuthenticated(true);
    fetchVersionInfo();
    fetchExtensionPages();
  }, undefined, () => {
    setAuthUnavailable(true);
    emitter.emit("loading-done");
  });

  useKeydown("a", { ctrl: true }, (e) => e.preventDefault());
  useKeydown("p", { ctrl: true }, (e) => e.preventDefault());
  useKeydown("s", { ctrl: true }, (e) => e.preventDefault());

  return (
    <SidebarProvider
      open={sidebarOpen}
      onOpenChange={setSidebarOpen}
      className="h-[100dvh] min-h-0 overflow-hidden">
      <VersionContext value={versionInfo}>
        <ExtensionsContext value={extensionPages}>
          <AppSidebar />
          <SidebarInset className="min-w-0" suppressHydrationWarning>
            <VersionRetryContext value={versionFailed ? fetchVersionInfo : undefined}>
              {authUnavailable ? (
                <div className="flex flex-col items-center gap-3 p-6">
                  <p role="alert" className="text-sm text-muted-foreground">{$("common.error.server-info")}</p>
                  <Button variant="outline" onClick={() => {
                    setAuthUnavailable(false);
                    retryAuth();
                  }}>
                    {$("common.retry")}
                  </Button>
                </div>
              ) : mounted && authenticated && children}
            </VersionRetryContext>
          </SidebarInset>
          <Bulletin enabled={authenticated}/>
        </ExtensionsContext>
      </VersionContext>
    </SidebarProvider>
  );
}

"use client";

import type { APIResponse, ExtensionPage, ExtensionPagesResponse, VersionResponse } from "@/lib/types";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { isAxiosError } from "axios";
import { Button } from "@/components/ui/button";
import { $ } from "@/lib/i18n";
import { emitter } from "@/lib/emitter";
import { AppSidebar } from "@/components/app-sidebar";
import { Bulletin } from "@/components/bulletin";
import {
  SidebarInset,
  SidebarProvider
} from "@/components/ui/sidebar";
import { ExtensionsContext, VersionContext, VersionFailedContext } from "@/contexts/api-context";
import { requestAuthCheck, sendGetRequest } from "@/lib/api";
import { useKeydown } from "@/hooks/use-keydown";
import { changeSettings, getSettings } from "@/lib/settings";

export default function PanelLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const { push } = useRouter();
  const pathname = usePathname();
  const [authAttempt, setAuthAttempt] = useState(0);
  const [authFailed, setAuthFailed] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [versionInfo, setVersionInfo] = useState<APIResponse<VersionResponse>>();
  const [versionFailed, setVersionFailed] = useState(false);
  const [extensionPages, setExtensionPages] = useState<ExtensionPage[]>([]);

  const fetchVersionInfo = async () => {
    setVersionFailed(false);
    try {
      const res = await sendGetRequest<VersionResponse>("/api/version", true, 10_000);
      if(res.version.split(".").length === 2) {
        res.version += ".0";
      }
      setVersionInfo(res);
    } catch (error) {
      setVersionFailed(true);
      emitter.emit("loading-done");
      console.error("Error fetching version info:", error);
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

  useEffect(() => {
    let active = true;
    requestAuthCheck(10_000).then(() => {
      if(!active) return;
      setAuthenticated(true);
      fetchVersionInfo();
      fetchExtensionPages();
    }, (error) => {
      if(!active) return;
      if(isAxiosError(error) && error.response?.status === 401) push("/login");
      else {
        setAuthFailed(true);
        emitter.emit("loading-done");
      }
    });
    return () => { active = false; };
  }, [authAttempt, push]);

  const retryAuth = () => {
    setAuthFailed(false);
    setAuthAttempt((attempt) => attempt + 1);
  };

  // Navigation restarts the loading bar, so finish it again while the error stays visible.
  useEffect(() => {
    if(authFailed || versionFailed) emitter.emit("loading-done");
  }, [pathname, authFailed, versionFailed]);

  useKeydown("a", { ctrl: true }, (e) => {
    if(e.target instanceof HTMLElement && (e.target.matches("input, textarea") || e.target.isContentEditable)) return;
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
        <VersionFailedContext value={versionFailed}>
          <ExtensionsContext value={extensionPages}>
            <AppSidebar />
            <SidebarInset className="min-w-0" suppressHydrationWarning>
              {(authFailed || versionFailed) && (
                <div role="alert" className="flex items-center gap-2 p-4">
                  {$("common.error.server-info")}
                  <Button variant="outline" size="sm" onClick={authFailed ? retryAuth : fetchVersionInfo}>{$("common.retry")}</Button>
                </div>
              )}
              {mounted && authenticated && children}
            </SidebarInset>
            <Bulletin enabled={authenticated}/>
          </ExtensionsContext>
        </VersionFailedContext>
      </VersionContext>
    </SidebarProvider>
  );
}

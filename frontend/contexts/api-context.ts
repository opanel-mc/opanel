import type {
  APIResponse, 
  EconomyResponse,
  ExtensionPage, 
  MonitorData, 
  InfoResponse, 
  VersionResponse 
} from "@/lib/types";
import React from "react";

function getAPIContext<R>() {
  const ctx = React.createContext<APIResponse<R> | undefined>(undefined);
  ctx.displayName = "APIContext";
  return ctx;
}

// Undefined while loading, null if the version request failed.
export const VersionContext = React.createContext<APIResponse<VersionResponse> | null | undefined>(undefined);
export const InfoContext = getAPIContext<InfoResponse>();
export const EconomyContext = getAPIContext<EconomyResponse & { refreshing: boolean }>();

export const ExtensionsContext = React.createContext<ExtensionPage[]>([]);
ExtensionsContext.displayName = "ExtensionsContext";

export const MonitorContext = React.createContext<MonitorData[]>(undefined!);
MonitorContext.displayName = "APIContext";

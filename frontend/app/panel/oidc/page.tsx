"use client";

import type { AxiosError } from "axios";
import type { APIResponse, OidcConfigResponse } from "@/lib/types";
import useSWR from "swr";
import { useState } from "react";
import { ShieldCheck, Trash2, Plus, ShieldEllipsis } from "lucide-react";
import { toast } from "sonner";
import { SubPage } from "../sub-page";
import { useLoadingDone } from "@/hooks/use-loading-done";
import { $ } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sendGetRequest, sendPostRequest, sendDeleteRequest, toastError } from "@/lib/api";
import { ConfigItem, ConfigSection } from "@/components/config-item";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from "@/components/ui/empty";
import { googleSansCode } from "@/lib/fonts";
import { cn } from "@/lib/utils";

const ALLOWED_USERS_KEY = "/api/auth/oidc/allowed-users";

function onOidcError(e: AxiosError) {
  toastError(e, $("oidc.fetch.error"), [
    [401, $("common.error.401")],
    [500, $("common.error.500")]
  ]);
}

export default function OIDCConfiguration() {
  const [newUserId, setNewUserId] = useState("");
  const { data: config, error: configError } = useSWR<APIResponse<OidcConfigResponse>, AxiosError>(
    "/api/auth/oidc/config",
    (route: string) => sendGetRequest<OidcConfigResponse>(route, false),
    { onError: onOidcError }
  );
  const { data, error, mutate } = useSWR<APIResponse<{ allowedUserIds: string[] }>, AxiosError>(
    config?.enabled ? ALLOWED_USERS_KEY : null,
    { onError: onOidcError }
  );
  const allowedUserIds = data?.allowedUserIds;

  useLoadingDone(!!configError || (!!config && (!config.enabled || !!data || !!error)));

  const handleAdd = async () => {
    const trimmed = newUserId.trim();
    if(!trimmed) return;

    try {
      await sendPostRequest(ALLOWED_USERS_KEY, { userId: trimmed });
      setNewUserId("");
      toast.success($("oidc.add.success"));
      mutate((current) => {
        if(!current || current.allowedUserIds.includes(trimmed)) return current;
        return { ...current, allowedUserIds: [...current.allowedUserIds, trimmed] };
      });
    } catch (e: any) {
      toastError(e, $("oidc.add.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
    }
  };

  const handleRemove = async (userId: string) => {
    try {
      await sendDeleteRequest(ALLOWED_USERS_KEY, { userId });
      toast.success($("oidc.remove.success"));
      mutate((current) => current && {
        ...current,
        allowedUserIds: current.allowedUserIds.filter((id) => id !== userId)
      });
    } catch (e: any) {
      toastError(e, $("oidc.remove.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
    }
  };

  if(!config && !configError) return <></>;

  return (
    <SubPage
      title="OIDC"
      subTitle="OIDC"
      description={$("oidc.description")}
      category={$("nav.settings")}
      icon={<ShieldCheck />}
      pageClassName="min-xl:px-64!">
      {
        config?.enabled
        ? (
          <>
            <h2 className="mb-3 text-lg font-semibold">{$("oidc.item.basic-info")}</h2>
            <ConfigSection>
              {config.displayName && (
                <ConfigItem name={$("oidc.item.provider")}>
                  <span className="text-sm font-medium">{config.displayName}</span>
                </ConfigItem>
              )}
              {config.discoveryUrl && (
                <ConfigItem name={$("oidc.item.discovery-url")}>
                  <span className={cn("text-sm", googleSansCode.className)}>{config.discoveryUrl}</span>
                </ConfigItem>
              )}
              {config.clientId && (
                <ConfigItem name={$("oidc.item.client-id")}>
                  <span className={cn("text-sm", googleSansCode.className)}>{config.clientId}</span>
                </ConfigItem>
              )}
            </ConfigSection>
            <h2 className="mt-6 mb-3 text-lg font-semibold">{$("oidc.item.allowed-users")}</h2>
            <div className="max-h-[360px] rounded-md border flex flex-col overflow-hidden bg-background dark:bg-transparent">
              <div className="overflow-y-auto">
                {
                  !allowedUserIds || allowedUserIds.length === 0
                  ? (
                    <span className="px-4 py-3 block text-sm text-muted-foreground">
                      {allowedUserIds ? $("oidc.item.allowed-users.empty") : error && $("oidc.fetch.error")}
                    </span>
                  )
                  : (
                    allowedUserIds.map((userId) => (
                      <div key={userId} className="px-4 py-2 border-b last:border-b-0 flex items-center gap-2">
                        <span className={cn("mr-auto text-sm", googleSansCode.className)}>{userId}</span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:text-destructive cursor-pointer"
                          onClick={() => handleRemove(userId)}>
                          <Trash2 size={16}/>
                        </Button>
                      </div>
                    ))
                  )
                }
              </div>
              <div className="sticky bottom-0 p-2 border-t flex gap-2 bg-background">
                <Input
                  className="flex-1"
                  placeholder={$("oidc.item.allowed-users.placeholder")}
                  disabled={!data}
                  value={newUserId}
                  onChange={(e) => setNewUserId(e.target.value)}
                  onKeyDown={(e) => { if(e.key === "Enter") handleAdd(); }}/>
                <Button
                  className="cursor-pointer"
                  disabled={!data || !newUserId.trim()}
                  onClick={handleAdd}>
                  <Plus />
                  {$("oidc.add")}
                </Button>
              </div>
            </div>
          </>
        )
        : (
          <Empty className="border border-solid rounded-md">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ShieldEllipsis />
              </EmptyMedia>
              <EmptyTitle>{configError ? $("oidc.fetch.error") : $("oidc.empty.title")}</EmptyTitle>
              {!configError && <EmptyDescription>{$("oidc.empty.description")}</EmptyDescription>}
            </EmptyHeader>
          </Empty>
        )
      }
    </SubPage>
  );
}

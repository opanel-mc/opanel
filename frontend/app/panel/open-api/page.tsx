"use client";

import type { AxiosError } from "axios";
import type { APIResponse } from "@/lib/types";
import useSWR from "swr";
import Link from "next/link";
import { useState } from "react";
import { Bot, Unplug } from "lucide-react";
import { SubPage } from "../sub-page";
import { revalidateBeforePaint } from "@/lib/swr";
import { $ } from "@/lib/i18n";
import { ConfigItem, ConfigSection } from "@/components/config-item";
import { Switch } from "@/components/ui/switch";
import { sendPostRequest, toastError } from "@/lib/api";
import {
  Interface, 
  InterfaceDescription, 
  InterfaceRequest, 
  InterfaceResponse, 
  InterfaceSection 
} from "./interface";
import { Text } from "@/components/i18n-text";
import { useLoadingDone } from "@/hooks/use-loading-done";
import { Button } from "@/components/ui/button";
import { copyToClipboard } from "@/lib/utils";
import {
  generateOpenAPIPrompt,
  OPEN_API_INTERFACES,
  type OpenAPIInterfaceName
} from "./interface-data";

type EnabledResponse = APIResponse<{ enabled: boolean }>;

function useInterface(name: OpenAPIInterfaceName, enabled: boolean) {
  return useSWR<EnabledResponse, AxiosError>(enabled ? `/api/open-api/${name}` : null, {
    use: [revalidateBeforePaint],
    onError(e) {
      toastError(e, `${$("open-api.fetch.error")} (${name})`, [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
    }
  });
}

export default function OpenAPI() {
  const { data, error, isValidating, mutate } = useSWR<EnabledResponse, AxiosError>("/api/open-api", {
    use: [revalidateBeforePaint],
    onError(e) {
      toastError(e, $("open-api.fetch.error"), [
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
    }
  });
  const enabled = data?.enabled ?? false;
  const interfaces = {
    info: useInterface("info", enabled),
    monitor: useInterface("monitor", enabled),
    plugins: useInterface("plugins", enabled),
    players: useInterface("players", enabled),
    logs: useInterface("logs", enabled)
  };
  const [updatingInterfaces, setUpdatingInterfaces] = useState<Set<OpenAPIInterfaceName>>(
    () => new Set()
  );

  const handleToggleOpenAPI = async (enabled: boolean) => {
    try {
      await sendPostRequest(`/api/open-api?enabled=${enabled ? "1" : "0"}`);
      mutate((current) => current && { ...current, enabled }, { revalidate: false });
    } catch (e: any) {
      toastError(e, enabled ? $("open-api.toggle.enable.error") : $("open-api.toggle.disable.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
    }
  };

  const handleToggleInterface = async (
    interfaceName: OpenAPIInterfaceName,
    interfaceEnabled: boolean
  ) => {
    setUpdatingInterfaces((current) => new Set(current).add(interfaceName));

    try {
      await sendPostRequest(`/api/open-api/${interfaceName}?enabled=${interfaceEnabled ? "1" : "0"}`);
      interfaces[interfaceName].mutate((current) => current && {
        ...current,
        enabled: interfaceEnabled
      }, { revalidate: false });
    } catch (e: any) {
      toastError(
        e,
        `${interfaceEnabled ? $("open-api.toggle.enable.error") : $("open-api.toggle.disable.error")} (${interfaceName})`,
        [
          [400, $("common.error.400")],
          [401, $("common.error.401")],
          [500, $("common.error.500")]
        ]
      );
    } finally {
      setUpdatingInterfaces((current) => {
        const next = new Set(current);
        next.delete(interfaceName);
        return next;
      });
    }
  };

  const interfaceStates = Object.fromEntries(
    OPEN_API_INTERFACES.map(({ name }) => [name, interfaces[name].data?.enabled])
  );
  const interfaceStatesLoaded = !isValidating && !error && OPEN_API_INTERFACES.every(
    ({ name }) => interfaceStates[name] !== undefined && !interfaces[name].isValidating && !interfaces[name].error
  );

  const handleCopyPrompt = () => {
    if(!interfaceStatesLoaded) return;

    copyToClipboard(generateOpenAPIPrompt(interfaceStates, window.location.origin));
  };

  useLoadingDone(!!data || !!error);

  return (
    <SubPage
      title={$("open-api.title")}
      description={$("open-api.description")}
      category={$("sidebar.config")}
      icon={<Unplug />}
      pageClassName="min-xl:px-64!">
      <ConfigSection>
        <ConfigItem name={$("open-api.item.enabled")}>
          <Switch
            disabled={!data || updatingInterfaces.size > 0}
            checked={enabled}
            onCheckedChange={(enabled) => handleToggleOpenAPI(enabled)}/>
        </ConfigItem>
      </ConfigSection>
      {enabled && (
        <>
          <Text
            className="mb-4 block text-sm text-muted-foreground"
            id="open-api.hint"
            args={[
              <Link
                href="https://opanel.cn"
                target="_blank"
                rel="noopener noreferrer"
                key={0}>
                opanel.cn
              </Link>
            ]}/>
          <div className="mb-3 px-1 flex justify-between items-center gap-2">
            <h2 className="text-lg font-semibold">
              {$("open-api.interfaces.title")}
            </h2>
            <Button
              variant="outline"
              size="sm"
              className="cursor-pointer"
              disabled={!interfaceStatesLoaded || updatingInterfaces.size > 0}
              onClick={handleCopyPrompt}>
              <Bot />
              {$("open-api.prompt.copy")}
            </Button>
          </div>
          {OPEN_API_INTERFACES.map(({ name, icon, endpoints }) => (
            <InterfaceSection
              key={name}
              interfaceName={name}
              icon={icon}
              enabled={interfaceStates[name] ?? false}
              disabled={interfaceStates[name] === undefined || updatingInterfaces.has(name)}
              onEnabledChange={(enabled) => handleToggleInterface(name, enabled)}>
              {endpoints.map(({
                method, 
                route, 
                description, 
                request, 
                response 
              }) => (
                <Interface
                  key={`${method}-${route}`}
                  method={method}
                  route={route}>
                  <InterfaceDescription>
                    {$(description)}
                  </InterfaceDescription>
                  <InterfaceRequest def={request}/>
                  {response !== undefined && (
                    <InterfaceResponse def={response}/>
                  )}
                </Interface>
              ))}
            </InterfaceSection>
          ))}
        </>
      )}
    </SubPage>
  );
}

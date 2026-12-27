"use client";

import type { PropsWithChildren } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ChevronDown, 
  Cog, 
  FilePen, 
  Puzzle, 
  Server, 
  SettingsIcon, 
  SquareTerminal 
} from "lucide-react";
import { changeSettings, getSettings, resetSettings, type SettingsStorageType } from "@/lib/settings";
import { SubPage } from "../sub-page";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  controlWidth, 
  SettingsFontSizeSlider, 
  SettingsNumberInput, 
  SettingsSlider, 
  SettingsSwitch 
} from "./settings-control";
import { Button } from "@/components/ui/button";
import { LoginBannerDialog } from "./login-banner-dialog";
import { LaunchCommandDialog } from "./launch-command-dialog";
import { SecurityDialog } from "./security-dialog";
import { UpdateDialog } from "./update-dialog";
import { cn } from "@/lib/utils";
import { isPumpkin } from "@/lib/server-type";
import { googleSansCode } from "@/lib/fonts";
import { AvatarProvider, SkinProvider } from "@/lib/types";
import { type LanguageCode, languages } from "@/lang";
import { $ } from "@/lib/i18n";
import { sendDeleteRequest, sendGetRequest, sendPostRequest, toastError } from "@/lib/api";
import { Switch } from "@/components/ui/switch";
import { emitter } from "@/lib/emitter";
import { toastRestartAlert } from "@/components/restart-alert";
import { useLoadingDone } from "@/hooks/use-loading-done";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { getLogLevels } from "@/lib/ws/terminal";
import { Extensions } from "./extensions";
import { serverType } from "@/lib/global";
import FlagCN from "@/assets/images/misc/flag-cn.svg?url";
import FlagDE from "@/assets/images/misc/flag-de.svg?url";
import FlagUS from "@/assets/images/misc/flag-us.svg?url";
import FlagFR from "@/assets/images/misc/flag-fr.svg?url";
import FlagKR from "@/assets/images/misc/flag-kr.svg?url";
import FlagKP from "@/assets/images/misc/flag-kp.svg?url";
import FlagJP from "@/assets/images/misc/flag-jp.svg?url";

const LANGUAGE_FLAGS = [FlagCN, FlagDE, FlagUS, FlagFR, FlagKR, FlagKP, FlagJP] as const;

const SETTINGS_TAB_VALUES = [
  "general",
  "server",
  "terminal",
  "editor",
  "extensions",
] as const;

function Section({ className, children }: PropsWithChildren & {
  className?: string
}) {
  return (
    <div className={cn("rounded-md flex border flex-col bg-background dark:bg-transparent", className)}>{children}</div>
  );
}

function SectionGroup({
  title,
  children
}: PropsWithChildren & {
  title: string
}) {
  return (
    <div className="mb-4 flex flex-col gap-3">
      <h3 className="mx-1 font-semibold">{title}</h3>
      {children}
    </div>
  );
}

function SettingsItem<K extends keyof SettingsStorageType>({
  name,
  description,
  control,
  id
}: {
  id: K
  name: React.ReactNode
  description?: string
  control: React.ReactNode
}) {
  return (
    <div id={id} className="px-4 py-3 border-b last:border-b-0 flex flex-wrap justify-between items-center gap-2">
      <div className="flex flex-col gap-1">
        <span className="text-sm">{name}</span>
        <span className="text-xs text-muted-foreground whitespace-pre-line">{description}</span>
      </div>
      {control}
    </div>
  );
}

export default function Settings() {
  const { replace } = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tabFromUrl = searchParams.get("tab");
  const currentTab = (
    (SETTINGS_TAB_VALUES as readonly string[]).includes(tabFromUrl ?? "")
    ? (tabFromUrl as (typeof SETTINGS_TAB_VALUES)[number])
    : "general"
  );
  const [openLaunchCommand, setOpenLaunchCommand] = useState(false);
  const [mapFeatureEnabled, setMapFeatureEnabled] = useState(false);
  const [showInfoLevel, setShowInfoLevel] = useState(getSettings("terminal.log-levels").includes("INFO"));
  const [showWarnLevel, setShowWarnLevel] = useState(getSettings("terminal.log-levels").includes("WARN"));
  const [showErrorLevel, setShowErrorLevel] = useState(getSettings("terminal.log-levels").includes("ERROR"));

  const setTab = (value: string) => {
    if(!pathname.startsWith("/panel/settings")) return;

    const next = new URLSearchParams(searchParams.toString());
    next.set("tab", value);
    replace(`${pathname}?${next.toString()}`);
  };
  
  const fetchMapFeatureEnabled = useCallback(async () => {
    if(isPumpkin(serverType)) return;

    try {
      const { enabled: mapEnabled } = await sendGetRequest<{ enabled: boolean }>("/api/map");
      setMapFeatureEnabled(mapEnabled);
    } catch (e: any) {
      toastError(e, $("map.fetch-enabled.error"), [
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
    }
  }, []);
  
  const handleToggleMap = async (enabled: boolean) => {
    try {
      await sendPostRequest(`/api/map?enabled=${enabled ? "1" : "0"}`);
      setMapFeatureEnabled(enabled);
      toastRestartAlert();
    } catch (e: any) {
      toastError(e, enabled ? $("map.toggle.enable.error") : $("map.toggle.disable.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
    }
  };

  useEffect(() => {
    // oxlint-disable-next-line legibility/prefer-guard-clauses
    if(
      searchParams.has("openLaunchCommand")
      && pathname.startsWith("/panel/settings")
    ) {
      setOpenLaunchCommand(true);
      toast.warning($("settings.server.launch-command.required"));
      
      const next = new URLSearchParams(searchParams.toString());
      next.delete("openLaunchCommand");
      replace(`${pathname}?${next.toString()}`);
      
      setTab("server");
    }
  // oxlint-disable-next-line react/exhaustive-deps
  }, []);
  
  useEffect(() => {
    changeSettings("terminal.log-levels", getLogLevels(showInfoLevel, showWarnLevel, showErrorLevel));
  }, [showInfoLevel, showWarnLevel, showErrorLevel]);

  useEffect(() => {
    fetchMapFeatureEnabled();

    emitter.on("refresh-data", fetchMapFeatureEnabled);
    return () => {
      emitter.off("refresh-data", fetchMapFeatureEnabled);
    };
  }, [fetchMapFeatureEnabled]);

  useLoadingDone();

  return (
    <SubPage
      title={$("settings.title")}
      icon={<SettingsIcon />}
      pageClassName="min-xl:px-64!">
      <div className="mb-4 flex min-sm:hidden justify-end">
        <Button
          variant="outline"
          className="cursor-pointer"
          onClick={async () => {
            resetSettings();
            await sendDeleteRequest("/assets/reset/login-banner");
            window.location.reload();
          }}>
          {$("settings.reset")}
        </Button>
      </div>
      <Tabs
        value={currentTab}
        onValueChange={setTab}
        className="mt-4 [&>[data-slot=tabs-content]]:mt-4">
        <div className="flex items-end">
          <TabsList>
            <TabsTrigger value="general">
              <Cog />
              {$("settings.general.title")}
            </TabsTrigger>
            <TabsTrigger value="server">
              <Server />
              {$("settings.server.title")}
            </TabsTrigger>
            <TabsTrigger value="terminal">
              <SquareTerminal />
              {$("settings.terminal.title")}
            </TabsTrigger>
            <TabsTrigger value="editor">
              <FilePen />
              {$("settings.editor.title")}
            </TabsTrigger>
            {!isPumpkin(serverType) && (
              <TabsTrigger value="extensions">
                <Puzzle />
                {$("settings.extensions.title")}
              </TabsTrigger>
            )}
          </TabsList>
          <div className="pb-2 border-b max-sm:hidden">
            <Button
              variant="outline"
              className="cursor-pointer"
              onClick={async () => {
                resetSettings();
                await sendDeleteRequest("/assets/reset/login-banner");
                window.location.reload();
              }}>
              {$("settings.reset")}
            </Button>
          </div>
        </div>
        <TabsContent value="general" className="space-y-3">
          <Section className="mb-4">
            <SettingsItem
              id="players.avatar-provider"
              name={$("settings.players.avatar-provider")}
              description={$("settings.players.avatar-provider.description")}
              control={(
                <Select
                  defaultValue={getSettings("players.avatar-provider")}
                  onValueChange={(value) => {
                    value !== "$custom" && changeSettings("players.avatar-provider", value);
                  }}>
                  <SelectTrigger className={controlWidth}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={AvatarProvider.MINOTAR} title={AvatarProvider.MINOTAR}>Minotar</SelectItem>
                    <SelectItem value={AvatarProvider.MINEATAR} title={AvatarProvider.MINEATAR}>Mineatar</SelectItem>
                    <SelectItem value={AvatarProvider.MCHEADS} title={AvatarProvider.MCHEADS}>MC Heads</SelectItem>
                  </SelectContent>
                </Select>
              )}/>
            <SettingsItem
              id="players.skin-provider"
              name={$("settings.players.skin-provider")}
              description={$("settings.players.skin-provider.description")}
              control={(
                <Select
                  defaultValue={getSettings("players.skin-provider")}
                  onValueChange={(value) => {
                    value !== "$custom" && changeSettings("players.skin-provider", value);
                  }}>
                  <SelectTrigger className={controlWidth}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={SkinProvider.MINOTAR} title={SkinProvider.MINOTAR}>Minotar</SelectItem>
                    <SelectItem value={SkinProvider.MINEATAR} title={SkinProvider.MINEATAR}>Mineatar</SelectItem>
                    <SelectItem value={SkinProvider.MCHEADS} title={SkinProvider.MCHEADS}>MC Heads</SelectItem>
                  </SelectContent>
                </Select>
              )}/>
            {/* <SettingsItem
              id="players.cape-provider"
              name={$("settings.players.cape-provider")}
              description={$("settings.players.cape-provider.description")}
              control={
                <Select
                  defaultValue={getSettings("players.cape-provider")}
                  onValueChange={(value) => {
                    value !== "$custom" && changeSettings("players.cape-provider", value);
                  }}>
                  <SelectTrigger className={controlWidth}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={CapeProvider.CRAFATAR} title={CapeProvider.CRAFATAR}>Crafatar</SelectItem>
                  </SelectContent>
                </Select>
              }/> */}
          </Section>
          <SectionGroup title={$("settings.dashboard.title")}>
            <Section>
              <SettingsItem
                id="dashboard.ping-interval"
                name={$("settings.dashboard.ping-interval")}
                description={$("settings.dashboard.ping-interval.description")}
                control={<SettingsSlider id="dashboard.ping-interval" unit="ms" min={1000} max={30000} step={1000}/>}/>
            </Section>
          </SectionGroup>
          <SectionGroup title="OPanel">
            <Section>
              <SettingsItem
                id="system.language"
                name={(
                  <span className="flex items-center gap-1">
                    {LANGUAGE_FLAGS.map((src) => (
                      <img key={src} src={src} alt="" className="aspect-3/2 h-3 shrink-0 sm:h-3.5 rounded-xs"/>
                    ))}
                  </span>
                )}
                control={(
                  <Select
                    defaultValue={getSettings("system.language")}
                    onValueChange={(value) => {
                      changeSettings("system.language", value as LanguageCode);
                      window.location.reload();
                    }}>
                    <SelectTrigger className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.keys(languages).map((lang, i) => (
                        <SelectItem value={lang} key={i}>{languages[lang]["$lang"]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}/>
              <SettingsItem
                id="system.login-banner"
                name={$("settings.login-banner.title")}
                description={$("settings.login-banner.description")}
                control={(
                  <LoginBannerDialog asChild>
                    <Button className="cursor-pointer" size="sm">{$("settings.system.login-banner.modify")}</Button>
                  </LoginBannerDialog>
                )}/>
              <SettingsItem
                id="system.mcp"
                name={$("settings.system.mcp")}
                description={$("settings.system.mcp.description")}
                control={(
                  <Button
                    className="cursor-pointer"
                    size="sm"
                    asChild>
                    <Link href="/panel/mcp">{$("settings.system.mcp.configure")}</Link>
                  </Button>
                )}/>
              {!isPumpkin(serverType) && (
                <SettingsItem
                  id="system.oidc"
                  name="OIDC"
                  description={$("oidc.description")}
                  control={(
                    <Button
                      className="cursor-pointer"
                      size="sm"
                      asChild>
                      <Link href="/panel/oidc">{$("settings.system.oidc.configure")}</Link>
                    </Button>
                  )}/>
              )}
              <SettingsItem
                id="system.access-key"
                name={$("settings.system.access-key")}
                control={(
                  <SecurityDialog asChild>
                    <Button className="cursor-pointer" size="sm">{$("settings.system.access-key.modify")}</Button>
                  </SecurityDialog>
                )}/>
              <SettingsItem
                id="system.check-update"
                name={$("settings.system.check-update")}
                control={(
                  <UpdateDialog asChild>
                    <Button className="cursor-pointer" size="sm">{$("settings.system.check-update.check")}</Button>
                  </UpdateDialog>
                )}/>
            </Section>
          </SectionGroup>
        </TabsContent>
        <TabsContent value="server">
          <Section>
            <SettingsItem
              id="server.launch-command"
              name={$("settings.server.launch-command")}
              description={$("settings.server.launch-command.description")}
              control={(
                <LaunchCommandDialog
                  asChild
                  open={openLaunchCommand}
                  onOpenChange={setOpenLaunchCommand}>
                  <Button className="cursor-pointer" size="sm">{$("settings.server.launch-command.modify")}</Button>
                </LaunchCommandDialog>
              )}/>
            <SettingsItem
              id="server.map-feature"
              name={$("settings.server.map-feature")}
              description={$("settings.server.map-feature.description")}
              control={(
                <Switch
                  checked={mapFeatureEnabled}
                  disabled={isPumpkin(serverType)}
                  onCheckedChange={handleToggleMap}/>
              )}/>
          </Section>
        </TabsContent>
        <TabsContent value="terminal">
          <Section>
            <SettingsItem
              id="terminal.autocomplete"
              name={$("settings.terminal.autocomplete")}
              control={<SettingsSwitch id="terminal.autocomplete"/>}/>
            <SettingsItem
              id="terminal.word-wrap"
              name={$("settings.terminal.word-wrap")}
              control={<SettingsSwitch id="terminal.word-wrap"/>}/>
            <SettingsItem
              id="terminal.font-size"
              name={$("settings.terminal.font-size")}
              description={$("settings.terminal.font-size.description")}
              control={<SettingsFontSizeSlider id="terminal.font-size"/>}/>
            <SettingsItem
              id="terminal.max-log-lines"
              name={$("settings.terminal.max-log-lines")}
              description={$("settings.terminal.max-log-lines.description")}
              control={<SettingsNumberInput id="terminal.max-log-lines" min={100} max={20000}/>}/>
            <SettingsItem
              id="terminal.log-levels"
              name={$("settings.terminal.log-levels")}
              description={$("settings.terminal.log-levels.description")}
              control={(
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      className={cn("justify-between [&>svg]:text-muted-foreground [&>svg]:opacity-50", controlWidth)}>
                      {$("settings.terminal.log-levels.placeholder")}
                      <ChevronDown />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className={cn(controlWidth, googleSansCode.className)}>
                    <DropdownMenuCheckboxItem checked={showInfoLevel} onCheckedChange={setShowInfoLevel}>
                      INFO
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem checked={showWarnLevel} onCheckedChange={setShowWarnLevel}>
                      WARN
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem checked={showErrorLevel} onCheckedChange={setShowErrorLevel}>
                      ERROR
                    </DropdownMenuCheckboxItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}/>
            <SettingsItem
              id="terminal.log-time"
              name={$("settings.terminal.log-time")}
              control={<SettingsSwitch id="terminal.log-time"/>}/>
            <SettingsItem
              id="terminal.thread-name"
              name={$("settings.terminal.thread-name")}
              control={<SettingsSwitch id="terminal.thread-name"/>}/>
            <SettingsItem
              id="terminal.source-name"
              name={$("settings.terminal.source-name")}
              control={<SettingsSwitch id="terminal.source-name"/>}/>
            <SettingsItem
              id="terminal.rich-style"
              name={$("settings.terminal.rich-style")}
              description={$("settings.terminal.rich-style.description")}
              control={<SettingsSwitch id="terminal.rich-style"/>}/>
          </Section>
        </TabsContent>
        <TabsContent value="editor">
          <SectionGroup title={$("settings.code-of-conduct.title")}>
            <Section>
              <SettingsItem
                id="code-of-conduct.auto-saving-interval"
                name={$("settings.code-of-conduct.auto-saving-interval")}
                description={$("settings.code-of-conduct.auto-saving-interval.description")}
                control={<SettingsSlider id="code-of-conduct.auto-saving-interval" unit="ms" min={1000} max={5000} step={500}/>}/>
            </Section>
          </SectionGroup>
          <SectionGroup title={$("settings.monaco.title")}>
            <Section>
              <SettingsItem
                id="monaco.word-wrap"
                name={$("settings.monaco.word-wrap")}
                control={<SettingsSwitch id="monaco.word-wrap"/>}/>
              <SettingsItem
                id="monaco.font-size"
                name={$("settings.monaco.font-size")}
                description={$("settings.monaco.font-size.description")}
                control={<SettingsFontSizeSlider id="monaco.font-size"/>}/>
            </Section>
          </SectionGroup>
        </TabsContent>
        <TabsContent value="extensions">
          <Extensions />
        </TabsContent>
      </Tabs>
    </SubPage>
  );
}

"use client";

import type { AxiosError } from "axios";
import type { APIResponse, CommandShortcut, TerminalShortcutsResponse } from "@/lib/types";
import useSWR from "swr";
import {
  type KeyboardEvent,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState
} from "react";
import {
  ArrowUp, 
  CaseSensitive, 
  Filter, 
  Maximize, 
  Minimize, 
  Pen, 
  Plus, 
  Regex, 
  TextSearch, 
  X 
} from "lucide-react";
import { toast } from "sonner";
import { useWebSocket } from "@/hooks/use-websocket";
import { TerminalViewer } from "@/components/terminal-viewer";
import { Button } from "@/components/ui/button";
import { AutocompleteInput } from "@/components/autocomplete-input";
import { cn, getCurrentArgumentIndex } from "@/lib/utils";
import { SubPage } from "../sub-page";
import { sendDeleteRequest, sendPostRequest, toastError } from "@/lib/api";
import { changeSettings, getSettings } from "@/lib/settings";
import { googleSansCode } from "@/lib/fonts";
import { $ } from "@/lib/i18n";
import { getLogLevels, TerminalClient } from "@/lib/ws/terminal";
import { Toggle } from "@/components/ui/toggle";
import { CreateShortcutDialog } from "./create-shortcut-dialog";
import { EditShortcutDialog } from "./edit-shortcut-dialog";
import { HistorySheet } from "./history-sheet";
import { VersionContext } from "@/contexts/api-context";
import { emitter } from "@/lib/emitter";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput
} from "@/components/ui/input-group";
import { useKeydown } from "@/hooks/use-keydown";
import { useIsMobile } from "@/hooks/use-mobile";

const MCDR_COMMAND_PREFIX = "!!";
const MCDR_AUTOCOMPLETE_LIST = [
  "MCDR",
  "help"
];

function parseRegex(regex: string): RegExp {
  try {
    return new RegExp(regex);
  } catch {
    return new RegExp("");
  }
}

export default function Terminal() {
  const isMobile = useIsMobile();
  const versionCtx = useContext(VersionContext);
  const client = useWebSocket(TerminalClient);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const terminalContainerRef = useRef<HTMLDivElement | null>(null);
  const argIndexRef = useRef(0);
  const [autocompleteList, setAutocompleteList] = useState<string[]>([]);
  const [historyList, setHistoryList] = useState<string[]>(getSettings("state.terminal.history"));
  const persistedHistoryRef = useRef(historyList);
  const historyIndexRef = useRef(historyList.length);
  const [showInfoLevel, setShowInfoLevel] = useState(getSettings("terminal.log-levels").includes("INFO"));
  const [showWarnLevel, setShowWarnLevel] = useState(getSettings("terminal.log-levels").includes("WARN"));
  const [showErrorLevel, setShowErrorLevel] = useState(getSettings("terminal.log-levels").includes("ERROR"));
  const [fullscreen, setFullscreen] = useState(false);
  const [legacyShortcuts, setLegacyShortcuts] = useState(getSettings("terminal.shortcuts") ?? []);
  const [editingShortcuts, setEditingShortcuts] = useState(false);
  const [isTypingMCDRCommand, setTypingMCDRCommand] = useState(false);

  const [showSearchBox, setShowSearchBox] = useState(false);
  const [searchString, setSearchString] = useState("");
  const [searchCaseSensitive, setSearchCaseSensitive] = useState(false);
  const [searchRegexMode, setSearchRegexMode] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const { data, mutate } = useSWR<APIResponse<TerminalShortcutsResponse>, AxiosError>("/api/terminal/shortcuts", {
    onError(e) {
      toastError(e, $("terminal.shortcut.fetch.error"), [
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
    }
  });

  const shortcuts = new Map<string, CommandShortcut>();
  for(const shortcut of legacyShortcuts) {
    if(!shortcuts.has(shortcut.name)) shortcuts.set(shortcut.name, shortcut);
  }
  for(const [name, command] of Object.entries(data?.shortcuts ?? {})) {
    if(!shortcuts.has(name)) shortcuts.set(name, { name, command });
  }

  const handleSend = useCallback(() => {
    if(!inputRef.current || !client) return;

    const command = inputRef.current.value;
    if(command.length === 0) {
      toast.warning($("terminal.input.empty"));
      return;
    }

    client.send("command", command);
    argIndexRef.current = 0;
    setHistoryList((current) => [...current, command]);
    historyIndexRef.current = historyList.length + 1;
    inputRef.current.value = "";
    inputRef.current?.focus();
  }, [client, historyList]);

  const handleKeydown = (e: KeyboardEvent) => {
    if(!inputRef.current || !client) return;
    const elem = inputRef.current;

    if(document.activeElement !== elem) return;

    switch(e.key) {
      case "Enter":
        handleSend();
        setAutocompleteList([]);
        break;
      case "ArrowUp":
        if(e.defaultPrevented || historyList.length === 0) break;
        e.preventDefault();
        historyIndexRef.current = Math.max(0, historyIndexRef.current - 1);
        elem.value = historyList[historyIndexRef.current];
        break;
      case "ArrowDown":
        if(e.defaultPrevented || historyList.length === 0) break;
        e.preventDefault();
        historyIndexRef.current = Math.min(historyList.length, historyIndexRef.current + 1);
        elem.value = (
          historyIndexRef.current === historyList.length
          ? ""
          : historyList[historyIndexRef.current]
        );
        break;
    }
  };

  const handleInput = useCallback(async () => {
    if(!inputRef.current || !client) return;
    const elem = inputRef.current;

    if(versionCtx?.mcdr) {
      const hasMCDRPrefix = elem.value.startsWith(MCDR_COMMAND_PREFIX);
      // not typing MCDR command -> start typing MCDR command
      if(hasMCDRPrefix) {
        setAutocompleteList(MCDR_AUTOCOMPLETE_LIST);
        setTypingMCDRCommand(true);
        return;
      }
      // typing MCDR command -> not typing MCDR command
      // reset the states if the previous state is typing MCDR command
      if(isTypingMCDRCommand) {
        setAutocompleteList([]);
        setTypingMCDRCommand(false);
        argIndexRef.current = 0;
      }
    }

    const hasPrefix = elem.value.startsWith("/");
    const command = hasPrefix ? elem.value.substring(1) : elem.value;

    const realArgIndex = getCurrentArgumentIndex(command, (elem.selectionStart ?? 0) - (hasPrefix ? 1 : 0));
    if(realArgIndex !== argIndexRef.current) {
      client.send("autocomplete", {
        command,
        argIndex: realArgIndex
      });
      argIndexRef.current = realArgIndex;
    }
  }, [client, versionCtx, isTypingMCDRCommand]);

  const handleFullscreen = () => {
    if(!terminalContainerRef.current) return;

    const terminalContainer = terminalContainerRef.current;
    if(!document.fullscreenElement && !fullscreen) {
      terminalContainer.requestFullscreen();
      setFullscreen(true);
    } else if(document.fullscreenElement && fullscreen) {
      document.exitFullscreen();
      setFullscreen(false);
    }

    inputRef.current?.focus();
  };

  const handleFullscreenChange = () => {
    setFullscreen(!!document.fullscreenElement);
  };

  const updateShortcut = (name: string, command?: string) => {
    if(!data) {
      mutate();
      return;
    }

    mutate((current) => {
      if(!current) return;
      const shortcuts = { ...current.shortcuts };
      if(command === undefined) {
        delete shortcuts[name];
      } else {
        shortcuts[name] = command;
      }
      return { ...current, shortcuts };
    }, { revalidate: false });
  };

  const handleCreateShortcut = async (shortcut: CommandShortcut) => {
    if(shortcuts.has(shortcut.name)) {
      toast.error($("terminal.shortcut.form.name.duplicate"));
      return false;
    }

    try {
      await sendPostRequest("/api/terminal/shortcuts", shortcut);
      updateShortcut(shortcut.name, shortcut.command);
      return true;
    } catch (e: any) {
      toastError(e, $("terminal.shortcut.create.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
      return false;
    }
  };

  const handleRemoveShortcut = async (shortcut: CommandShortcut) => {
    if(legacyShortcuts.includes(shortcut)) {
      const remaining = legacyShortcuts.filter((item) => item !== shortcut);
      changeSettings("terminal.shortcuts", remaining);
      setLegacyShortcuts(remaining);
      return true;
    }

    try {
      const { name } = shortcut;
      await sendDeleteRequest("/api/terminal/shortcuts", { name });
      updateShortcut(name);
      return true;
    } catch (e: any) {
      toastError(e, $("terminal.shortcut.remove.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
      return false;
    }
  };

  const handleEditShortcut = async (shortcut: CommandShortcut, command: string) => {
    try {
      const { name } = shortcut;
      if(legacyShortcuts.includes(shortcut)) {
        const updated = legacyShortcuts.map((item) => item === shortcut ? { name, command } : item);
        changeSettings("terminal.shortcuts", updated);
        setLegacyShortcuts(updated);
      } else {
        await sendPostRequest("/api/terminal/shortcuts", { name, command });
        updateShortcut(name, command);
      }
      return true;
    } catch (e: any) {
      toastError(e, $("terminal.shortcut.edit.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
      return false;
    }
  };

  const handleMigrateShortcut = async (shortcut: CommandShortcut, command: string) => {
    try {
      const { name } = shortcut;
      await sendPostRequest("/api/terminal/shortcuts", { name, command });
      updateShortcut(name, command);

      const remaining = legacyShortcuts.filter((item) => item !== shortcut);
      changeSettings("terminal.shortcuts", remaining);
      setLegacyShortcuts(remaining);
      toast.success($("terminal.shortcut.migrate.success", name));
      return true;
    } catch (e: any) {
      toastError(e, $("terminal.shortcut.migrate.error"), [
        [400, $("common.error.400")],
        [401, $("common.error.401")],
        [500, $("common.error.500")]
      ]);
      return false;
    }
  };

  useEffect(() => {
    client?.subscribe("connect", () => {
      emitter.emit("loading-done");
    });

    client?.subscribe("autocomplete", (data: string[]) => {
      setAutocompleteList(data);
    });
  }, [client]);

  useEffect(() => {
    // Persist only when history actually changes; writing back the initial snapshot
    // could clobber a fresher history saved by another tab before its storage event arrives
    if(historyList === persistedHistoryRef.current) return;
    persistedHistoryRef.current = historyList;
    changeSettings("state.terminal.history", historyList);
  }, [historyList]);

  useEffect(() => {
    changeSettings("terminal.log-levels", getLogLevels(showInfoLevel, showWarnLevel, showErrorLevel));
  }, [showInfoLevel, showWarnLevel, showErrorLevel]);

  useEffect(() => {
    document.addEventListener("fullscreenchange", handleFullscreenChange);

    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  useKeydown("f", { ctrl: true }, (e) => {
    e.preventDefault();
    setShowSearchBox(true);
  });

  useKeydown("a", { ctrl: true }, (e) => {
    if(showSearchBox) {
      searchInputRef.current?.select();
    }
  });

  useKeydown("Escape", {}, () => {
    if(!showSearchBox) return;

    setSearchString("");
    setShowSearchBox(false);
    inputRef.current?.focus();
  });

  return (
    <SubPage
      title={$("terminal.title")}
      showHeader={false}
      outerClassName="max-h-[100dvh] overflow-y-hidden"
      className="min-w-0 min-h-0 p-0! gap-0 bg-background">
      <div
        className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-background"
        ref={terminalContainerRef}>
        <TerminalViewer
          client={client}
          levels={getLogLevels(showInfoLevel, showWarnLevel, showErrorLevel)}
          filter={searchRegexMode ? parseRegex(searchString) : searchString}
          filterCaseSensitive={searchCaseSensitive}
          className="flex-1 min-h-0 border-none"/>
        <div className="shrink-0 px-3 pt-1 flex max-md:flex-col justify-between items-center max-md:items-start max-md:gap-2">
          <div className={cn("flex flex-wrap items-center gap-1 transition-[gap]", editingShortcuts && "gap-3")}>
            {versionCtx?.mcdr && (
              <Button
                size="xs"
                disabled={editingShortcuts}
                className={cn("cursor-pointer", googleSansCode.className)}
                onClick={() => {
                  if(!inputRef.current) return;
                  inputRef.current.value = "!!MCDR ";
                  inputRef.current.focus();
                }}
                onDoubleClick={() => handleSend()}>
                !!MCDR
              </Button>
            )}
            {Array.from(shortcuts.values()).map((shortcut) => (
              <div
                className="relative *:cursor-pointer"
                key={shortcut.name}>
                {
                  editingShortcuts
                  ? (
                    <>
                      <EditShortcutDialog
                        container={fullscreen ? terminalContainerRef.current : undefined}
                        shortcut={shortcut}
                        onEdit={handleEditShortcut}
                        onMigrate={legacyShortcuts.includes(shortcut) ? handleMigrateShortcut : undefined}
                        asChild>
                        <Button variant="outline" size="xs">{shortcut.name}</Button>
                      </EditShortcutDialog>
                      <button
                        className="absolute -top-1 -left-2 p-0.5 rounded-full bg-accent z-10"
                        onClick={() => handleRemoveShortcut(shortcut)}>
                        <X size={13}/>
                      </button>
                    </>
                  )
                  : (
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => {
                        if(!inputRef.current) return;
                        inputRef.current.value = shortcut.command;
                        inputRef.current.focus();
                      }}
                      onDoubleClick={() => handleSend()}>
                      {shortcut.name}
                    </Button>
                  )
                }
              </div>
            ))}
            <div className="flex *:cursor-pointer">
              <CreateShortcutDialog
                container={fullscreen ? terminalContainerRef.current : undefined}
                onCreate={handleCreateShortcut}
                asChild>
                <Button
                  variant="ghost"
                  size="icon-xs">
                  <Plus />
                </Button>
              </CreateShortcutDialog>
              <Toggle
                variant="ghost"
                size="icon-xs"
                className="data-[state=on]:*:fill-foreground"
                onPressedChange={(pressed) => setEditingShortcuts(pressed)}>
                <Pen />
              </Toggle>
            </div>
          </div>
          {showSearchBox && (
            <div className="min-w-72 max-sm:min-w-full min-md:self-end py-1">
              <InputGroup className="h-6 rounded-sm">
                <InputGroupAddon className="pl-2">
                  <TextSearch />
                </InputGroupAddon>
                <InputGroupInput
                  autoFocus
                  placeholder={$("terminal.filter.placeholder")}
                  value={searchString}
                  onChange={(e) => setSearchString(e.target.value)}
                  className={cn("px-2 text-xs!", googleSansCode.className)}
                  ref={searchInputRef}/>
                <InputGroupAddon align="inline-end" className="pr-2 gap-0 *:px-1.5!">
                  <InputGroupButton
                    onClick={() => {
                      setSearchCaseSensitive((prev) => !prev);
                      searchInputRef.current?.focus();
                    }}
                    className={cn("hover:bg-transparent! hover:text-muted-foreground transition-none cursor-pointer", searchCaseSensitive && "text-theme hover:text-theme")}>
                    <CaseSensitive className="size-4"/>
                  </InputGroupButton>
                  <InputGroupButton
                    onClick={() => {
                      setSearchRegexMode((prev) => !prev);
                      searchInputRef.current?.focus();
                    }}
                    className={cn("hover:bg-transparent! hover:text-muted-foreground transition-none cursor-pointer", searchRegexMode && "text-theme hover:text-theme")}>
                    <Regex />
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
            </div>
          )}
        </div>
        <div className="shrink-0 p-3 pt-2 flex gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="cursor-pointer">
                <Filter />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className={googleSansCode.className}>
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
          <AutocompleteInput
            className={cn("flex-1 w-full rounded-sm", googleSansCode.className)}
            placeholder={$("terminal.input.placeholder")}
            autoFocus
            itemList={autocompleteList}
            enabled={getSettings("terminal.autocomplete")}
            prefix={versionCtx?.mcdr && isTypingMCDRCommand ? MCDR_COMMAND_PREFIX : "/"}
            maxLength={256}
            onKeyDown={(e) => handleKeydown(e)}
            onInput={() => handleInput()}
            ref={inputRef}/>
          <HistorySheet
            history={historyList}
            container={fullscreen ? terminalContainerRef.current : undefined}
            onSelect={(command) => {
              if(inputRef.current) inputRef.current.value = command;
            }}
            onExecute={handleSend}
            onClear={() => {
              setHistoryList([]);
              historyIndexRef.current = 0;
            }}
            onClose={() => inputRef.current?.focus()}/>
          <Button
            variant="ghost"
            size="icon"
            className={cn("cursor-pointer", isMobile && "hidden")}
            title={fullscreen ? $("terminal.exit-fullscreen") : $("terminal.fullscreen")}
            onClick={() => handleFullscreen()}>
            {fullscreen ? <Minimize /> : <Maximize />}
          </Button>
          <Button
            size="icon"
            className="cursor-pointer"
            title={$("terminal.send")}
            onClick={() => handleSend()}>
            <ArrowUp />
          </Button>
        </div>
      </div>
    </SubPage>
  );
}

"use client";

import type { ChatMessage } from "@/lib/ws/chat";
import { type PropsWithChildren, useMemo, useRef, useState } from "react";
import { Search, SearchX, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from "@/components/ui/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput
} from "@/components/ui/input-group";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { $ } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { ChatMessageItem } from "./chat-message-item";

type SearchTab = "all" | "message" | "player" | "server";

export function SearchDialog({
  messages,
  onSelect,
  children,
  asChild
}: PropsWithChildren & {
  messages: ChatMessage[]
  onSelect?: (messageId: string) => void
  asChild?: boolean
}) {
  const [open, setOpen] = useState(false);
  const [searchString, setSearchString] = useState("");
  const [tab, setTab] = useState<SearchTab>("all");
  const inputRef = useRef<HTMLInputElement | null>(null);

  const normalizedSearchString = searchString.trim().toLowerCase();

  const results = useMemo(() => {
    if(!normalizedSearchString) return [];

    return messages.filter((message) => {
      const textMatch = message.text.toLowerCase().includes(normalizedSearchString);
      const nameMatch = message.name.toLowerCase().includes(normalizedSearchString);

      switch(tab) {
        case "message":
          return textMatch;
        case "player":
          return Boolean(message.uuid) && nameMatch;
        case "server":
          return !message.uuid && (textMatch || nameMatch);
        default:
          return textMatch || nameMatch;
      }
    });
  }, [messages, normalizedSearchString, tab]);

  const handleSelect = (messageId?: string) => {
    setOpen(false);
    if(messageId) onSelect?.(messageId);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild={asChild}>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{$("chat.search.title")}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <InputGroup>
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
            <InputGroupInput
              placeholder={$("chat.search.placeholder")}
              aria-label={$("chat.search.placeholder")}
              value={searchString}
              onChange={(e) => setSearchString(e.target.value)}
              autoFocus
              ref={inputRef}/>
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                className={cn(
                  "hover:bg-transparent! cursor-pointer",
                  searchString.length === 0 && "hidden"
                )}
                onClick={() => {
                  setSearchString("");
                  inputRef.current?.focus();
                }}>
                <X />
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          <Tabs value={tab} onValueChange={(value) => setTab(value as SearchTab)}>
            <TabsList>
              <TabsTrigger value="all">{$("chat.search.tab.all")}</TabsTrigger>
              <TabsTrigger value="message">{$("chat.search.tab.message")}</TabsTrigger>
              <TabsTrigger value="player">{$("chat.search.tab.player")}</TabsTrigger>
              <TabsTrigger value="server">{$("chat.search.tab.server")}</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="o-scrollbar flex h-80 flex-col overflow-y-auto pr-1">
            {
              !normalizedSearchString
              ? (
                <Empty className="p-4 md:p-6">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Search />
                    </EmptyMedia>
                    <EmptyTitle>{$("chat.search.idle.title")}</EmptyTitle>
                    <EmptyDescription>{$("chat.search.idle.description")}</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )
              : results.length === 0
              ? (
                <Empty className="p-4 md:p-6">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <SearchX />
                    </EmptyMedia>
                    <EmptyTitle>{$("chat.search.empty.title")}</EmptyTitle>
                    <EmptyDescription>{$("chat.search.empty.description")}</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )
              : (
                <div className="flex flex-col gap-2 py-1">
                  {results.map((message) => (
                    <button
                      type="button"
                      className="w-full rounded-md px-2 py-2 text-left transition-colors hover:bg-muted/60 cursor-pointer"
                      onClick={() => handleSelect(message.id)}
                      key={message.id}>
                      <ChatMessageItem {...message}/>
                    </button>
                  ))}
                </div>
              )
            }
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

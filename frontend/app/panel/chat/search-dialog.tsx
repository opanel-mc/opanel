"use client";

import type { ChatMessage } from "@/lib/ws/chat";
import { type PropsWithChildren, useMemo, useState } from "react";
import { Search, SearchX } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { $ } from "@/lib/i18n";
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
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<SearchTab>("all");

  const normalizedQuery = query.trim().toLowerCase();

  const results = useMemo(() => {
    if(!normalizedQuery) return [];

    return messages.filter((message) => {
      const textMatch = message.text.toLowerCase().includes(normalizedQuery);
      const nameMatch = message.name.toLowerCase().includes(normalizedQuery);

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
  }, [messages, normalizedQuery, tab]);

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
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"/>
            <Input
              className="pl-8"
              placeholder={$("chat.search.placeholder")}
              aria-label={$("chat.search.placeholder")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus/>
          </div>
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
              !normalizedQuery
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

"use client";

import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Search, Send } from "lucide-react";
import { MessageSearch } from "@/components/message-search";
import { matchesSearch } from "@/lib/message-search";
import { PlayerAvatar } from "@/components/player-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { VersionContext, VersionRetryContext } from "@/contexts/api-context";
import { useKeydown } from "@/hooks/use-keydown";
import { emitter } from "@/lib/emitter";
import { $ } from "@/lib/i18n";
import { isPaperSeries } from "@/lib/server-type";
import { getSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";
import { ChatClient, type ChatInit, type ChatMessage, type ChatSendResult } from "@/lib/ws/chat";
import { SubPage } from "../sub-page";

const SEND_TIMEOUT_MS = 10_000;
const CAPTURE_STATUS_INTERVAL_MS = 5_000;

const chatTimeFormatter = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });

const ChatMessages = memo(function ChatMessages({ messages }: { messages: ChatMessage[] }) {
  const avatarProvider = getSettings("players.avatar-provider");
  return (
    <>
      {messages.map(({ id, name, uuid, text, time }) => (
        <div key={id} className={cn("flex flex-col items-start gap-1", !uuid && "items-end")}>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {uuid && <PlayerAvatar name={name} provider={avatarProvider} className="rounded-sm"/>}
            <span className="font-semibold text-foreground">{name}</span>
            <time dateTime={new Date(time).toISOString()}>
              {chatTimeFormatter.format(time)}
            </time>
          </div>
          <p className={cn("max-w-[90%] rounded-lg bg-muted px-3 py-2 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]", !uuid && "bg-primary text-primary-foreground")}>{text}</p>
        </div>
      ))}
    </>
  );
});

export default function ChatPage() {
  const data = useContext(VersionContext);
  const retryVersion = useContext(VersionRetryContext);
  const supported = data?.chat === true;
  const versionLoaded = data !== undefined;
  const paperSeries = data !== undefined && isPaperSeries(data.serverType);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"connecting" | "connected" | "disconnected">("connecting");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [showSearch, setShowSearch] = useState(false);
  const [query, setQuery] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [capturePaused, setCapturePaused] = useState(false);
  const [sentUnsynced, setSentUnsynced] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<"invalid" | "rate" | "failed" | "unknown" | null>(null);
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const sendRequestId = useRef(0);
  const pendingSend = useRef<{ id: number, timer: number } | null>(null);
  const client = useRef<ChatClient>(null);

  const finishSend = useCallback((id?: number) => {
    const pending = pendingSend.current;
    if(!pending || (id !== undefined && pending.id !== id)) return false;
    window.clearTimeout(pending.timer);
    pendingSend.current = null;
    setSending(false);
    return true;
  }, []);

  useEffect(() => {
    if(!supported) {
      if(versionLoaded || retryVersion) emitter.emit("loading-done");
      return;
    }
    let active = true;
    let messageLimit = 0;
    const disconnect = () => {
      if(!active) return;
      window.clearTimeout(connectTimer);
      emitter.emit("loading-done");
      setStatus("disconnected");
      if(finishSend()) setError("unknown");
    };
    const ws = new ChatClient(disconnect);
    const connectTimer = window.setTimeout(() => {
      ws.close();
      disconnect();
    }, SEND_TIMEOUT_MS);
    client.current = ws;
    ws.subscribe("init", (init: ChatInit) => {
      if(!active) return;
      window.clearTimeout(connectTimer);
      emitter.emit("loading-done");
      followLatest.current = true;
      setAwayFromBottom(false);
      messageLimit = init.messageLimit;
      setMessages(init.messages);
      setCapturePaused(init.playerCapturePaused);
      setStatus("connected");
    });
    ws.subscribe("capture-status", (paused: boolean) => {
      if(active) setCapturePaused(paused);
    });
    ws.subscribe("message", (message: ChatMessage) => {
      if(!active || !messageLimit) return;
      setMessages((current) => [...current, message].slice(-messageLimit));
    });
    ws.subscribe("send-result", (result: ChatSendResult) => {
      if(!active || !finishSend(result.requestId)) return;
      if(result.status === "sent" || result.status === "unsynced") {
        setText("");
        setSentUnsynced(result.status === "unsynced");
      } else {
        setError(result.status);
      }
    });
    return () => {
      active = false;
      window.clearTimeout(connectTimer);
      finishSend();
      client.current = null;
      ws.close();
    };
  }, [supported, attempt, versionLoaded, retryVersion, finishSend]);

  useEffect(() => {
    if(!paperSeries || status !== "connected") return;
    const timer = window.setInterval(() => {
      try {
        client.current?.send("capture-status", null);
      } catch {
        // The socket can close before the disconnect handler clears the timer.
      }
    }, CAPTURE_STATUS_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [paperSeries, status]);

  const visibleMessages = useMemo(() => {
    if(!query) return messages;
    return messages.filter(({ name, text }) => (
      matchesSearch(name, query, caseSensitive) || matchesSearch(text, query, caseSensitive)
    ));
  }, [caseSensitive, messages, query]);

  const closeSearch = () => {
    setShowSearch(false);
    setQuery("");
  };

  useKeydown("f", { ctrl: true }, (event) => {
    if(!supported) return;
    event.preventDefault();
    setShowSearch(true);
  });
  useKeydown("Escape", {}, () => {
    if(showSearch) closeSearch();
  });

  const scrollToLatest = () => {
    const element = viewport.current;
    if(element) element.scrollTop = element.scrollHeight;
  };

  useEffect(() => {
    if(followLatest.current) scrollToLatest();
  }, [visibleMessages]);

  const send = () => {
    if(status !== "connected" || pendingSend.current || !client.current || !text.trim()) return;
    if([...text].length > 256) {
      setError("invalid");
      return;
    }
    setError(null);
    setSentUnsynced(false);
    const id = ++sendRequestId.current;
    const timer = window.setTimeout(() => {
      if(finishSend(id)) setError("unknown");
    }, SEND_TIMEOUT_MS);
    pendingSend.current = { id, timer };
    setSending(true);
    try {
      client.current.send("send", { requestId: id, text });
    } catch {
      if(finishSend(id)) setError("failed");
    }
  };

  return (
    <SubPage title={$("sidebar.server.chat")} showHeader={false} className="min-h-0 gap-0">
      {!supported
        ? (
          <div className="flex items-center gap-2">
            <p className="text-muted-foreground">{retryVersion ? $("common.error.server-info") : data ? $("chat.unavailable") : $("chat.connecting")}</p>
            {retryVersion && <Button variant="outline" size="sm" onClick={retryVersion}>{$("common.retry")}</Button>}
          </div>
        )
        : (
          <section className="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col overflow-hidden rounded-xl border bg-background">
            <div className="flex items-center justify-between gap-3 border-b px-4 py-2">
              <span role="status" className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-muted-foreground">
                <span className={cn("size-2 rounded-full bg-muted-foreground", status === "connected" && "bg-green-500")}/>
                {status === "connected" ? $("chat.connected") : status === "connecting" ? $("chat.connecting") : $("chat.disconnected")}
                {status === "connected" && paperSeries && (
                  <span className="text-xs italic">{$("chat.capture-limited")}</span>
                )}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label={$("chat.search")}
                  aria-expanded={showSearch}
                  onClick={() => showSearch ? closeSearch() : setShowSearch(true)}>
                  <Search />
                </Button>
                {status === "disconnected" && (
                  <Button variant="outline" size="sm" onClick={() => {
                    setStatus("connecting");
                    setAttempt((value) => value + 1);
                  }}>
                    {$("chat.reconnect")}
                  </Button>
                )}
              </div>
            </div>
            {showSearch && (
              <div className="border-b px-4 py-2">
                <MessageSearch
                  placeholder={$("chat.search")}
                  maxLength={256}
                  invalidRegex={false}
                  searchString={query}
                  setSearchString={setQuery}
                  searchCaseSensitive={caseSensitive}
                  setSearchCaseSensitive={setCaseSensitive}/>
              </div>
            )}
            {status === "connected" && capturePaused && <p role="status" className="border-b px-4 py-2 text-sm text-muted-foreground">{$("chat.capture-paused")}</p>}
            <div className="relative flex min-h-0 flex-1 flex-col">
              <div
                ref={viewport}
                className="o-scrollbar flex-1 space-y-4 overflow-y-auto p-4"
                onScroll={({ currentTarget }) => {
                  const nearBottom = currentTarget.scrollHeight - currentTarget.scrollTop - currentTarget.clientHeight < 32;
                  followLatest.current = nearBottom;
                  setAwayFromBottom(!nearBottom);
                }}>
                {visibleMessages.length === 0 && (
                  <p className="py-8 text-center text-sm text-muted-foreground">{$(query ? "chat.search-empty" : "chat.empty")}</p>
                )}
                <ChatMessages messages={visibleMessages}/>
              </div>
              {awayFromBottom && (
                <Button variant="outline" size="sm" className="absolute bottom-2 left-1/2 -translate-x-1/2" onClick={() => {
                  followLatest.current = true;
                  setAwayFromBottom(false);
                  scrollToLatest();
                }}>
                  {$("chat.latest")}
                </Button>
              )}
            </div>
            <div className="border-t p-3">
              <div className="flex items-center gap-2">
                <Input
                  aria-label={$("chat.placeholder")}
                  placeholder={$("chat.placeholder")}
                  value={text}
                  readOnly={sending}
                  onChange={(event) => setText(event.target.value)}
                  onKeyDown={(event) => {
                    if(event.key === "Enter" && !event.nativeEvent.isComposing) send();
                  }}/>
                <Button disabled={status !== "connected" || sending || !text.trim()} onClick={send}>
                  <Send />
                  {$("chat.send")}
                </Button>
              </div>
              {error && <p role="alert" className="mt-2 text-sm text-destructive">{error === "invalid" ? $("chat.error.invalid") : error === "rate" ? $("chat.error.rate") : error === "unknown" ? $("chat.error.send-unknown") : $("chat.error.send")}</p>}
              {sentUnsynced && <p role="status" className="mt-2 text-sm text-muted-foreground">{$("chat.sent-unsynced")}</p>}
            </div>
          </section>
        )}
    </SubPage>
  );
}
